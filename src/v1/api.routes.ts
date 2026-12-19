import { Router } from 'express';

import { AllStopsFailedError, GetArrivals } from './arrivals.service';
import requireKey from './require-key';
import { MissingCredentialsError } from './tmb.client';

const createApiRoutes = (getArrivals: GetArrivals): Router => {
  const routes = Router();

  routes.use(requireKey);

  routes.get('/arrivals', async (_req, res) => {
    try {
      res.json(await getArrivals());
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
  });

  return routes;
};

export default createApiRoutes;
