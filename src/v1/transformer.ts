import { Arrival, ArrivalsResponse, StopArrivals, StopConfig, TmbStopResponse } from './types';

/**
 * TMB groups buses by line and destination; this flattens them into one list.
 *
 * Throws on an unexpected shape, so that a change on TMB's side shows up as a
 * failed stop instead of passing for "no buses". A stop with nothing coming, or
 * one TMB doesn't know, is answered with no `parades` entry: that is an empty list.
 */
export const toArrivals = (stopId: string, data: unknown): Arrival[] => {
  const stops = (data as TmbStopResponse | null)?.parades;
  if (!Array.isArray(stops)) throw new Error('Malformed TMB response: no parades list');

  const stop = stops.find((candidate) => String(candidate.codi_parada) === stopId);
  if (!stop) return [];
  if (!Array.isArray(stop.linies_trajectes)) {
    throw new Error('Malformed TMB response: no linies_trajectes list');
  }

  return stop.linies_trajectes.flatMap((route): Arrival[] => {
    if (!Array.isArray(route.propers_busos)) {
      throw new Error('Malformed TMB response: no propers_busos list');
    }
    return route.propers_busos.map((bus) => {
      if (!Number.isFinite(bus.temps_arribada)) {
        throw new Error('Malformed TMB response: temps_arribada is not a number');
      }
      return { line: route.nom_linia, arrivesAt: bus.temps_arribada };
    });
  });
};

/** Keeps the configured lines of each stop that was read, as times by line. */
export const toArrivalsByLine = (
  stops: StopArrivals[],
  stopConfigs: StopConfig[],
  maxPerLine: number
): ArrivalsResponse => {
  const byLine: ArrivalsResponse = {};

  for (const { id, lines } of stopConfigs) {
    const stop = stops.find((candidate) => candidate.id === id);
    if (!stop) continue;

    for (const line of lines) {
      byLine[line] = stop.arrivals
        .filter((arrival) => arrival.line === line)
        .map((arrival) => arrival.arrivesAt)
        .sort((a, b) => a - b)
        .slice(0, maxPerLine);
    }
  }

  return byLine;
};
