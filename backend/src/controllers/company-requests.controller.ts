import { RequestHandler } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { todayInDjibouti } from '../services/shipment.service';

export const companyRequests: RequestHandler = async (req, res, next) => {
  const input = z.object({
    group: z.enum(['all', 'waiting', 'active', 'history']).default('all'),
    page: z.coerce.number().int().min(1).max(100000).default(1),
  }).strict().safeParse(req.query);
  if (!input.success) {
    res.status(400).json({ error: { message: 'Filtre ou page invalide.' } });
    return;
  }
  try {
    const profile = await prisma.carrierProfile.findUnique({
      where: { userId: res.locals.user.id },
      select: {
        id: true,
        isVerified: true,
        vehicles: {
          where: { isActive: true },
          select: { id: true, plateNumber: true, capacityKg: true, volumeM3: true },
        },
      },
    });
    if (!profile) {
      res.status(403).json({ error: { message: 'Profil transporteur requis.' } });
      return;
    }
    const { group, page } = input.data;
    const where: Prisma.ShipmentWhereInput = {
      recipientCarrierId: profile.id,
      ...(group === 'waiting' ? { status: { in: ['PENDING', 'QUOTED'] } }
        : group === 'active' ? { status: { in: ['ACCEPTED', 'IN_TRANSIT'] } }
          : group === 'history' ? { status: { in: ['DELIVERED', 'CANCELLED'] } } : {}),
    };
    const [total, shipments] = await prisma.$transaction([
      prisma.shipment.count({ where }),
      prisma.shipment.findMany({
      where,
      skip: (page - 1) * 50,
      take: 50,
      orderBy: group === 'waiting'
        ? [{ createdAt: 'asc' }, { id: 'asc' }]
        : [{ createdAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        requestCompanyName: true,
        pickupAddress: true,
        dropoffAddress: true,
        pickupDate: true,
        pickupTimeStart: true,
        pickupTimeEnd: true,
        cargoPhoto: true,
        cancelledByClient: true,
        weightKg: true,
        volumeM3: true,
        description: true,
        status: true,
      },
    }),
    ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    res.json({ shipments, vehicles: profile.vehicles, isVerified: profile.isVerified,
      page, total, hasMore: page * 50 < total });
  } catch (error) {
    next(error);
  }
};
class DecisionError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
const decision = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal('accept'),
      vehicleId: z.string().uuid(),
      price: z.number().int().min(1).max(9999999999),
    })
    .strict(),
  z.object({ action: z.literal('refuse') }).strict(),
]);
export const decideCompanyRequest: RequestHandler = async (req, res, next) => {
  const id = z.string().uuid().safeParse(req.params.id);
  const input = decision.safeParse(req.body);
  if (!id.success || !input.success) {
    res
      .status(400)
      .json({ error: { message: 'Vérifiez la demande, le véhicule et le prix convenu.' } });
    return;
  }
  try {
    const result = await prisma.$transaction(
      async (tx) => {
        const profile = await tx.carrierProfile.findUnique({
          where: { userId: res.locals.user.id },
          select: { id: true, isVerified: true },
        });
        if (!profile?.isVerified) throw new DecisionError(403, 'Votre profil doit être vérifié.');
        const shipment = await tx.shipment.findFirst({
          where: { id: id.data, recipientCarrierId: profile.id },
          include: { acceptedQuote: { select: { id: true, price: true, vehicleId: true } } },
        });
        if (!shipment) throw new DecisionError(404, 'Demande réservée introuvable.');
        const action = input.data;
        if (
          action.action === 'accept' &&
          shipment.acceptedQuote &&
          shipment.acceptedQuote.vehicleId === action.vehicleId &&
          shipment.acceptedQuote.price.equals(action.price) &&
          ['ACCEPTED', 'IN_TRANSIT', 'DELIVERED'].includes(shipment.status)
        )
          return { id: shipment.id, status: shipment.status };
        if (action.action === 'refuse' && shipment.status === 'CANCELLED')
          return { id: shipment.id, status: shipment.status };
        if (!['PENDING', 'QUOTED'].includes(shipment.status) || shipment.acceptedQuoteId)
          throw new DecisionError(409, 'Cette demande a déjà été traitée. Actualisez la liste.');
        if (action.action === 'refuse') {
          await tx.shipment.update({ where: { id: shipment.id }, data: { status: 'CANCELLED' } });
          await tx.quote.updateMany({
            where: { shipmentId: shipment.id, status: 'PENDING' },
            data: { status: 'REJECTED' },
          });
        } else {
          if (shipment.pickupDate < new Date(todayInDjibouti() + 'T00:00:00+03:00'))
            throw new DecisionError(
              409,
              'La date de départ est passée. Demandez une nouvelle demande avec une date à jour.',
            );
          const vehicle = await tx.vehicle.findFirst({
            where: { id: action.vehicleId, carrierProfileId: profile.id, isActive: true },
          });
          if (
            !vehicle ||
            vehicle.capacityKg < shipment.weightKg ||
            vehicle.volumeM3 < shipment.volumeM3
          )
            throw new DecisionError(409, 'Choisissez un véhicule actif adapté au chargement.');
          const quote = await tx.quote.upsert({
            where: { shipmentId_carrierId: { shipmentId: shipment.id, carrierId: profile.id } },
            create: {
              shipmentId: shipment.id,
              carrierId: profile.id,
              vehicleId: vehicle.id,
              price: action.price,
              status: 'ACCEPTED',
            },
            update: {
              vehicleId: vehicle.id,
              price: action.price,
              currency: 'DJF',
              status: 'ACCEPTED',
            },
          });
          await tx.shipment.update({
            where: { id: shipment.id },
            data: { status: 'ACCEPTED', acceptedQuoteId: quote.id },
          });
          await tx.quote.updateMany({
            where: { shipmentId: shipment.id, id: { not: quote.id }, status: 'PENDING' },
            data: { status: 'REJECTED' },
          });
        }
        const status = action.action === 'accept' ? 'ACCEPTED' : 'CANCELLED';
        await tx.notification.create({
          data: {
            userId: shipment.clientId,
            eventKey: 'company-decision:' + shipment.id + ':' + status,
            title:
              action.action === 'accept'
                ? 'Demande entreprise acceptée'
                : 'Demande entreprise refusée',
            message:
              shipment.pickupAddress +
              ' → ' +
              shipment.dropoffAddress +
              (action.action === 'accept'
                ? ' : votre transporteur a accepté au prix convenu de ' +
                  action.price +
                  ' DJF, avec règlement en fin de mois.'
                : ' : votre transporteur a refusé cette demande.'),
          },
        });
        return { id: shipment.id, status };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 10000,
        timeout: 15000,
      },
    );
    res.json({ shipment: result });
  } catch (error) {
    if (error instanceof DecisionError)
      res.status(error.status).json({ error: { message: error.message } });
    else if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      ['P2002', 'P2034'].includes(error.code)
    )
      res.status(409).json({
        error: { message: 'La demande vient de changer. Actualisez avant de réessayer.' },
      });
    else next(error);
  }
};
