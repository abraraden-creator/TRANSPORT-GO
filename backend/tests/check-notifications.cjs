const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const root = require('node:path').resolve(__dirname, '../..');
require(root + '/node_modules/dotenv').config({ path: root + '/backend/.env.test', override: true });
const url = new URL(process.env.DATABASE_URL);
assert.equal(url.pathname, '/transportgo_test');
assert.ok(['localhost', '127.0.0.1'].includes(url.hostname));
url.hostname = '127.0.0.1'; process.env.DATABASE_URL = url.toString(); process.env.NODE_ENV = 'test';
const request = require(root + '/node_modules/supertest');
const { app } = require(root + '/backend/dist/app');
const { prisma } = require(root + '/backend/dist/lib/prisma');
const { createToken } = require(root + '/backend/dist/services/auth.service');
const { sendOffer } = require(root + '/backend/dist/services/carrier.service');
const { acceptOffer } = require(root + '/backend/dist/services/accept-offer.service');
const users = []; let shipmentId; let checks = 0;
function status(r, code) { assert.equal(r.status, code, JSON.stringify(r.body)); checks++; return r.body; }
(async () => { try {
  for (let i = 0; i < 3; i++) users.push(await prisma.user.create({ data: {
    email: randomUUID() + '@notifications.test', passwordHash: 'unused', firstName: 'Test', lastName: 'Notifications', phone: 'test', role: i === 1 ? 'CARRIER' : 'CLIENT',
    ...(i === 1 ? { carrierProfile: { create: { companyName: 'Transport test', licenseNumber: randomUUID(), isVerified: true } } } : {}),
  }, include: { carrierProfile: true } }));
  const tokens = users.map(u => createToken(u.id));
  const auth = (r, i = 0) => r.auth(tokens[i], { type: 'bearer' });
  const list = async (i = 0) => status(await auth(request(app).get('/api/notifications'), i), 200);
  status(await request(app).get('/api/notifications'), 401);
  assert.equal((await list()).unreadCount, 0);
  const vehicle = await prisma.vehicle.create({ data: { carrierProfileId: users[1].carrierProfile.id, type: 'VAN', plateNumber: randomUUID().slice(0, 20), capacityKg: 1000, volumeM3: 10 } });
  const shipment = await prisma.shipment.create({ data: { clientId: users[0].id, pickupAddress: 'D'.repeat(300), dropoffAddress: 'A'.repeat(300), pickupDate: new Date(Date.now() + 86400000), weightKg: 50, volumeM3: 1, description: 'Test notifications' } });
  shipmentId = shipment.id;
  const offer = await sendOffer(users[1].id, shipmentId, { vehicleId: vehicle.id, price: 1000 });
  let inbox = await list(); assert.equal(inbox.unreadCount, 1); assert.equal(inbox.notifications[0].title, 'Nouvelle offre reçue');
  assert.equal((await list(2)).notifications.length, 0);
  assert.equal((await list(1)).notifications.length, 0);
  const notificationId = inbox.notifications[0].id;
  status(await auth(request(app).patch('/api/notifications/' + notificationId + '/read'), 2), 404);
  status(await auth(request(app).patch('/api/notifications/invalid/read')), 400);
  assert.equal((await list()).unreadCount, 1);
  status(await auth(request(app).patch('/api/notifications/' + notificationId + '/read')), 200);
  const firstReadAt = (await list()).notifications[0].readAt; assert.ok(firstReadAt);
  status(await auth(request(app).patch('/api/notifications/' + notificationId + '/read')), 200);
  assert.equal((await list()).notifications[0].readAt, firstReadAt);
  await assert.rejects(sendOffer(users[1].id, shipmentId, { vehicleId: vehicle.id, price: 2000 }));
  assert.equal((await list()).notifications.length, 1);
  const progress = action => auth(request(app).post('/api/carrier/shipments/' + shipmentId + '/progress'), 1).send({ action });
  status(await progress('start'), 404); assert.equal((await list()).notifications.length, 1);
  await acceptOffer(users[0].id, shipmentId, offer.id);
  const starts = await Promise.all([progress('start'), progress('start')]); starts.forEach(r => status(r, 200));
  inbox = await list(); assert.equal(inbox.notifications.length, 2); assert.equal(inbox.unreadCount, 1);
  const deliveries = await Promise.all([progress('deliver'), progress('deliver')]); deliveries.forEach(r => status(r, 200));
  status(await progress('start'), 200);
  inbox = await list(); assert.equal(inbox.notifications.length, 3); assert.equal(inbox.unreadCount, 2);
  assert.equal(inbox.notifications[0].title, 'Livraison terminée');
  status(await auth(request(app).post('/api/notifications/read-all'), 2), 200);
  assert.equal((await list()).unreadCount, 2);
  status(await auth(request(app).post('/api/notifications/read-all')), 200);
  inbox = await list(); assert.equal(inbox.unreadCount, 0); assert.equal(inbox.notifications.length, 3);
  assert.ok(inbox.notifications.every(n => n.readAt));
  assert.equal(inbox.notifications[0].userId, undefined);
  console.log(JSON.stringify({ passed: true, checks, database: 'transportgo_test' }));
} finally {
  if (shipmentId) {
    await prisma.shipment.update({ where: { id: shipmentId }, data: { acceptedQuoteId: null } });
    await prisma.quote.deleteMany({ where: { shipmentId } });
    await prisma.shipment.delete({ where: { id: shipmentId } });
  }
  if (users.length) await prisma.user.deleteMany({ where: { id: { in: users.map(u => u.id) } } });
  await prisma.$disconnect();
} })().catch(e => { console.error(e); process.exitCode = 1; });
