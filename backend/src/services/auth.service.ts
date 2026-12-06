import bcrypt from 'bcryptjs';
import jwt, { SignOptions } from 'jsonwebtoken';
import { z } from 'zod';
import { prisma } from '../lib/prisma';

export const registrationSchema = z
  .object({
    email: z
      .string()
      .trim()
      .email()
      .max(254)
      .transform((value) => value.toLowerCase()),
    password: z
      .string()
      .min(12)
      .max(72)
      .refine((value) => Buffer.byteLength(value, 'utf8') <= 72),
    firstName: z.string().trim().min(1).max(100),
    lastName: z.string().trim().min(1).max(100),
    phone: z
      .string()
      .trim()
      .min(8)
      .max(30)
      .regex(/^\+?[0-9 ().-]+$/)
      .refine((value) => {
        const digits = value.replace(/\D/g, '').replace(/^00/, '');
        return /^[1-9]\d{7,14}$/.test(digits);
      }, 'Numéro de téléphone invalide.')
      .transform((value) => {
        const digits = value.replace(/\D/g, '');
        return value.startsWith('+')
          ? '+' + digits
          : digits.startsWith('00')
            ? '+' + digits.slice(2)
            : digits;
      }),
    role: z.enum(['CLIENT', 'CARRIER']).default('CLIENT'),
    companyName: z.string().trim().min(1).max(160).optional(),
    licenseNumber: z.string().trim().min(1).max(100).optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.role === 'CARRIER' && (!value.companyName || !value.licenseNumber)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Entreprise et licence requises.',
        path: ['companyName'],
      });
    }
  });

export const loginSchema = z
  .object({
    email: z
      .string()
      .trim()
      .email()
      .max(254)
      .transform((value) => value.toLowerCase()),
    password: z
      .string()
      .min(1)
      .max(72)
      .refine((value) => Buffer.byteLength(value, 'utf8') <= 72),
  })
  .strict();

export const publicUserSelect = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  phone: true,
  role: true,
  carrierProfile: {
    select: { id: true, companyName: true, licenseNumber: true, isVerified: true },
  },
} as const;

export function jwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32)
    throw new Error('JWT_SECRET doit contenir au moins 32 octets.');
  return secret;
}

export function createToken(userId: string): string {
  return jwt.sign({}, jwtSecret(), {
    algorithm: 'HS256',
    subject: userId,
    issuer: 'transportgo',
    audience: 'transportgo-web',
    expiresIn: (process.env.JWT_EXPIRES_IN ?? '7d') as SignOptions['expiresIn'],
  });
}

export async function register(input: z.infer<typeof registrationSchema>) {
  const passwordHash = await bcrypt.hash(input.password, 12);
  const { email, firstName, lastName, phone, role } = input;
  return prisma.user.create({
    data: {
      email,
      firstName,
      lastName,
      phone,
      role,
      passwordHash,
      ...(role === 'CARRIER'
        ? {
            carrierProfile: {
              create: {
                companyName: input.companyName!,
                licenseNumber: input.licenseNumber!,
              },
            },
          }
        : {}),
    },
    select: publicUserSelect,
  });
}

// Un hachage valide évite de distinguer un compte absent par une réponse immédiate.
const dummyHash = bcrypt.hashSync('transportgo-absent-account', 12);
export async function login(input: z.infer<typeof loginSchema>) {
  const user = await prisma.user.findUnique({ where: { email: input.email } });
  const valid = await bcrypt.compare(input.password, user?.passwordHash ?? dummyHash);
  if (!user || !valid) return null;
  return prisma.user.findUnique({ where: { id: user.id }, select: publicUserSelect });
}
