import { FastifyInstance } from 'fastify';
import { prisma } from '../lib/prisma';
import { authenticate } from '../middleware/auth';
import {
  CreateMeetingRequest,
  UpdateMeetingRequest,
  UpsertMeetingNoteRequest,
  MeetingResponse,
  MeetingNoteResponse,
} from '../shared/types';

function toMeetingResponse(m: any): MeetingResponse {
  return {
    id: m.id,
    title: m.title,
    color: m.color ?? undefined,
    isArchived: m.isArchived,
    createdAt: m.createdAt.toISOString(),
    updatedAt: m.updatedAt.toISOString(),
  };
}

function toNoteResponse(n: any): MeetingNoteResponse {
  return {
    id: n.id,
    meetingId: n.meetingId,
    date: n.date.toISOString().split('T')[0],
    content: n.content,
    actionItems: n.actionItems?.map((ai: any) => ({
      id: ai.id,
      title: ai.title,
      description: ai.description,
      type: ai.type,
      status: ai.status,
      dueDate: ai.dueDate?.toISOString().split('T')[0] ?? null,
      reminderAt: ai.reminderAt?.toISOString() ?? null,
      assigneeName: ai.assigneeName,
      meetingNoteId: ai.meetingNoteId,
      completedAt: ai.completedAt?.toISOString() ?? null,
      createdAt: ai.createdAt.toISOString(),
      updatedAt: ai.updatedAt.toISOString(),
    })),
    createdAt: n.createdAt.toISOString(),
    updatedAt: n.updatedAt.toISOString(),
  };
}

export async function meetingsRoutes(app: FastifyInstance) {
  app.addHook('onRequest', authenticate);

  // GET /api/meetings
  app.get('/', async (request) => {
    const { userId } = request.user;
    const meetings = await prisma.meeting.findMany({
      where: { userId, isArchived: false },
      orderBy: { createdAt: 'desc' },
    });
    return meetings.map(toMeetingResponse);
  });

  // POST /api/meetings
  app.post('/', async (request, reply) => {
    const { userId } = request.user;
    const { title, color } = request.body as CreateMeetingRequest;

    if (!title) {
      return reply.status(400).send({
        error: { code: 'VALIDATION_ERROR', message: 'title is required', statusCode: 400 },
      });
    }

    const meeting = await prisma.meeting.create({
      data: { userId, title, color },
    });
    return reply.status(201).send(toMeetingResponse(meeting));
  });

  // PATCH /api/meetings/:id
  app.patch<{ Params: { id: string } }>('/:id', async (request, reply) => {
    const { userId } = request.user;
    const { id } = request.params;
    const data = request.body as UpdateMeetingRequest;

    const meeting = await prisma.meeting.findFirst({ where: { id, userId } });
    if (!meeting) {
      return reply.status(404).send({
        error: { code: 'NOT_FOUND', message: 'Meeting not found', statusCode: 404 },
      });
    }

    const updated = await prisma.meeting.update({ where: { id }, data });
    return toMeetingResponse(updated);
  });

  // DELETE /api/meetings/:id (soft delete = archive)
  app.delete<{ Params: { id: string } }>('/:id', async (request, reply) => {
    const { userId } = request.user;
    const { id } = request.params;

    const meeting = await prisma.meeting.findFirst({ where: { id, userId } });
    if (!meeting) {
      return reply.status(404).send({
        error: { code: 'NOT_FOUND', message: 'Meeting not found', statusCode: 404 },
      });
    }

    await prisma.meeting.update({ where: { id }, data: { isArchived: true } });
    return { success: true };
  });

  // GET /api/meetings/:meetingId/notes
  app.get<{ Params: { meetingId: string } }>('/:meetingId/notes', async (request, reply) => {
    const { userId } = request.user;
    const { meetingId } = request.params;

    const meeting = await prisma.meeting.findFirst({ where: { id: meetingId, userId } });
    if (!meeting) {
      return reply.status(404).send({
        error: { code: 'NOT_FOUND', message: 'Meeting not found', statusCode: 404 },
      });
    }

    const notes = await prisma.meetingNote.findMany({
      where: { meetingId },
      include: { actionItems: true },
      orderBy: { date: 'desc' },
    });
    return notes.map(toNoteResponse);
  });

  // GET /api/meetings/:meetingId/notes/:date
  app.get<{ Params: { meetingId: string; date: string } }>('/:meetingId/notes/:date', async (request, reply) => {
    const { userId } = request.user;
    const { meetingId, date } = request.params;

    const meeting = await prisma.meeting.findFirst({ where: { id: meetingId, userId } });
    if (!meeting) {
      return reply.status(404).send({
        error: { code: 'NOT_FOUND', message: 'Meeting not found', statusCode: 404 },
      });
    }

    const note = await prisma.meetingNote.findUnique({
      where: { meetingId_date: { meetingId, date: new Date(date) } },
      include: { actionItems: true },
    });

    if (!note) {
      return reply.status(404).send({
        error: { code: 'NOT_FOUND', message: 'Note not found for this date', statusCode: 404 },
      });
    }

    return toNoteResponse(note);
  });

  // PUT /api/meetings/:meetingId/notes/:date (upsert)
  app.put<{ Params: { meetingId: string; date: string } }>('/:meetingId/notes/:date', async (request, reply) => {
    const { userId } = request.user;
    const { meetingId, date } = request.params;
    const { content } = request.body as UpsertMeetingNoteRequest;

    const meeting = await prisma.meeting.findFirst({ where: { id: meetingId, userId } });
    if (!meeting) {
      return reply.status(404).send({
        error: { code: 'NOT_FOUND', message: 'Meeting not found', statusCode: 404 },
      });
    }

    const note = await prisma.meetingNote.upsert({
      where: { meetingId_date: { meetingId, date: new Date(date) } },
      update: { content },
      create: { meetingId, date: new Date(date), content },
      include: { actionItems: true },
    });

    return toNoteResponse(note);
  });
}
