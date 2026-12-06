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
  shipmentIds = [];
let checks = 0;
const check = (res, status) => {
  assert.equal(res.status, status, JSON.stringify(res.body));
  checks++;
  return res.body;
};
(async () => {
  try {
    for (const role of ['CLIENT', 'CLIENT', 'CARRIER', 'CARRIER', 'CARRIER']) {
      const user = await prisma.user.create({
        data: {
          email: randomUUID() + '@exclusive.test',
          passwordHash: 'test-only',
          firstName: 'Test',
          lastName: role,
          phone: '77000000',
          role,
          ...(role === 'CARRIER'
            ? {
                carrierProfile: {
                  create: {
                    companyName: 'Transport ' + users.length,
                    licenseNumber: randomUUID(),
                    isVerified: users.length !== 4,
                  },
                },
              }
            : {}),
        },
        include: { carrierProfile: true },
      });
      users.push(user);
    }
    for (const user of users.slice(2, 4))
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
    const clientData = { companyName: 'Entreprise privée test', email: users[0].email };
    const input = {
      pickupAddress: 'Balbala privé',
      dropoffAddress: 'Port privé',
      pickupDate: '2099-01-01',
      weightKg: 100,
      volumeM3: 2,
      description: 'Cartons entreprise',
    };
    const create = async (who, data) => {
      const body = check(await auth(who, 'post', '/api/shipments').send(data), 201);
      shipmentIds.push(body.shipment.id);
      return body.shipment;
    };
    check(await request(app).get('/api/carrier/clients'), 401);
    check(await auth(0, 'post', '/api/carrier/clients').send(clientData), 403);
    check(await auth(4, 'post', '/api/carrier/clients').send(clientData), 403);
    check(
      await auth(2, 'post', '/api/carrier/clients').send({ ...clientData, email: 'invalid' }),
      400,
    );
    check(await auth(2, 'post', '/api/carrier/clients').send(clientData), 201);
    check(await auth(2, 'post', '/api/carrier/clients').send(clientData), 409);
    const ownerList = check(await auth(2, 'get', '/api/carrier/clients'), 200);
    const invitation = ownerList.clients.find((item) => item.email === users[0].email);
    assert(invitation);
    assert.equal(invitation.acceptedAt, null);
    check(await auth(3, 'post', '/api/carrier/clients').send(clientData), 201);
    // Pending invitations must not redirect any requests.
    const previous = await create(0, input);
    assert.equal(previous.recipientCarrierId, null);
    check(await auth(1, 'post', `/api/shipments/connections/${invitation.id}/accept`), 404);
    check(await auth(2, 'post', `/api/shipments/connections/${invitation.id}/accept`), 403);
    let own = check(await auth(0, 'get', '/api/shipments'), 200);
    assert.equal(own.invitations.length, 2);
    assert.equal(own.connection, null);
    const otherInvite = own.invitations.find((item) => item.id !== invitation.id).id;
    check(await auth(0, 'post', `/api/shipments/connections/${invitation.id}/accept`), 200);
    check(await auth(0, 'post', `/api/shipments/connections/${invitation.id}/accept`), 200);
    check(await auth(0, 'post', `/api/shipments/connections/${otherInvite}/accept`), 409);
    own = check(await auth(0, 'get', '/api/shipments'), 200);
    assert.equal(own.connection.carrierProfileId, users[2].carrierProfile.id);
    assert.equal(own.connection.companyName, clientData.companyName);
    assert.equal(own.invitations.length, 0);
    check(await auth(0, 'post', '/api/shipments').send(input), 409);
    check(
      await auth(0, 'post', '/api/shipments').send({
        ...input,
        recipientCarrierId: users[3].carrierProfile.id,
      }),
      409,
    );
    check(
      await auth(1, 'post', '/api/shipments').send({
        ...input,
        recipientCarrierId: users[2].carrierProfile.id,
      }),
      409,
    );
    const direct = await create(0, { ...input, recipientCarrierId: users[2].carrierProfile.id });
    assert.equal(direct.requestCompanyName, clientData.companyName);
    assert.equal(direct.recipientCarrierId, users[2].carrierProfile.id);
    const publicRequest = await create(1, input);
    assert.equal(publicRequest.recipientCarrierId, null);
    const ownerDashboard = check(await auth(2, 'get', '/api/carrier/dashboard'), 200);
    const otherDashboard = check(await auth(3, 'get', '/api/carrier/dashboard'), 200);
    assert(ownerDashboard.shipments.some((item) => item.id === direct.id));
    assert(!otherDashboard.shipments.some((item) => item.id === direct.id));
    for (const dashboard of [ownerDashboard, otherDashboard]) {
      assert(dashboard.shipments.some((item) => item.id === previous.id));
      assert(dashboard.shipments.some((item) => item.id === publicRequest.id));
    }
    check(
      await auth(3, 'post', `/api/carrier/shipments/${direct.id}/quotes`).send({
        vehicleId: vehicles[1].id,
        price: 15000,
      }),
      404,
    );
    check(await auth(1, 'get', `/api/shipments/${direct.id}`), 404);
    check(await auth(1, 'get', `/api/shipments/${direct.id}/quotes`), 404);
    const quote = check(
      await auth(2, 'post', `/api/carrier/shipments/${direct.id}/quotes`).send({
        vehicleId: vehicles[0].id,
        price: 15000,
      }),
      201,
    ).quote;
    await prisma.quote.update({ where: { id: quote.id }, data: { status: 'ACCEPTED' } });
    await prisma.shipment.update({
      where: { id: direct.id },
      data: { status: 'DELIVERED', acceptedQuoteId: quote.id },
    });
    check(
      await auth(2, 'put', `/api/carrier/shipments/${direct.id}/billing`).send({
        companyName: clientData.companyName,
        month: '2026-10',
        dueDate: '2026-10-31',
      }),
      200,
    );
    // A losing offer must never reveal the winning carrier's monthly payment data.
    const winning = check(
      await auth(2, 'post', `/api/carrier/shipments/${publicRequest.id}/quotes`).send({
        vehicleId: vehicles[0].id,
        price: 15000,
      }),
      201,
    ).quote;
    const losing = check(
      await auth(3, 'post', `/api/carrier/shipments/${publicRequest.id}/quotes`).send({
        vehicleId: vehicles[1].id,
        price: 16000,
      }),
      201,
    ).quote;
    await prisma.quote.update({ where: { id: winning.id }, data: { status: 'ACCEPTED' } });
    await prisma.quote.update({ where: { id: losing.id }, data: { status: 'REJECTED' } });
    await prisma.shipment.update({
      where: { id: publicRequest.id },
      data: { status: 'DELIVERED', acceptedQuoteId: winning.id },
    });
    check(
      await auth(2, 'put', `/api/carrier/shipments/${publicRequest.id}/billing`).send({
        companyName: 'Entreprise mensuelle publique',
        month: '2026-10',
        dueDate: '2026-10-31',
      }),
      200,
    );
    const losingView = check(await auth(3, 'get', '/api/carrier/dashboard'), 200);
    assert.equal(losingView.quotes.find((item) => item.id === losing.id).shipment.billing, null);
    assert(!JSON.stringify(losingView).includes('Entreprise mensuelle publique'));
    const winningView = check(await auth(2, 'get', '/api/carrier/dashboard'), 200);
    assert.equal(
      winningView.quotes.find((item) => item.id === winning.id).shipment.billing.companyName,
      'Entreprise mensuelle publique',
    );
    // Client access is blocked even for that client's own delivery and billing identifiers.
    for (const [method, route] of [
      ['get', '/api/carrier/delivery-book'],
      ['get', '/api/carrier/monthly-billing?month=2026-10'],
      ['post', '/api/carrier/monthly-payments'],
      ['put', `/api/carrier/shipments/${direct.id}/billing`],
      ['delete', `/api/carrier/shipments/${direct.id}/billing`],
      ['get', '/api/carrier/clients'],
      ['delete', `/api/carrier/clients/${invitation.id}`],
    ])
      check(await auth(0, method, route), 403);
    own = check(await auth(0, 'get', '/api/shipments'), 200);
    assert(own.shipments.some((item) => item.id === direct.id));
    assert(!JSON.stringify(own).includes('paidAt'));
    assert(!JSON.stringify(own).includes('dueDate'));
    assert(!JSON.stringify(own).includes('passwordHash'));
    assert.equal(
      await prisma.notification.count({
        where: { userId: users[2].id, eventKey: 'direct-request:' + direct.id },
      }),
      1,
    );
    check(await auth(3, 'delete', `/api/carrier/clients/${invitation.id}`), 404);
    check(await auth(2, 'delete', `/api/carrier/clients/${invitation.id}`), 200);
    check(
      await auth(0, 'post', '/api/shipments').send({
        ...input,
        recipientCarrierId: users[2].carrierProfile.id,
      }),
      409,
    );
    own = check(await auth(0, 'get', '/api/shipments'), 200);
    assert.equal(own.connection, null);
    const after = await create(0, input);
    assert.equal(after.recipientCarrierId, null);
    const old = await prisma.shipment.findUnique({ where: { id: direct.id } });
    assert.equal(old.recipientCarrierId, users[2].carrierProfile.id);
    assert.equal(old.status, 'DELIVERED');
    assert(
      !check(await auth(3, 'get', '/api/carrier/delivery-book'), 200).shipments.some(
        (item) => item.id === direct.id,
      ),
    );
    console.log(JSON.stringify({ passed: true, checks, database: 'transportgo_test' }));
  } finally {
    if (users.length)
      await prisma.carrierClient.deleteMany({
        where: { carrierProfile: { userId: { in: users.map((user) => user.id) } } },
      });
    if (shipmentIds.length) {
      await prisma.shipmentBilling.deleteMany({ where: { shipmentId: { in: shipmentIds } } });
      await prisma.shipment.updateMany({
        where: { id: { in: shipmentIds } },
        data: { acceptedQuoteId: null },
      });
      await prisma.quote.deleteMany({ where: { shipmentId: { in: shipmentIds } } });
      await prisma.shipment.deleteMany({ where: { id: { in: shipmentIds } } });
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
