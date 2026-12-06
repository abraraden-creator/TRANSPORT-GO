import 'dotenv/config';
import { app } from './app';
import { jwtSecret } from './services/auth.service';

jwtSecret();

const port = Number(process.env.PORT ?? 4000);
const host = process.env.API_HOST ?? '127.0.0.1';
app.listen(port, host, () => {
  console.info(`API TransportGo disponible sur http://${host}:${port}`);
});
