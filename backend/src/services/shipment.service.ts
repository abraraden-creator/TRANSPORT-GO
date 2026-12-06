import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';

export function todayInDjibouti(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Djibouti',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

const time = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
  .nullable()
  .optional();
const photo = z
  .string()
  .max(160000)
  .refine((value) => {
    if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) return false;
    const bytes = Buffer.from(value.split(',')[1], 'base64');
    return (
      bytes.length > 4 &&
      bytes[0] === 255 &&
      bytes[1] === 216 &&
      bytes[2] === 255 &&
      bytes[bytes.length - 2] === 255 &&
      bytes[bytes.length - 1] === 217
    );
  }, 'Photo JPG invalide.')
  .nullable()
  .optional();

export const shipmentSchema = z
  .object({
    recipientCarrierId: z.string().uuid().optional(),
    pickupTimeStart: time,
    pickupTimeEnd: time,
    cargoPhoto: photo,
    pickupAddress: z.string().trim().min(3).max(300),
    dropoffAddress: z.string().trim().min(3).max(300),
    pickupDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .refine((value) => {
        const parsed = new Date(`${value}T00:00:00Z`);
        return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
      }, 'Date invalide.')
      .refine((value) => value >= todayInDjibouti(), 'Choisissez aujourd’hui ou une date future.'),
    weightKg: z.number().finite().positive().max(1000000),
    volumeM3: z.number().finite().positive().max(10000),
    description: z.string().trim().min(3).max(2000),
  })
  .strict()
  .refine(
    (input) =>
      (!input.pickupTimeStart && !input.pickupTimeEnd) ||
      (!!input.pickupTimeStart &&
        !!input.pickupTimeEnd &&
        input.pickupTimeStart < input.pickupTimeEnd),
    'Renseignez les deux heures, avec une fin après le début.',
  );

export class ShipmentRoutingError extends Error {}
export async function createShipment(clientId: string, input: z.infer<typeof shipmentSchema>) {
  return prisma.$transaction(
    async (tx) => {
      const link = await tx.carrierClient.findUnique({
        where: { clientId },
        select: {
          carrierProfileId: true,
          companyName: true,
          carrierProfile: { select: { userId: true, isVerified: true } },
        },
      });
      if ((input.recipientCarrierId ?? null) !== (link?.carrierProfileId ?? null))
        throw new ShipmentRoutingError(
          'Votre transporteur dédié a changé. Actualisez vos demandes avant de renvoyer le formulaire.',
        );
      if (link && !link.carrierProfile.isVerified)
        throw new ShipmentRoutingError(
          'Votre transporteur dédié doit être vérifié avant de recevoir une nouvelle demande.',
        );
      const fields = { ...input };
      delete fields.recipientCarrierId;
      const shipment = await tx.shipment.create({
        data: {
          ...fields,
          clientId,
          recipientCarrierId: link?.carrierProfileId ?? null,
          requestCompanyName: link?.companyName ?? null,
          pickupDate: new Date(input.pickupDate + 'T00:00:00+03:00'),
        },
      });
      if (link)
        await tx.notification.create({
          data: {
            userId: link.carrierProfile.userId,
            eventKey: 'direct-request:' + shipment.id,
            title: 'Nouvelle demande entreprise',
            message:
              link.companyName +
              ' : ' +
              shipment.pickupAddress +
              ' → ' +
              shipment.dropoffAddress +
              '. Cette demande vous est réservée.',
          },
        });
      return shipment;
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      maxWait: 10000,
      timeout: 15000,
    },
  );
}

export function listShipments(clientId: string) {
  return prisma.shipment.findMany({
    where: { clientId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 50,
  });
}

export function findShipment(clientId: string, id: string) {
  return prisma.shipment.findFirst({ where: { id, clientId } });
}
