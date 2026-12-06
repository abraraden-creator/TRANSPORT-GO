import { RequestHandler } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';

const coordinates = z
  .object({
    latitude: z.number().finite().min(-90).max(90),
    longitude: z.number().finite().min(-180).max(180),
    accuracy: z.number().finite().min(0).max(100000),
  })
  .strict();
export const tracking: RequestHandler = async (req, res, next) => {
  const id = z.string().uuid().safeParse(req.params.id);
  const input = coordinates.safeParse(req.body);
  if (!id.success || (req.method === 'POST' && !input.success)) {
    res.status(400).json({ error: { message: 'Position GPS invalide.' } });
    return;
  }
  try {
    const result = await prisma.$transaction(async (tx) => {
      // Serialize position changes with delivery and cancellation updates.
      await tx.$queryRaw`SELECT id FROM "Shipment" WHERE id = ${id.data}::uuid FOR UPDATE`;
      const shipment = await tx.shipment.findUnique({
        where: { id: id.data },
        include: { acceptedQuote: { include: { carrier: { select: { userId: true } } } } },
      });
      const user = res.locals.user;
      const carrier =
        user.role === 'CARRIER' &&
        shipment?.acceptedQuote?.status === 'ACCEPTED' &&
        shipment.acceptedQuote.carrier.userId === user.id;
      const client = user.role === 'CLIENT' && shipment?.clientId === user.id;
      if (!shipment || (!carrier && !client) || (req.method !== 'GET' && !carrier))
        return { status: 404, error: 'Transport introuvable.' };
      if (shipment.status !== 'IN_TRANSIT') {
        if (req.method === 'DELETE' && carrier) {
          await tx.shipmentLocation.deleteMany({ where: { shipmentId: id.data } });
          return { location: null };
        }
        if (req.method === 'GET') return { location: null, active: false };
        return {
          status: 409,
          error: 'Le partage GPS est disponible pendant le transport uniquement.',
        };
      }
      if (req.method === 'DELETE') {
        await tx.shipmentLocation.deleteMany({ where: { shipmentId: id.data } });
        return { location: null };
      }
      if (req.method === 'POST' && input.success) {
        const data = { ...input.data, updatedAt: new Date() };
        return {
          location: await tx.shipmentLocation.upsert({
            where: { shipmentId: id.data },
            create: { shipmentId: id.data, ...data },
            update: data,
          }),
        };
      }
      const location = await tx.shipmentLocation.findUnique({ where: { shipmentId: id.data } });
      return { location, active: true };
    });
    if ('error' in result) {
      res.status(result.status ?? 400).json({ error: { message: result.error } });
      return;
    }
    res.json(result);
  } catch (error) {
    next(error);
  }
};

export const receivedReviews: RequestHandler = async (_req, res, next) => {
  try {
    const where = { targetId: res.locals.user.id };
    const [summary, reviews] = await prisma.$transaction([
      prisma.review.aggregate({ where, _count: { _all: true }, _avg: { rating: true } }),
      prisma.review.findMany({
        where,
        take: 50,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: {
          id: true,
          rating: true,
          comment: true,
          createdAt: true,
          author: { select: { firstName: true } },
          shipment: { select: { pickupAddress: true, dropoffAddress: true } },
        },
      }),
    ]);
    res.json({ count: summary._count._all, average: summary._avg.rating, reviews });
  } catch (error) {
    next(error);
  }
};
