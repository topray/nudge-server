import { FastifyInstance } from 'fastify';
import { prisma } from '../lib/prisma';
import { authenticate } from '../middleware/auth';
import {
  CreateActionItemRequest,
  UpdateActionItemRequest,
  ActionItemsQuery,
  ActionItemResponse,
} from '../shared/types';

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

export async function actionItemsRoutes(app: FastifyInstance) {
  app.addHook('onRequest', authenticate);

  // GET /api/action-items
  app.get('/', async (request) => {
    const { userId } = request.user;
    const query = request.query as ActionItemsQuery;

    const where: any = { userId };
    if (query.status) where.status = query.status;
    if (query.type) where.type = query.type;
    if (query.meetingId) {
      where.meetingNote = { meetingId: query.meetingId };
    }
    if (query.dueBefore || query.dueAfter) {
      where.dueDate = {};
      if (query.dueBefore) where.dueDate.lte = new Date(query.dueBefore);
      if (query.dueAfter) where.dueDate.gte = new Date(query.dueAfter);
    }

    const sortField = query.sortBy === 'due_date' ? 'dueDate'
      : query.sortBy === 'status' ? 'status'
      : 'createdAt';
    const sortOrder = query.order || 'desc';

    const items = await prisma.actionItem.findMany({
      where,
      include: { meetingNote: { include: { meeting: true } } },
      orderBy: { [sortField]: sortOrder },
    });

    return items.map(toActionItemResponse);
  });

  // POST /api/action-items
  app.post('/', async (request, reply) => {
    const { userId } = request.user;
    const body = request.body as CreateActionItemRequest;

    if (!body.title || !body.type) {
      return reply.status(400).send({
        error: { code: 'VALIDATION_ERROR', message: 'title and type are required', statusCode: 400 },
      });
    }

    if (!['my_task', 'follow_up'].includes(body.type)) {
      return reply.status(400).send({
        error: { code: 'VALIDATION_ERROR', message: 'type must be my_task or follow_up', statusCode: 400 },
      });
    }

    const item = await prisma.actionItem.create({
      data: {
        userId,
        title: body.title,
        description: body.description,
        type: body.type,
        meetingNoteId: body.meetingNoteId,
        dueDate: body.dueDate ? new Date(body.dueDate) : undefined,
        reminderAt: body.reminderAt ? new Date(body.reminderAt) : undefined,
        assigneeName: body.assigneeName,
      },
      include: { meetingNote: { include: { meeting: true } } },
    });

    // Log event
    await prisma.event.create({
      data: {
        userId,
        eventType: 'action_item_created',
        metadata: { actionItemId: item.id, type: body.type, meetingNoteId: body.meetingNoteId },
      },
    });

    return reply.status(201).send(toActionItemResponse(item));
  });

  // PATCH /api/action-items/:id
  app.patch<{ Params: { id: string } }>('/:id', async (request, reply) => {
    const { userId } = request.user;
    const { id } = request.params;
    const body = request.body as UpdateActionItemRequest;

    const existing = await prisma.actionItem.findFirst({ where: { id, userId } });
    if (!existing) {
      return reply.status(404).send({
        error: { code: 'NOT_FOUND', message: 'Action item not found', statusCode: 404 },
      });
    }

    const data: any = {};
    if (body.title !== undefined) data.title = body.title;
    if (body.description !== undefined) data.description = body.description;
    if (body.type !== undefined) data.type = body.type;
    if (body.status !== undefined) {
      data.status = body.status;
      if (body.status === 'done') data.completedAt = new Date();
      if (body.status !== 'done' && existing.status === 'done') data.completedAt = null;
    }
    if (body.dueDate !== undefined) data.dueDate = body.dueDate ? new Date(body.dueDate) : null;
    if (body.reminderAt !== undefined) data.reminderAt = body.reminderAt ? new Date(body.reminderAt) : null;
    if (body.assigneeName !== undefined) data.assigneeName = body.assigneeName;

    const updated = await prisma.actionItem.update({
      where: { id },
      data,
      include: { meetingNote: { include: { meeting: true } } },
    });

    // Log status change
    if (body.status && body.status !== existing.status) {
      await prisma.event.create({
        data: {
          userId,
          eventType: body.status === 'done' ? 'action_item_completed' : 'status_changed',
          metadata: { actionItemId: id, from: existing.status, to: body.status },
        },
      });
    }

    return toActionItemResponse(updated);
  });

  // DELETE /api/action-items/:id
  app.delete<{ Params: { id: string } }>('/:id', async (request, reply) => {
    const { userId } = request.user;
    const { id } = request.params;

    const existing = await prisma.actionItem.findFirst({ where: { id, userId } });
    if (!existing) {
      return reply.status(404).send({
        error: { code: 'NOT_FOUND', message: 'Action item not found', statusCode: 404 },
      });
    }

    await prisma.actionItem.delete({ where: { id } });
    return { success: true };
  });
}
