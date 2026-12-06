import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { todayInDjibouti } from './shipment.service';

export class CarrierError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export const offerSchema = z
  .object({
    vehicleId: z.string().uuid(),
    price: z.number().int().min(1).max(9999999999),
    message: z.string().trim().max(2000).optional(),
  })
  .strict();

const shipmentSelect = {
  id: true,
  requestCompanyName: true,
  recipientCarrierId: true,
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
  createdAt: true,
} as const;
const quoteSelect = {
  id: true,
  shipmentId: true,
  vehicleId: true,
  price: true,
  currency: true,
  message: true,
  status: true,
  createdAt: true,
  shipment: {
    select: {
      ...shipmentSelect,
      acceptedQuoteId: true,
      billing: { select: { companyName: true, month: true, dueDate: true, paidAt: true } },
    },
  },
  vehicle: { select: { plateNumber: true } },
} as const;

function visibleQuote(quote: Prisma.QuoteGetPayload<{ select: typeof quoteSelect }>) {
  const { acceptedQuoteId, ...shipment } = quote.shipment;
  return {
    ...quote,
    shipment: { ...shipment, billing: acceptedQuoteId === quote.id ? shipment.billing : null },
  };
}
function availableShipments(carrierProfileId: string) {
  return {
    OR: [{ recipientCarrierId: null }, { recipientCarrierId: carrierProfileId }],
    status: { in: ['PENDING', 'QUOTED'] as ('PENDING' | 'QUOTED')[] },
    acceptedQuoteId: null,
    pickupDate: { gte: new Date(`${todayInDjibouti()}T00:00:00+03:00`) },
  };
}

export async function carrierDashboard(userId: string) {
  const profile = await prisma.carrierProfile.findUnique({
    where: { userId },
    include: { vehicles: { orderBy: { plateNumber: 'asc' } } },
  });
  if (!profile)
    throw new CarrierError(
      403,
      'CARRIER_PROFILE_REQUIRED',
      'Votre profil transporteur est incomplet.',
    );
  const today = todayInDjibouti();
  const start = new Date(today + 'T00:00:00+03:00');
  const end = new Date(start.getTime() + 86400000);
  const dayWhere: Prisma.QuoteWhereInput = {
    carrierId: profile.id,
    status: 'ACCEPTED',
    shipment: {
      OR: [
        {
          pickupDate: { gte: start, lt: end },
          status: { in: ['ACCEPTED', 'IN_TRANSIT', 'DELIVERED'] },
        },
        { status: 'IN_TRANSIT' },
      ],
    },
  };
  const [shipments, quotes, dayQuotes, dayTotal] = await Promise.all([
    prisma.shipment.findMany({
      where: availableShipments(profile.id),
      take: 50,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: {
        ...shipmentSelect,
        quotes: {
          where: { carrierId: profile.id, status: { not: 'INVALIDATED' } },
          select: { id: true, price: true, currency: true, status: true },
        },
      },
    }),
    prisma.quote.findMany({
      where: { carrierId: profile.id },
      select: quoteSelect,
      take: 50,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    }),
    prisma.quote.findMany({
      where: dayWhere,
      select: quoteSelect,
      orderBy: [{ shipment: { pickupDate: 'asc' } }, { id: 'asc' }],
      take: 100,
    }),
    prisma.quote.count({ where: dayWhere }),
  ]);
  return {
    day: { date: today, total: dayTotal, quotes: dayQuotes.map(visibleQuote) },
    isVerified: profile.isVerified,
    vehicles: profile.vehicles.map(({ id, plateNumber, type, capacityKg, volumeM3, isActive }) => ({
      id,
      plateNumber,
      type,
      capacityKg,
      volumeM3,
      isActive,
    })),
    shipments,
    quotes: [
      ...dayQuotes,
      ...quotes.filter((quote) => !dayQuotes.some((day) => day.id === quote.id)),
    ].map(visibleQuote),
  };
}

