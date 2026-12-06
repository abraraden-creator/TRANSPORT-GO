import { RequestHandler } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';

const uuid = z.string().uuid();
function fail(res: Parameters<RequestHandler>[1], status: number, message: string) {
  res.status(status).json({ error: { message } });
}
export async function clientLinks(userId: string, email: string, invitationId?: string) {
  const connection = await prisma.carrierClient.findUnique({
    where: { clientId: userId },
    select: {
      carrierProfileId: true,
      companyName: true,
      carrierProfile: { select: { companyName: true } },
    },
  });
  const invitations = connection
    ? []
    : await prisma.carrierClient.findMany({
        where: {
          clientId: null,
          carrierProfile: { isVerified: true },
          OR: [{ email }, ...(invitationId ? [{ id: invitationId, email: null }] : [])],
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { id: true, companyName: true, carrierProfile: { select: { companyName: true } } },
      });
  return {
    connection: connection
      ? {
          carrierProfileId: connection.carrierProfileId,
          companyName: connection.companyName,
          carrierName: connection.carrierProfile.companyName,
        }
      : null,
    invitations: invitations.map((item) => ({
      id: item.id,
      companyName: item.companyName,
      carrierName: item.carrierProfile.companyName,
    })),
  };
}
export const listCarrierClients: RequestHandler = async (_req, res, next) => {
  try {
    const clients = await prisma.carrierClient.findMany({
      where: { carrierProfile: { userId: res.locals.user.id } },
      orderBy: [{ companyName: 'asc' }, { id: 'asc' }],
      select: { id: true, companyName: true, email: true, acceptedAt: true },
    });
    res.json({ clients });
  } catch (error) {
    next(error);
  }
};
export const inviteCarrierClient: RequestHandler = async (req, res, next) => {
  const input = z
    .object({
      email: z
        .string()
        .trim()
        .email()
        .max(254)
        .transform((value) => value.toLowerCase())
        .optional(),
      companyName: z.string().trim().min(1).max(160),
    })
    .strict()
    .safeParse(req.body);
  if (!input.success) {
    fail(res, 400, 'Indiquez le nom de l’entreprise.');
    return;
  }
  try {
    const profile = await prisma.carrierProfile.findUnique({
      where: { userId: res.locals.user.id },
      select: { id: true, isVerified: true },
    });
    if (!profile?.isVerified) {
      fail(res, 403, 'Votre profil transporteur doit être vérifié.');
      return;
    }
    const nameKey = input.data.companyName
      .normalize('NFKC')
      .replace(/\s+/g, ' ')
      .toLocaleLowerCase('fr');
    if (nameKey.length > 160) {
      fail(res, 400, 'Le nom de l’entreprise est trop long.');
      return;
    }
    const existing = await prisma.carrierClient.findFirst({
      where: {
        carrierProfileId: profile.id,
        companyName: { equals: input.data.companyName, mode: 'insensitive' },
      },
      select: { id: true },
    });
    if (existing) {
      fail(res, 409, 'Cette entreprise figure déjà dans votre liste.');
      return;
    }
    await prisma.carrierClient.create({
      data: {
        carrierProfileId: profile.id,
        ...input.data,
        nameKey: input.data.email ? null : nameKey,
      },
      select: { id: true },
    });
    res.status(201).json({ invited: true });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
      fail(res, 409, 'Cette entreprise figure déjà dans votre liste.');
    else next(error);
  }
};
export const removeCarrierClient: RequestHandler = async (req, res, next) => {
  const id = uuid.safeParse(req.params.id);
  if (!id.success) {
    fail(res, 400, 'Autorisation invalide.');
    return;
  }
  try {
    const removed = await prisma.carrierClient.deleteMany({
      where: { id: id.data, carrierProfile: { userId: res.locals.user.id } },
    });
    if (!removed.count) {
      fail(res, 404, 'Autorisation introuvable.');
      return;
    }
    res.json({ removed: true });
  } catch (error) {
    next(error);
  }
};
export const acceptCarrierClient: RequestHandler = async (req, res, next) => {
  const id = uuid.safeParse(req.params.id);
  if (!id.success) {
    fail(res, 400, 'Invitation invalide.');
    return;
  }
  try {
    const result = await prisma.$transaction(
      async (tx) => {
        const invitation = await tx.carrierClient.findFirst({
          where: {
            id: id.data,
            OR: [{ email: res.locals.user.email }, { email: null }],
            carrierProfile: { isVerified: true },
          },
        });
        if (!invitation || (invitation.clientId && invitation.clientId !== res.locals.user.id))
          return 404;
        if (invitation.clientId === res.locals.user.id) return 200;
        const existing = await tx.carrierClient.findUnique({
          where: { clientId: res.locals.user.id },
        });
        if (existing) return 409;
        await tx.carrierClient.update({
          where: { id: invitation.id },
          data: { clientId: res.locals.user.id, acceptedAt: new Date() },
        });
        return 200;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    if (result === 404) {
      fail(res, 404, 'Cette invitation ne correspond pas à votre compte ou a été retirée.');
      return;
    }
    if (result === 409) {
      fail(res, 409, 'Votre compte est déjà rattaché à un transporteur.');
      return;
    }
    res.json({ accepted: true });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      ['P2002', 'P2034'].includes(error.code)
    )
      fail(res, 409, 'L’autorisation vient de changer. Actualisez votre espace.');
    else next(error);
  }
};
