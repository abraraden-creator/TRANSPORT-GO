import { RequestHandler } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';

const month = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/);
const day = z
  .string()
  .regex(/^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/)
  .refine(
    (value) =>
      !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value,
  );
const assignment = z
  .object({ companyName: z.string().trim().min(1).max(160), month, dueDate: day })
  .strict();
const receipt = z
  .object({
    companyKey: z.string().min(1).max(160),
    month,
    shipmentIds: z.array(z.string().uuid()).min(1).max(1000),
    receivedOn: day,
  })
  .strict();
const ownership = (userId: string) => ({ acceptedQuote: { carrier: { userId } } });
class BillingError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
function report(
  error: unknown,
  res: Parameters<RequestHandler>[1],
  next: Parameters<RequestHandler>[2],
) {
  if (error instanceof BillingError)
    res.status(error.status).json({ error: { message: error.message } });
  else if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034')
    res
      .status(409)
      .json({ error: { message: 'Le relevé a changé. Actualisez-le avant de réessayer.' } });
  else next(error);
}

export const assignMonthlyBilling: RequestHandler = async (req, res, next) => {
  const id = z.string().uuid().safeParse(req.params.id);
  const input = assignment.safeParse(req.body);
  if (!id.success || !input.success) {
    res
      .status(400)
      .json({ error: { message: 'Renseignez une entreprise, un mois et une échéance valides.' } });
    return;
  }
  try {
    await prisma.$transaction(
      async (tx) => {
        const shipment = await tx.shipment.findFirst({
          where: { id: id.data, ...ownership(res.locals.user.id) },
          include: { billing: true, acceptedQuote: { select: { currency: true } } },
        });
        if (!shipment) throw new BillingError(404, 'Transport attribué introuvable.');
        if (shipment.status === 'CANCELLED')
          throw new BillingError(409, 'Un transport annulé ne peut pas être ajouté au relevé.');
        if (shipment.billing?.paidAt)
          throw new BillingError(409, 'Ce transport est déjà réglé. Son relevé est verrouillé.');
        if (shipment.acceptedQuote?.currency !== 'DJF')
          throw new BillingError(409, 'Le relevé mensuel utilise uniquement les montants en DJF.');
        const companyName = input.data.companyName.replace(/\s+/g, ' ');
        const data = {
          companyName,
          companyKey: companyName.normalize('NFKC').toLocaleLowerCase('fr'),
          month: input.data.month,
          dueDate: new Date(input.data.dueDate + 'T00:00:00Z'),
        };
        await tx.shipmentBilling.upsert({
          where: { shipmentId: id.data },
          create: { shipmentId: id.data, ...data },
          update: data,
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    res.json({ saved: true });
  } catch (error) {
    report(error, res, next);
  }
};

export const removeMonthlyBilling: RequestHandler = async (req, res, next) => {
  const id = z.string().uuid().safeParse(req.params.id);
  if (!id.success) {
    res.status(400).json({ error: { message: 'Transport invalide.' } });
    return;
  }
  try {
    await prisma.$transaction(
      async (tx) => {
        const shipment = await tx.shipment.findFirst({
          where: { id: id.data, ...ownership(res.locals.user.id) },
          select: { billing: true },
        });
        if (!shipment) throw new BillingError(404, 'Transport attribué introuvable.');
        if (shipment.billing?.paidAt)
          throw new BillingError(409, 'Ce transport est déjà réglé. Son relevé est verrouillé.');
        await tx.shipmentBilling.deleteMany({ where: { shipmentId: id.data } });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    res.json({ removed: true });
  } catch (error) {
    report(error, res, next);
  }
};

export const getMonthlyBilling: RequestHandler = async (req, res, next) => {
  const input = z.object({ month }).strict().safeParse(req.query);
  if (!input.success) {
    res.status(400).json({ error: { message: 'Mois du relevé invalide.' } });
    return;
  }
  try {
    const entries = await prisma.shipmentBilling.findMany({
      where: {
        month: input.data.month,
        shipment: { ...ownership(res.locals.user.id), status: 'DELIVERED' },
      },
      orderBy: [{ companyKey: 'asc' }, { dueDate: 'asc' }, { shipmentId: 'asc' }],
      select: {
        shipmentId: true,
        companyName: true,
        companyKey: true,
        month: true,
        dueDate: true,
        paidAt: true,
        shipment: {
          select: {
            pickupAddress: true,
            dropoffAddress: true,
            pickupDate: true,
            acceptedQuote: {
              select: { price: true, currency: true, carrier: { select: { companyName: true } } },
            },
          },
        },
      },
    });
    // Decimal arithmetic keeps totals exact; all configured entries are in DJF.
    const groups = new Map<
      string,
      {
        companyName: string;
        companyKey: string;
        total: Prisma.Decimal;
        unpaid: Prisma.Decimal;
        entries: typeof entries;
      }
    >();
    for (const entry of entries) {
      const group = groups.get(entry.companyKey) ?? {
        companyName: entry.companyName,
        companyKey: entry.companyKey,
        total: new Prisma.Decimal(0),
        unpaid: new Prisma.Decimal(0),
        entries: [],
      };
      const price = entry.shipment.acceptedQuote!.price;
      group.total = group.total.add(price);
      if (!entry.paidAt) group.unpaid = group.unpaid.add(price);
      group.entries.push(entry);
      groups.set(entry.companyKey, group);
    }
    res.json({ month: input.data.month, groups: [...groups.values()] });
  } catch (error) {
    next(error);
  }
};

export const receiveMonthlyPayment: RequestHandler = async (req, res, next) => {
  const input = receipt.safeParse(req.body);
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Djibouti',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  if (
    !input.success ||
    input.data.receivedOn > today ||
    new Set(input.data.shipmentIds).size !== input.data.shipmentIds.length
  ) {
    res
      .status(400)
      .json({
        error: {
          message: 'Choisissez une date de réception valide, aujourd’hui ou dans le passé.',
        },
      });
    return;
  }
  try {
    const result = await prisma.$transaction(
      async (tx) => {
        const where = {
          companyKey: input.data.companyKey,
          month: input.data.month,
          paidAt: null,
          shipment: { ...ownership(res.locals.user.id), status: 'DELIVERED' as const },
        };
        const entries = await tx.shipmentBilling.findMany({
          where,
          select: {
            shipmentId: true,
            shipment: { select: { acceptedQuote: { select: { price: true } } } },
          },
        });
        const ids = new Set(input.data.shipmentIds);
        if (
          !entries.length ||
          entries.length !== ids.size ||
          entries.some((entry) => !ids.has(entry.shipmentId))
        )
          throw new BillingError(409, 'Le relevé a changé ou a déjà été réglé. Actualisez-le.');
        const amount = entries.reduce(
          (sum, entry) => sum.add(entry.shipment.acceptedQuote!.price),
          new Prisma.Decimal(0),
        );
        const updated = await tx.shipmentBilling.updateMany({
          where: { ...where, shipmentId: { in: [...ids] } },
          data: { paidAt: new Date(input.data.receivedOn + 'T00:00:00Z') },
        });
        if (updated.count !== ids.size)
          throw new BillingError(409, 'Le relevé a changé. Actualisez-le.');
        return { count: updated.count, amount: amount.toString() };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    res.json(result);
  } catch (error) {
    report(error, res, next);
  }
};
