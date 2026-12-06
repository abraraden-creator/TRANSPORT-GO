const { resolve } = require('node:path');
require('dotenv').config({ path: resolve(__dirname, '../../.env.test'), override: true });

module.exports = async function verifyTestDatabase() {
  const url = new URL(process.env.DATABASE_URL);
  if (url.pathname !== '/transportgo_test' || !['localhost', '127.0.0.1'].includes(url.hostname)) throw new Error('Les contrôles exigent exactement la base locale transportgo_test.');
  url.hostname = '127.0.0.1'; url.searchParams.set('connect_timeout', '20'); url.searchParams.set('connection_limit', '1');
  const { PrismaClient } = require('@prisma/client');
  const client = new PrismaClient({ datasources: { db: { url: url.toString() } } });
  try { await client.$queryRaw`SELECT 1`; }
  catch { throw new Error('PostgreSQL de test ne répond pas au contrôle SQL. Attendez son démarrage puis relancez ; aucune suite métier n’a été lancée.'); }
  finally { await client.$disconnect(); }
};
if (require.main === module) module.exports().then(() => console.log('Contrôle SQL transportgo_test : OK')).catch(error => { console.error(error.message); process.exitCode = 1; });
