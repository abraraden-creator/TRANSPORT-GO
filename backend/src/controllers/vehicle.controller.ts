import { RequestHandler } from 'express';
import { z } from 'zod';
import { CarrierError } from '../services/carrier.service';
import { saveVehicle, vehicleInput, vehicleChange } from '../services/vehicle.service';
export const postVehicle: RequestHandler = async (req, res, next) => {
  const editing = req.method === 'PATCH';
  const id = z.string().uuid().safeParse(req.params.id);
  const input = (editing ? vehicleChange : vehicleInput).safeParse(req.body);
  if (!input.success || (editing && !id.success)) {
    res
      .status(400)
      .json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Vérifiez le type, l’immatriculation et les capacités positives du véhicule.',
        },
      });
    return;
  }
  try {
    const vehicle = await saveVehicle(
      res.locals.user.id,
      input.data,
      editing && id.success ? id.data : undefined,
    );
    res.status(editing ? 200 : 201).json({ vehicle });
  } catch (error) {
    if (error instanceof CarrierError)
      res.status(error.status).json({ error: { code: error.code, message: error.message } });
    else next(error);
  }
};
