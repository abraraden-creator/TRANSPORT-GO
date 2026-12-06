import { carrierClientContact } from '../controllers/carrier-contact.controller';
import { companyRequests, decideCompanyRequest } from '../controllers/company-requests.controller';
import {
  assignMonthlyBilling,
  removeMonthlyBilling,
  getMonthlyBilling,
  receiveMonthlyPayment,
} from '../controllers/monthly-billing.controller';
import { getDeliveryBook } from '../controllers/delivery.controller';
import { tracking, receivedReviews } from '../controllers/tracking.controller';
import { postVehicle } from '../controllers/vehicle.controller';
import { updateTransport } from '../controllers/transport.controller';
import { Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth';
import { getCarrierDashboard, postOffer } from '../controllers/carrier.controller';

import {
  listCarrierClients,
  inviteCarrierClient,
  removeCarrierClient,
} from '../controllers/client-links.controller';

export const carrierRoutes = Router();
carrierRoutes.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
carrierRoutes.use(authenticate, requireRole('CARRIER'));
carrierRoutes.get('/dashboard', getCarrierDashboard);
carrierRoutes.get('/shipments/:id/client-contact', carrierClientContact);
carrierRoutes.get('/delivery-book', getDeliveryBook);
carrierRoutes.post('/shipments/:id/quotes', postOffer);

carrierRoutes.post('/shipments/:id/progress', updateTransport);

carrierRoutes.post('/vehicles', postVehicle);
carrierRoutes.patch('/vehicles/:id', postVehicle);

carrierRoutes.get('/reviews', receivedReviews);
carrierRoutes.get('/shipments/:id/location', tracking);
carrierRoutes.post('/shipments/:id/location', tracking);
carrierRoutes.delete('/shipments/:id/location', tracking);

carrierRoutes.put('/shipments/:id/billing', assignMonthlyBilling);
carrierRoutes.delete('/shipments/:id/billing', removeMonthlyBilling);
carrierRoutes.get('/monthly-billing', getMonthlyBilling);
carrierRoutes.post('/monthly-payments', receiveMonthlyPayment);

carrierRoutes.get('/clients', listCarrierClients);
carrierRoutes.post('/clients', inviteCarrierClient);
carrierRoutes.delete('/clients/:id', removeCarrierClient);

carrierRoutes.get('/company-requests', companyRequests);
carrierRoutes.post('/shipments/:id/company-decision', decideCompanyRequest);
