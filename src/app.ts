import Fastify from 'fastify';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import { meetingsRoutes } from './routes/meetings';
import { actionItemsRoutes } from './routes/action-items';
import { dashboardRoutes } from './routes/dashboard';
import { authRoutes } from './routes/auth';
import { importRoutes } from './routes/import';

export function buildApp() {
  const app = Fastify({
    logger: true,
  });

  // Plugins
  app.register(cors, {
    origin: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  });
  app.register(jwt, { secret: process.env.JWT_SECRET || 'nudge-dev-secret' });

  // Health check
  app.get('/api/health', async () => ({ status: 'ok', service: 'nudge-api' }));

  // Routes
  app.register(authRoutes, { prefix: '/api/auth' });
  app.register(meetingsRoutes, { prefix: '/api/meetings' });
  app.register(actionItemsRoutes, { prefix: '/api/action-items' });
  app.register(dashboardRoutes, { prefix: '/api/dashboard' });
  app.register(importRoutes, { prefix: '/api/import' });

  // Global error handler
  app.setErrorHandler((error: any, _request, reply) => {
    app.log.error(error);

    if (error.validation) {
      return reply.status(400).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: error.message,
          statusCode: 400,
        },
      });
    }

    const statusCode = error.statusCode || 500;
    reply.status(statusCode).send({
      error: {
        code: statusCode === 404 ? 'NOT_FOUND' : 'INTERNAL_ERROR',
        message: error.message || 'Internal server error',
        statusCode,
      },
    });
  });

  return app;
}
