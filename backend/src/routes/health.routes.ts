import { Router } from 'express';
import { databaseHealth } from '../controllers/health.controller';

export const healthRoutes = Router();
healthRoutes.get('/db', databaseHealth);
