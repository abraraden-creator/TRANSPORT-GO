import { config } from 'dotenv';
import { dirname, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

config({ path: resolve(__dirname, '../.env.test'), override: true });
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl || new URL(databaseUrl).pathname !== '/transportgo_test') {
  throw new Error('La migration des tests exige une URL vers la base transportgo_test.');
}
const testUrl = new URL(databaseUrl);
if (testUrl.hostname === 'localhost') testUrl.hostname = '127.0.0.1';
process.env.DATABASE_URL = testUrl.toString();
const prismaCli = resolve(dirname(require.resolve('prisma/package.json')), 'build/index.js');
const result = spawnSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
  stdio: 'inherit',
  env: process.env,
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
