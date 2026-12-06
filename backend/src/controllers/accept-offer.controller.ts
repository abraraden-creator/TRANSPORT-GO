import { RequestHandler } from 'express';
import { z } from 'zod';
import { acceptOffer } from '../services/accept-offer.service';
import { CarrierError } from '../services/carrier.service';

export const postAcceptOffer: RequestHandler = async (req, res, next) => {
  const ids = z.object({ id: z.string().uuid(), quoteId: z.string().uuid() }).safeParse(req.params);
  const body = z
    .object({})
    .strict()
    .safeParse(req.body ?? {});
  if (!ids.success || !body.success) {
    res
      .status(400)
      .json({ error: { code: 'VALIDATION_ERROR', message: 'Demande d’acceptation invalide.' } });
    return;
  }
  try {
    res.json({ shipment: await acceptOffer(res.locals.user.id, ids.data.id, ids.data.quoteId) });
  } catch (error) {
    if (error instanceof CarrierError)
      res.status(error.status).json({ error: { code: error.code, message: error.message } });
    else next(error);
  }
};
