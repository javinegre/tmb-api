import { PredictedArrival, StopBoard, TmbStopResponse } from './types';

/**
 * TMB groups buses by line; this flattens them into one list, soonest first.
 *
 * Throws on an unexpected shape, so that a change on TMB's side shows up as a
 * failed stop instead of passing for "no buses". A stop with nothing coming, or
 * one TMB doesn't know, is answered with no `parades` entry: that is an empty board.
 */
const toStopBoard = (stopId: string, data: unknown, maxArrivals: number): StopBoard => {
  const stops = (data as TmbStopResponse | null)?.parades;
  if (!Array.isArray(stops)) throw new Error('Malformed TMB response: no parades list');

  const stop = stops.find((candidate) => String(candidate.codi_parada) === stopId);
  if (!stop) return { name: null, arrivals: [] };
  if (!Array.isArray(stop.linies_trajectes)) {
    throw new Error('Malformed TMB response: no linies_trajectes list');
  }

  const arrivals = stop.linies_trajectes.flatMap((route): PredictedArrival[] => {
    if (!Array.isArray(route.propers_busos)) {
      throw new Error('Malformed TMB response: no propers_busos list');
    }
    return route.propers_busos.map((bus) => {
      if (!Number.isFinite(bus.temps_arribada)) {
        throw new Error('Malformed TMB response: temps_arribada is not a number');
      }
      return {
        line: route.nom_linia,
        destination: route.desti_trajecte,
        arrivesAt: bus.temps_arribada,
      };
    });
  });

  return {
    name: stop.nom_parada ?? null,
    arrivals: arrivals.sort((a, b) => a.arrivesAt - b.arrivesAt).slice(0, maxArrivals),
  };
};

export default toStopBoard;
