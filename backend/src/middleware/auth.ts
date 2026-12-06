import { RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { Role } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { jwtSecret, publicUserSelect } from '../services/auth.service';

export const authenticate: RequestHandler = async (req, res, next) => {
  const header = req.get('Authorization');
  if (!header?.startsWith('Bearer ')) {
    res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Connexion requise.' } });
    return;
  }
  let userId: string;
  try {
    const payload = jwt.verify(header.slice(7), jwtSecret(), {
      algorithms: ['HS256'],
      issuer: 'transportgo',
      audience: 'transportgo-web',
    });
    if (typeof payload === 'string' || !payload.sub) throw new Error('Invalid token');
    userId = payload.sub;
  } catch {
    res
      .status(401)
      .json({ error: { code: 'UNAUTHORIZED', message: 'Session invalide ou expirée.' } });
    return;
  }
  try {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: publicUserSelect });
    if (!user) {
      res
        .status(401)
        .json({ error: { code: 'UNAUTHORIZED', message: 'Session invalide ou expirée.' } });
      return;
    }
    res.locals.user = user;
    next();
  } catch (error) {
    next(error);
  }
};

export function requireRole(...roles: Role[]): RequestHandler {
  return (_req, res, next) => {
    if (!res.locals.user) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Connexion requise.' } });
    } else if (!roles.includes(res.locals.user.role)) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Accès non autorisé.' } });
    } else {
      next();
    }
  };
}
