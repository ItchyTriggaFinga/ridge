# Ridge

Private equal-vote forecast desk for Berowra Heights, NSW (2082), and any other Australian place you search.

Every live global model gets one vote. The headline temperature is the median. The mean is shown when a hot or cold tail pulls it. Dissenters stay in the range. Rain chance is the average of each ensemble's own probability, so a 51-member set cannot outvote a smaller one.

Not a Bureau of Meteorology warning service. If a warning is out, the warning wins. When the Bureau's warnings cannot be fetched, the desk says so and links to the Bureau.

## Local development

Needs Node 22 or later.

```bash
npm install
npm run dev     # http://localhost:8080
npm test
```

Local dev needs no environment variables. Without `DATABASE_URL` it uses an in-memory PGLite database that resets when the server restarts. Production builds leave PGLite out entirely.

## Vercel

Functions run in Sydney (`syd1`, set in `vercel.json` and `vite.config.ts`).

| Variable | Scope | What it does |
| --- | --- | --- |
| `RIDGE_ACCESS_CODE` | Production | Makes the desk private. Pick a long phrase. Enter it once per browser at `/__access`. Changing it signs every browser out. Unset = open to anyone. |
| `DATABASE_URL` | Production | Neon Postgres (connect through Vercel Storage, Sydney region). Turns on the shared forecast cache and the accuracy scorecard. Migrations run during each build. Unset = the forecast still works; the scorecard says it is off. |
| `DB_POOL_MAX` | Optional | Connections per function instance. Default 3. |
| `VITE_GROK_EXTENSIONS` | Leave unset | The grok.com script loads only when this is `1`. |

`/outlook` stays public on purpose: the berowra-weather station page reads it from the browser. It carries only the six-day model median. The scorecard records an hour whenever `/outlook` or the desk rebuilds the forecast, which happens at most every eight minutes while anyone is reading. A cron also calls `/outlook` once a day, at 15:00 UTC (about 1 or 2 am Sydney time), so a day nobody visits is still scored. Vercel's Hobby plan only allows daily crons, so the schedule in `vercel.json` runs once a day. Closed hours are kept for 90 days.

## Data sources

- Open-Meteo: forecast models, ensembles, ERA5 rain, air quality, geocoding.
- Bureau of Meteorology: town précis, warnings and the nearest radar dish (Terrey Hills on the ridge, another site when a search is outside its picture). The Bureau allows its content for personal use only, which is why the desk is private.
- aviationweather.gov: METARs for Sydney Airport and Richmond.
- Mudie: a private station on the ridge, read through a Cloudflare worker.
