import { Prisma, VehicleType } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { CarrierError } from './carrier.service';

export const vehicleInput = z
  .object({
    type: z.nativeEnum(VehicleType),
    plateNumber: z
      .string()
      .trim()
      .min(2)
      .max(30)
      .transform((value) => value.toUpperCase().replace(/\s+/g, ' ')),
    capacityKg: z.number().finite().positive().max(1000000),
    volumeM3: z.number().finite().positive().max(10000),
  })
  .strict();
export const vehicleChange = z.union([vehicleInput, z.object({ isActive: z.boolean() }).strict()]);
const select = {
  id: true,
  type: true,
  plateNumber: true,
  capacityKg: true,
  volumeM3: true,
  isActive: true,
} as const;

export async function saveVehicle(
  userId: string,
  input: z.infer<typeof vehicleChange>,
  id?: string,
) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await prisma.$transaction(
        async (tx) => {
          const profile = await tx.carrierProfile.findUnique({ where: { userId } });
          if (!profile)
            throw new CarrierError(
              403,
              'CARRIER_PROFILE_REQUIRED',
              'Votre profil transporteur est incomplet.',
            );
          if (!id) {
            if (!('plateNumber' in input))
              throw new CarrierError(
                400,
                'VALIDATION_ERROR',
                'Renseignez les informations du véhicule.',
              );
            return tx.vehicle.create({ data: { ...input, carrierProfileId: profile.id }, select });
          }
          const vehicle = await tx.vehicle.findFirst({
            where: { id, carrierProfileId: profile.id },
          });
          if (!vehicle) throw new CarrierError(404, 'NOT_FOUND', 'Véhicule introuvable.');
          const commitment = await tx.quote.findFirst({
            where: {
              vehicleId: id,
              OR: [
                { status: 'PENDING', shipment: { status: { in: ['PENDING', 'QUOTED'] } } },
                { status: 'ACCEPTED', shipment: { status: { in: ['ACCEPTED', 'IN_TRANSIT'] } } },
              ],
            },
            select: { id: true },
          });
          if (commitment)
            throw new CarrierError(
              409,
              'VEHICLE_IN_USE',
              'Ce véhicule est associé à une offre en attente ou à un transport en cours. Vous pourrez le modifier après la clôture de ces demandes.',
            );
          return tx.vehicle.update({ where: { id }, data: input, select });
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
            'PLATE_EXISTS',
            'Cette immatriculation est déjà enregistrée.',
          );
        if (error.code === 'P2034') {
          if (attempt < 2) continue;
          throw new CarrierError(
            409,
            'CONCURRENT_CHANGE',
            'Les informations viennent de changer. Actualisez puis réessayez.',
          );
        }
      }
      throw error;
    }
  }
  throw new CarrierError(409, 'CONCURRENT_CHANGE', 'Actualisez puis réessayez.');
}
