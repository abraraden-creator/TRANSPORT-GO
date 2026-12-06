const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const root = 'C:/Users/abrar/OneDrive/Desktop/transport-Go';
require(root + '/node_modules/dotenv').config({
  path: root + '/backend/.env.test',
  override: true,
});
const url = new URL(process.env.DATABASE_URL);
assert.equal(url.pathname, '/transportgo_test');
url.hostname = '127.0.0.1';
process.env.DATABASE_URL = url.toString();
process.env.NODE_ENV = 'test';
const { prisma } = require(root + '/backend/dist/lib/prisma');
const { app } = require(root + '/backend/dist/app');
const { createToken } = require(root + '/backend/dist/services/auth.service');
const request = require(root + '/node_modules/supertest');
const users = [],
  shipments = [],
  vehicles = [];
let checks = 0;
function check(response, status) {
  assert.equal(response.status, status, JSON.stringify(response.body));
  checks++;
  return response.body;
}
(async () => {
  try {
    for (const role of ['CLIENT', 'CARRIER', 'CARRIER'])
      users.push(
        await prisma.user.create({
          data: {
            email: randomUUID() + '@monthly.test',
            passwordHash: 'test-only',
            firstName: 'Test',
            lastName: role,
            phone: '77000000',
            role,
            ...(role === 'CARRIER'
              ? {
                  carrierProfile: {
                    create: { companyName: 'Test transport', licenseNumber: randomUUID() },
                  },
                }
              : {}),
          },
          include: { carrierProfile: true },
        }),
      );
    for (const user of users.slice(1))
      vehicles.push(
        await prisma.vehicle.create({
          data: {
            carrierProfileId: user.carrierProfile.id,
            type: 'VAN',
            plateNumber: randomUUID().slice(0, 20),
            capacityKg: 500,
            volumeM3: 5,
          },
        }),
      );
    async function createShipment(status = 'DELIVERED', carrier = 1) {
      const shipment = await prisma.shipment.create({
        data: {
          clientId: users[0].id,
          status,
          pickupAddress: 'Départ test',
          dropoffAddress: 'Arrivée test',
          pickupDate: new Date(Date.UTC(2026, 9, 1 + shipments.length, 9)),
          weightKg: 10,
          volumeM3: 1,
          description: 'Colis test',
        },
      });
      shipments.push(shipment.id);
      const quote = await prisma.quote.create({
        data: {
          shipmentId: shipment.id,
          carrierId: users[carrier].carrierProfile.id,
          vehicleId: vehicles[carrier - 1].id,
          price: '15000',
          status: 'ACCEPTED',
        },
      });
      await prisma.shipment.update({
        where: { id: shipment.id },
        data: { acceptedQuoteId: quote.id },
      });
      return shipment.id;
    }
    const auth = (method, path, who = 1) =>
      request(app)
        [method]('/api/carrier' + path)
        .auth(createToken(users[who].id), { type: 'bearer' });
    const assign = (id, body, who = 1) =>
      auth('put', `/shipments/${id}/billing`, who).send({
        companyName: 'Entreprise Test',
        month: '2026-10',
        dueDate: '2026-10-31',
        ...body,
      });
    check(await request(app).get('/api/carrier/monthly-billing?month=2026-10'), 401);
    check(await auth('get', '/monthly-billing?month=2026-10', 0), 403);
    const first = await createShipment();
    check(await assign(first, {}, 2), 404);
    check(await assign(first, { dueDate: '2026-02-30' }), 400);
    check(await assign(first, { companyName: '   ' }), 400);
    check(await assign(first, { month: '2026-13' }), 400);
    check(await assign(first, {}), 200);
    const second = await createShipment();
    check(await assign(second, { companyName: ' entreprise   TEST ' }), 200);
    const inTransit = await createShipment('IN_TRANSIT');
    check(await assign(inTransit, {}), 200);
    const cancelled = await createShipment('CANCELLED');
    check(await assign(cancelled, {}), 409);
    const otherCarrier = await createShipment('DELIVERED', 2);
    check(await assign(otherCarrier, {}, 2), 200);
    const otherMonth = await createShipment();
    check(await assign(otherMonth, { month: '2026-09' }), 200);
    const ordinaryShipment = await createShipment(); // Unconfigured historical delivery must not become unpaid automatically.
    let body = check(await auth('get', '/monthly-billing?month=2026-10'), 200);
    assert.equal(body.groups.length, 1);
    assert.equal(body.groups[0].entries.length, 2);
    assert.equal(body.groups[0].total, '30000');
    assert.equal(body.groups[0].unpaid, '30000');
    assert(!JSON.stringify(body).includes('passwordHash'));
    check(await auth('get', '/monthly-billing?month=2026-10&extra=x'), 400);
    const payment = {
      companyKey: 'entreprise test',
      month: '2026-10',
      shipmentIds: [first, second],
      receivedOn: '2026-10-01',
    };
    check(await auth('post', '/monthly-payments', 2).send(payment), 409);
    check(await auth('post', '/monthly-payments').send({ ...payment, shipmentIds: [first] }), 409);
    check(
      await auth('post', '/monthly-payments').send({ ...payment, receivedOn: '2099-01-01' }),
      400,
    );
    check(
      await auth('post', '/monthly-payments').send({ ...payment, shipmentIds: [first, first] }),
      400,
    );
    const received = check(await auth('post', '/monthly-payments').send(payment), 200);
    assert.equal(received.amount, '30000');
    assert.equal(received.count, 2);
    check(await auth('post', '/monthly-payments').send(payment), 409);
    check(await assign(first, { companyName: 'Autre' }), 409);
    check(await auth('delete', `/shipments/${first}/billing`), 409);
    body = check(await auth('get', '/monthly-billing?month=2026-10'), 200);
    assert.equal(body.groups[0].unpaid, '0');
    assert(body.groups[0].entries.every((e) => e.paidAt));
    assert.equal((await prisma.shipment.findUnique({ where: { id: first } })).status, 'DELIVERED');
    check(await auth('delete', `/shipments/${inTransit}/billing`, 2), 404);
    check(await auth('delete', `/shipments/${inTransit}/billing`), 200);
    assert.equal(await prisma.shipmentBilling.count({ where: { shipmentId: inTransit } }), 0);
    const carnet = check(await auth('get', '/delivery-book?sort=asc'), 200);
    assert(!carnet.shipments.some((item) => item.id === ordinaryShipment));
    assert.deepEqual(carnet.summary, [
      {
        currency: 'DJF',
        agreed: '45000',
        delivered: '45000',
        paid: '30000',
        unpaid: '15000',
        unrecorded: '0',
      },
    ]);
    assert(
      carnet.shipments.every(
        (item, index, list) =>
          !index || new Date(list[index - 1].pickupDate) <= new Date(item.pickupDate),
      ),
    );
    // More than one carnet page: statement must include the entire month's deliveries.
    for (let i = 0; i < 21; i++) {
      const id = await createShipment();
      check(await assign(id, {}), 200);
    }
    body = check(await auth('get', '/monthly-billing?month=2026-10'), 200);
    assert.equal(body.groups[0].entries.length, 23);
    assert.equal(body.groups[0].total, '345000');
    assert.equal(body.groups[0].unpaid, '315000');
    const allPages = check(await auth('get', '/delivery-book?sort=desc&page=2'), 200);
    assert(allPages.shipments.length < 20);
    assert.equal(allPages.summary[0].agreed, '360000');
    assert.equal(allPages.summary[0].delivered, '360000');
    assert.equal(allPages.summary[0].paid, '30000');
    assert.equal(allPages.summary[0].unpaid, '330000');
    assert.equal(allPages.summary[0].unrecorded, '0');
    console.log(JSON.stringify({ passed: true, checks, database: 'transportgo_test' }));
  } finally {
    if (shipments.length) {
      await prisma.shipmentBilling.deleteMany({ where: { shipmentId: { in: shipments } } });
      await prisma.shipment.updateMany({
        where: { id: { in: shipments } },
        data: { acceptedQuoteId: null },
      });
      await prisma.quote.deleteMany({ where: { shipmentId: { in: shipments } } });
      await prisma.shipment.deleteMany({ where: { id: { in: shipments } } });
    }
    if (vehicles.length)
      await prisma.vehicle.deleteMany({ where: { id: { in: vehicles.map((v) => v.id) } } });
    if (users.length)
      await prisma.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } });
    await prisma.$disconnect();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
