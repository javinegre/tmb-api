/** The parts of TMB's `itransit/bus/parades/{stop}` response that are read. */
export interface TmbStopResponse {
  parades: {
    codi_parada: string | number;
    nom_parada: string;
    linies_trajectes: {
      nom_linia: string;
      desti_trajecte: string;
      propers_busos: {
        /** Predicted arrival, epoch milliseconds. */
        temps_arribada: number;
      }[];
    }[];
  }[];
}

export interface PredictedArrival {
  line: string;
  destination: string;
  /** Epoch milliseconds. */
  arrivesAt: number;
}

export interface StopBoard {
  name: string | null;
  arrivals: PredictedArrival[];
}

export interface Arrival extends PredictedArrival {
  /** Whole minutes left when the response was built, never below 0. */
  minutes: number;
}

export interface StopResult {
  id: string;
  /** Null when TMB lists nothing for the stop, or when the stop failed. */
  name: string | null;
  arrivals: Arrival[];
  /** Present only when this stop could not be read. */
  error?: true;
}

export interface ArrivalsResponse {
  /** When the oldest data in the response was fetched, epoch milliseconds. */
  updatedAt: number;
  stops: StopResult[];
}
