import express from 'express';
import request from 'supertest';
import { createRateLimiter } from '../src/middleware/rate-limit';
import { redactedRequestPath, securityHeaders } from '../src/middleware/http-security';
import { registrationSchema } from '../src/services/auth.service';

afterEach(() => jest.restoreAllMocks());
it('limite les tentatives, ignore les en-têtes IP forgés et autorise après expiration', async () => {
  let now = 100000;
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  const app = express();
  app.post('/login', createRateLimiter({ limit: 2, windowMs: 60000 }), (_req, res) =>
    res.sendStatus(204),
  );
  expect((await request(app).post('/login')).status).toBe(204);
  expect((await request(app).post('/login').set('X-Forwarded-For', '1.2.3.4')).status).toBe(204);
  const denied = await request(app).post('/login').set('X-Forwarded-For', '5.6.7.8');
  expect(denied.status).toBe(429);
  expect(denied.headers['retry-after']).toBe('60');
  now += 60001;
  expect((await request(app).post('/login')).status).toBe(204);
});
it('borne la mémoire du limiteur et libère les clés expirées', async () => {
  let now = 100000;
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  const app = express();
  app.set('trust proxy', 1); // Only this isolated test uses controlled proxy IPs.
  app.get('/', createRateLimiter({ limit: 2, windowMs: 60000, maxKeys: 1 }), (_req, res) =>
    res.sendStatus(204),
  );
  expect((await request(app).get('/').set('X-Forwarded-For', '1.2.3.4')).status).toBe(204);
  expect((await request(app).get('/').set('X-Forwarded-For', '5.6.7.8')).status).toBe(429);
  now += 60001;
  expect((await request(app).get('/').set('X-Forwarded-For', '5.6.7.8')).status).toBe(204);
});
it('masque les liens privés et les identifiants dans les journaux', () => {
  expect(redactedRequestPath('/api/shipments?invitation=private-secret')).toBe('/api/shipments');
  expect(
    redactedRequestPath(
      '/api/shipments/connections/90a68b14-5f57-440b-9a3f-831f1a20c520/accept?x=y',
    ),
  ).toBe('/api/shipments/connections/:id/accept');
  expect(redactedRequestPath('/health\r\n/db')).toBe('/health/db');
});
it('protège les réponses sans empêcher le GPS ou les images du chargement', async () => {
  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.get('/', (_req, res) => res.json({ ok: true }));
  const response = await request(app).get('/');
  expect(response.headers['x-powered-by']).toBeUndefined();
  expect(response.headers['x-content-type-options']).toBe('nosniff');
  expect(response.headers['x-frame-options']).toBe('DENY');
  expect(response.headers['referrer-policy']).toBe('no-referrer');
  expect(response.headers['content-security-policy']).toContain("frame-ancestors 'none'");
});
it('refuse les téléphones inexploitables et normalise les formats usuels', () => {
  const base = {
    email: 'client@example.test',
    password: 'password-for-test',
    firstName: 'Test',
    lastName: 'Client',
    role: 'CLIENT',
  };
  for (const phone of ['abcdefghi', '123', '00000000', '+253ext77112233'])
    expect(registrationSchema.safeParse({ ...base, phone }).success).toBe(false);
  expect(registrationSchema.parse({ ...base, phone: '+253 77 11 22 33' }).phone).toBe(
    '+25377112233',
  );
  expect(registrationSchema.parse({ ...base, phone: '00253 77 11 22 33' }).phone).toBe(
    '+25377112233',
  );
  expect(registrationSchema.parse({ ...base, phone: '77112233' }).phone).toBe('77112233');
});
