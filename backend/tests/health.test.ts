import request from 'supertest';
import { app } from '../src/app';

describe('Disponibilité de l’API', () => {
  it('confirme que le serveur répond', async () => {
    const response = await request(app).get('/health');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });
});
