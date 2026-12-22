# tmb-api

Express router serving the next buses at two TMB (Barcelona) stops, for an
iPhone widget. Mounted by negre.co-server at `/tmb/api` and run in that router's
process under `tsx`: there is no build step and no separate server.

## `GET /v1/arrivals`

No parameters and no key: the route is public.

```
curl https://negre.co/tmb/api/v1/arrivals
```

The stops and lines are fixed in `config.ts`, so it can't be used as an open proxy
on our TMB quota.

```json
{
  "D50": [1797703758000, 1797704264000],
  "V23": [1797702989000, 1797703673000],
  "33": [1797703175000, 1797704101000],
  "34": [1797702981000, 1797704119000],
  "H10": [1797702468000, 1797703568000]
}
```

- D50 and V23 are read at stop 1143; 33, 34 and H10 at stop 234. Other lines, and
  these lines at the other stop, are ignored.
- Times are epoch milliseconds, soonest first, 2 per line at most.
- A line with no buses coming is `[]`. A line that is missing is one whose stop
  could not be read.
- Look lines up by name: JSON parsers may put `33` and `34` first.

| Status | Meaning |
| --- | --- |
| 200 | At least one stop was read. The lines of one that wasn't are missing |
| 502 | No stop could be read from TMB |
| 503 | `TMB_APP_ID` or `TMB_APP_KEY` is not set on the server |

Each stop is cached in memory for 30 s, also when it could not be read, and
simultaneous requests share one call. So TMB gets at most 2 calls per 30 s.

Each request logs one line to stdout (so `pm2 logs`), with how each stop was
answered: `hit` from cache, `shared` by joining a call under way, `miss` by a
new call to TMB, and `failed` if it could not be read:

```
[Tue, 22 Dec 2026 12:00:00 GMT] 🚌 TMB Api - GET /arrivals 200 in 143 ms: 1143 miss, 234 hit
```

## Upstream

`https://api.tmb.cat/v1/itransit/bus/parades/{stop}`, with the credentials from
[developer.tmb.cat](https://developer.tmb.cat/). TMB takes them in the query
string, so **never log the request URL**. These come from the
host process's environment (negre.co-server's `.env`); nothing here loads a file.

## Commands

```
npm test
npm run lint
npm run typecheck
```
