import {
  changeClientShipment,
  cancelClientShipment,
  clientAddresses,
  deleteClientAddress,
  assignedContact,
  clientMonthlyStatement,
} from '../controllers/client-tools.controller';
import { tracking } from '../controllers/tracking.controller';
import { shipmentReview } from '../controllers/review.controller';
import { postAcceptOffer } from '../controllers/accept-offer.controller';
import { getClientOffers } from '../controllers/carrier.controller';
import { Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth';
import { getShipment, getShipments, submitShipment } from '../controllers/shipment.controller';

import { acceptCarrierClient } from '../controllers/client-links.controller';

export const shipmentRoutes = Router();
shipmentRoutes.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
shipmentRoutes.use(authenticate, requireRole('CLIENT'));
shipmentRoutes.post('/', submitShipment);
shipmentRoutes.get('/', getShipments);
shipmentRoutes.post('/connections/:id/accept', acceptCarrierClient);
shipmentRoutes.get('/addresses', clientAddresses);
shipmentRoutes.post('/addresses', clientAddresses);
shipmentRoutes.delete('/addresses/:id', deleteClientAddress);
shipmentRoutes.get('/monthly-statement', clientMonthlyStatement);
shipmentRoutes.patch('/:id', changeClientShipment);
shipmentRoutes.post('/:id/cancel', cancelClientShipment);
shipmentRoutes.get('/:id/contact', assignedContact);
shipmentRoutes.get('/:id', getShipment);

shipmentRoutes.get('/:id/quotes', getClientOffers);

shipmentRoutes.post('/:id/quotes/:quoteId/accept', postAcceptOffer);

shipmentRoutes.get('/:id/review', shipmentReview);
shipmentRoutes.post('/:id/review', shipmentReview);

shipmentRoutes.get('/:id/location', tracking);
