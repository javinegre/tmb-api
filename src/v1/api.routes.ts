import { Router } from 'express';

import { AllStopsFailedError, ArrivalsTrace, GetArrivals } from './arrivals.service';
import { MissingCredentialsError } from './tmb.client';

// One line per request, e.g.
// [Tue, 22 Dec 2026 12:00:00 GMT] 🚌 TMB Api - GET /arrivals 200 in 143 ms: 1143 miss, 234 hit
// The path is a literal: TMB's URL carries the credentials and must never be logged.
const logRequest = (status: number, startedAt: number, trace: ArrivalsTrace) => {
  const stops = [...trace]
    .map(([id, { cache, failed }]) => `${id} ${cache}${failed ? ' failed' : ''}`)
    .join(', ');
  console.log(
    `[${new Date().toUTCString()}] 🚌 TMB Api - GET /arrivals ${status} in ${
      Date.now() - startedAt
    } ms: ${stops}`
  );
};

const createApiRoutes = (getArrivals: GetArrivals): Router => {
  const routes = Router();

  routes.get('/arrivals', async (_req, res) => {
    const startedAt = Date.now();
    const trace: ArrivalsTrace = new Map();
    res.set('Cache-Control', 'no-store');
    try {
      res.json(await getArrivals(trace));
    } catch (err) {
      // Express 4 doesn't catch async rejections, so everything is answered here.
      if (err instanceof MissingCredentialsError) {
        console.error(`🚌 TMB Api - ${err.message}`);
        res.status(503).json({ error: 'The TMB credentials are not configured' });
      } else if (err instanceof AllStopsFailedError) {
        res.status(502).json({ error: 'TMB is not available' });
      } else {
        console.error('🚌 TMB Api - unexpected error', err);
        res.status(500).json({ error: 'Internal error' });
      }
    }
    logRequest(res.statusCode, startedAt, trace);
  });

  return routes;
};

export default createApiRoutes;
