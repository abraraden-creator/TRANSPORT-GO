import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { app } from '../../src/app';
import { prisma } from '../../src/lib/prisma';
import { createToken } from '../../src/services/auth.service';

const userIds: string[] = [];
const shipmentIds: string[] = [];
const profileIds: string[] = [];
const vehicleIds: string[] = [];
let client: string, otherClient: string, carrier: string, secondCarrier: string;
const authorization = (token: string) => ({ Authorization: `Bearer ${token}` });
const accept = (token: string, shipment: string, quote: string) =>
  request(app)
    .post(`/api/shipments/${shipment}/quotes/${quote}/accept`)
    .set(authorization(token))
    .send({});

async function fixture(
  options: {
    count?: number;
    past?: boolean;
    closed?: boolean;
    rejected?: boolean;
    foreignVehicle?: boolean;
  } = {},
) {
  const shipment = await prisma.shipment.create({
    data: {
      clientId: userIds[0],
      pickupAddress: 'Balbala',
      dropoffAddress: 'Port',
      pickupDate: new Date(options.past ? '2020-01-01' : '2099-06-20'),
      weightKg: 50,
      volumeM3: 0.3,
      description: 'Acceptation de test',
      status: options.closed ? 'CANCELLED' : 'QUOTED',
    },
  });
  shipmentIds.push(shipment.id);
  const quotes = [];
  for (let i = 0; i < (options.count ?? 2); i += 1) {
    quotes.push(
      await prisma.quote.create({
        data: {
          shipmentId: shipment.id,
          carrierId: profileIds[i],
          vehicleId: options.foreignVehicle && i === 0 ? vehicleIds[1] : vehicleIds[i],
          price: 15000 + i * 1000,
          currency: 'DJF',
          status: options.rejected ? 'REJECTED' : 'PENDING',
        },
      }),
    );
  }
  return { shipment, quotes };
}

