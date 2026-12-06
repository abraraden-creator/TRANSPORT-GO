import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { CarrierError } from './carrier.service';
import { todayInDjibouti } from './shipment.service';

export async function acceptOffer(clientId: string, shipmentId: string, quoteId: string) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await prisma.$transaction(
        async (tx) => {
          const shipment = await tx.shipment.findFirst({ where: { id: shipmentId, clientId } });
          if (!shipment) throw new CarrierError(404, 'NOT_FOUND', 'Demande introuvable.');
          const quote = await tx.quote.findFirst({
            where: { id: quoteId, shipmentId },
            include: { carrier: true, vehicle: true },
          });
          if (!quote)
            throw new CarrierError(404, 'NOT_FOUND', 'Offre introuvable pour cette demande.');
          // Retrying the same choice must not rewind a transport's later status.
          if (
            shipment.acceptedQuoteId === quote.id &&
            quote.status === 'ACCEPTED' &&
            ['ACCEPTED', 'IN_TRANSIT', 'DELIVERED'].includes(shipment.status)
          )
            return shipment;
          const earliest = new Date(`${todayInDjibouti()}T00:00:00+03:00`);
          if (
            shipment.acceptedQuoteId ||
            !['PENDING', 'QUOTED'].includes(shipment.status) ||
            shipment.pickupDate < earliest
          ) {
            throw new CarrierError(
              409,
              'SHIPMENT_CLOSED',
              'Cette demande ne permet plus d’accepter une offre. Actualisez les offres.',
            );
          }
          if (quote.status !== 'PENDING')
            throw new CarrierError(409, 'OFFER_UNAVAILABLE', 'Cette offre n’est plus disponible.');
          if (
            !quote.carrier.isVerified ||
            !quote.vehicle.isActive ||
            quote.vehicle.carrierProfileId !== quote.carrierId ||
            quote.vehicle.capacityKg < shipment.weightKg ||
            quote.vehicle.volumeM3 < shipment.volumeM3
          ) {
            throw new CarrierError(
              409,
              'OFFER_UNAVAILABLE',
              'Le transporteur ou le véhicule ne remplit plus les conditions de cette demande.',
            );
          }
          const assigned = await tx.shipment.updateMany({
            where: {
              id: shipmentId,
              clientId,
              status: { in: ['PENDING', 'QUOTED'] },
              acceptedQuoteId: null,
              pickupDate: { gte: earliest },
            },
            data: { status: 'ACCEPTED', acceptedQuoteId: quote.id },
          });
          if (!assigned.count)
            throw new CarrierError(
              409,
              'SHIPMENT_CLOSED',
              'Une offre a déjà été choisie. Actualisez les offres.',
            );
          const accepted = await tx.quote.updateMany({
            where: { id: quote.id, shipmentId, status: 'PENDING' },
            data: { status: 'ACCEPTED' },
          });
          if (!accepted.count)
            throw new CarrierError(409, 'OFFER_UNAVAILABLE', 'Cette offre n’est plus disponible.');
          await tx.quote.updateMany({
            where: { shipmentId, id: { not: quote.id }, status: 'PENDING' },
            data: { status: 'REJECTED' },
          });
          return tx.shipment.findUniqueOrThrow({ where: { id: shipmentId } });
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          maxWait: 10000,
          timeout: 15000,
        },
      );
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
        if (attempt < 2) continue;
        throw new CarrierError(
          409,
          'CONCURRENT_CHANGE',
          'La demande vient de changer. Actualisez les offres et réessayez.',
        );
      }
      throw error;
    }
  }
  throw new CarrierError(409, 'CONCURRENT_CHANGE', 'Actualisez les offres et réessayez.');
}
