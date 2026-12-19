import express from 'express';

import config from './config';
import createApiRoutes from './src/v1/api.routes';
import createArrivalsService from './src/v1/arrivals.service';
import createTmbClient from './src/v1/tmb.client';

const app = express();

app.use('/v1', createApiRoutes(createArrivalsService(createTmbClient(), config.stopIds)));

app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

module.exports = app;
