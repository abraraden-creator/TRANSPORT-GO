import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { app } from '../../src/app';
import { prisma } from '../../src/lib/prisma';
import { createToken } from '../../src/services/auth.service';

const userIds: string[] = [];
const shipmentIds: string[] = [];
let client: string, otherClient: string, carrier: string, unverified: string;
let vehicle: string, foreignVehicle: string, smallVehicle: string, inactiveVehicle: string;
let profileId: string;
let quoteId: string;
const offer = () => ({ vehicleId: vehicle, price: 15000, message: 'Disponible pour ce trajet.' });
const api = (token: string) => ({ Authorization: `Bearer ${token}` });

describe('Offres transporteur', () => {
  beforeAll(async () => {
    for (let i = 0; i < 4; i += 1) {
      const user = await prisma.user.create({
        data: {
          email: `carrier-test-${randomUUID()}@transportgo.test`,
          firstName: 'Test',
          lastName: 'Offres',
          phone: '+25377000000',
          passwordHash: 'unused-fixture',
          role: i < 2 ? 'CLIENT' : 'CARRIER',
          ...(i >= 2
            ? {
                carrierProfile: {
                  create: {
                    companyName: `Transport ${i}`,
                    licenseNumber: `TEST-${randomUUID()}`,
                    isVerified: i === 2,
                  },
                },
              }
            : {}),
        },
        include: { carrierProfile: true },
      });
      userIds.push(user.id);
      if (i >= 2) {
        const created = await prisma.vehicle.create({
          data: {
            carrierProfileId: user.carrierProfile!.id,
            type: 'VAN',
            plateNumber: `TEST-${randomUUID().slice(0, 8)}`,
            capacityKg: 1000,
            volumeM3: 10,
          },
        });
        if (i === 2) {
          vehicle = created.id;
          profileId = user.carrierProfile!.id;
        } else foreignVehicle = created.id;
      }
    }
    [client, otherClient, carrier, unverified] = userIds.map(createToken);
    for (let i = 0; i < 4; i += 1) {
      const created = await prisma.shipment.create({
        data: {
          clientId: userIds[0],
          pickupAddress: 'Balbala',
          dropoffAddress: 'Port de Djibouti',
          pickupDate: new Date(i === 3 ? '2020-01-01' : '2099-06-20'),
          weightKg: 100,
          volumeM3: 2,
          description: `Test offre ${i}`,
          status: i === 2 ? 'ACCEPTED' : 'PENDING',
        },
      });
      shipmentIds.push(created.id);
    }
    smallVehicle = (
      await prisma.vehicle.create({
        data: {
          carrierProfileId: profileId,
          type: 'VAN',
          plateNumber: `TEST-${randomUUID().slice(0, 8)}`,
          capacityKg: 50,
          volumeM3: 1,
        },
      })
    ).id;
    inactiveVehicle = (
      await prisma.vehicle.create({
        data: {
          carrierProfileId: profileId,
          type: 'VAN',
          plateNumber: `TEST-${randomUUID().slice(0, 8)}`,
          capacityKg: 1000,
          volumeM3: 10,
          isActive: false,
        },
      })
    ).id;
  }, 60000);

  afterAll(async () => {
    await prisma.quote.deleteMany({ where: { shipmentId: { in: shipmentIds } } });
    await prisma.shipment.deleteMany({ where: { id: { in: shipmentIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  }, 60000);

  it('réserve l’espace transporteur aux transporteurs connectés', async () => {
    expect((await request(app).get('/api/carrier/dashboard')).status).toBe(401);
    expect((await request(app).get('/api/carrier/dashboard').set(api(client))).status).toBe(403);
    expect(
      (
        await request(app)
          .post(`/api/carrier/shipments/${shipmentIds[0]}/quotes`)
          .set(api(client))
          .send(offer())
      ).status,
    ).toBe(403);
  });

  it('affiche uniquement ses véhicules actifs et les demandes ouvertes non passées', async () => {
    const response = await request(app).get('/api/carrier/dashboard').set(api(carrier));
    expect(response.status).toBe(200);
    const vehicleIds = response.body.vehicles.map((item: { id: string }) => item.id);
    expect(vehicleIds).toContain(vehicle);
    expect(vehicleIds).not.toContain(foreignVehicle);
    expect(vehicleIds).toContain(inactiveVehicle);
    expect(
      response.body.vehicles.find((item: { id: string }) => item.id === inactiveVehicle).isActive,
    ).toBe(false);
    const ids = response.body.shipments.map((item: { id: string }) => item.id);
    expect(ids).toContain(shipmentIds[0]);
    expect(ids).not.toContain(shipmentIds[2]);
    expect(ids).not.toContain(shipmentIds[3]);
    expect(response.body.shipments[0].clientId).toBeUndefined();
  });

  it('enregistre une offre en DJF et met à jour le statut de la demande', async () => {
    const response = await request(app)
      .post(`/api/carrier/shipments/${shipmentIds[0]}/quotes`)
      .set(api(carrier))
      .send(offer());
    expect(response.status).toBe(201);
    quoteId = response.body.quote.id;
    expect(response.body.quote).toMatchObject({
      price: '15000',
      currency: 'DJF',
      status: 'PENDING',
      vehicleId: vehicle,
    });
    expect(
      (await prisma.shipment.findUniqueOrThrow({ where: { id: shipmentIds[0] } })).status,
    ).toBe('QUOTED');
    expect((await prisma.quote.findUniqueOrThrow({ where: { id: quoteId } })).carrierId).toBe(
      profileId,
    );
  });

  it('refuse un doublon sans créer de seconde offre', async () => {
    expect(
      (
        await request(app)
          .post(`/api/carrier/shipments/${shipmentIds[0]}/quotes`)
          .set(api(carrier))
          .send(offer())
      ).status,
    ).toBe(409);
    expect(
      await prisma.quote.count({ where: { shipmentId: shipmentIds[0], carrierId: profileId } }),
    ).toBe(1);
  });

  it('protège contre deux envois simultanés pour la même demande', async () => {
    const responses = await Promise.all(
      [1, 2].map(() =>
        request(app)
          .post(`/api/carrier/shipments/${shipmentIds[1]}/quotes`)
          .set(api(carrier))
          .send(offer()),
      ),
    );
    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
    expect(
      await prisma.quote.count({ where: { shipmentId: shipmentIds[1], carrierId: profileId } }),
    ).toBe(1);
  });

  it('refuse les véhicules étrangers, inactifs ou trop petits', async () => {
    for (const vehicleId of [foreignVehicle, inactiveVehicle, smallVehicle]) {
      const response = await request(app)
        .post(`/api/carrier/shipments/${shipmentIds[0]}/quotes`)
        .set(api(carrier))
        .send({ ...offer(), vehicleId });
      expect(response.status).toBe(400);
    }
  });

  it('refuse un profil non vérifié et les demandes fermées ou passées', async () => {
    expect(
      (
        await request(app)
          .post(`/api/carrier/shipments/${shipmentIds[0]}/quotes`)
          .set(api(unverified))
          .send({ ...offer(), vehicleId: foreignVehicle })
      ).status,
    ).toBe(403);
    for (const id of [shipmentIds[2], shipmentIds[3]]) {
      expect(
        (
          await request(app)
            .post(`/api/carrier/shipments/${id}/quotes`)
            .set(api(carrier))
            .send(offer())
        ).status,
      ).toBe(409);
    }
    expect(
      (
        await request(app)
          .post(`/api/carrier/shipments/${randomUUID()}/quotes`)
          .set(api(carrier))
          .send(offer())
      ).status,
    ).toBe(404);
  });

  it.each([
    { price: 0 },
    { price: -5 },
    { price: 12.5 },
    { price: '15000' },
    { currency: 'USD' },
    { carrierId: randomUUID() },
  ])('valide les prix et refuse les champs contrôlés par le serveur %j', async (invalid) => {
    expect(
      (
        await request(app)
          .post(`/api/carrier/shipments/${shipmentIds[0]}/quotes`)
          .set(api(carrier))
          .send({ ...offer(), ...invalid })
      ).status,
    ).toBe(400);
  });

  it('montre les offres au propriétaire client et masque celles des concurrents', async () => {
    const response = await request(app)
      .get(`/api/shipments/${shipmentIds[0]}/quotes`)
      .set(api(client));
    expect(response.status).toBe(200);
    expect(response.body.quotes[0]).toMatchObject({
      id: quoteId,
      price: '15000',
      carrier: { companyName: 'Transport 2' },
    });
    expect(
      (await request(app).get(`/api/shipments/${shipmentIds[0]}/quotes`).set(api(otherClient)))
        .status,
    ).toBe(404);
    const competitor = await request(app).get('/api/carrier/dashboard').set(api(unverified));
    expect(competitor.body.quotes).toEqual([]);
    expect(
      competitor.body.shipments.find((item: { id: string }) => item.id === shipmentIds[0]).quotes,
    ).toEqual([]);
  });
});
