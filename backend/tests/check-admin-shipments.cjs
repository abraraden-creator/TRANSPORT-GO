const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const root = require('node:path').resolve(__dirname, '../..');
require(root + '/node_modules/dotenv').config({
  path: root + '/backend/.env.test',
  override: true,
});
const url = new URL(process.env.DATABASE_URL);
assert.equal(url.pathname, '/transportgo_test');
url.hostname = '127.0.0.1';
process.env.DATABASE_URL = url.toString();
process.env.NODE_ENV = 'test';
const request = require(root + '/node_modules/supertest');
const { app } = require(root + '/backend/dist/app');
const { prisma } = require(root + '/backend/dist/lib/prisma');
const { createToken } = require(root + '/backend/dist/services/auth.service');
const users = [];
const shipmentIds = [];
let vehicle;
let checks = 0;
function check(res, status) {
  assert.equal(res.status, status, JSON.stringify(res.body));
  checks++;
  return res.body;
}
(async () => {
  try {
    for (const role of ['ADMIN', 'CLIENT', 'CARRIER'])
      users.push(
        await prisma.user.create({
          data: {
            email: randomUUID() + '@admin-shipment.test',
            passwordHash: 'not-exposed',
            firstName: 'Test',
            lastName: role,
            phone: '77000000',
            role,
            ...(role === 'CARRIER'
              ? {
                  carrierProfile: {
                    create: { companyName: 'Fourgon test', licenseNumber: randomUUID() },
                  },
                }
              : {}),
          },
          include: { carrierProfile: true },
        }),
      );
    vehicle = await prisma.vehicle.create({
      data: {
        carrierProfileId: users[2].carrierProfile.id,
        type: 'VAN',
        plateNumber: randomUUID().slice(0, 20),
        capacityKg: 500,
        volumeM3: 5,
      },
    });
    for (const status of [
      'PENDING',
      'QUOTED',
      'ACCEPTED',
      'IN_TRANSIT',
      'DELIVERED',
      'CANCELLED',
    ]) {
      const shipment = await prisma.shipment.create({
        data: {
          clientId: users[1].id,
          pickupAddress: 'Balbala test',
          dropoffAddress: 'Centre test',
          pickupDate: new Date('2099-01-01'),
          weightKg: 100,
          volumeM3: 1,
          description: 'Chargement test',
          status,
        },
      });
      shipmentIds.push(shipment.id);
    }
    const quote = await prisma.quote.create({
      data: {
        shipmentId: shipmentIds[2],
        carrierId: users[2].carrierProfile.id,
        vehicleId: vehicle.id,
        price: 15000,
        status: 'ACCEPTED',
      },
    });
    await prisma.shipment.update({
      where: { id: shipmentIds[2] },
      data: { acceptedQuoteId: quote.id },
    });
    const path = '/api/admin/shipments';
    check(await request(app).get(path), 401);
    for (const user of users.slice(1))
      check(await request(app).get(path).auth(createToken(user.id), { type: 'bearer' }), 403);
    const get = (q) =>
      request(app)
        .get(path + q)
        .auth(createToken(users[0].id), { type: 'bearer' });
    for (const query of [
      '?page=0',
      '?page=1.2',
      '?status=wrong',
      '?extra=1',
      '?status=all&status=PENDING',
    ])
      check(await get(query), 400);
    for (const status of [
      'PENDING',
      'QUOTED',
      'ACCEPTED',
      'IN_TRANSIT',
      'DELIVERED',
      'CANCELLED',
    ]) {
      const res = await get('?status=' + status);
      const body = check(res, 200);
      assert.equal(res.headers['cache-control'], 'no-store');
      assert.equal(body.pageSize, 20);
      assert(body.shipments.every((s) => s.status === status));
      assert(body.shipments.some((s) => shipmentIds.includes(s.id)));
      assert(!JSON.stringify(body).includes('passwordHash'));
      assert(!JSON.stringify(body).includes('not-exposed'));
      if (status === 'ACCEPTED') {
        const item = body.shipments.find((s) => s.id === shipmentIds[2]);
        assert.equal(item.acceptedQuote.carrier.companyName, 'Fourgon test');
        assert.equal(Number(item.acceptedQuote.price), 15000);
        assert.equal(item._count.quotes, 1);
      }
    }
    const all = check(await get(''), 200);
    assert(all.total >= 6);
    assert(all.shipments.length <= 20);
    assert.equal(check(await get('?page=100000'), 200).shipments.length, 0);
    console.log(JSON.stringify({ passed: true, checks, database: 'transportgo_test' }));
  } finally {
    if (shipmentIds.length) {
      await prisma.shipment.updateMany({
        where: { id: { in: shipmentIds } },
        data: { acceptedQuoteId: null },
      });
      await prisma.quote.deleteMany({ where: { shipmentId: { in: shipmentIds } } });
      await prisma.shipment.deleteMany({ where: { id: { in: shipmentIds } } });
    }
    if (vehicle) await prisma.vehicle.delete({ where: { id: vehicle.id } });
    if (users.length)
      await prisma.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } });
    await prisma.$disconnect();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
