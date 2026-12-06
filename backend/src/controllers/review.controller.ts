import { RequestHandler } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';

const reviewInput = z
  .object({
    rating: z.number().int().min(1).max(5),
    comment: z.string().trim().max(2000).optional(),
  })
  .strict();
const select = { id: true, rating: true, comment: true, createdAt: true } as const;
export const shipmentReview: RequestHandler = async (req, res, next) => {
  const id = z.string().uuid().safeParse(req.params.id);
  const input = reviewInput.safeParse(req.body);
  if (!id.success || (req.method === 'POST' && !input.success)) {
    res
      .status(400)
      .json({
        error: {
          message: 'Choisissez une note de 1 à 5 et un commentaire de 2 000 caractères maximum.',
        },
      });
    return;
  }
  try {
    const shipment = await prisma.shipment.findFirst({
      where: { id: id.data, clientId: res.locals.user.id },
      include: {
        acceptedQuote: { include: { carrier: { select: { userId: true, companyName: true } } } },
      },
    });
    if (!shipment) {
      res.status(404).json({ error: { message: 'Demande introuvable.' } });
      return;
    }
    if (shipment.status !== 'DELIVERED' || shipment.acceptedQuote?.status !== 'ACCEPTED') {
      res
        .status(409)
        .json({ error: { message: 'Vous pouvez laisser un avis après la livraison uniquement.' } });
      return;
    }
    if (req.method === 'GET') {
      const review = await prisma.review.findUnique({
        where: { shipmentId_authorId: { shipmentId: id.data, authorId: res.locals.user.id } },
        select,
      });
      res.json({ review, companyName: shipment.acceptedQuote.carrier.companyName });
      return;
    }
    if (!input.success) return;
    const review = await prisma.review.create({
      data: {
        shipmentId: id.data,
        authorId: res.locals.user.id,
        targetId: shipment.acceptedQuote.carrier.userId,
        rating: input.data.rating,
        comment: input.data.comment || null,
      },
      select,
    });
    res.status(201).json({ review });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      res
        .status(409)
        .json({
          error: {
            message:
              'Vous avez déjà laissé un avis pour cette livraison. Actualisez pour le consulter.',
          },
        });
    } else next(error);
  }
};
