import config from '../../config';
import { FetchStop, MissingCredentialsError } from './tmb.client';
import { toArrivalsByLine } from './transformer';
import { Arrival, ArrivalsResponse, StopArrivals, StopConfig } from './types';

interface CachedStop {
  arrivals: Arrival[];
  fetchedAt: number;
}

export type GetArrivals = () => Promise<ArrivalsResponse>;

export class AllStopsFailedError extends Error {
  constructor() {
    super('No stop could be read from TMB');
  }
}

const createArrivalsService = (fetchStop: FetchStop, stops: StopConfig[]): GetArrivals => {
  const cache = new Map<string, CachedStop>();
  // Requests that arrive while a stop is being fetched wait for that same call.
  const pending = new Map<string, Promise<CachedStop>>();

  const getStop = (stopId: string): Promise<CachedStop> => {
    const cached = cache.get(stopId);
    if (cached && Date.now() - cached.fetchedAt < config.cacheTtlMs) return Promise.resolve(cached);

    const inFlight = pending.get(stopId);
    if (inFlight) return inFlight;

    const request = fetchStop(stopId)
      .then((arrivals) => {
        const entry = { arrivals, fetchedAt: Date.now() };
        cache.set(stopId, entry);
        return entry;
      })
      .finally(() => pending.delete(stopId));
    pending.set(stopId, request);
    return request;
  };

  return async () => {
    const results = await Promise.allSettled(stops.map(({ id }) => getStop(id)));

    const read = results.flatMap((result, index): StopArrivals[] => {
      const { id } = stops[index];

      if (result.status === 'rejected') {
        if (result.reason instanceof MissingCredentialsError) throw result.reason;
        console.error(
          `[${new Date().toUTCString()}] 🚌 TMB Api - stop ${id} failed: ${result.reason?.message}`
        );
        return [];
      }

      return [{ id, arrivals: result.value.arrivals }];
    });

    if (read.length === 0) throw new AllStopsFailedError();

    return toArrivalsByLine(read, stops, config.maxArrivalsPerLine);
  };
};

export default createArrivalsService;
