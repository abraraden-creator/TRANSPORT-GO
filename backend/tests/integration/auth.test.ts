import request from 'supertest';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { app } from '../../src/app';
import { prisma } from '../../src/lib/prisma';
import { authenticate, requireRole } from '../../src/middleware/auth';
import express from 'express';

const emails: string[] = [];
const password = 'TransportGo-test-2026!';
function account(role = 'CLIENT') {
  const email = `auth-${randomUUID()}@transportgo.test`;
  emails.push(email);
  return { email, password, firstName: 'Amina', lastName: 'Test', phone: '+25377000000', role };
}

describe('Authentification sur PostgreSQL', () => {
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
    await prisma.$disconnect();
  });

  it('inscrit un client, hache son mot de passe, puis permet la connexion et /me', async () => {
    const input = account();
    const registered = await request(app).post('/api/auth/register').send(input);
    expect(registered.status).toBe(201);
    expect(registered.body.user.role).toBe('CLIENT');
    expect(registered.body.user.passwordHash).toBeUndefined();
    const stored = await prisma.user.findUniqueOrThrow({ where: { email: input.email } });
    expect(stored.passwordHash).not.toBe(password);
    const logged = await request(app)
      .post('/api/auth/login')
      .send({ email: input.email.toUpperCase(), password });
    expect(logged.status).toBe(200);
    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${logged.body.token}`);
    expect(me.status).toBe(200);
    expect(me.body.user.id).toBe(stored.id);
    expect(me.body.user.passwordHash).toBeUndefined();
    expect((await request(app).post('/api/auth/register').send(input)).status).toBe(409);
  });

  it('crée le profil transporteur sans lui attribuer une vérification', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ ...account('CARRIER'), companyName: 'Fret Test', licenseNumber: 'TEST-001' });
    expect(response.status).toBe(201);
    expect(response.body.user.carrierProfile.isVerified).toBe(false);
  });

  it('refuse les administrateurs publics, les profils incomplets et les mots de passe trop courts', async () => {
    expect((await request(app).post('/api/auth/register').send(account('ADMIN'))).status).toBe(400);
    expect((await request(app).post('/api/auth/register').send(account('CARRIER'))).status).toBe(
      400,
    );
    expect(
      (
        await request(app)
          .post('/api/auth/register')
          .send({ ...account(), password: 'court' })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .post('/api/auth/register')
          .send({ ...account(), password: 'é'.repeat(40) })
      ).status,
    ).toBe(400);
  });

  it('refuse une mauvaise connexion, les jetons absents, falsifiés et expirés', async () => {
    const input = account();
    const registered = await request(app).post('/api/auth/register').send(input);
    expect(
      (
        await request(app)
          .post('/api/auth/login')
          .send({ email: input.email, password: 'incorrect' })
      ).status,
    ).toBe(401);
    expect(
      (
        await request(app)
          .post('/api/auth/login')
          .send({ email: 'absent@transportgo.test', password })
      ).status,
    ).toBe(401);
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    expect(
      (await request(app).get('/api/auth/me').set('Authorization', 'Bearer faux')).status,
    ).toBe(401);
    const expired = jwt.sign({}, process.env.JWT_SECRET!, {
      subject: registered.body.user.id,
      expiresIn: -1,
      issuer: 'transportgo',
      audience: 'transportgo-web',
    });
    expect(
      (await request(app).get('/api/auth/me').set('Authorization', `Bearer ${expired}`)).status,
    ).toBe(401);
  });

  it('contrôle le rôle courant et refuse un jeton après suppression du compte', async () => {
    const registered = await request(app).post('/api/auth/register').send(account());
    const protectedApp = express();
    protectedApp.get('/admin', authenticate, requireRole('ADMIN'), (_req, res) => {
      res.sendStatus(200);
    });
    const authorization = `Bearer ${registered.body.token}`;
    expect(
      (await request(protectedApp).get('/admin').set('Authorization', authorization)).status,
    ).toBe(403);
    await prisma.user.update({ where: { id: registered.body.user.id }, data: { role: 'ADMIN' } });
    expect(
      (await request(protectedApp).get('/admin').set('Authorization', authorization)).status,
    ).toBe(200);
    await prisma.user.delete({ where: { id: registered.body.user.id } });
    expect(
      (await request(app).get('/api/auth/me').set('Authorization', authorization)).status,
    ).toBe(401);
  });
});
