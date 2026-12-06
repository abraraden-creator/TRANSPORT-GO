import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth';
import { prisma } from '../lib/prisma';

export const notificationRoutes = Router();
notificationRoutes.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
notificationRoutes.use(authenticate);
notificationRoutes.get('/', async (_req, res, next) => {
  try {
    const userId = res.locals.user.id as string;
    const [notifications, unreadCount] = await prisma.$transaction([
      prisma.notification.findMany({
        where: { userId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 50,
        select: { id: true, title: true, message: true, createdAt: true, readAt: true },
      }),
      prisma.notification.count({ where: { userId, readAt: null } }),
    ]);
    res.json({ notifications, unreadCount });
  } catch (error) {
    next(error);
  }
});
notificationRoutes.patch('/:id/read', async (req, res, next) => {
  const id = z.string().uuid().safeParse(req.params.id);
  if (!id.success) {
    res
      .status(400)
      .json({ error: { code: 'VALIDATION_ERROR', message: 'Notification invalide.' } });
    return;
  }
  try {
    const userId = res.locals.user.id as string;
    await prisma.notification.updateMany({
      where: { id: id.data, userId, readAt: null },
      data: { readAt: new Date() },
    });
    const notification = await prisma.notification.findFirst({
      where: { id: id.data, userId },
      select: { id: true, readAt: true },
    });
    if (!notification) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Notification introuvable.' } });
      return;
    }
    res.json({ notification });
  } catch (error) {
    next(error);
  }
});
notificationRoutes.post('/read-all', async (_req, res, next) => {
  try {
    await prisma.notification.updateMany({
      where: { userId: res.locals.user.id as string, readAt: null },
      data: { readAt: new Date() },
    });
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});