export async function sendOffer(
  userId: string,
  shipmentId: string,
  input: z.infer<typeof offerSchema>,
) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await prisma.$transaction(
        async (tx) => {
          const profile = await tx.carrierProfile.findUnique({ where: { userId } });
          if (!profile?.isVerified)
            throw new CarrierError(
              403,
              'CARRIER_NOT_VERIFIED',
              'Votre profil doit être vérifié avant de proposer un prix.',
            );
          const shipment = await tx.shipment.findUnique({ where: { id: shipmentId } });
          if (
            !shipment ||
            (shipment.recipientCarrierId && shipment.recipientCarrierId !== profile.id)
          )
            throw new CarrierError(404, 'NOT_FOUND', 'Demande introuvable.');
          const conditions = availableShipments(profile.id);
          if (
            !['PENDING', 'QUOTED'].includes(shipment.status) ||
            shipment.acceptedQuoteId ||
            shipment.pickupDate < conditions.pickupDate.gte
          ) {
            throw new CarrierError(
              409,
              'SHIPMENT_CLOSED',
              'Cette demande n’accepte plus d’offres.',
            );
          }
          const vehicle = await tx.vehicle.findFirst({
            where: { id: input.vehicleId, carrierProfileId: profile.id, isActive: true },
          });
          if (!vehicle)
            throw new CarrierError(
              400,
              'INVALID_VEHICLE',
              'Choisissez un de vos véhicules actifs.',
            );
          if (vehicle.capacityKg < shipment.weightKg || vehicle.volumeM3 < shipment.volumeM3) {
            throw new CarrierError(
              400,
              'VEHICLE_TOO_SMALL',
              'Ce véhicule ne peut pas transporter le poids ou le volume demandé.',
            );
          }
          const changed = await tx.shipment.updateMany({
            where: { id: shipmentId, ...conditions },
            data: { status: 'QUOTED' },
          });
          if (!changed.count)
            throw new CarrierError(
              409,
              'SHIPMENT_CLOSED',
              'Cette demande n’accepte plus d’offres.',
            );
          const existing = await tx.quote.findUnique({
            where: { shipmentId_carrierId: { shipmentId, carrierId: profile.id } },
          });
          if (existing && existing.status !== 'INVALIDATED')
            throw new CarrierError(
              409,
              'OFFER_EXISTS',
              'Vous avez déjà proposé un prix pour cette demande.',
            );
          const quoteData = {
            vehicleId: vehicle.id,
            price: input.price,
            currency: 'DJF',
            message: input.message || null,
          };
          const quote = existing
            ? await tx.quote.update({
                where: { id: existing.id },
                data: { ...quoteData, id: randomUUID(), status: 'PENDING', createdAt: new Date() },
                select: quoteSelect,
              })
            : await tx.quote.create({
                data: {
                  shipmentId,
                  carrierId: profile.id,
                  vehicleId: vehicle.id,
                  price: input.price,
                  currency: 'DJF',
                  message: input.message || null,
                },
                select: quoteSelect,
              });
          await tx.notification.create({
            data: {
              userId: shipment.clientId,
              eventKey: 'quote:' + quote.id,
              title: 'Nouvelle offre reçue',
              message:
                profile.companyName +
                ' propose ' +
                input.price +
                ' DJF pour ' +
                shipment.pickupAddress +
                ' → ' +
                shipment.dropoffAddress +
                '. Consultez Mes demandes pour choisir une offre.',
            },
          });
          return visibleQuote(quote);
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          maxWait: 10000,
          timeout: 15000,
        },
      );
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002')
          throw new CarrierError(
            409,
            'OFFER_EXISTS',
            'Vous avez déjà proposé un prix pour cette demande.',
          );
        if (error.code === 'P2034') {
          if (attempt < 2) continue;
          throw new CarrierError(
            409,
            'CONCURRENT_CHANGE',
            'La demande vient de changer. Actualisez la liste et réessayez.',
          );
        }
      }
      throw error;
    }
  }
  throw new CarrierError(409, 'CONCURRENT_CHANGE', 'Actualisez la liste et réessayez.');
}

export async function clientOffers(clientId: string, shipmentId: string) {
  const shipment = await prisma.shipment.findFirst({
    where: { id: shipmentId, clientId },
    select: { id: true, status: true, acceptedQuoteId: true },
  });
  if (!shipment) throw new CarrierError(404, 'NOT_FOUND', 'Demande introuvable.');
  const quotes = await prisma.quote.findMany({
    where: { shipmentId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 50,
    select: {
      id: true,
      price: true,
      currency: true,
      message: true,
      status: true,
      carrier: { select: { companyName: true, isVerified: true } },
      vehicle: { select: { type: true, capacityKg: true, volumeM3: true } },
    },
  });
  return { shipment, quotes };
}
