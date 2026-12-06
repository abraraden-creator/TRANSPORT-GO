import { RequestHandler } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';

export const updateTransport: RequestHandler = async (req, res, next) => {
  const id = z.string().uuid().safeParse(req.params.id);
  const input = z
    .object({ action: z.enum(['start', 'deliver']) })
    .strict()
    .safeParse(req.body);
  if (!id.success || !input.success) {
    res
      .status(400)
      .json({ error: { code: 'VALIDATION_ERROR', message: 'Action de transport invalide.' } });
    return;
  }
  const from = input.data.action === 'start' ? 'ACCEPTED' : 'IN_TRANSIT';
  const to = input.data.action === 'start' ? 'IN_TRANSIT' : 'DELIVERED';
  const ownership = {
    id: id.data,
    acceptedQuote: { is: { status: 'ACCEPTED' as const, carrier: { userId: res.locals.user.id } } },
  };
  try {
    const shipment = await prisma.$transaction(
      async (tx) => {
        // Only the request that changes the status emits an event.
        const changed = await tx.shipment.updateMany({
          where: { ...ownership, status: from },
          data: { status: to },
        });
        const current = await tx.shipment.findFirst({
          where: ownership,
          select: {
            id: true,
            status: true,
            clientId: true,
            pickupAddress: true,
            dropoffAddress: true,
          },
        });
        if (changed.count && current)
          await tx.notification.create({
            data: {
              userId: current.clientId,
              eventKey: 'transport:' + current.id + ':' + to,
              title: to === 'IN_TRANSIT' ? 'Transport démarré' : 'Livraison terminée',
              message:
                current.pickupAddress +
                ' → ' +
                current.dropoffAddress +
                (to === 'IN_TRANSIT'
                  ? ' : le transporteur a démarré votre transport. Consultez le suivi dans Mes demandes.'
                  : ' : le transporteur a confirmé la livraison. Vous pouvez maintenant laisser un avis.'),
            },
          });
        return current ? { id: current.id, status: current.status } : null;
      },
      { maxWait: 10000, timeout: 15000 },
    );
    if (!shipment) {
      res
        .status(404)
        .json({ error: { code: 'NOT_FOUND', message: 'Transport attribué introuvable.' } });
      return;
    }
    // A repeated start must never rewind a delivery already completed.
    if (
      shipment.status !== to &&
      !(input.data.action === 'start' && shipment.status === 'DELIVERED')
    ) {
      res.status(409).json({
        error: {
          code: 'INVALID_TRANSITION',
          message: 'Cette étape est indisponible. Actualisez vos offres.',
        },
      });
      return;
    }
    res.json({ shipment });
  } catch (error) {
    next(error);
  }
};
