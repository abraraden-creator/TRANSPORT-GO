import { RequestHandler } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';

const querySchema = z
  .object({
    sort: z.enum(['asc', 'desc']).default('desc'),
    page: z.coerce.number().int().min(1).max(100000).default(1),
    search: z.string().trim().max(100).default(''),
    status: z.enum(['ALL', 'ACCEPTED', 'IN_TRANSIT', 'DELIVERED', 'CANCELLED']).default('ALL'),
  })
  .strict();

export const getDeliveryBook: RequestHandler = async (req, res, next) => {
  const query = querySchema.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: { message: 'Filtres du carnet invalides.' } });
    return;
  }
  try {
    const { page, search, status, sort } = query.data;
    const where: Prisma.ShipmentWhereInput = {
      acceptedQuote: { carrier: { userId: res.locals.user.id } },
      AND: [{ OR: [{ billing: { isNot: null } }, { requestCompanyName: { not: null } }] }],
      ...(status === 'ALL' ? {} : { status }),
      ...(search
        ? {
            OR: [
              { pickupAddress: { contains: search, mode: 'insensitive' } },
              { dropoffAddress: { contains: search, mode: 'insensitive' } },
              { client: { firstName: { contains: search, mode: 'insensitive' } } },
              { client: { lastName: { contains: search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const aggregate = (extra: Prisma.ShipmentWhereInput) =>
      prisma.quote.groupBy({
        by: ['currency'],
        _sum: { price: true },
        where: { acceptedFor: { is: { AND: [where, extra] } } },
      });
    const [total, shipments, agreed, delivered, paid, unpaid, unrecorded] =
      await prisma.$transaction(
        [
          prisma.shipment.count({ where }),
          prisma.shipment.findMany({
            where,
            skip: (page - 1) * 20,
            take: 20,
            orderBy: [{ pickupDate: sort }, { id: sort }],
            select: {
              id: true,
              requestCompanyName: true,
              pickupAddress: true,
              dropoffAddress: true,
              pickupDate: true,
              description: true,
              weightKg: true,
              volumeM3: true,
              status: true,
              billing: { select: { companyName: true, month: true, dueDate: true, paidAt: true } },
              client: { select: { firstName: true, lastName: true } },
              acceptedQuote: {
                select: {
                  price: true,
                  currency: true,
                  vehicle: { select: { plateNumber: true } },
                  carrier: { select: { companyName: true } },
                },
              },
            },
          }),
          aggregate({ status: { not: 'CANCELLED' } }),
          aggregate({ status: 'DELIVERED' }),
          aggregate({ status: 'DELIVERED', billing: { is: { paidAt: { not: null } } } }),
          aggregate({ status: 'DELIVERED', billing: { is: { paidAt: null } } }),
          aggregate({ status: 'DELIVERED', billing: { is: null } }),
        ],
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      );
    const currencies = new Set(
      [...agreed, ...delivered, ...paid, ...unpaid, ...unrecorded].map((row) => row.currency),
    );
    if (!currencies.size) currencies.add('DJF');
    const sum = (rows: typeof agreed, currency: string) =>
      rows.find((row) => row.currency === currency)?._sum.price?.toString() ?? '0';
    const summary = [...currencies].sort().map((currency) => ({
      currency,
      agreed: sum(agreed, currency),
      delivered: sum(delivered, currency),
      paid: sum(paid, currency),
      unpaid: sum(unpaid, currency),
      unrecorded: sum(unrecorded, currency),
    }));
    res.json({ shipments, total, page, pages: Math.max(1, Math.ceil(total / 20)), summary });
  } catch (error) {
    next(error);
  }
};
