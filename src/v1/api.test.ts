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

const route = (line: string, destination: string, ...minutes: number[]) => ({
  nom_linia: line,
  desti_trajecte: destination,
  propers_busos: minutes.map((m) => ({ temps_arribada: inMinutes(m), id_bus: 1 })),
});

const tmbStop = (id: string, ...routes: unknown[]) => ({
  timestamp: NOW,
  parades: [{ codi_parada: id, nom_parada: `Stop ${id}`, linies_trajectes: routes }],
});

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

let tmb: Record<string, () => Response | Promise<Response>>;
const tmbFetch = vi.fn(async (url: string | URL | Request) =>
  tmb[new URL(String(url)).pathname.split('/').pop() as string]()
);

let server: Server;
let url: string;
let errorLog: ReturnType<typeof vi.spyOn>;

const get = async (headers: Record<string, string> = { Authorization: 'Bearer widget-key' }) => {
  const res = await fetch(url, { headers });
  return { status: res.status, body: (await res.json()) as ArrivalsResponse & { error?: string } };
};

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  vi.stubEnv('TMB_APP_ID', 'test-id');
  vi.stubEnv('TMB_APP_KEY', 'secret-key');
  vi.stubEnv('TMB_WIDGET_KEY', 'widget-key');
  errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  tmbFetch.mockClear();
  tmb = {
    '1143': () =>
      reply(tmbStop('1143', route('V15', 'Barceloneta', 9, 2.9), route('H12', 'Gornal', 5))),
    '234': () => reply(tmbStop('234', route('24', 'Carmel', 1))),
  };

  const app = express();
  app.use(createApiRoutes(createArrivalsService(createTmbClient(tmbFetch), ['1143', '234'])));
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
  it('merges the lines of each stop, soonest first', async () => {
    const { status, body } = await get();

    expect(status).toBe(200);
    expect(body).toEqual({
      updatedAt: NOW,
      stops: [
        {
          id: '1143',
          name: 'Stop 1143',
          arrivals: [
            { line: 'V15', destination: 'Barceloneta', arrivesAt: inMinutes(2.9), minutes: 2 },
            { line: 'H12', destination: 'Gornal', arrivesAt: inMinutes(5), minutes: 5 },
            { line: 'V15', destination: 'Barceloneta', arrivesAt: inMinutes(9), minutes: 9 },
          ],
        },
        {
          id: '234',
          name: 'Stop 234',
          arrivals: [{ line: '24', destination: 'Carmel', arrivesAt: inMinutes(1), minutes: 1 }],
        },
      ],
    });
  });

  it('caps the arrivals of a stop', async () => {
    const many = Array.from({ length: config.maxArrivalsPerStop + 5 }, (_, i) => i);
    tmb['1143'] = () => reply(tmbStop('1143', route('V15', 'Barceloneta', ...many)));

    expect((await get()).body.stops[0].arrivals).toHaveLength(config.maxArrivalsPerStop);
  });

  it('treats a stop with nothing listed as empty, not failed', async () => {
    tmb['234'] = () => reply({ timestamp: NOW, parades: [] });

    expect((await get()).body.stops[1]).toEqual({ id: '234', name: null, arrivals: [] });
  });

  it('serves from cache within the TTL, recounting the minutes, then refetches', async () => {
    await get();
    vi.setSystemTime(NOW + config.cacheTtlMs - 1);
    const cached = await get();
    expect(tmbFetch).toHaveBeenCalledTimes(2);
    expect(cached.body.updatedAt).toBe(NOW);
    expect(cached.body.stops[1].arrivals[0].minutes).toBe(0);

    vi.setSystemTime(NOW + config.cacheTtlMs);
    await get();
    expect(tmbFetch).toHaveBeenCalledTimes(4);
  });

  it('shares one TMB call between simultaneous requests', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const answer = tmb['1143'];
    tmb['1143'] = () => gate.then(answer);

    const service = createArrivalsService(createTmbClient(tmbFetch), ['1143']);
    const both = Promise.all([service(), service()]);
    release();
    await both;

    expect(tmbFetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['an HTTP error', () => reply({}, 500)],
    ['a network error', () => Promise.reject(new TypeError('fetch failed'))],
    ['an unexpected shape', () => reply({ data: { ibus: [] } })],
    [
      'an arrival with no time',
      () => reply(tmbStop('234', { ...route('24', 'Carmel'), propers_busos: [{}] })),
    ],
  ])('flags only the stop that failed with %s, and retries it', async (_name, failure) => {
    const working = tmb['234'];
    tmb['234'] = failure;
    const { status, body } = await get();

    expect(status).toBe(200);
    expect(body.stops[0].arrivals).toHaveLength(3);
    expect(body.stops[1]).toEqual({ id: '234', name: null, arrivals: [], error: true });

    tmb['234'] = working;
    expect((await get()).body.stops[1].error).toBeUndefined();
  });

  it('answers 502 when every stop failed, without leaking the credentials', async () => {
    tmb = { '1143': () => reply({}, 401), '234': () => reply({}, 401) };
    const { status, body } = await get();

    expect(status).toBe(502);
    expect(JSON.stringify([body, errorLog.mock.calls])).not.toMatch(/secret-key|test-id/);
  });

  it.each([
    ['no header', {}],
    ['a wrong key', { Authorization: 'Bearer wrong-key' }],
    ['an empty key', { Authorization: 'Bearer ' }],
    ['another scheme', { Authorization: 'Basic widget-key' }],
  ])('answers 401 and calls nothing with %s', async (_name, headers) => {
    const { status, body } = await get(headers);

    expect(status).toBe(401);
    expect(body).toEqual({ error: 'Unauthorized' });
    expect(tmbFetch).not.toHaveBeenCalled();
  });

  it('refuses everything when no widget key is configured', async () => {
    vi.stubEnv('TMB_WIDGET_KEY', '');

    expect((await get()).status).toBe(503);
    expect((await get({})).status).toBe(503);
    expect(tmbFetch).not.toHaveBeenCalled();
  });

  it('answers 503 and calls nothing when the credentials are missing', async () => {
    vi.stubEnv('TMB_APP_KEY', '');

    expect((await get()).status).toBe(503);
    expect(tmbFetch).not.toHaveBeenCalled();
  });
});
