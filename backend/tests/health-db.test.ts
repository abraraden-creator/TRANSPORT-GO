import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/lib/prisma';

describe('Disponibilité de PostgreSQL', () => {
  afterEach(() => jest.restoreAllMocks());
  afterAll(async () => prisma.$disconnect());

  it('confirme une requête réussie sans exposer de détails techniques', async () => {
    const query = jest.spyOn(prisma, '$queryRaw').mockResolvedValue([{ value: 1 }]);
    const response = await request(app).get('/health/db');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok', database: 'ok' });
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('renvoie une erreur homogène lorsque PostgreSQL est inaccessible', async () => {
    jest.spyOn(prisma, '$queryRaw').mockRejectedValue(new Error('Détail interne sensible'));
    const response = await request(app).get('/health/db');
    expect(response.status).toBe(503);
    expect(response.body).toEqual({
      error: { code: 'DATABASE_UNAVAILABLE', message: 'La base de données est indisponible.' },
    });
  });
});
