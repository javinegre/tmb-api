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

The stops are fixed in `config.ts`, so a leaked key can't be used as an open proxy
on our TMB quota.

```json
{
  "updatedAt": 1797681600000,
  "stops": [
    {
      "id": "1143",
      "name": "Stop name",
      "arrivals": [
        { "line": "V15", "destination": "Barceloneta", "arrivesAt": 1797681780000, "minutes": 3 }
      ]
    }
  ]
}
```

- Times are epoch milliseconds. `minutes` is rounded down and was right when the
  response was sent; use `arrivesAt` for anything that stays on screen.
- Arrivals cover all lines, soonest first, 10 per stop at most.
- With no buses coming `arrivals` is empty, and `name` can be `null`.

| Status | Meaning |
| --- | --- |
| 200 | At least one stop was read. One that wasn't has `"error": true` |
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
