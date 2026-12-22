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

/**
 * How each stop was answered: from a settled cache entry (hit), by joining a call
 * to TMB already under way (shared), or by a new call (miss).
 */
export type CacheStatus = 'hit' | 'shared' | 'miss';

export interface StopTrace {
  cache: CacheStatus;
  failed: boolean;
}

/**
 * Filled in by GetArrivals as it goes, so it is complete even when the call throws.
 * A Map, not an object, to keep the configured order: an object puts stop ids first.
 */
export type ArrivalsTrace = Map<string, StopTrace>;

export type GetArrivals = (trace?: ArrivalsTrace) => Promise<ArrivalsResponse>;

export class AllStopsFailedError extends Error {
  constructor() {
    super('No stop could be read from TMB');
  }
}

const createArrivalsService = (fetchStop: FetchStop, stops: StopConfig[]): GetArrivals => {
  const cache = new Map<string, CachedStop>();

  const getStop = (stopId: string): { arrivals: Promise<Arrival[]>; cache: CacheStatus } => {
    const cached = cache.get(stopId);
    if (cached && cached.settledAt === undefined) {
      return { arrivals: cached.arrivals, cache: 'shared' };
    }
    if (cached?.settledAt !== undefined && Date.now() - cached.settledAt < config.cacheTtlMs) {
      return { arrivals: cached.arrivals, cache: 'hit' };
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
    return { arrivals: entry.arrivals, cache: 'miss' };
  };

  return async (trace = new Map()) => {
    const results = await Promise.allSettled(
      stops.map(({ id }) => {
        const { arrivals, cache } = getStop(id);
        trace.set(id, { cache, failed: false });
        return arrivals;
      })
    );

    results.forEach((result, index) => {
      const stop = trace.get(stops[index].id);
      if (stop && result.status === 'rejected') stop.failed = true;
    });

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
