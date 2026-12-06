import 'dotenv/config';
import { PrismaClient, Role, VehicleType } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { z } from 'zod';

const prisma = new PrismaClient();

async function seed(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Le jeu de démonstration est interdit en production.');
  }
  const password = z.string().min(12).parse(process.env.SEED_PASSWORD);
  const passwordHash = await bcrypt.hash(password, 12);
  const accounts: Array<{ email: string; firstName: string; role: Role }> = [
    { email: 'admin@transportgo.test', firstName: 'Admin', role: Role.ADMIN },
    { email: 'client1@transportgo.test', firstName: 'Amina', role: Role.CLIENT },
    { email: 'client2@transportgo.test', firstName: 'Omar', role: Role.CLIENT },
    { email: 'carrier1@transportgo.test', firstName: 'Hassan', role: Role.CARRIER },
    { email: 'carrier2@transportgo.test', firstName: 'Fatouma', role: Role.CARRIER },
  ];
  const users = await Promise.all(
    accounts.map((account) =>
      prisma.user.upsert({
        where: { email: account.email },
        update: {},
        create: { ...account, lastName: 'Démo', phone: '+25377000000', passwordHash },
      }),
    ),
  );

  const carriers = await Promise.all(
    users.slice(3).map((user, index) =>
      prisma.carrierProfile.upsert({
        where: { userId: user.id },
        update: {},
        create: {
          userId: user.id,
          companyName: index === 0 ? 'Fret de la Corne' : 'Route du Golfe',
          licenseNumber: `DEMO-LICENCE-${index + 1}`,
          isVerified: true,
        },
      }),
    ),
  );
  const vehicles = await Promise.all(
    carriers.map((carrier, index) =>
      prisma.vehicle.upsert({
        where: { plateNumber: `DEMO-DJ-${index + 1}` },
        update: {},
        create: {
          carrierProfileId: carrier.id,
          type: index === 0 ? VehicleType.TRUCK_MEDIUM : VehicleType.TRUCK_LARGE,
          plateNumber: `DEMO-DJ-${index + 1}`,
          capacityKg: 10000 + index * 10000,
          volumeM3: 40 + index * 20,
        },
      }),
    ),
  );
  for (let index = 0; index < 3; index += 1) {
    const id = `10000000-0000-4000-8000-00000000000${index + 1}`;
    await prisma.$transaction(async (tx) => {
      const shipment = await tx.shipment.upsert({
        where: { id },
        update: {},
        create: {
          id,
          clientId: users[1 + (index % 2)].id,
          pickupAddress: 'Port de Djibouti',
          pickupLat: 11.609,
          pickupLng: 43.139,
          dropoffAddress: index === 0 ? 'Ali Sabieh' : 'Dikhil',
          dropoffLat: index === 0 ? 11.155 : 11.105,
          dropoffLng: index === 0 ? 42.712 : 42.369,
          pickupDate: new Date(Date.now() + (index + 2) * 86400000),
          weightKg: 1200 + index * 500,
          volumeM3: 8 + index * 2,
          description: [
            'Palettes de matériel',
            'Produits alimentaires emballés',
            'Mobilier de bureau',
          ][index],
          status: index === 0 ? 'QUOTED' : 'PENDING',
        },
      });
      if (index === 0 && shipment.status === 'QUOTED') {
        for (let carrierIndex = 0; carrierIndex < carriers.length; carrierIndex += 1) {
          await tx.quote.upsert({
            where: {
              shipmentId_carrierId: { shipmentId: id, carrierId: carriers[carrierIndex].id },
            },
            update: {},
            create: {
              shipmentId: id,
              carrierId: carriers[carrierIndex].id,
              vehicleId: vehicles[carrierIndex].id,
              price: 35000 + carrierIndex * 5000,
              currency: 'DJF',
              message: 'Enlèvement et livraison inclus, véhicule adapté.',
            },
          });
        }
      }
    });
  }
  console.info('Démonstration prête : 5 comptes, 2 véhicules, 3 demandes et 2 offres.');
}

seed()
  .catch((error: unknown) => {
    console.error('Échec de l’initialisation des données :', error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
