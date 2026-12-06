import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { authenticate, requireRole } from '../middleware/auth';

export const adminRoutes = Router();
adminRoutes.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
adminRoutes.use(authenticate, requireRole('ADMIN'));
adminRoutes.get('/carriers', async (req, res, next) => {
  const parsed = z
    .object({
      page: z.coerce.number().int().min(1).max(100000).default(1),
      status: z.enum(['all', 'pending', 'verified']).default('pending'),
    })
    .strict()
    .safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Filtre invalide.' } });
    return;
  }
  const { page, status } = parsed.data;
  const where = {
    user: { role: 'CARRIER' as const },
    ...(status === 'all' ? {} : { isVerified: status === 'verified' }),
  };
  try {
    const [carriers, total, pending, verified, clients, activeTransports] =
      await prisma.$transaction([
        prisma.carrierProfile.findMany({
          where,
          skip: (page - 1) * 20,
          take: 20,
          orderBy: [{ isVerified: 'asc' }, { id: 'asc' }],
          select: {
            id: true,
            companyName: true,
            licenseNumber: true,
            isVerified: true,
            user: {
              select: {
                firstName: true,
                lastName: true,
                email: true,
                phone: true,
                createdAt: true,
              },
            },
            vehicles: {
              select: {
                id: true,
                type: true,
                plateNumber: true,
                capacityKg: true,
                volumeM3: true,
                isActive: true,
              },
            },
          },
        }),
        prisma.carrierProfile.count({ where }),
        prisma.carrierProfile.count({ where: { isVerified: false, user: { role: 'CARRIER' } } }),
        prisma.carrierProfile.count({ where: { isVerified: true, user: { role: 'CARRIER' } } }),
        prisma.user.count({ where: { role: 'CLIENT' } }),
        prisma.shipment.count({ where: { status: { in: ['ACCEPTED', 'IN_TRANSIT'] } } }),
      ]);
    res.json({
      carriers,
      total,
      page,
      pageSize: 20,
      summary: { pending, verified, clients, activeTransports },
    });
  } catch (error) {
    next(error);
  }
});
adminRoutes.post('/carriers/:id/verify', async (req, res, next) => {
  const id = z.string().uuid().safeParse(req.params.id);
  const body = z
    .object({ confirmed: z.literal(true) })
    .strict()
    .safeParse(req.body);
  if (!id.success || !body.success) {
    res.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: 'Confirmez la vérification du transporteur.' },
    });
    return;
  }
  try {
    const result = await prisma.carrierProfile.updateMany({
      where: { id: id.data, user: { role: 'CARRIER' } },
      data: { isVerified: true },
    });
    if (!result.count) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Transporteur introuvable.' } });
      return;
    }
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

adminRoutes.get('/shipments', async (req, res, next) => {
  const parsed = z
    .object({
      page: z.coerce.number().int().min(1).max(100000).default(1),
      status: z
        .enum(['all', 'PENDING', 'QUOTED', 'ACCEPTED', 'IN_TRANSIT', 'DELIVERED', 'CANCELLED'])
        .default('all'),
    })
    .strict()
    .safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Filtre invalide.' } });
    return;
  }
  const { page, status } = parsed.data;
  const where = status === 'all' ? {} : { status };
  try {
    const [shipments, total] = await prisma.$transaction([
      prisma.shipment.findMany({
        where,
        skip: (page - 1) * 20,
        take: 20,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: {
          id: true,
          pickupAddress: true,
          dropoffAddress: true,
          pickupDate: true,
          status: true,
          weightKg: true,
          volumeM3: true,
          description: true,
          client: { select: { firstName: true, lastName: true, email: true } },
          _count: { select: { quotes: true } },
          acceptedQuote: {
            select: {
              price: true,
              currency: true,
              carrier: {
                select: {
                  companyName: true,
                  user: { select: { firstName: true, lastName: true } },
                },
              },
              vehicle: { select: { plateNumber: true } },
            },
          },
        },
      }),
      prisma.shipment.count({ where }),
    ]);
    res.json({ shipments, total, page, pageSize: 20 });
  } catch (error) {
    next(error);
  }
});
