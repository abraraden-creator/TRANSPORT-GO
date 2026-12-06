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
  vehicles = [],
  shipments = [];
let checks = 0;
const check = (res, status) => {
  assert.equal(res.status, status, JSON.stringify(res.body));
  checks++;
  return res.body;
};
(async () => {
  try {
    for (const role of ['CARRIER', 'CARRIER', 'CLIENT', 'CLIENT', 'CARRIER'])
      users.push(
        await prisma.user.create({
          data: {
            email: randomUUID() + '@company-simple.test',
            passwordHash: 'test-only',
            firstName: 'Test',
            lastName: role,
            phone: '77000000',
            role,
            ...(role === 'CARRIER'
              ? {
                  carrierProfile: {
                    create: {
                      companyName: 'Transport test',
                      licenseNumber: randomUUID(),
                      isVerified: users.length !== 4,
                    },
                  },
                }
              : {}),
          },
          include: { carrierProfile: true },
        }),
      );
    for (const user of users.slice(0, 2))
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
    const auth = (who, method, route) =>
      request(app)[method](route).auth(createToken(users[who].id), { type: 'bearer' });
    check(
      await auth(0, 'post', '/api/carrier/clients').send({ companyName: 'Société  Test' }),
      201,
    );
    check(await auth(0, 'post', '/api/carrier/clients').send({ companyName: 'société test' }), 409);
    check(await auth(0, 'post', '/api/carrier/clients').send({ companyName: ' ' }), 400);
    const company = check(await auth(0, 'get', '/api/carrier/clients'), 200).clients[0];
    assert.equal(company.email, null);
    assert.equal(company.acceptedAt, null);
    assert.equal(check(await auth(2, 'get', '/api/shipments'), 200).invitations.length, 0);
    assert.equal(
      check(await auth(2, 'get', '/api/shipments?invitation=' + company.id), 200).invitations[0].id,
      company.id,
    );
    check(await auth(2, 'get', '/api/shipments?invitation=bad'), 400);
    check(await auth(2, 'post', '/api/shipments/connections/' + company.id + '/accept'), 200);
    check(await auth(3, 'post', '/api/shipments/connections/' + company.id + '/accept'), 404);
    assert.equal(
      check(await auth(3, 'get', '/api/shipments?invitation=' + company.id), 200).invitations
        .length,
      0,
    );
    const input = {
      pickupAddress: 'Balbala test',
      dropoffAddress: 'Port test',
      pickupDate: '2099-01-01',
      weightKg: 100,
      volumeM3: 2,
      description: 'Cartons',
    };
    async function create(who, target) {
      const body = check(
        await auth(who, 'post', '/api/shipments').send({
          ...input,
          ...(target ? { recipientCarrierId: target } : {}),
        }),
        201,
      );
      shipments.push(body.shipment.id);
      return body.shipment.id;
    }
    const first = await create(2, users[0].carrierProfile.id);
    const refused = await create(2, users[0].carrierProfile.id);
    const pending = await create(2, users[0].carrierProfile.id);
    const publicId = await create(3);
    const endpoint = (id) => '/api/carrier/shipments/' + id + '/company-decision';
    const accept = { action: 'accept', vehicleId: vehicles[0].id, price: 17500 };
    check(await request(app).get('/api/carrier/company-requests'), 401);
    check(await auth(2, 'get', '/api/carrier/company-requests'), 403);
    const own = check(await auth(0, 'get', '/api/carrier/company-requests'), 200);
    assert(own.shipments.some((item) => item.id === first));
    assert(!own.shipments.some((item) => item.id === publicId));
    assert.equal(
      check(await auth(1, 'get', '/api/carrier/company-requests'), 200).shipments.length,
      0,
    );
    check(
      await auth(1, 'post', endpoint(first)).send({ ...accept, vehicleId: vehicles[1].id }),
      404,
    );
    check(await auth(2, 'post', endpoint(first)).send(accept), 403);
    check(await auth(4, 'post', endpoint(first)).send(accept), 403);
    check(await auth(0, 'post', endpoint(publicId)).send(accept), 404);
    check(await auth(0, 'post', endpoint(first)).send({ ...accept, price: 0 }), 400);
    check(
      await auth(0, 'post', endpoint(first)).send({ ...accept, vehicleId: vehicles[1].id }),
      409,
    );
    check(
      await auth(0, 'post', '/api/carrier/shipments/' + pending + '/progress').send({
        action: 'start',
      }),
      404,
    );
    check(await auth(0, 'post', endpoint(first)).send(accept), 200);
    check(await auth(0, 'post', endpoint(first)).send(accept), 200);
    check(await auth(0, 'post', endpoint(first)).send({ ...accept, price: 18000 }), 409);
    assert.equal(await prisma.quote.count({ where: { shipmentId: first } }), 1);
    const saved = await prisma.shipment.findUnique({
      where: { id: first },
      include: { acceptedQuote: true },
    });
    assert.equal(saved.status, 'ACCEPTED');
    assert.equal(saved.acceptedQuote.price.toString(), '17500');
    assert.equal(
      await prisma.notification.count({
        where: { eventKey: 'company-decision:' + first + ':ACCEPTED' },
      }),
      1,
    );
    check(
      await auth(0, 'post', '/api/carrier/shipments/' + first + '/progress').send({
        action: 'start',
      }),
      200,
    );
    assert.equal(
      check(await auth(0, 'post', endpoint(first)).send(accept), 200).shipment.status,
      'IN_TRANSIT',
    );
    check(
      await auth(0, 'post', '/api/carrier/shipments/' + first + '/progress').send({
        action: 'deliver',
      }),
      200,
    );
    check(await auth(0, 'post', endpoint(first)).send({ action: 'refuse' }), 409);
    check(await auth(0, 'post', endpoint(refused)).send({ action: 'refuse' }), 200);
    check(await auth(0, 'post', endpoint(refused)).send({ action: 'refuse' }), 200);
    check(await auth(0, 'post', endpoint(refused)).send(accept), 409);
    assert.equal(
      await prisma.notification.count({
        where: { eventKey: 'company-decision:' + refused + ':CANCELLED' },
      }),
      1,
    );
    const book = check(await auth(0, 'get', '/api/carrier/delivery-book'), 200);
    assert.equal(book.shipments.length, 1);
    assert.equal(book.shipments[0].id, first);
    assert.equal(book.summary[0].delivered, '17500');
    check(await auth(2, 'get', '/api/carrier/delivery-book'), 403);
    check(await auth(2, 'get', '/api/carrier/monthly-billing?month=2026-10'), 403);
    const clientList = check(await auth(2, 'get', '/api/shipments'), 200);
    assert(clientList.shipments.some((item) => item.id === refused && item.status === 'CANCELLED'));
    assert(!JSON.stringify(clientList).includes('paidAt'));
    check(await auth(1, 'delete', '/api/carrier/clients/' + company.id), 404);
    check(await auth(0, 'delete', '/api/carrier/clients/' + company.id), 200);
    check(await auth(2, 'post', '/api/shipments/connections/' + company.id + '/accept'), 404);
    check(
      await auth(2, 'post', '/api/shipments').send({
        ...input,
        recipientCarrierId: users[0].carrierProfile.id,
      }),
      409,
    );
    const extraIds = Array.from({ length: 55 }, () => randomUUID());
    shipments.push(...extraIds);
    await prisma.shipment.createMany({ data: extraIds.map((id, index) => ({
      id, clientId: users[2].id, recipientCarrierId: users[0].carrierProfile.id,
      ...input, pickupDate: new Date('2099-01-01'),
      status: index < 3 ? 'DELIVERED' : 'PENDING',
      createdAt: new Date(Date.UTC(2020, 0, index + 1)),
    })) });
    const waitingPage = check(await auth(0, 'get', '/api/carrier/company-requests?group=waiting&page=1'), 200);
    assert.equal(waitingPage.shipments.length, 50);
    assert.equal(waitingPage.shipments[0].id, extraIds[3]);
    assert.equal(waitingPage.hasMore, true);
    const nextPage = check(await auth(0, 'get', '/api/carrier/company-requests?group=waiting&page=2'), 200);
    assert(nextPage.shipments.length > 0);
    assert.equal(nextPage.hasMore, false);
    assert.equal(waitingPage.total, waitingPage.shipments.length + nextPage.shipments.length);
    assert(!nextPage.shipments.some(item => waitingPage.shipments.some(firstPage => firstPage.id === item.id)));
    assert([...waitingPage.shipments, ...nextPage.shipments].every(item => ['PENDING', 'QUOTED'].includes(item.status)));
    const history = check(await auth(0, 'get', '/api/carrier/company-requests?group=history'), 200);
    assert(history.shipments.every(item => ['DELIVERED', 'CANCELLED'].includes(item.status)));
    assert.equal(check(await auth(1, 'get', '/api/carrier/company-requests?group=waiting'), 200).total, 0);
    check(await auth(0, 'get', '/api/carrier/company-requests?page=0'), 400);
    check(await auth(0, 'get', '/api/carrier/company-requests?group=unknown'), 400);
    console.log(JSON.stringify({ passed: true, checks, database: 'transportgo_test' }));
  } finally {
    if (users.length)
      await prisma.carrierClient.deleteMany({
        where: { carrierProfile: { userId: { in: users.map((user) => user.id) } } },
      });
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
      await prisma.vehicle.deleteMany({ where: { id: { in: vehicles.map((item) => item.id) } } });
    if (users.length)
      await prisma.user.deleteMany({ where: { id: { in: users.map((user) => user.id) } } });
    await prisma.$disconnect();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
