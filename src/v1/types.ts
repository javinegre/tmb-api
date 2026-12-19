/** The parts of TMB's `itransit/bus/parades/{stop}` response that are read. */
export interface TmbStopResponse {
  parades: {
    codi_parada: string | number;
    linies_trajectes: {
      nom_linia: string;
      propers_busos: {
        /** Predicted arrival, epoch milliseconds. */
        temps_arribada: number;
      }[];
    }[];
  }[];
}

export interface StopConfig {
  id: string;
  /** The lines reported from this stop; any other is ignored. */
  lines: string[];
}

export interface Arrival {
  line: string;
  /** Epoch milliseconds. */
  arrivesAt: number;
}

export interface StopArrivals {
  id: string;
  arrivals: Arrival[];
}

/**
 * Arrival times by line, epoch milliseconds, soonest first. A line with no buses
 * coming is an empty list; one whose stop could not be read is absent.
 */
export type ArrivalsResponse = Record<string, number[]>;
