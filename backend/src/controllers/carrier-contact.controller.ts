import { RequestHandler } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';

export const carrierClientContact: RequestHandler = async (req, res, next) => {
  const id = z.string().uuid().safeParse(req.params.id);
  if (!id.success) {
    res.status(400).json({ error: { message: 'Mission invalide.' } });
    return;
  }
  try {
    const shipment = await prisma.shipment.findFirst({
      where: {
        id: id.data,
        status: { in: ['ACCEPTED', 'IN_TRANSIT', 'DELIVERED'] },
        acceptedQuote: { status: 'ACCEPTED', carrier: { userId: res.locals.user.id } },
      },
      select: { client: { select: { firstName: true, lastName: true, phone: true } } },
    });
    if (!shipment) {
      res
        .status(404)
        .json({
          error: { message: 'Contact disponible uniquement pour vos missions attribuées.' },
        });
      return;
    }
    res.json({
      name: [shipment.client.firstName, shipment.client.lastName].join(' '),
      phone: shipment.client.phone,
    });
  } catch (error) {
    next(error);
  }
};
