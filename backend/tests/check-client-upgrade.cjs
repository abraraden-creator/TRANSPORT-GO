const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const root = 'C:/Users/abrar/OneDrive/Desktop/transport-Go';
require(root + '/node_modules/dotenv').config({ path: root + '/backend/.env.test', override: true });
const url = new URL(process.env.DATABASE_URL); assert.equal(url.pathname, '/transportgo_test'); url.hostname = '127.0.0.1'; process.env.DATABASE_URL = url.toString(); process.env.NODE_ENV = 'test';
const { prisma } = require(root + '/backend/dist/lib/prisma');
const { app } = require(root + '/backend/dist/app');
const { createToken } = require(root + '/backend/dist/services/auth.service');
const request = require(root + '/node_modules/supertest');
const users = [], ids = [], vehicleIds = []; let checks = 0;
const check = (res, status) => { assert.equal(res.status, status, JSON.stringify(res.body)); checks++; return res.body; };
const auth = (user, method, path) => request(app)[method](path).set('Authorization', 'Bearer ' + createToken(users[user].id));
const input = { pickupAddress: 'Balbala dépôt', dropoffAddress: 'Port de Djibouti', pickupDate: '2099-06-20', weightKg: 100, volumeM3: 2, description: 'Cartons test', pickupTimeStart: '09:00', pickupTimeEnd: '11:30', cargoPhoto: 'data:image/jpeg;base64,/9j/AP/Z' };
async function create(user = 0) { const shipment = check(await auth(user, 'post', '/api/shipments').send(input), 201).shipment; ids.push(shipment.id); return shipment; }
async function offer(shipment, carrier = 2, vehicle = 0) { return check(await auth(carrier, 'post', '/api/carrier/shipments/' + shipment.id + '/quotes').send({ vehicleId: vehicleIds[vehicle], price: 15000 }), 201).quote; }
(async () => {
  try {
    for (const role of ['CLIENT', 'CLIENT', 'CARRIER', 'CARRIER']) users.push(await prisma.user.create({ data: { email: randomUUID() + '@client-upgrade.test', passwordHash: 'test-only', firstName: 'Client', lastName: 'Test', phone: '77112233', role, ...(role === 'CARRIER' ? { carrierProfile: { create: { companyName: 'Entreprise test', licenseNumber: randomUUID(), isVerified: true } } } : {}) }, include: { carrierProfile: true } }));
    for (const user of users.slice(2)) vehicleIds.push((await prisma.vehicle.create({ data: { carrierProfileId: user.carrierProfile.id, type: 'VAN', plateNumber: 'TEST-' + randomUUID().slice(0, 10), capacityKg: 1000, volumeM3: 10 } })).id);
    check(await request(app).get('/api/shipments/addresses'), 401);
    check(await auth(2, 'get', '/api/shipments/addresses'), 403);
    const address = check(await auth(0, 'post', '/api/shipments/addresses').send({ label: 'Dépôt', address: 'Balbala, dépôt test' }), 201).address;
    assert.equal(check(await auth(0, 'get', '/api/shipments/addresses'), 200).addresses[0].id, address.id);
    assert.equal(check(await auth(1, 'get', '/api/shipments/addresses'), 200).addresses.length, 0);
    check(await auth(1, 'delete', '/api/shipments/addresses/' + address.id), 404);
    check(await auth(0, 'post', '/api/shipments/addresses').send({ label: '', address: 'xx' }), 400);
    check(await auth(0, 'delete', '/api/shipments/addresses/' + address.id), 200);
    check(await auth(0, 'post', '/api/shipments').send({ ...input, pickupTimeEnd: '08:00' }), 400);
    check(await auth(0, 'post', '/api/shipments').send({ ...input, pickupTimeEnd: null }), 400);
    check(await auth(0, 'post', '/api/shipments').send({ ...input, pickupTimeStart: '25:00' }), 400);
    check(await auth(0, 'post', '/api/shipments').send({ ...input, cargoPhoto: 'data:image/svg+xml;base64,PHN2Zz4=' }), 400);
    check(await auth(0, 'post', '/api/shipments').send({ ...input, cargoPhoto: 'data:image/jpeg;base64,YWJjZA==' }), 400);
    check(await auth(0, 'post', '/api/shipments').send({ ...input, cargoPhoto: 'data:image/jpeg;base64,' + 'A'.repeat(160001) }), 400);
    check(await auth(0, 'post', '/api/shipments').send({ ...input, cargoPhoto: 'x'.repeat(220000) }), 413);
    const first = await create(); assert.equal(first.pickupTimeStart, '09:00'); assert.equal(first.cargoPhoto, input.cargoPhoto);
    const otherList = check(await auth(1, 'get', '/api/shipments'), 200); assert(!otherList.shipments.some(s => s.id === first.id));
    const carrierList = check(await auth(2, 'get', '/api/carrier/dashboard'), 200); const available = carrierList.shipments.find(s => s.id === first.id); assert.equal(available.cargoPhoto, input.cargoPhoto); assert.equal(available.pickupTimeEnd, '11:30');
    check(await auth(0, 'get', '/api/shipments/' + first.id + '/contact'), 404);
    const oldOffer = await offer(first); await offer(first, 3, 1);
    const latest = check(await auth(0, 'get', '/api/shipments/' + first.id), 200).shipment;
    check(await auth(1, 'patch', '/api/shipments/' + first.id).send({ version: latest.updatedAt, shipment: input }), 404);
    check(await auth(0, 'patch', '/api/shipments/' + first.id).send({ version: '2000-01-01T00:00:00.000Z', shipment: input }), 409);
    const changed = check(await auth(0, 'patch', '/api/shipments/' + first.id).send({ version: latest.updatedAt, shipment: { ...input, pickupAddress: 'Nouveau dépôt Balbala' } }), 200).shipment;
    assert.equal(changed.status, 'PENDING'); assert.equal((await prisma.quote.findUnique({ where: { id: oldOffer.id } })).status, 'INVALIDATED');
    assert.equal(await prisma.notification.count({ where: { eventKey: { startsWith: 'edited:' + first.id } } }), 2);
    check(await auth(0, 'post', '/api/shipments/' + first.id + '/quotes/' + oldOffer.id + '/accept'), 409);
    const newOffer = await offer(changed); assert.notEqual(newOffer.id, oldOffer.id);
    check(await auth(0, 'post', '/api/shipments/' + first.id + '/quotes/' + oldOffer.id + '/accept'), 404);
    const accepted = check(await auth(0, 'post', '/api/shipments/' + first.id + '/quotes/' + newOffer.id + '/accept'), 200).shipment;
    assert.equal(check(await auth(0, 'get', '/api/shipments/' + first.id + '/contact'), 200).phone, users[2].phone);
    check(await auth(1, 'get', '/api/shipments/' + first.id + '/contact'), 404);
    check(await auth(3, 'get', '/api/shipments/' + first.id + '/contact'), 403);
    check(await auth(0, 'post', '/api/shipments/' + first.id + '/cancel').send({ version: accepted.updatedAt }), 409);
    check(await auth(0, 'patch', '/api/shipments/' + first.id).send({ version: accepted.updatedAt, shipment: input }), 409);
    const cancel = await create(); const cancelled = check(await auth(0, 'post', '/api/shipments/' + cancel.id + '/cancel').send({ version: cancel.updatedAt }), 200).shipment;
    assert(cancelled.cancelledByClient); assert.equal(cancelled.status, 'CANCELLED');
    check(await auth(0, 'post', '/api/shipments/' + cancel.id + '/cancel').send({ version: cancel.updatedAt }), 200);
    check(await auth(0, 'patch', '/api/shipments/' + cancel.id).send({ version: cancelled.updatedAt, shipment: input }), 409);
    check(await auth(1, 'post', '/api/shipments/' + cancel.id + '/cancel').send({ version: cancelled.updatedAt }), 404);
    // Acceptance and client changes must serialize: one result wins, never both.
    for (const action of ['cancel', 'edit']) {
      const race = await create(); const raceOffer = await offer(race);
      const version = (await prisma.shipment.findUnique({ where: { id: race.id } })).updatedAt.toISOString();
      const results = await Promise.all([
        auth(0, 'post', '/api/shipments/' + race.id + '/quotes/' + raceOffer.id + '/accept'),
        action === 'cancel' ? auth(0, 'post', '/api/shipments/' + race.id + '/cancel').send({ version }) : auth(0, 'patch', '/api/shipments/' + race.id).send({ version, shipment: { ...input, description: 'Chargement modifié pendant concurrence' } }),
      ]);
      assert.equal(results.filter(res => res.status === 200).length, 1, JSON.stringify(results.map(res => ({ status: res.status, body: res.body }))));
      assert.equal(results.filter(res => res.status === 409).length, 1); checks += 2;
      const winner = await prisma.shipment.findUnique({ where: { id: race.id } });
      assert.equal(Boolean(winner.acceptedQuoteId), winner.status === 'ACCEPTED');
    }
    // A private request's destination is immutable and its photo stays private.
    await prisma.carrierClient.create({ data: { carrierProfileId: users[2].carrierProfile.id, clientId: users[0].id, companyName: 'Entreprise identique', email: users[0].email, acceptedAt: new Date() } });
    const privateInput = { ...input, recipientCarrierId: users[2].carrierProfile.id };
    const privateShipment = check(await auth(0, 'post', '/api/shipments').send(privateInput), 201).shipment; ids.push(privateShipment.id);
    assert(!check(await auth(3, 'get', '/api/carrier/dashboard'), 200).shipments.some(s => s.id === privateShipment.id));
    check(await auth(0, 'patch', '/api/shipments/' + privateShipment.id).send({ version: privateShipment.updatedAt, shipment: input }), 409);
    check(await auth(0, 'post', '/api/shipments/' + privateShipment.id + '/cancel').send({ version: privateShipment.updatedAt }), 200);
    // Own monthly totals only: another client with the same company label must never appear.
    const other = await create(1); const otherOffer = await offer(other); await prisma.shipment.update({ where: { id: other.id }, data: { acceptedQuoteId: otherOffer.id, status: 'DELIVERED' } });
    await prisma.shipment.update({ where: { id: first.id }, data: { status: 'DELIVERED' } });
    for (const id of [first.id, other.id]) await prisma.shipmentBilling.create({ data: { shipmentId: id, companyName: 'Entreprise identique', companyKey: 'entreprise identique', month: '2099-06', dueDate: new Date('2099-06-30T00:00:00Z'), ...(id === other.id ? { paidAt: new Date('2099-06-30T00:00:00Z') } : {}) } });
    const statement = check(await auth(0, 'get', '/api/shipments/monthly-statement?month=2099-06'), 200);
    assert.deepEqual(statement.shipments.map(s => s.id), [first.id]); assert.equal(statement.totals[0].unpaid, '15000.00'); assert.equal(statement.totals[0].paid, '0.00'); assert(!JSON.stringify(statement).includes(users[1].email));
    const paid = check(await auth(1, 'get', '/api/shipments/monthly-statement?month=2099-06'), 200); assert.equal(paid.totals[0].paid, '15000.00');
    await prisma.shipment.update({ where: { id: first.id }, data: { status: 'CANCELLED' } });
    assert.equal(check(await auth(0, 'get', '/api/shipments/monthly-statement?month=2099-06'), 200).shipments.length, 0);
    check(await auth(0, 'get', '/api/shipments/monthly-statement?month=2099-13'), 400);
    check(await auth(2, 'get', '/api/shipments/monthly-statement?month=2099-06'), 403);
    check(await auth(0, 'get', '/api/carrier/delivery-book'), 403);
    console.log(JSON.stringify({ passed: true, checks, database: 'transportgo_test' }));
  } finally {
    if (ids.length) { await prisma.shipmentBilling.deleteMany({ where: { shipmentId: { in: ids } } }); await prisma.shipment.updateMany({ where: { id: { in: ids } }, data: { acceptedQuoteId: null } }); await prisma.quote.deleteMany({ where: { shipmentId: { in: ids } } }); await prisma.shipment.deleteMany({ where: { id: { in: ids } } }); }
    if (users.length) { await prisma.carrierClient.deleteMany({ where: { clientId: { in: users.map(u => u.id) } } }); await prisma.notification.deleteMany({ where: { userId: { in: users.map(u => u.id) } } }); }
    if (vehicleIds.length) await prisma.vehicle.deleteMany({ where: { id: { in: vehicleIds } } });
    if (users.length) await prisma.user.deleteMany({ where: { id: { in: users.map(u => u.id) } } });
    await prisma.$disconnect();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
