import { Request, Response } from 'express';
import { checkDatabase } from '../services/health.service';

export async function databaseHealth(_req: Request, res: Response): Promise<void> {
  try {
    await checkDatabase();
    res.json({ status: 'ok', database: 'ok' });
  } catch {
    res.status(503).json({
      error: { code: 'DATABASE_UNAVAILABLE', message: 'La base de données est indisponible.' },
    });
  }
}
