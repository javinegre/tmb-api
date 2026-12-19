import { expect, it } from 'vitest';

import config from '../../config';
import { toArrivalsByLine } from './transformer';

// Real arrivals at both stops, including lines that are not reported.
const stops = [
  {
    id: '1143',
    arrivals: [
      { line: 'V23', arrivesAt: 1797702989000 },
      { line: 'V23', arrivesAt: 1797703673000 },
      { line: 'D50', arrivesAt: 1797703758000 },
      { line: 'D50', arrivesAt: 1797704264000 },
    ],
  },
  {
    id: '234',
    arrivals: [
      { line: 'H10', arrivesAt: 1797702468000 },
      { line: '34', arrivesAt: 1797702981000 },
      { line: 'V23', arrivesAt: 1797703101000 },
      { line: '33', arrivesAt: 1797703175000 },
      { line: 'H10', arrivesAt: 1797703568000 },
      { line: 'V23', arrivesAt: 1797703782000 },
      { line: 'D50', arrivesAt: 1797703874000 },
      { line: '33', arrivesAt: 1797704101000 },
      { line: '34', arrivesAt: 1797704119000 },
      { line: 'D50', arrivesAt: 1797704380000 },
    ],
  },
];

it('turns the arrivals of each stop into the times of its configured lines', () => {
  expect(toArrivalsByLine(stops, config.stops, config.maxArrivalsPerLine)).toEqual({
    D50: [1797703758000, 1797704264000],
    V23: [1797702989000, 1797703673000],
    '33': [1797703175000, 1797704101000],
    '34': [1797702981000, 1797704119000],
    H10: [1797702468000, 1797703568000],
  });
});
