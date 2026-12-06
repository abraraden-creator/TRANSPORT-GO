import { createRateLimiter } from '../middleware/rate-limit';
import { Router } from 'express';
import { loginUser, registerUser } from '../controllers/auth.controller';
import { authenticate } from '../middleware/auth';

export const authRoutes = Router();
authRoutes.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
authRoutes.post('/register', createRateLimiter({ limit: 30, windowMs: 3600000 }), registerUser);
authRoutes.post('/login', createRateLimiter({ limit: 30, windowMs: 900000 }), loginUser);
authRoutes.get('/me', authenticate, (_req, res) => {
  res.json({ user: res.locals.user });
});
