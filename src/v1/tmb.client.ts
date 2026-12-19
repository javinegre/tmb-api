import config from '../../config';
import toStopBoard from './transformer';
import { StopBoard } from './types';

export type FetchStop = (stopId: string) => Promise<StopBoard>;

export class MissingCredentialsError extends Error {
  constructor() {
    super('TMB_APP_ID and TMB_APP_KEY must be set');
  }
}

/**
 * TMB only accepts its credentials in the query string, so the request URL is a
 * secret: it must never reach a log line or an error message.
 */
const createTmbClient =
  (fetchFn: typeof fetch = fetch): FetchStop =>
  async (stopId) => {
    const { TMB_APP_ID: appId, TMB_APP_KEY: appKey } = process.env;
    if (!appId || !appKey) throw new MissingCredentialsError();

    const query = new URLSearchParams({ app_id: appId, app_key: appKey });
    const response = await fetchFn(
      `${config.tmbApiBaseUrl}/itransit/bus/parades/${stopId}?${query}`,
      { signal: AbortSignal.timeout(config.requestTimeoutMs) }
    );
    if (!response.ok) throw new Error(`TMB answered HTTP ${response.status}`);

    return toStopBoard(stopId, await response.json(), config.maxArrivalsPerStop);
  };

export default createTmbClient;
