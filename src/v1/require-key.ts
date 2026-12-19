import { createHash, timingSafeEqual } from 'node:crypto';
import { RequestHandler } from 'express';

// Hashing gives both sides the same length, which timingSafeEqual requires.
const digest = (value: string) => createHash('sha256').update(value).digest();

/**
 * Lets a request through only with `Authorization: Bearer <TMB_WIDGET_KEY>`.
 * With no key configured everything is refused, so a missing variable can't
 * leave the endpoint open.
 */
const requireKey: RequestHandler = (req, res, next) => {
  res.set('Cache-Control', 'no-store');

  const key = process.env.TMB_WIDGET_KEY;
  if (!key) {
    console.error('🚌 TMB Api - TMB_WIDGET_KEY must be set');
    res.status(503).json({ error: 'The widget key is not configured' });
    return;
  }

  const sent = /^Bearer +(\S+)$/i.exec(req.get('authorization') ?? '')?.[1];
  if (!sent || !timingSafeEqual(digest(sent), digest(key))) {
    res.set('WWW-Authenticate', 'Bearer').status(401).json({ error: 'Unauthorized' });
    return;
  }

  next();
};

export default requireKey;
