import { FastifyInstance } from 'fastify';
import { prisma } from '../lib/prisma';
import { authenticate } from '../middleware/auth';

interface ParsedNote {
  meetingTitle: string;
  date: string;
  content: string;
  actionItems: {
    title: string;
    type: 'my_task' | 'follow_up';
  }[];
}

// Parse Notion markdown export into meetings/notes/action items
function parseNotionMarkdown(markdown: string): ParsedNote[] {
  const notes: ParsedNote[] = [];
  const lines = markdown.split('\n');

  let currentTitle = '';
  let currentDate = '';
  let currentContent: string[] = [];
  let currentActionItems: { title: string; type: 'my_task' | 'follow_up' }[] = [];

  for (const line of lines) {
    // H1 = Meeting title
    const h1Match = line.match(/^# (.+)/);
    if (h1Match) {
      // Save previous note if exists
      if (currentTitle && currentDate) {
        notes.push({
          meetingTitle: currentTitle,
          date: currentDate,
          content: currentContent.join('\n').trim(),
          actionItems: currentActionItems,
        });
      }
      currentTitle = h1Match[1].trim();
      currentDate = '';
      currentContent = [];
      currentActionItems = [];
      continue;
    }

    // H2 = Date
    const h2Match = line.match(/^## (\d{4}-\d{2}-\d{2})/);
    if (h2Match) {
      // Save previous date block
      if (currentTitle && currentDate) {
        notes.push({
          meetingTitle: currentTitle,
          date: currentDate,
          content: currentContent.join('\n').trim(),
          actionItems: currentActionItems,
        });
      }
      currentDate = h2Match[1];
      currentContent = [];
      currentActionItems = [];
      continue;
    }

    // Checkbox = Action item
    const checkboxMatch = line.match(/^- \[([ x])\] (.+)/);
    if (checkboxMatch) {
      const title = checkboxMatch[2].trim();
      // Check if it mentions someone else → follow_up
      const isFollowUp = title.includes('@') || title.includes('확인') || title.includes('요청');
      currentActionItems.push({
        title,
        type: isFollowUp ? 'follow_up' : 'my_task',
      });
      // Don't skip unchecked items — they become action items
      if (checkboxMatch[1] === 'x') {
        // Already completed, still import but we'll mark as done
      }
    }

    currentContent.push(line);
  }

  // Save last note
  if (currentTitle && currentDate) {
    notes.push({
      meetingTitle: currentTitle,
      date: currentDate,
      content: currentContent.join('\n').trim(),
      actionItems: currentActionItems,
    });
  }

  return notes;
}

export async function importRoutes(app: FastifyInstance) {
  app.addHook('onRequest', authenticate);

  // POST /api/import/notion
  app.post('/notion', async (request, reply) => {
    const { userId } = request.user;
    const { markdown } = request.body as { markdown: string };

    if (!markdown || typeof markdown !== 'string') {
      return reply.status(400).send({
        error: { code: 'VALIDATION_ERROR', message: 'markdown content is required', statusCode: 400 },
      });
    }

    if (markdown.length === 0) {
      return reply.status(400).send({
        error: { code: 'VALIDATION_ERROR', message: 'Empty file', statusCode: 400 },
      });
    }

    const MAX_SIZE = 10 * 1024 * 1024; // 10MB
    if (Buffer.byteLength(markdown, 'utf8') > MAX_SIZE) {
      return reply.status(400).send({
        error: { code: 'VALIDATION_ERROR', message: 'File too large (max 10MB)', statusCode: 400 },
      });
    }

    const parsed = parseNotionMarkdown(markdown);

    if (parsed.length === 0) {
      return reply.status(200).send({
        imported: { meetings: 0, notes: 0, actionItems: 0 },
        warnings: ['No meetings/notes found in the markdown. Expected format: # Meeting Title → ## YYYY-MM-DD'],
      });
    }

    let meetingsCreated = 0;
    let notesCreated = 0;
    let actionItemsCreated = 0;

    // Group by meeting title
    const meetingMap = new Map<string, ParsedNote[]>();
    for (const note of parsed) {
      const existing = meetingMap.get(note.meetingTitle) || [];
      existing.push(note);
      meetingMap.set(note.meetingTitle, existing);
    }

    for (const [title, noteEntries] of meetingMap) {
      // Find or create meeting
      let meeting = await prisma.meeting.findFirst({
        where: { userId, title },
      });
      if (!meeting) {
        meeting = await prisma.meeting.create({
          data: { userId, title },
        });
        meetingsCreated++;
      }

      for (const entry of noteEntries) {
        // Upsert note
        const note = await prisma.meetingNote.upsert({
          where: {
            meetingId_date: { meetingId: meeting.id, date: new Date(entry.date) },
          },
          update: { content: entry.content },
          create: {
            meetingId: meeting.id,
            date: new Date(entry.date),
            content: entry.content,
          },
        });
        notesCreated++;

        // Create action items
        for (const ai of entry.actionItems) {
          await prisma.actionItem.create({
            data: {
              userId,
              meetingNoteId: note.id,
              title: ai.title,
              type: ai.type,
              status: 'pending',
            },
          });
          actionItemsCreated++;
        }
      }
    }

    // Log import event
    await prisma.event.create({
      data: {
        userId,
        eventType: 'notion_imported',
        metadata: { meetingsCreated, notesCreated, actionItemsCreated },
      },
    });

    return {
      imported: {
        meetings: meetingsCreated,
        notes: notesCreated,
        actionItems: actionItemsCreated,
      },
    };
  });
}
