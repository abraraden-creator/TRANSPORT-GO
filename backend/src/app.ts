import { securityHeaders, redactedRequestPath } from './middleware/http-security';
import { adminRoutes } from './routes/admin.routes';
import { notificationRoutes } from './routes/notification.routes';
import { carrierRoutes } from './routes/carrier.routes';
import { Prisma } from '@prisma/client';
import express, { ErrorRequestHandler } from 'express';
import cors from 'cors';
import morgan from 'morgan';
import { healthRoutes } from './routes/health.routes';
import { authRoutes } from './routes/auth.routes';
import { shipmentRoutes } from './routes/shipment.routes';

export const app = express();
app.disable('x-powered-by');
app.use(securityHeaders);

app.use(
  cors({
    origin: (process.env.CORS_ORIGIN ?? 'http://localhost:5173,http://127.0.0.1:5173')
      .split(',')
      .map((origin) => origin.trim()),
  }),
);
morgan.token('transportgo-path', (req) =>
  redactedRequestPath(
    ('originalUrl' in req && typeof req.originalUrl === 'string' ? req.originalUrl : req.url) ??
      '/',
  ),
);
app.use(
  morgan(':method :transportgo-path :status :response-time ms', {
    skip: () => process.env.NODE_ENV === 'test',
  }),
);
app.use('/api/shipments', express.json({ limit: '200kb' }));
app.use(express.json({ limit: '32kb' }));
app.use('/health', healthRoutes);
app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});
app.use('/api/auth', authRoutes);
app.use('/api/shipments', shipmentRoutes);
app.use('/api/carrier', carrierRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/notifications', notificationRoutes);
app.use((_req, res) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route introuvable.' } });
});
const handleError: ErrorRequestHandler = (error, _req, res, _next) => {
  void _next;
  if (
    error instanceof Prisma.PrismaClientInitializationError ||
    (error instanceof Prisma.PrismaClientKnownRequestError &&
      ['P1001', 'P1002', 'P1008', 'P1017', 'P2024'].includes(error.code))
  ) {
    res.status(503).json({
      error: {
        code: 'DATABASE_UNAVAILABLE',
        message:
          'La base de données est indisponible. Ouvrez Docker Desktop et attendez son démarrage, puis réessayez.',
      },
    });
    return;
  }
  if (error?.type === 'entity.too.large') {
    res.status(413).json({ error: { message: 'Photo ou demande trop volumineuse.' } });
    return;
  }
  if (error instanceof SyntaxError && 'body' in error) {
    res
      .status(400)
      .json({ error: { code: 'INVALID_JSON', message: 'Le corps JSON est invalide.' } });
    return;
  }
  res
    .status(500)
    .json({ error: { code: 'INTERNAL_ERROR', message: 'Une erreur interne est survenue.' } });
};
app.use(handleError);