describe('Acceptation d’une offre', () => {
  beforeAll(async () => {
    for (let i = 0; i < 4; i += 1) {
      const user = await prisma.user.create({
        data: {
          email: `accept-${randomUUID()}@transportgo.test`,
          firstName: 'Test',
          lastName: 'Acceptation',
          phone: '+25377000000',
          passwordHash: 'unused-fixture',
          role: i < 2 ? 'CLIENT' : 'CARRIER',
          ...(i >= 2
            ? {
                carrierProfile: {
                  create: {
                    companyName: `Transport accept ${i}`,
                    licenseNumber: `TEST-${randomUUID()}`,
                    isVerified: true,
                  },
                },
              }
            : {}),
        },
        include: { carrierProfile: true },
      });
      userIds.push(user.id);
      if (user.carrierProfile) {
        profileIds.push(user.carrierProfile.id);
        vehicleIds.push(
          (
            await prisma.vehicle.create({
              data: {
                carrierProfileId: user.carrierProfile.id,
                type: 'VAN',
                plateNumber: `TEST-${randomUUID().slice(0, 8)}`,
                capacityKg: 1000,
                volumeM3: 10,
              },
            })
          ).id,
        );
      }
    }
    [client, otherClient, carrier, secondCarrier] = userIds.map(createToken);
  }, 60000);
  afterAll(async () => {
    await prisma.shipment.updateMany({
      where: { id: { in: shipmentIds } },
      data: { acceptedQuoteId: null },
    });
    await prisma.quote.deleteMany({ where: { shipmentId: { in: shipmentIds } } });
    await prisma.shipment.deleteMany({ where: { id: { in: shipmentIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  }, 60000);

  it('gère uniquement ses véhicules et protège les engagements existants', async () => {
    const body = {
      type: 'VAN',
      plateNumber: `veh-${randomUUID().slice(0, 8)}`,
      capacityKg: 900,
      volumeM3: 7,
    };
    const create = (token: string, data: object) =>
      request(app).post('/api/carrier/vehicles').set(authorization(token)).send(data);
    const patch = (token: string, id: string, data: object) =>
      request(app).patch(`/api/carrier/vehicles/${id}`).set(authorization(token)).send(data);
    expect((await create(client, body)).status).toBe(403);
    expect((await create(carrier, { ...body, capacityKg: -1 })).status).toBe(400);
    expect((await create(carrier, { ...body, carrierProfileId: profileIds[1] })).status).toBe(400);
    const result = await create(carrier, body);
    expect(result.status).toBe(201);
    const id = result.body.vehicle.id;
    vehicleIds.push(id);
    expect(result.body.vehicle).toMatchObject({
      plateNumber: body.plateNumber.toUpperCase(),
      isActive: true,
    });
    expect((await create(secondCarrier, body)).status).toBe(409);
    expect((await patch(secondCarrier, id, { isActive: false })).status).toBe(404);
    expect((await patch(carrier, id, { ...body, volumeM3: 9 })).body.vehicle.volumeM3).toBe(9);
    expect((await patch(carrier, id, { isActive: false })).body.vehicle.isActive).toBe(false);
    const dashboard = await request(app).get('/api/carrier/dashboard').set(authorization(carrier));
    expect(dashboard.body.vehicles.find((item: { id: string }) => item.id === id).isActive).toBe(
      false,
    );
    expect((await patch(carrier, id, { isActive: true })).body.vehicle.isActive).toBe(true);
    const { shipment, quotes } = await fixture();
    expect((await patch(carrier, vehicleIds[0], { isActive: false })).status).toBe(409);
    await accept(client, shipment.id, quotes[0].id);
    expect((await patch(carrier, vehicleIds[0], { ...body, plateNumber: 'CHANGED' })).status).toBe(
      409,
    );
    await prisma.shipment.update({ where: { id: shipment.id }, data: { status: 'DELIVERED' } });
    expect((await patch(carrier, vehicleIds[0], { isActive: false })).status).toBe(200);
    await patch(carrier, vehicleIds[0], { isActive: true });
  });
  it('réserve un avis unique au client après livraison et cible le transporteur choisi', async () => {
    const { shipment, quotes } = await fixture();
    const review = (token: string, body: object = { rating: 5, comment: 'Très bon transport' }) =>
      request(app)
        .post(`/api/shipments/${shipment.id}/review`)
        .set(authorization(token))
        .send(body);
    expect((await review(client)).status).toBe(409);
    await accept(client, shipment.id, quotes[0].id);
    await prisma.shipment.update({ where: { id: shipment.id }, data: { status: 'DELIVERED' } });
    expect((await review(otherClient)).status).toBe(404);
    expect((await review(carrier)).status).toBe(403);
    expect((await review(client, { rating: 6 })).status).toBe(400);
    expect((await review(client, { rating: 2.5 })).status).toBe(400);
    expect((await review(client, { rating: 5, targetId: userIds[3] })).status).toBe(400);
    const results = await Promise.all([review(client), review(client)]);
    expect(results.map((result) => result.status).sort()).toEqual([201, 409]);
    const stored = await prisma.review.findMany({ where: { shipmentId: shipment.id } });
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ targetId: userIds[2], authorId: userIds[0], rating: 5 });
    const response = await request(app)
      .get(`/api/shipments/${shipment.id}/review`)
      .set(authorization(client));
    expect(response.status).toBe(200);
    expect(response.body.review.comment).toBe('Très bon transport');
  });
  it('protège le suivi et impose démarrage puis livraison, sans retour en arrière', async () => {
    const { shipment, quotes } = await fixture();
    const progress = (token: string, action: string) =>
      request(app)
        .post(`/api/carrier/shipments/${shipment.id}/progress`)
        .set(authorization(token))
        .send({ action });
    expect((await progress(carrier, 'start')).status).toBe(404);
    await accept(client, shipment.id, quotes[0].id);
    expect((await progress(client, 'start')).status).toBe(403);
    expect((await progress(secondCarrier, 'start')).status).toBe(404);
    expect((await progress(carrier, 'deliver')).status).toBe(409);
    expect((await progress(carrier, 'invalid')).status).toBe(400);
    const started = await Promise.all([progress(carrier, 'start'), progress(carrier, 'start')]);
    expect(started.map((result) => result.status)).toEqual([200, 200]);
    expect(started[0].body.shipment.status).toBe('IN_TRANSIT');
    expect((await progress(carrier, 'deliver')).body.shipment.status).toBe('DELIVERED');
    expect((await progress(carrier, 'deliver')).status).toBe(200);
    expect((await progress(carrier, 'start')).body.shipment.status).toBe('DELIVERED');
    await prisma.shipment.update({ where: { id: shipment.id }, data: { status: 'CANCELLED' } });
    expect((await progress(carrier, 'start')).status).toBe(409);
    expect((await progress(carrier, 'deliver')).status).toBe(409);
  });
  it('exige le rôle client et la propriété de la demande', async () => {
    const { shipment, quotes } = await fixture();
    expect(
      (
        await request(app)
          .post(`/api/shipments/${shipment.id}/quotes/${quotes[0].id}/accept`)
          .send({})
      ).status,
    ).toBe(401);
    expect((await accept(carrier, shipment.id, quotes[0].id)).status).toBe(403);
    expect((await accept(otherClient, shipment.id, quotes[0].id)).status).toBe(404);
    expect(
      (await prisma.shipment.findUniqueOrThrow({ where: { id: shipment.id } })).acceptedQuoteId,
    ).toBeNull();
  });

  it('refuse une offre d’une autre demande ou un identifiant invalide', async () => {
    const first = await fixture(),
      second = await fixture();
    expect((await accept(client, first.shipment.id, second.quotes[0].id)).status).toBe(404);
    expect((await accept(client, first.shipment.id, randomUUID())).status).toBe(404);
    expect((await accept(client, first.shipment.id, 'invalid')).status).toBe(400);
  });

  it('attribue le transport, accepte une seule offre et refuse les autres', async () => {
    const { shipment, quotes } = await fixture();
    const response = await accept(client, shipment.id, quotes[0].id);
    expect(response.status).toBe(200);
    expect(response.body.shipment).toMatchObject({
      id: shipment.id,
      status: 'ACCEPTED',
      acceptedQuoteId: quotes[0].id,
    });
    expect((await prisma.quote.findUniqueOrThrow({ where: { id: quotes[0].id } })).status).toBe(
      'ACCEPTED',
    );
    expect((await prisma.quote.findUniqueOrThrow({ where: { id: quotes[1].id } })).status).toBe(
      'REJECTED',
    );
    const read = await request(app)
      .get(`/api/shipments/${shipment.id}/quotes`)
      .set(authorization(client));
    expect(read.body.shipment.status).toBe('ACCEPTED');
    const dashboard = await request(app).get('/api/carrier/dashboard').set(authorization(carrier));
    expect(dashboard.body.shipments.map((item: { id: string }) => item.id)).not.toContain(
      shipment.id,
    );
    expect(
      dashboard.body.quotes.find((item: { id: string }) => item.id === quotes[0].id).status,
    ).toBe('ACCEPTED');
  });

  it('permet de répéter le même choix sans réinitialiser le suivi du transport', async () => {
    const { shipment, quotes } = await fixture();
    expect((await accept(client, shipment.id, quotes[0].id)).status).toBe(200);
    expect((await accept(client, shipment.id, quotes[0].id)).status).toBe(200);
    await prisma.shipment.update({ where: { id: shipment.id }, data: { status: 'IN_TRANSIT' } });
    expect((await accept(client, shipment.id, quotes[0].id)).body.shipment.status).toBe(
      'IN_TRANSIT',
    );
    expect((await accept(client, shipment.id, quotes[1].id)).status).toBe(409);
    await prisma.shipment.update({ where: { id: shipment.id }, data: { status: 'CANCELLED' } });
    expect((await accept(client, shipment.id, quotes[0].id)).status).toBe(409);
  });

  it('n’accepte qu’un seul transporteur lors de deux choix simultanés', async () => {
    const { shipment, quotes } = await fixture();
    const responses = await Promise.all(
      quotes.map((quote) => accept(client, shipment.id, quote.id)),
    );
    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    expect(
      await prisma.quote.count({ where: { shipmentId: shipment.id, status: 'ACCEPTED' } }),
    ).toBe(1);
    expect(
      await prisma.quote.count({ where: { shipmentId: shipment.id, status: 'PENDING' } }),
    ).toBe(0);
  });

  it('traite un double clic sur la même offre comme un seul choix', async () => {
    const { shipment, quotes } = await fixture();
    const responses = await Promise.all(
      [1, 2].map(() => accept(client, shipment.id, quotes[0].id)),
    );
    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    expect(
      await prisma.quote.count({ where: { shipmentId: shipment.id, status: 'ACCEPTED' } }),
    ).toBe(1);
  });

  it('reste cohérent si une nouvelle offre arrive pendant l’acceptation', async () => {
    const { shipment, quotes } = await fixture({ count: 1 });
    const [chosen, competing] = await Promise.all([
      accept(client, shipment.id, quotes[0].id),
      request(app)
        .post(`/api/carrier/shipments/${shipment.id}/quotes`)
        .set(authorization(secondCarrier))
        .send({ vehicleId: vehicleIds[1], price: 16000 }),
    ]);
    expect(chosen.status).toBe(200);
    expect([201, 409]).toContain(competing.status);
    expect(
      await prisma.quote.count({ where: { shipmentId: shipment.id, status: 'ACCEPTED' } }),
    ).toBe(1);
    expect(
      await prisma.quote.count({ where: { shipmentId: shipment.id, status: 'PENDING' } }),
    ).toBe(0);
  });

  it.each([{ past: true }, { closed: true }, { rejected: true }])(
    'refuse une demande ou une offre indisponible %j',
    async (options) => {
      const { shipment, quotes } = await fixture(options);
      expect((await accept(client, shipment.id, quotes[0].id)).status).toBe(409);
      expect(
        (await prisma.shipment.findUniqueOrThrow({ where: { id: shipment.id } })).acceptedQuoteId,
      ).toBeNull();
    },
  );

  it.each([{ isActive: false }, { capacityKg: 1 }, { volumeM3: 0.01 }])(
    'revérifie le véhicule %j',
    async (change) => {
      const { shipment, quotes } = await fixture();
      await prisma.vehicle.update({ where: { id: vehicleIds[0] }, data: change });
      try {
        expect((await accept(client, shipment.id, quotes[0].id)).status).toBe(409);
        expect(
          (await prisma.shipment.findUniqueOrThrow({ where: { id: shipment.id } })).acceptedQuoteId,
        ).toBeNull();
      } finally {
        await prisma.vehicle.update({
          where: { id: vehicleIds[0] },
          data: { isActive: true, capacityKg: 1000, volumeM3: 10 },
        });
      }
    },
  );

  it('revérifie la validation du profil transporteur', async () => {
    const { shipment, quotes } = await fixture();
    await prisma.carrierProfile.update({
      where: { id: profileIds[0] },
      data: { isVerified: false },
    });
    try {
      expect((await accept(client, shipment.id, quotes[0].id)).status).toBe(409);
    } finally {
      await prisma.carrierProfile.update({
        where: { id: profileIds[0] },
        data: { isVerified: true },
      });
    }
  });

  it('refuse un véhicule qui n’appartient pas au transporteur de l’offre', async () => {
    const { shipment, quotes } = await fixture({ foreignVehicle: true });
    expect((await accept(client, shipment.id, quotes[0].id)).status).toBe(409);
  });

  it('refuse les modifications de prix ou de statut dans la confirmation', async () => {
    const { shipment, quotes } = await fixture();
    const response = await request(app)
      .post(`/api/shipments/${shipment.id}/quotes/${quotes[0].id}/accept`)
      .set(authorization(client))
      .send({ price: 1, status: 'DELIVERED' });
    expect(response.status).toBe(400);
  });
});
