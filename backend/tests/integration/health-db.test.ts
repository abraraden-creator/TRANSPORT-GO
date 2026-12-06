import request from 'supertest';
import { app } from '../../src/app';
import { prisma } from '../../src/lib/prisma';

describe('Connexion réelle à PostgreSQL', () => {
  afterAll(async () => prisma.$disconnect());

  it('exécute SELECT 1 sur la base de test', async () => {
    const response = await request(app).get('/health/db');
    expect(response.status).toBe(200);
    expect(response.body.database).toBe('ok');
  });

  it('retrouve les tables du schéma migré', async () => {
    await expect(prisma.user.count()).resolves.toBeGreaterThanOrEqual(0);
    await expect(prisma.shipment.count()).resolves.toBeGreaterThanOrEqual(0);
  });
});
