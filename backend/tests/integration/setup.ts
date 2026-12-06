import { config } from 'dotenv';
import { resolve } from 'node:path';

config({ path: resolve(__dirname, '../../.env.test'), override: true });

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl || new URL(databaseUrl).pathname !== '/transportgo_test') {
  throw new Error('Les tests d’intégration exigent la base dédiée transportgo_test.');
}

const testUrl = new URL(databaseUrl);
if (testUrl.hostname === 'localhost') testUrl.hostname = '127.0.0.1';
testUrl.searchParams.set('connect_timeout', '20');
testUrl.searchParams.set('pool_timeout', '20');
testUrl.searchParams.set('connection_limit', '2');
process.env.DATABASE_URL = testUrl.toString();
