const assert = require('node:assert/strict'); const { randomUUID } = require('node:crypto');
const root = 'C:/Users/abrar/OneDrive/Desktop/transport-Go';
require(root + '/node_modules/dotenv').config({ path: root + '/backend/.env.test', override: true });
const url = new URL(process.env.DATABASE_URL); assert.equal(url.pathname, '/transportgo_test'); url.hostname = '127.0.0.1'; process.env.DATABASE_URL = url.toString(); process.env.NODE_ENV = 'test';
const { prisma } = require(root + '/backend/dist/lib/prisma'); const { app } = require(root + '/backend/dist/app');
const { createToken } = require(root + '/backend/dist/services/auth.service'); const { todayInDjibouti } = require(root + '/backend/dist/services/shipment.service'); const request = require(root + '/node_modules/supertest');
const users = [], vehicles = [], ids = []; let checks = 0;
(async () => {
 try {
  for (const role of ['CLIENT', 'CARRIER', 'CARRIER']) users.push(await prisma.user.create({ data: { email: randomUUID() + '@carrier-day.test', passwordHash: 'test-only', firstName: 'Test', lastName: 'Journée', phone: '77112233', role, ...(role === 'CARRIER' ? { carrierProfile: { create: { companyName: 'Test journée', licenseNumber: randomUUID(), isVerified: true } } } : {}) }, include: { carrierProfile: true } }));
  for (const user of users.slice(1)) vehicles.push(await prisma.vehicle.create({ data: { carrierProfileId: user.carrierProfile.id, type: 'VAN', plateNumber: 'DAY-' + randomUUID().slice(0, 10), capacityKg: 1000, volumeM3: 10 } }));
  const day = todayInDjibouti(), start = new Date(day + 'T00:00:00+03:00').getTime(), end = start + 86400000;
  const cases = [
   ['today', start, 'ACCEPTED', 'ACCEPTED', 0], ['delivered', end - 1, 'DELIVERED', 'ACCEPTED', 0],
   ['ongoing', start - 86400000, 'IN_TRANSIT', 'ACCEPTED', 0], ['yesterday', start - 1, 'ACCEPTED', 'ACCEPTED', 0],
   ['tomorrow', end, 'ACCEPTED', 'ACCEPTED', 0], ['waiting', start, 'QUOTED', 'PENDING', 0], ['other', start, 'ACCEPTED', 'ACCEPTED', 1],
  ];
  const entries = [...cases, ...Array.from({ length: 51 }, (_, i) => ['history' + i, start - 86400000, 'CANCELLED', 'REJECTED', 0])].map(([name, time, status, quoteStatus, owner], i) => ({ id: randomUUID(), quoteId: randomUUID(), name, time, status, quoteStatus, owner, createdAt: new Date(i < cases.length ? '2000-01-01T00:00:00Z' : '2020-01-01T00:00:00Z') }));
  ids.push(...entries.map(e => e.id));
  await prisma.shipment.createMany({ data: entries.map(e => ({ id: e.id, clientId: users[0].id, pickupAddress: e.name, dropoffAddress: 'Port', pickupDate: new Date(e.time), status: e.status, weightKg: 10, volumeM3: 1, description: 'Test journée', createdAt: e.createdAt })) });
  await prisma.quote.createMany({ data: entries.map(e => ({ id: e.quoteId, shipmentId: e.id, carrierId: users[e.owner + 1].carrierProfile.id, vehicleId: vehicles[e.owner].id, price: 15000, status: e.quoteStatus, createdAt: e.createdAt })) });
  await prisma.$transaction(entries.filter(e => e.quoteStatus === 'ACCEPTED').map(e => prisma.shipment.update({ where: { id: e.id }, data: { acceptedQuoteId: e.quoteId } })));
  const get = user => request(app).get('/api/carrier/dashboard').set('Authorization', 'Bearer ' + createToken(users[user].id));
  const result = await get(1); assert.equal(result.status, 200); checks++;
  assert.equal(result.body.day.date, day); checks++;
  assert.deepEqual(result.body.day.quotes.map(q => q.shipment.pickupAddress).sort(), ['today', 'delivered', 'ongoing'].sort()); checks++;
  assert.equal(result.body.day.total, 3); checks++;
  assert(result.body.quotes.some(q => q.shipment.pickupAddress === 'today')); checks++;
  assert(result.body.quotes.length > 50); checks++;
  const other = await get(2); assert.equal(other.status, 200); assert.deepEqual(other.body.day.quotes.map(q => q.shipment.pickupAddress), ['other']); checks++;
  assert.equal((await get(0)).status, 403); checks++;
  assert.equal((await request(app).get('/api/carrier/dashboard')).status, 401); checks++;
  console.log(JSON.stringify({ passed: true, checks, database: 'transportgo_test' }));
 } finally {
  if (ids.length) { await prisma.shipment.updateMany({ where: { id: { in: ids } }, data: { acceptedQuoteId: null } }); await prisma.quote.deleteMany({ where: { shipmentId: { in: ids } } }); await prisma.shipment.deleteMany({ where: { id: { in: ids } } }); }
  if (vehicles.length) await prisma.vehicle.deleteMany({ where: { id: { in: vehicles.map(v => v.id) } } });
  if (users.length) await prisma.user.deleteMany({ where: { id: { in: users.map(u => u.id) } } });
  await prisma.$disconnect();
 }
})().catch(error => { console.error(error); process.exitCode = 1; });
