import request from 'supertest';
import { Prisma } from '@prisma/client';
import { app } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { createToken } from '../src/services/auth.service';

jest.mock('../src/lib/prisma', () => ({
  prisma: {
    user: { findUnique: jest.fn() },
    quote: { groupBy: jest.fn() },
    shipment: { count: jest.fn(), findMany: jest.fn() },
    $transaction: jest.fn(),
  },
}));

const carrierId = 'd44ad017-64c3-47d4-8708-5a00f3223d90';
beforeAll(() => {
  process.env.JWT_SECRET = 'delivery-book-test-secret-at-least-thirty-two-characters';
});
beforeEach(() => {
  jest
    .mocked(prisma.user.findUnique)
    .mockResolvedValue({ id: carrierId, role: 'CARRIER' } as never);
  jest.mocked(prisma.$transaction).mockResolvedValue([21, [], [], [], [], [], []]);
});

it('refuse les visiteurs et les clients', async () => {
  expect((await request(app).get('/api/carrier/delivery-book')).status).toBe(401);
  jest.mocked(prisma.user.findUnique).mockResolvedValue({ id: carrierId, role: 'CLIENT' } as never);
  const response = await request(app)
    .get('/api/carrier/delivery-book')
    .set('Authorization', `Bearer ${createToken(carrierId)}`);
  expect(response.status).toBe(403);
  expect(prisma.$transaction).not.toHaveBeenCalled();
});

it('limite toujours la recherche aux missions attribuées au transporteur et pagine', async () => {
  const response = await request(app)
    .get('/api/carrier/delivery-book?search=Ali&status=DELIVERED&page=2')
    .set('Authorization', `Bearer ${createToken(carrierId)}`);
  expect(response.status).toBe(200);
  expect(response.headers['cache-control']).toBe('no-store');
  expect(response.body).toEqual({
    shipments: [],
    total: 21,
    page: 2,
    pages: 2,
    summary: [
      { currency: 'DJF', agreed: '0', delivered: '0', paid: '0', unpaid: '0', unrecorded: '0' },
    ],
  });
  expect(prisma.shipment.findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      skip: 20,
      take: 20,
      where: expect.objectContaining({
        acceptedQuote: { carrier: { userId: carrierId } },
        status: 'DELIVERED',
        AND: [{ OR: [{ billing: { isNot: null } }, { requestCompanyName: { not: null } }] }],
        OR: expect.any(Array),
      }),
      select: expect.not.objectContaining({ pickupLat: true, pickupLng: true }),
    }),
  );
  const options = jest.mocked(prisma.shipment.findMany).mock.calls[0][0];
  expect(prisma.shipment.count).toHaveBeenCalledWith({ where: options?.where });
});

it.each([
  'page=0',
  'page=1.5',
  'page=100001',
  'status=PENDING',
  'search[x]=a',
  'unknown=x',
  'sort=invalid',
])('rejette un filtre invalide : %s', async (query) => {
  const response = await request(app)
    .get(`/api/carrier/delivery-book?${query}`)
    .set('Authorization', `Bearer ${createToken(carrierId)}`);
  expect(response.status).toBe(400);
  expect(prisma.$transaction).not.toHaveBeenCalled();
});

it('calcule tous les montants filtrés par devise et applique le tri global avant pagination', async () => {
  const row = (currency: string, value: string) => ({
    currency,
    _sum: { price: new Prisma.Decimal(value) },
  });
  jest
    .mocked(prisma.$transaction)
    .mockResolvedValue([
      41,
      [],
      [row('DJF', '45000'), row('USD', '12.25')],
      [row('DJF', '30000')],
      [row('DJF', '15000')],
      [row('DJF', '10000')],
      [row('DJF', '5000')],
    ]);
  const response = await request(app)
    .get('/api/carrier/delivery-book?sort=asc&page=2&search=Ali')
    .set('Authorization', 'Bearer ' + createToken(carrierId));
  expect(response.status).toBe(200);
  expect(response.body.summary).toContainEqual({
    currency: 'DJF',
    agreed: '45000',
    delivered: '30000',
    paid: '15000',
    unpaid: '10000',
    unrecorded: '5000',
  });
  expect(response.body.summary).toContainEqual(
    expect.objectContaining({ currency: 'USD', agreed: '12.25', paid: '0' }),
  );
  expect(prisma.shipment.findMany).toHaveBeenCalledWith(
    expect.objectContaining({ skip: 20, orderBy: [{ pickupDate: 'asc' }, { id: 'asc' }] }),
  );
  expect(prisma.quote.groupBy).toHaveBeenCalledTimes(5);
  const where = jest.mocked(prisma.shipment.findMany).mock.calls[0][0]?.where;
  for (const [options] of jest.mocked(prisma.quote.groupBy).mock.calls) {
    expect(options).toEqual(
      expect.objectContaining({
        where: { acceptedFor: { is: { AND: [where, expect.any(Object)] } } },
      }),
    );
    expect(options).not.toHaveProperty('take');
  }
});
