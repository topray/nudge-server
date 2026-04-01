import { FastifyInstance } from 'fastify';
import { prisma } from '../lib/prisma';
import * as bcrypt from 'crypto';

export async function authRoutes(app: FastifyInstance) {
  // POST /api/auth/register
  app.post('/register', async (request, reply) => {
    const { email, name, password } = request.body as {
      email: string;
      name: string;
      password: string;
    };

    if (!email || !name || !password) {
      return reply.status(400).send({
        error: { code: 'VALIDATION_ERROR', message: 'email, name, password required', statusCode: 400 },
      });
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return reply.status(409).send({
        error: { code: 'CONFLICT', message: 'Email already registered', statusCode: 409 },
      });
    }

    // Simple hash for MVP (use bcrypt in production)
    const hash = bcrypt.createHash('sha256').update(password).digest('hex');

    const user = await prisma.user.create({
      data: { email, name, password: hash },
    });

    // Create default preferences
    await prisma.userPreference.create({
      data: { userId: user.id },
    });

    const token = app.jwt.sign({ userId: user.id });

    return reply.status(201).send({
      token,
      user: { id: user.id, email: user.email, name: user.name },
    });
  });

  // POST /api/auth/login
  app.post('/login', async (request, reply) => {
    const { email, password } = request.body as { email: string; password: string };

    if (!email || !password) {
      return reply.status(400).send({
        error: { code: 'VALIDATION_ERROR', message: 'email and password required', statusCode: 400 },
      });
    }

    const user = await prisma.user.findUnique({ where: { email } });
    const hash = bcrypt.createHash('sha256').update(password).digest('hex');

    if (!user || user.password !== hash) {
      return reply.status(401).send({
        error: { code: 'UNAUTHORIZED', message: 'Invalid credentials', statusCode: 401 },
      });
    }

    const token = app.jwt.sign({ userId: user.id });

    return { token, user: { id: user.id, email: user.email, name: user.name } };
  });
}
