import config from '../../config';
import { FetchStop, MissingCredentialsError } from './tmb.client';
import { ArrivalsResponse, StopBoard, StopResult } from './types';

interface CachedBoard {
  board: StopBoard;
  fetchedAt: number;
}

export type GetArrivals = () => Promise<ArrivalsResponse>;

export class AllStopsFailedError extends Error {
  constructor() {
    super('No stop could be read from TMB');
  }
}

const createArrivalsService = (fetchStop: FetchStop, stopIds: string[]): GetArrivals => {
  const cache = new Map<string, CachedBoard>();
  // Requests that arrive while a stop is being fetched wait for that same call.
  const pending = new Map<string, Promise<CachedBoard>>();

  const getBoard = (stopId: string): Promise<CachedBoard> => {
    const cached = cache.get(stopId);
    if (cached && Date.now() - cached.fetchedAt < config.cacheTtlMs) return Promise.resolve(cached);

    const inFlight = pending.get(stopId);
    if (inFlight) return inFlight;

    const request = fetchStop(stopId)
      .then((board) => {
        const entry = { board, fetchedAt: Date.now() };
        cache.set(stopId, entry);
        return entry;
      })
      .finally(() => pending.delete(stopId));
    pending.set(stopId, request);
    return request;
  };

  return async () => {
    const results = await Promise.allSettled(stopIds.map(getBoard));
    const now = Date.now();
    const fetchTimes: number[] = [];

    const stops = results.map((result, index): StopResult => {
      const id = stopIds[index];

      if (result.status === 'rejected') {
        if (result.reason instanceof MissingCredentialsError) throw result.reason;
        console.error(
          `[${new Date(now).toUTCString()}] 🚌 TMB Api - stop ${id} failed: ${
            result.reason?.message
          }`
        );
        return { id, name: null, arrivals: [], error: true };
      }

      const { board, fetchedAt } = result.value;
      fetchTimes.push(fetchedAt);
      return {
        id,
        name: board.name,
        arrivals: board.arrivals.map((arrival) => ({
          ...arrival,
          minutes: Math.max(0, Math.floor((arrival.arrivesAt - now) / 60_000)),
        })),
      };
    });

    if (fetchTimes.length === 0) throw new AllStopsFailedError();

    return { updatedAt: Math.min(...fetchTimes), stops };
  };
};

export default createArrivalsService;
