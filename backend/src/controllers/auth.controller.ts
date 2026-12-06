import { RequestHandler } from 'express';
import { Prisma } from '@prisma/client';
import {
  createToken,
  login,
  loginSchema,
  register,
  registrationSchema,
} from '../services/auth.service';

export const registerUser: RequestHandler = async (req, res, next) => {
  const input = registrationSchema.safeParse(req.body);
  if (!input.success) {
    res
      .status(400)
      .json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Informations d’inscription invalides.',
          details: input.error.flatten(),
        },
      });
    return;
  }
  try {
    const user = await register(input.data);
    res.status(201).json({ user, token: createToken(user.id) });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      res
        .status(409)
        .json({ error: { code: 'EMAIL_IN_USE', message: 'Cette adresse est déjà utilisée.' } });
    } else {
      next(error);
    }
  }
};

export const loginUser: RequestHandler = async (req, res, next) => {
  const input = loginSchema.safeParse(req.body);
  if (!input.success) {
    res
      .status(400)
      .json({
        error: { code: 'VALIDATION_ERROR', message: 'Informations de connexion invalides.' },
      });
    return;
  }
  try {
    const user = await login(input.data);
    if (!user) {
      res
        .status(401)
        .json({
          error: { code: 'INVALID_CREDENTIALS', message: 'Adresse ou mot de passe incorrect.' },
        });
      return;
    }
    res.json({ user, token: createToken(user.id) });
  } catch (error) {
    next(error);
  }
};
