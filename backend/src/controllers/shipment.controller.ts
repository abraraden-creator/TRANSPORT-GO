import { RequestHandler } from 'express';
import { Prisma } from '@prisma/client';
import { clientLinks } from './client-links.controller';
import { z } from 'zod';
import {
  ShipmentRoutingError,
  createShipment,
  findShipment,
  listShipments,
  shipmentSchema,
} from '../services/shipment.service';

export const submitShipment: RequestHandler = async (req, res, next) => {
  const input = shipmentSchema.safeParse(req.body);
  if (!input.success) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Vérifiez les informations de la demande.',
        details: input.error.flatten(),
      },
    });
    return;
  }
  try {
    const shipment = await createShipment(res.locals.user.id, input.data);
    res.status(201).json({ shipment });
  } catch (error) {
    if (error instanceof ShipmentRoutingError)
      res.status(409).json({ error: { code: 'ROUTING_CHANGED', message: error.message } });
    else if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034')
      res.status(409).json({
        error: {
          code: 'ROUTING_CHANGED',
          message: 'L’autorisation a changé. Actualisez avant de réessayer.',
        },
      });
    else next(error);
  }
};

export const getShipments: RequestHandler = async (req, res, next) => {
  try {
    const invitation = z.string().uuid().optional().safeParse(req.query.invitation);
    if (!invitation.success) {
      res.status(400).json({ error: { message: 'Lien entreprise invalide.' } });
      return;
    }
    const [shipments, links] = await Promise.all([
      listShipments(res.locals.user.id),
      clientLinks(res.locals.user.id, res.locals.user.email, invitation.data),
    ]);
    res.json({ shipments, ...links });
  } catch (error) {
    next(error);
  }
};

export const getShipment: RequestHandler = async (req, res, next) => {
  const id = z.string().uuid().safeParse(req.params.id);
  if (!id.success) {
    res
      .status(400)
      .json({ error: { code: 'VALIDATION_ERROR', message: 'Identifiant de demande invalide.' } });
    return;
  }
  try {
    const shipment = await findShipment(res.locals.user.id, id.data);
    if (!shipment) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Demande introuvable.' } });
      return;
    }
    res.json({ shipment });
  } catch (error) {
    next(error);
  }
};
