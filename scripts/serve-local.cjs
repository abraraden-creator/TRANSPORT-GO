// Local preview of the last build, with the API in the same process.
const { existsSync } = require('node:fs');
const { join } = require('node:path');
const projectRoot = join(__dirname, '..');
const webRoot = join(projectRoot, 'frontend', 'dist');
const apiPath = join(projectRoot, 'backend', 'dist', 'app.js');
if (!existsSync(join(webRoot, 'index.html')) || !existsSync(apiPath)) {
  console.error('Compilez le projet avec npm.cmd run build avant le lancement local.');
  process.exit(1);
}
require('dotenv').config({ path: join(projectRoot, 'backend', '.env') });
// Match the IPv4-only PostgreSQL port published by the local Docker setup.
if (process.env.DATABASE_URL) {
  const localDatabase = new URL(process.env.DATABASE_URL);
  if (localDatabase.hostname === 'localhost') {
    localDatabase.hostname = '127.0.0.1';
    process.env.DATABASE_URL = localDatabase.toString();
  }
}
const express = require('express');
const { jwtSecret } = require(join(projectRoot, 'backend', 'dist', 'services', 'auth.service.js'));
jwtSecret();
const { app } = require(apiPath);
const localApp = express();
localApp.disable('x-powered-by');
localApp.use(require(join(projectRoot, 'backend', 'dist', 'middleware', 'http-security.js')).securityHeaders);
localApp.use('/assets', express.static(join(webRoot, 'assets'), { immutable: true, maxAge: '1y' }));
localApp.use(express.static(webRoot, {
  maxAge: 0,
  setHeaders(res, filePath) {
    if (filePath.endsWith('index.html')) res.setHeader('Cache-Control', 'no-store');
  },
}));
localApp.use(app);
const server = localApp.listen(5173, '127.0.0.1', () => {
  console.info('Transport Go disponible : http://127.0.0.1:5173/');
  console.info('Gardez cette fenetre ouverte. Pour arreter : Ctrl+C.');
});
server.on('error', (error) => {
  console.error(error.code === 'EADDRINUSE'
    ? 'Transport Go est deja lance sur le port 5173.'
    : 'Impossible de demarrer Transport Go : ' + error.message);
  process.exitCode = 1;
});
