import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import config from '../../config';
import createApiRoutes from './api.routes';
import createArrivalsService from './arrivals.service';
import createTmbClient from './tmb.client';
import type { ArrivalsResponse } from './types';

const NOW = Date.UTC(2026, 11, 19, 12, 0, 0);
const inMinutes = (minutes: number) => NOW + minutes * 60_000;

const route = (line: string, ...minutes: number[]) => ({
  nom_linia: line,
  propers_busos: minutes.map((m) => ({ temps_arribada: inMinutes(m), id_bus: 1 })),
});

const tmbStop = (id: string, ...routes: unknown[]) => ({
  timestamp: NOW,
  parades: [{ codi_parada: id, linies_trajectes: routes }],
});

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

let tmb: Record<string, () => Response | Promise<Response>>;
const tmbFetch = vi.fn(async (url: string | URL | Request) =>
  tmb[new URL(String(url)).pathname.split('/').pop() as string]()
);

let server: Server;
let url: string;
let errorLog: ReturnType<typeof vi.spyOn>;
let requestLog: ReturnType<typeof vi.spyOn>;

const get = async () => {
  const res = await fetch(url);
  return {
    status: res.status,
    cacheControl: res.headers.get('cache-control'),
    body: (await res.json()) as ArrivalsResponse,
  };
};

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  vi.stubEnv('TMB_APP_ID', 'test-id');
  vi.stubEnv('TMB_APP_KEY', 'secret-key');
  errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  requestLog = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  tmbFetch.mockClear();
  tmb = {
    '1143': () => reply(tmbStop('1143', route('V23', 9, 2.9), route('D50', 5), route('H10', 1))),
    '234': () => reply(tmbStop('234', route('H10', 1), route('33', 4), route('V23', 3))),
  };

  const app = express();
  app.use(createApiRoutes(createArrivalsService(createTmbClient(tmbFetch), config.stops)));
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/arrivals`;
});

afterEach(async () => {
  await new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections();
  });
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('GET /arrivals', () => {
  it('reports the configured lines of each stop, soonest first', async () => {
    const { status, cacheControl, body } = await get();

    expect(status).toBe(200);
    expect(cacheControl).toBe('no-store');
    expect(body).toEqual({
      D50: [inMinutes(5)],
      V23: [inMinutes(2.9), inMinutes(9)],
      '33': [inMinutes(4)],
      '34': [],
      H10: [inMinutes(1)],
    });
  });

  it('caps the arrivals of a line across its destinations', async () => {
    tmb['1143'] = () => reply(tmbStop('1143', route('V23', 8, 4), route('V23', 2, 6)));

    expect((await get()).body.V23).toEqual([inMinutes(2), inMinutes(4)]);
  });

  it('treats a stop with nothing listed as empty, not failed', async () => {
    tmb['234'] = () => reply({ timestamp: NOW, parades: [] });

    expect((await get()).body).toMatchObject({ '33': [], '34': [], H10: [] });
  });

  it('serves from cache within the TTL, then refetches', async () => {
    const first = await get();
    vi.setSystemTime(NOW + config.cacheTtlMs - 1);
    expect((await get()).body).toEqual(first.body);
    expect(tmbFetch).toHaveBeenCalledTimes(2);

    vi.setSystemTime(NOW + config.cacheTtlMs);
    await get();
    expect(tmbFetch).toHaveBeenCalledTimes(4);
  });

  it('logs each request with its time, status and how each stop was answered', async () => {
    tmb['234'] = () => reply({}, 500);
    await get();
    vi.setSystemTime(NOW + 1_000);
    await get();

    expect(requestLog.mock.calls.map(([line]: unknown[]) => line)).toEqual([
      expect.stringMatching(
        /^\[Sat, 19 Dec 2026 12:00:00 GMT\] .* GET \/arrivals 200 in \d+ ms: 1143 miss, 234 miss failed$/
      ),
      expect.stringMatching(
        /^\[Sat, 19 Dec 2026 12:00:01 GMT\] .* GET \/arrivals 200 in \d+ ms: 1143 hit, 234 hit failed$/
      ),
    ]);
  });

  it('logs the request even when it is not answered with arrivals', async () => {
    vi.stubEnv('TMB_APP_KEY', '');
    await get();

    expect(requestLog).toHaveBeenCalledWith(
      expect.stringMatching(/GET \/arrivals 503 in \d+ ms: 1143 miss failed, 234 miss failed$/)
    );
  });

  it('shares one TMB call between simultaneous requests', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const answer = tmb['1143'];
    tmb['1143'] = () => gate.then(answer);

    const service = createArrivalsService(createTmbClient(tmbFetch), [
      { id: '1143', lines: ['V23'] },
    ]);
    const traces = [new Map(), new Map()];
    const both = Promise.all(traces.map((trace) => service(trace)));
    release();
    await both;

    expect(tmbFetch).toHaveBeenCalledTimes(1);
    expect(traces).toEqual([
      new Map([['1143', { cache: 'miss', failed: false }]]),
      new Map([['1143', { cache: 'shared', failed: false }]]),
    ]);
  });

  it.each([
    ['an HTTP error', () => reply({}, 500)],
    ['a network error', () => Promise.reject(new TypeError('fetch failed'))],
    ['an unexpected shape', () => reply({ data: { ibus: [] } })],
    [
      'an arrival with no time',
      () => reply(tmbStop('234', { ...route('33'), propers_busos: [{}] })),
    ],
  ])(
    'leaves out only the lines of the stop that failed with %s, and retries it after the TTL',
    async (_name, failure) => {
      const working = tmb['234'];
      tmb['234'] = failure;
      const { status, body } = await get();

      expect(status).toBe(200);
      expect(Object.keys(body).sort()).toEqual(['D50', 'V23']);

      tmb['234'] = working;
      vi.setSystemTime(NOW + config.cacheTtlMs - 1);
      expect((await get()).body).toEqual(body);
      expect(tmbFetch).toHaveBeenCalledTimes(2);
      expect(errorLog).toHaveBeenCalledTimes(1);

      vi.setSystemTime(NOW + config.cacheTtlMs);
      expect((await get()).body.H10).toEqual([inMinutes(1)]);
    }
  );

  it('answers 502 when every stop failed, without leaking the credentials', async () => {
    tmb = { '1143': () => reply({}, 401), '234': () => reply({}, 401) };
    const { status, body } = await get();

    expect(status).toBe(502);
    expect(JSON.stringify([body, errorLog.mock.calls])).not.toMatch(/secret-key|test-id/);

    expect((await get()).status).toBe(502);
    expect(tmbFetch).toHaveBeenCalledTimes(2);
  });

  it('answers 503 and calls nothing when the credentials are missing', async () => {
    vi.stubEnv('TMB_APP_KEY', '');

    expect((await get()).status).toBe(503);
    expect(tmbFetch).not.toHaveBeenCalled();
  });
});
