import { RequestHandler } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { shipmentSchema } from '../services/shipment.service';

const idSchema = z.string().uuid();
const versionSchema = z.string().datetime();
const addressSchema = z
  .object({ label: z.string().trim().min(1).max(80), address: z.string().trim().min(3).max(300) })
  .strict();
class ClientError extends Error {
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
  if (error instanceof ClientError)
    res.status(error.status).json({ error: { message: error.message } });
  else if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    ['P2034', 'P2002'].includes(error.code)
  )
    res
      .status(409)
      .json({ error: { message: 'Les informations ont changé. Actualisez et réessayez.' } });
  else next(error);
}

export const changeClientShipment: RequestHandler = async (req, res, next) => {
  const id = idSchema.safeParse(req.params.id);
  const input = z
    .object({ version: versionSchema, shipment: shipmentSchema })
    .strict()
    .safeParse(req.body);
  if (!id.success || !input.success) {
    res
      .status(400)
      .json({
        error: { message: 'Vérifiez les informations de la demande et actualisez sa version.' },
      });
    return;
  }
  try {
    const shipment = await prisma.$transaction(
      async (tx) => {
        const current = await tx.shipment.findFirst({
          where: { id: id.data, clientId: res.locals.user.id },
        });
        if (!current) throw new ClientError(404, 'Demande introuvable.');
        if (
          current.updatedAt.toISOString() !== input.data.version ||
          current.acceptedQuoteId ||
          !['PENDING', 'QUOTED'].includes(current.status)
        )
          throw new ClientError(
            409,
            'Cette demande a changé ou a déjà été acceptée. Actualisez votre espace.',
          );
        // The original recipient is immutable, even when a company connection changes later.
        if ((input.data.shipment.recipientCarrierId ?? null) !== current.recipientCarrierId)
          throw new ClientError(409, 'Le destinataire de cette demande ne peut pas être modifié.');
        const { recipientCarrierId: ignored, ...fields } = input.data.shipment;
        void ignored;
        const changed = await tx.shipment.update({
          where: { id: current.id },
          data: {
            ...fields,
            pickupDate: new Date(fields.pickupDate + 'T00:00:00+03:00'),
            pickupTimeStart: fields.pickupTimeStart ?? null,
            pickupTimeEnd: fields.pickupTimeEnd ?? null,
            cargoPhoto: fields.cargoPhoto ?? null,
            status: 'PENDING',
          },
        });
        const quotes = await tx.quote.findMany({
          where: { shipmentId: current.id, status: 'PENDING' },
          select: { carrier: { select: { userId: true } } },
        });
        await tx.quote.updateMany({
          where: { shipmentId: current.id, status: 'PENDING' },
          data: { status: 'INVALIDATED' },
        });
        for (const quote of quotes)
          await tx.notification.create({
            data: {
              userId: quote.carrier.userId,
              eventKey:
                'edited:' +
                current.id +
                ':' +
                changed.updatedAt.getTime() +
                ':' +
                quote.carrier.userId,
              title: 'Demande modifiée',
              message:
                'Le client a modifié ' +
                changed.pickupAddress +
                ' → ' +
                changed.dropoffAddress +
                '. Votre ancienne offre est invalidée ; consultez la demande avant de proposer un nouveau prix.',
            },
          });
        return changed;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 15000 },
    );
    res.json({ shipment });
  } catch (error) {
    report(error, res, next);
  }
};

export const cancelClientShipment: RequestHandler = async (req, res, next) => {
  const id = idSchema.safeParse(req.params.id);
  const input = z.object({ version: versionSchema }).strict().safeParse(req.body);
  if (!id.success || !input.success) {
    res.status(400).json({ error: { message: 'Demande ou version invalide.' } });
    return;
  }
  try {
    const shipment = await prisma.$transaction(
      async (tx) => {
        const current = await tx.shipment.findFirst({
          where: { id: id.data, clientId: res.locals.user.id },
        });
        if (!current) throw new ClientError(404, 'Demande introuvable.');
        if (current.status === 'CANCELLED') return current;
        if (
          current.updatedAt.toISOString() !== input.data.version ||
          current.acceptedQuoteId ||
          !['PENDING', 'QUOTED'].includes(current.status)
        )
          throw new ClientError(
            409,
            'Cette demande a changé ou a déjà été acceptée. Elle ne peut plus être annulée ici.',
          );
        const changed = await tx.shipment.update({
          where: { id: current.id },
          data: { status: 'CANCELLED', cancelledByClient: true },
        });
        const profiles = await tx.carrierProfile.findMany({
          where: {
            OR: [
              ...(current.recipientCarrierId ? [{ id: current.recipientCarrierId }] : []),
              { quotes: { some: { shipmentId: current.id, status: 'PENDING' } } },
            ],
          },
          select: { userId: true },
        });
        await tx.quote.updateMany({
          where: { shipmentId: current.id, status: 'PENDING' },
          data: { status: 'REJECTED' },
        });
        for (const profile of profiles)
          await tx.notification.create({
            data: {
              userId: profile.userId,
              eventKey: 'client-cancel:' + current.id + ':' + profile.userId,
              title: 'Demande annulée par le client',
              message:
                current.pickupAddress +
                ' → ' +
                current.dropoffAddress +
                ' : aucune prise en charge à effectuer.',
            },
          });
        return changed;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 15000 },
    );
    res.json({ shipment });
  } catch (error) {
    report(error, res, next);
  }
};

