import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { app } from '../../src/app';
import { prisma } from '../../src/lib/prisma';
import { createToken } from '../../src/services/auth.service';

const ids: string[] = [];
let clientToken: string;
let otherToken: string;
let carrierToken: string;
let shipmentId: string;
const input = {
  pickupAddress: 'Balbala, Djibouti',
  dropoffAddress: 'Port de Djibouti',
  pickupDate: '2099-06-20',
  weightKg: 250,
  volumeM3: 2.5,
  description: 'Cartons de matériel',
};

describe('Demandes de transport', () => {
  beforeAll(async () => {
    for (const role of ['CLIENT', 'CLIENT', 'CARRIER'] as const) {
      const user = await prisma.user.create({
        data: {
          email: `shipment-${randomUUID()}@transportgo.test`,
          firstName: 'Test',
          lastName: 'Transport',
          phone: '+25377000000',
          role,
          passwordHash: 'unused-test-fixture',
        },
      });
      ids.push(user.id);
    }
    [clientToken, otherToken, carrierToken] = ids.map(createToken);
  });
  afterAll(async () => {
    await prisma.shipment.deleteMany({ where: { clientId: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  });

  it('exige une connexion et le rôle client', async () => {
    for (const method of ['get', 'post'] as const) {
      expect((await request(app)[method]('/api/shipments').send(input)).status).toBe(401);
      expect(
        (
          await request(app)
            [method]('/api/shipments')
            .set('Authorization', `Bearer ${carrierToken}`)
            .send(input)
        ).status,
      ).toBe(403);
    }
  });

  it('enregistre la demande pour le client connecté sans inventer de coordonnées GPS', async () => {
    const response = await request(app)
      .post('/api/shipments')
      .set('Authorization', `Bearer ${clientToken}`)
      .send(input);
    expect(response.status).toBe(201);
    shipmentId = response.body.shipment.id;
    expect(response.body.shipment).toMatchObject({
      clientId: ids[0],
      status: 'PENDING',
      pickupLat: null,
      pickupLng: null,
      dropoffLat: null,
      dropoffLng: null,
      weightKg: 250,
      volumeM3: 2.5,
      pickupDate: '2099-06-19T21:00:00.000Z',
    });
    expect(await prisma.shipment.findUnique({ where: { id: shipmentId } })).not.toBeNull();
  });

  it('retrouve la demande et isole les données des autres clients', async () => {
    const own = await request(app)
      .get('/api/shipments')
      .set('Authorization', `Bearer ${clientToken}`);
    expect(own.status).toBe(200);
    expect(own.body.shipments.map((item: { id: string }) => item.id)).toContain(shipmentId);
    const other = await request(app)
      .get('/api/shipments')
      .set('Authorization', `Bearer ${otherToken}`);
    expect(other.body.shipments).toEqual([]);
    expect(
      (
        await request(app)
          .get(`/api/shipments/${shipmentId}`)
          .set('Authorization', `Bearer ${otherToken}`)
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .get(`/api/shipments/${shipmentId}`)
          .set('Authorization', `Bearer ${clientToken}`)
      ).status,
    ).toBe(200);
  });

  it.each([
    { weightKg: 0 },
    { weightKg: -3 },
    { weightKg: '250' },
    { volumeM3: -1 },
    { pickupDate: '2020-01-01' },
    { pickupDate: '2099-02-30' },
    { pickupDate: 'pas-une-date' },
    { pickupAddress: '  ' },
    { description: '' },
    { clientId: randomUUID() },
    { status: 'DELIVERED' },
  ])('refuse les données invalides ou contrôlées par le serveur : %j', async (invalid) => {
    const response = await request(app)
      .post('/api/shipments')
      .set('Authorization', `Bearer ${clientToken}`)
      .send({ ...input, ...invalid });
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});
