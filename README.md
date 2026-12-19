# tmb-api

Express router serving the next buses at two TMB (Barcelona) stops, for an
iPhone widget. Mounted by negre.co-server at `/tmb/api` and run in that router's
process under `tsx`: there is no build step and no separate server.

## `GET /v1/arrivals`

No parameters. Needs the key in `TMB_WIDGET_KEY`, sent as a header:

```
curl -H "Authorization: Bearer $TMB_WIDGET_KEY" https://negre.co/tmb/api/v1/arrivals
```

Generate one with `openssl rand -hex 32`. Don't send it in the URL, which ends up
in nginx's access log. To replace it, change the variable, reload the host process
and update the widget.

The stops and lines are fixed in `config.ts`, so a leaked key can't be used as an open proxy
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
| 401 | The key is missing or wrong |
| 502 | No stop could be read from TMB |
| 503 | `TMB_WIDGET_KEY`, `TMB_APP_ID` or `TMB_APP_KEY` is not set on the server |

Each stop is cached in memory for 30 s, and simultaneous requests share one call.

## Upstream

`https://api.tmb.cat/v1/itransit/bus/parades/{stop}`, with the credentials from
[developer.tmb.cat](https://developer.tmb.cat/). TMB takes them in the query
string, so **never log the request URL**. These and `TMB_WIDGET_KEY` come from the
host process's environment (negre.co-server's `.env`); nothing here loads a file.

## Commands

```
npm test
npm run lint
npm run typecheck
```
