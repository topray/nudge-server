import { FastifyInstance } from 'fastify';
import { prisma } from '../lib/prisma';
import { authenticate } from '../middleware/auth';
import { DashboardResponse, ActionItemResponse } from '../shared/types';

function toActionItemResponse(ai: any): ActionItemResponse {
  return {
    id: ai.id,
    title: ai.title,
    description: ai.description ?? null,
    type: ai.type,
    status: ai.status,
    dueDate: ai.dueDate?.toISOString().split('T')[0] ?? null,
    reminderAt: ai.reminderAt?.toISOString() ?? null,
    assigneeName: ai.assigneeName ?? null,
    meetingNoteId: ai.meetingNoteId ?? null,
    meetingTitle: ai.meetingNote?.meeting?.title ?? null,
    meetingColor: ai.meetingNote?.meeting?.color ?? null,
    noteDate: ai.meetingNote?.date?.toISOString().split('T')[0] ?? null,
    completedAt: ai.completedAt?.toISOString() ?? null,
    createdAt: ai.createdAt.toISOString(),
    updatedAt: ai.updatedAt.toISOString(),
  };
}

export async function dashboardRoutes(app: FastifyInstance) {
  app.addHook('onRequest', authenticate);

  // GET /api/dashboard
  app.get('/', async (request) => {
    const { userId } = request.user;
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const endOfWeek = new Date(today);
    endOfWeek.setDate(endOfWeek.getDate() + (7 - endOfWeek.getDay()));

    const includeRelations = { meetingNote: { include: { meeting: true } } };

    // Overdue: due_date < today AND not done
    const overdue = await prisma.actionItem.findMany({
      where: {
        userId,
        status: { not: 'done' },
        dueDate: { lt: today },
      },
      include: includeRelations,
      orderBy: { dueDate: 'asc' },
    });

    // Today: due_date = today AND not done
    const todayItems = await prisma.actionItem.findMany({
      where: {
        userId,
        status: { not: 'done' },
        dueDate: { gte: today, lt: tomorrow },
      },
      include: includeRelations,
      orderBy: { createdAt: 'asc' },
    });

    // This week: due_date between tomorrow and end of week AND not done
    const thisWeek = await prisma.actionItem.findMany({
      where: {
        userId,
        status: { not: 'done' },
        dueDate: { gte: tomorrow, lte: endOfWeek },
      },
      include: includeRelations,
      orderBy: { dueDate: 'asc' },
    });

    // Meeting summary: pending count per meeting
    const meetings = await prisma.meeting.findMany({
      where: { userId, isArchived: false },
      include: {
        notes: {
          include: {
            actionItems: {
              where: { status: { not: 'done' } },
            },
          },
        },
      },
    });

    const meetingSummary = meetings.map((m: any) => ({
      meetingId: m.id,
      title: m.title,
      color: m.color,
      pendingCount: m.notes.reduce((sum: number, n: any) => sum + n.actionItems.length, 0),
    }));

    // Log dashboard view
    await prisma.event.create({
      data: { userId, eventType: 'dashboard_viewed', metadata: {} },
    });

    const response: DashboardResponse = {
      overdue: overdue.map(toActionItemResponse),
      today: todayItems.map(toActionItemResponse),
      thisWeek: thisWeek.map(toActionItemResponse),
      meetingSummary,
    };

    return response;
  });
}
