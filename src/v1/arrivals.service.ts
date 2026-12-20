import config from '../../config';
import { FetchStop, MissingCredentialsError } from './tmb.client';
import { toArrivalsByLine } from './transformer';
import { Arrival, ArrivalsResponse, StopArrivals, StopConfig } from './types';

interface CachedStop {
  /** Rejected when the stop could not be read: failures are cached too. */
  arrivals: Promise<Arrival[]>;
  /** Unset while TMB is being asked: requests that arrive then share the call. */
  settledAt?: number;
}

export type GetArrivals = () => Promise<ArrivalsResponse>;

export class AllStopsFailedError extends Error {
  constructor() {
    super('No stop could be read from TMB');
  }
}

const createArrivalsService = (fetchStop: FetchStop, stops: StopConfig[]): GetArrivals => {
  const cache = new Map<string, CachedStop>();

  const getStop = (stopId: string): Promise<Arrival[]> => {
    const cached = cache.get(stopId);
    if (
      cached &&
      (cached.settledAt === undefined || Date.now() - cached.settledAt < config.cacheTtlMs)
    ) {
      return cached.arrivals;
    }

    const entry: CachedStop = { arrivals: fetchStop(stopId) };
    cache.set(stopId, entry);
    entry.arrivals.then(
      () => {
        entry.settledAt = Date.now();
      },
      (err) => {
        entry.settledAt = Date.now();
        // Logged here, once per call to TMB, and not for each request served from cache.
        // Missing credentials are logged by the route.
        if (err instanceof MissingCredentialsError) return;
        console.error(
          `[${new Date().toUTCString()}] 🚌 TMB Api - stop ${stopId} failed: ${err?.message}`
        );
      }
    );
    return entry.arrivals;
  };

  return async () => {
    const results = await Promise.allSettled(stops.map(({ id }) => getStop(id)));

    const read = results.flatMap((result, index): StopArrivals[] => {
      const { id } = stops[index];

      if (result.status === 'rejected') {
        if (result.reason instanceof MissingCredentialsError) throw result.reason;
        return [];
      }

      return [{ id, arrivals: result.value }];
    });

    if (read.length === 0) throw new AllStopsFailedError();

    return toArrivalsByLine(read, stops, config.maxArrivalsPerLine);
  };
};

export default createArrivalsService;
