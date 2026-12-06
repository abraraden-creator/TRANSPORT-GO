import request from 'supertest';
import { Prisma } from '@prisma/client';
import { app } from '../src/app';
import { prisma } from '../src/lib/prisma';

describe('Indisponibilité de la base pendant la connexion', () => {
  afterEach(() => jest.restoreAllMocks());
  afterAll(async () => prisma.$disconnect());

  it.each(['P1001', 'P1002', 'P1008', 'P1017', 'P2024'])('explique une erreur de connexion %s sans exposer les détails', async (code) => {
    jest.spyOn(prisma.user, 'findUnique').mockRejectedValue(new Prisma.PrismaClientKnownRequestError('Détail privé de connexion', { code, clientVersion: 'test' }));
    const response = await request(app).post('/api/auth/login').send({ email: 'client@transportgo.test', password: 'test-password-123' });
    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('DATABASE_UNAVAILABLE');
    expect(response.body.error.message).toContain('Docker Desktop');
    expect(JSON.stringify(response.body)).not.toContain('Détail privé');
  });

  it('explique aussi l’échec du démarrage du client de base', async () => {
    jest.spyOn(prisma.user, 'findUnique').mockRejectedValue(new Prisma.PrismaClientInitializationError('Détail privé', 'test', 'P1001'));
    const response = await request(app).post('/api/auth/login').send({ email: 'client@transportgo.test', password: 'test-password-123' });
    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe('DATABASE_UNAVAILABLE');
  });

  it('conserve une erreur générique pour les autres défaillances', async () => {
    jest.spyOn(prisma.user, 'findUnique').mockRejectedValue(new Error('Détail privé'));
    const response = await request(app).post('/api/auth/login').send({ email: 'client@transportgo.test', password: 'test-password-123' });
    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(response.body)).not.toContain('Détail privé');
  });
});
