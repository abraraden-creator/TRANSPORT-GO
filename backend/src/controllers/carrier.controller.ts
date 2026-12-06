import { RequestHandler } from 'express';
import { z } from 'zod';
import {
  CarrierError,
  carrierDashboard,
  clientOffers,
  offerSchema,
  sendOffer,
} from '../services/carrier.service';

function report(
  error: unknown,
  res: Parameters<RequestHandler>[1],
  next: Parameters<RequestHandler>[2],
) {
  if (error instanceof CarrierError)
    res.status(error.status).json({ error: { code: error.code, message: error.message } });
  else next(error);
}

export const getCarrierDashboard: RequestHandler = async (_req, res, next) => {
  try {
    res.json(await carrierDashboard(res.locals.user.id));
  } catch (error) {
    report(error, res, next);
  }
};

export const postOffer: RequestHandler = async (req, res, next) => {
  const id = z.string().uuid().safeParse(req.params.id);
  const input = offerSchema.safeParse(req.body);
  if (!id.success || !input.success) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Choisissez un véhicule et un prix entier positif en DJF.',
      },
    });
    return;
  }
  try {
    res.status(201).json({ quote: await sendOffer(res.locals.user.id, id.data, input.data) });
  } catch (error) {
    report(error, res, next);
  }
};

export const getClientOffers: RequestHandler = async (req, res, next) => {
  const id = z.string().uuid().safeParse(req.params.id);
  if (!id.success) {
    res
      .status(400)
      .json({ error: { code: 'VALIDATION_ERROR', message: 'Identifiant de demande invalide.' } });
    return;
  }
  try {
    res.json(await clientOffers(res.locals.user.id, id.data));
  } catch (error) {
    report(error, res, next);
  }
};