export const clientAddresses: RequestHandler = async (req, res, next) => {
  try {
    if (req.method === 'GET') {
      res.json({
        addresses: await prisma.clientAddress.findMany({
          where: { userId: res.locals.user.id },
          orderBy: [{ label: 'asc' }, { id: 'asc' }],
        }),
      });
      return;
    }
    const input = addressSchema.safeParse(req.body);
    if (!input.success) {
      res.status(400).json({ error: { message: 'Indiquez un nom et une adresse valides.' } });
      return;
    }
    const address = await prisma.$transaction(
      async (tx) => {
        if ((await tx.clientAddress.count({ where: { userId: res.locals.user.id } })) >= 30)
          throw new ClientError(409, 'Vous pouvez enregistrer jusqu’à 30 adresses.');
        return tx.clientAddress.create({ data: { ...input.data, userId: res.locals.user.id } });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    res.status(201).json({ address });
  } catch (error) {
    report(error, res, next);
  }
};
export const deleteClientAddress: RequestHandler = async (req, res, next) => {
  const id = idSchema.safeParse(req.params.id);
  if (!id.success) {
    res.status(400).json({ error: { message: 'Adresse invalide.' } });
    return;
  }
  try {
    const removed = await prisma.clientAddress.deleteMany({
      where: { id: id.data, userId: res.locals.user.id },
    });
    if (!removed.count) {
      res.status(404).json({ error: { message: 'Adresse introuvable.' } });
      return;
    }
    res.json({ removed: true });
  } catch (error) {
    next(error);
  }
};

export const assignedContact: RequestHandler = async (req, res, next) => {
  const id = idSchema.safeParse(req.params.id);
  if (!id.success) {
    res.status(400).json({ error: { message: 'Demande invalide.' } });
    return;
  }
  try {
    const shipment = await prisma.shipment.findFirst({
      where: {
        id: id.data,
        clientId: res.locals.user.id,
        status: { in: ['ACCEPTED', 'IN_TRANSIT', 'DELIVERED'] },
      },
      select: {
        acceptedQuote: {
          select: { carrier: { select: { companyName: true, user: { select: { phone: true } } } } },
        },
      },
    });
    if (!shipment?.acceptedQuote) {
      res
        .status(404)
        .json({ error: { message: 'Contact disponible après attribution de votre transport.' } });
      return;
    }
    res.json({
      name: shipment.acceptedQuote.carrier.companyName,
      phone: shipment.acceptedQuote.carrier.user.phone,
    });
  } catch (error) {
    next(error);
  }
};

export const clientMonthlyStatement: RequestHandler = async (req, res, next) => {
  const input = z
    .string()
    .regex(/^20\d{2}-(0[1-9]|1[0-2])$/)
    .safeParse(req.query.month);
  if (!input.success) {
    res.status(400).json({ error: { message: 'Choisissez un mois valide.' } });
    return;
  }
  try {
    // Filter by authenticated client ownership, never by a shared company name.
    const rows = await prisma.shipment.findMany({
      where: {
        clientId: res.locals.user.id,
        billing: { month: input.data },
        status: { not: 'CANCELLED' },
        acceptedQuoteId: { not: null },
      },
      orderBy: [{ pickupDate: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        pickupAddress: true,
        dropoffAddress: true,
        pickupDate: true,
        status: true,
        acceptedQuote: { select: { price: true, currency: true } },
        billing: { select: { companyName: true, month: true, dueDate: true, paidAt: true } },
      },
    });
    const totals = new Map<
      string,
      { delivered: Prisma.Decimal; paid: Prisma.Decimal; unpaid: Prisma.Decimal }
    >();
    for (const row of rows) {
      if (row.status !== 'DELIVERED' || !row.acceptedQuote) continue;
      const { currency, price } = row.acceptedQuote;
      const sum = totals.get(currency) ?? {
        delivered: new Prisma.Decimal(0),
        paid: new Prisma.Decimal(0),
        unpaid: new Prisma.Decimal(0),
      };
      sum.delivered = sum.delivered.add(price);
      if (row.billing?.paidAt) sum.paid = sum.paid.add(price);
      else sum.unpaid = sum.unpaid.add(price);
      totals.set(currency, sum);
    }
    res.json({
      month: input.data,
      shipments: rows,
      totals: [...totals].map(([currency, sum]) => ({
        currency,
        delivered: sum.delivered.toFixed(2),
        paid: sum.paid.toFixed(2),
        unpaid: sum.unpaid.toFixed(2),
      })),
    });
  } catch (error) {
    next(error);
  }
};
