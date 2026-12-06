import { RequestHandler } from 'express';

/** In-process protection for this single-server installation. Never trust client-supplied IP headers. */
export function createRateLimiter({
  limit,
  windowMs,
  maxKeys = 10000,
}: {
  limit: number;
  windowMs: number;
  maxKeys?: number;
}): RequestHandler {
  const buckets = new Map<string, { count: number; expires: number }>();
  let nextCleanup = 0;
  return (req, res, next) => {
    const now = Date.now();
    if (now >= nextCleanup) {
      for (const [key, bucket] of buckets) if (bucket.expires <= now) buckets.delete(key);
      nextCleanup = now + Math.min(windowMs, 60000);
    }
    const key = req.ip ?? req.socket.remoteAddress ?? 'unknown';
    let bucket = buckets.get(key);
    if (!bucket || bucket.expires <= now) {
      if (!bucket && buckets.size >= maxKeys) {
        res.set('Retry-After', '60');
        res
          .status(429)
          .json({
            error: {
              code: 'TOO_MANY_REQUESTS',
              message: 'Trop de tentatives. Réessayez dans une minute.',
            },
          });
        return;
      }
      bucket = { count: 0, expires: now + windowMs };
      buckets.set(key, bucket);
    }
    if (bucket.count >= limit) {
      res.set('Retry-After', String(Math.max(1, Math.ceil((bucket.expires - now) / 1000))));
      res
        .status(429)
        .json({
          error: {
            code: 'TOO_MANY_REQUESTS',
            message: 'Trop de tentatives. Patientez avant de réessayer.',
          },
        });
      return;
    }
    bucket.count++;
    next();
  };
}
