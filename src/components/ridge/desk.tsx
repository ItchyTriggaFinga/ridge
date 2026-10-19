import { useState, type FormEvent, type ReactNode } from "react"
import { useServerFn } from "@tanstack/react-start"
import { RefreshCw, Search } from "lucide-react"
import { getForecast, searchPlaces } from "@/lib/weather/api"
import { PRESETS, type Place } from "@/lib/weather/places"
import type { DayPoint, Forecast, ModelNow, SearchHit } from "@/lib/weather/types"
import { FanChart } from "./fan"
import { WeatherGlyph } from "./glyph"
import { RadarPanel } from "./radar"

function round(v: number | null, digits = 0): string {
  if (v == null || !Number.isFinite(v)) return "–"
  return v.toFixed(digits)
}

function mm(v: number | null): string {
  if (v == null || !Number.isFinite(v)) return "–"
  if (v < 0.05) return "0 mm"
  if (v < 10) return `${v.toFixed(1)} mm`
  return `${Math.round(v)} mm`
}

function pct(v: number | null): string {
  if (v == null || !Number.isFinite(v)) return "–"
  return `${Math.round(v * 100)}%`
}

function Section({ kicker, children }: { kicker: string; children: ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="text-xs font-medium tracking-widest text-muted uppercase">{kicker}</h2>
      <div className="mt-3">{children}</div>
    </section>
  )
}

function Note({ summary, children }: { summary: string; children: ReactNode }) {
  return (
    <details className="mt-2">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm text-accent">{summary}</summary>
      <div className="pb-2 text-sm leading-relaxed text-muted">{children}</div>
    </details>
  )
}

function ModelBars({ models, medianTemp }: { models: ModelNow[]; medianTemp: number | null }) {
  const temps = models.map((m) => m.temp).filter((v): v is number => v != null)
  if (!temps.length) return null
  const ordered = [...models].sort((a, b) => (a.temp ?? 0) - (b.temp ?? 0))
  const min = Math.min(...temps) - 0.4
  const max = Math.max(...temps) + 0.4
  const span = Math.max(0.5, max - min)
  const at = (v: number) => ((v - min) / span) * 100
  return (
    <ul className="space-y-3">
      {ordered.map((model) => (
        <li key={model.id}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="text-fg" title={model.role}>
              {model.short}
              <span className="ml-2 text-xs text-muted">{model.kind === "ai" ? "AI" : "physics"}</span>
            </span>
            <span className="text-muted">{model.temp == null ? "–" : `${Math.round(model.temp)}°`}</span>
          </div>
          <div className="relative mt-1 h-2 rounded-full bg-surface-2">
            {model.temp != null ? (
              <span
                className="absolute top-0 h-2 rounded-full bg-muted"
                style={{ width: `${Math.max(6, at(model.temp))}%` }}
              />
            ) : null}
            {medianTemp != null ? (
              <span
                className="absolute top-1/2 h-3 w-0.5 -translate-y-1/2 bg-accent"
                style={{ left: `${at(medianTemp)}%` }}
              />
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  )
}

function DayRow({ day }: { day: DayPoint }) {
  return (
    <details className="border-b border-line">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 py-3">
        <div className="w-14 shrink-0">
          <p className="text-sm text-fg">{day.weekday}</p>
          <p className="text-xs text-muted">{day.dayNum}</p>
        </div>
        <WeatherGlyph code={day.code} className="size-5 shrink-0 text-fg" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm text-fg">{day.summary}</p>
          <p className="text-xs text-rain">
            {mm(day.rain)} · {pct(day.pop)}
          </p>
        </div>
        <p className="text-right text-sm text-fg">
          {round(day.tMax)}°
          <span className="text-muted"> {round(day.tMin)}°</span>
        </p>
      </summary>
      <div className="grid grid-cols-2 gap-x-4 gap-y-1 pb-3 pl-14 text-sm text-muted">
        <p>Wind {round(day.wind)} km/h</p>
        <p>Gust {round(day.gust)}</p>
        <p>UV {round(day.uv)}</p>
        <p>{day.sunrise && day.sunset ? `${day.sunrise}–${day.sunset}` : "Sun –"}</p>
        {day.spread != null ? <p>Spread {day.spread.toFixed(1)}°</p> : <p>{day.voting}/{day.models.length} models</p>}
        {day.spread != null ? <p>{day.voting}/{day.models.length} models</p> : null}
        {day.ensLo != null && day.ensHi != null ? (
          <p className="col-span-2">
            Ensemble max {Math.round(day.ensLo)}–{Math.round(day.ensHi)}°
          </p>
        ) : null}
        {day.p90 != null ? (
          <p className="col-span-2">
            Rain tail {mm(day.p10)}–{mm(day.p90)} · 5 mm {pct(day.pop5)}
          </p>
        ) : null}
        {day.cape != null ? <p>CAPE {Math.round(day.cape)}</p> : null}
        {day.seaBreeze ? <p>Onshore</p> : null}
      </div>
      {day.bureau ? (
        <p className="pb-2 pl-14 text-sm text-fg">
          Bureau {day.bureau.place}
          {day.bureau.distanceKm != null ? ` ${day.bureau.distanceKm} km` : ""}
          {" · "}
          {day.bureau.tMax == null ? "–" : Math.round(day.bureau.tMax)}°/
          {day.bureau.tMin == null ? "–" : Math.round(day.bureau.tMin)}°
          {day.bureau.precis ? ` · ${day.bureau.precis}` : ""}
          {day.bureau.rain ? ` · ${day.bureau.rain}` : ""}
          {day.bureau.pop ? ` · ${day.bureau.pop}` : ""}
          <span className="text-muted"> · not in the median</span>
        </p>
      ) : null}
      {day.outlier ? <p className="pb-2 pl-14 text-sm text-fg">{day.outlier}</p> : null}
      <ul className="mt-1 space-y-1 pb-3 pl-14 text-sm text-muted">
        {day.models.map((model) => (
          <li key={model.id} className="flex justify-between gap-3">
            <span>{model.short}</span>
            <span>
              {round(model.max)}° / {round(model.min)}° · {mm(model.rain)}
            </span>
          </li>
        ))}
      </ul>
    </details>
  )
}

export function Desk({ initial, place }: { initial: Forecast; place: Place }) {
  const runForecast = useServerFn(getForecast)
  const runSearch = useServerFn(searchPlaces)
  const [forecast, setForecast] = useState(initial)
  const [current, setCurrent] = useState(place)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState("")
  const [hits, setHits] = useState<SearchHit[]>([])
  const [searching, setSearching] = useState(false)

  async function load(next: Place) {
    setPending(true)
    setError(null)
    try {
      const result = await runForecast({ data: next })
      if (!result.ok) {
        setError(result.error)
        return
      }
      setForecast(result.forecast)
      setCurrent(next)
      setHits([])
      setQuery("")
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not refresh the forecast.")
    } finally {
      setPending(false)
    }
  }

  async function onSearch(event: FormEvent) {
    event.preventDefault()
    setSearching(true)
    try {
      const found = await runSearch({ data: query })
      setHits(found)
      if (!found.length) setError("No Australian match. Try a town name.")
      else setError(null)
    } catch {
      setError("Place search failed.")
    } finally {
      setSearching(false)
    }
  }

  const f = forecast
  const temps = f.modelsNow.map((m) => m.temp).filter((v): v is number => v != null)
  const heroTemp = f.hero === "centre" ? f.centreTemp : f.now.temp
  const lo = temps.length ? Math.round(Math.min(...temps)) : null
  const hi = temps.length ? Math.round(Math.max(...temps)) : null
  const today = f.days[0]
  const splitBits = [
    f.hero === "models" && f.centreTemp != null && f.centreCount > 1
      ? `Centre ${Math.round(f.centreTemp)}° · ${f.centreCount} centres`
      : f.hero === "centre"
        ? `${f.centreCount} centres`
        : null,
    f.now.physics != null || f.now.ai != null
      ? `Physics ${f.now.physics == null ? "–" : Math.round(f.now.physics)}° · AI ${f.now.ai == null ? "–" : Math.round(f.now.ai)}°`
      : null,
    f.now.mean != null && f.now.temp != null && Math.abs(f.now.mean - f.now.temp) >= 0.6
      ? `Mean ${f.now.mean.toFixed(1)}°`
      : null,
  ].filter((bit): bit is string => bit != null)

  return (
    <main className="mx-auto min-h-dvh max-w-xl px-4 pt-0 pb-16">
      <div className="h-0.5 bg-accent" />
      <header className="sticky top-0 z-10 -mx-4 border-b border-line bg-bg/95 px-4 py-3 backdrop-blur">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium tracking-widest text-accent">RIDGE</p>
            <h1 className="font-serif text-3xl leading-none text-fg">{f.placeName}</h1>
            <p className="mt-1 text-xs text-muted">
              {f.elevation} m · {f.admin} · {f.liveModels} of {f.askedModels} models · {f.updatedLabel}
            </p>
            {f.runs.length ? (
              <p className="mt-1 text-xs text-muted" title={f.runs.map((run) => run.label).join(" · ")}>
                {f.runs.map((run) => `${run.name} ${run.ageHours}h`).join(" · ")}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            className="flex size-11 items-center justify-center rounded-full border border-line bg-surface text-fg"
            onClick={() => load(current)}
            disabled={pending}
            aria-label="Refresh forecast"
          >
            <RefreshCw className={pending ? "size-4 animate-spin" : "size-4"} />
          </button>
        </div>
      </header>

      <form className="mt-4 flex gap-2" onSubmit={onSearch}>
        <label className="min-w-0 flex-1">
          <span className="sr-only">Search an Australian place</span>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Another town, or 2082"
            className="h-11 w-full rounded-full border border-line bg-surface px-4 text-sm text-fg outline-none placeholder:text-muted"
          />
        </label>
        <button
          type="submit"
          className="flex size-11 items-center justify-center rounded-full bg-accent text-accent-ink"
          aria-label="Search places"
          disabled={searching}
        >
          <Search className="size-4" />
        </button>
      </form>

      <div className="scroller mt-3 flex gap-2 overflow-x-auto pb-1">
        {PRESETS.map((preset) => {
          const on = preset.name === current.name
          return (
            <button
              key={preset.name}
              type="button"
              onClick={() => load(preset)}
              className={
                on
                  ? "h-11 shrink-0 rounded-full bg-accent px-3 text-sm text-accent-ink"
                  : "h-11 shrink-0 rounded-full border border-line bg-surface px-3 text-sm text-fg"
              }
            >
              {preset.name}
            </button>
          )
        })}
      </div>

      {hits.length ? (
        <ul className="mt-2 overflow-hidden rounded-xl border border-line">
          {hits.map((hit) => (
            <li key={`${hit.name}-${hit.latitude}`}>
              <button
                type="button"
                className="flex min-h-11 w-full items-center justify-between px-3 text-left text-sm"
                onClick={() =>
                  load({
                    name: hit.name,
                    latitude: hit.latitude,
                    longitude: hit.longitude,
                    elevation: hit.elevation,
                    admin: hit.admin,
                  })
                }
              >
                <span>{hit.name}</span>
                <span className="text-muted">{hit.admin}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {error ? (
        <p className="mt-3 rounded-xl border border-line bg-surface px-3 py-2 text-sm text-fg" role="status">
          {error}
        </p>
      ) : null}

      {f.warnings.length ? (
        <div className="mt-4 rounded-xl border border-accent bg-surface px-4 py-3" role="status">
          <p className="text-xs tracking-widest text-accent uppercase">Bureau warning</p>
          <ul className="mt-2 space-y-2">
            {f.warnings.map((warning) => (
              <li key={warning.id}>
                <p className="text-sm text-fg">
                  {warning.headline}
                  {warning.major ? "" : " · minor"}
                </p>
                <p className="text-xs text-muted">
                  {warning.title}
                  {warning.state ? ` · ${warning.state}` : ""}
                </p>
              </li>
            ))}
          </ul>
          <a
            className="mt-2 inline-flex min-h-11 items-center text-sm text-accent"
            href="https://www.bom.gov.au/weather-and-climate/warnings-and-alerts"
            target="_blank"
            rel="noreferrer"
          >
            If a warning is out, the warning wins
          </a>
        </div>
      ) : null}

      <div className={pending ? "opacity-60" : undefined} aria-busy={pending}>
        <section className="mt-6">
          <p className="text-sm text-muted">{f.condition}</p>
          <div className="mt-1 flex items-end gap-4">
            <p className="font-serif text-7xl leading-none text-fg">
              {heroTemp == null ? "–" : Math.round(heroTemp)}
              <span className="text-4xl">°</span>
            </p>
            <div className="pb-1">
              <p className="text-sm text-accent">{f.hero === "centre" ? "Centre median" : f.cluster}</p>
              <p className="text-sm text-muted">
                {f.hero === "centre"
                  ? `All models ${f.now.temp == null ? "–" : Math.round(f.now.temp)}°`
                  : `${temps.length} models`}
                {lo != null && hi != null ? ` · ${lo}–${hi}°` : ""}
              </p>
            </div>
          </div>
          {splitBits.length ? <p className="mt-3 text-sm text-muted">{splitBits.join(" · ")}</p> : null}
          <p className="mt-2 text-sm text-fg">
            Feels {round(f.now.apparent)}° · {f.now.dirText ?? "–"} {round(f.now.wind)} · gust {round(f.now.gust)} ·{" "}
            {round(f.now.rh)}%
            {f.now.pressure == null ? "" : ` · ${Math.round(f.now.pressure)} hPa`}
            {f.now.uv != null ? ` · UV ${Math.round(f.now.uv)}` : ""}
            {f.now.uvPeak != null ? `, peak ${Math.round(f.now.uvPeak)}` : ""}
          </p>
          {today ? (
            <p className="mt-2 text-sm text-fg">
              Today {today.summary.toLowerCase()} · {mm(today.rain)} · {pct(today.pop)} chance · max {round(today.tMax)}°
            </p>
          ) : null}
        </section>

        <Section kicker="Coast to plain">
          <div className="grid grid-cols-3 gap-2">
            {f.anchors.map((card) => (
              <article key={card.name} className="rounded-xl bg-surface p-3">
                <p className="text-xs tracking-widest text-muted uppercase">{card.role}</p>
                <p className="mt-2 truncate font-serif text-2xl text-fg">
                  {card.temp == null ? "–" : Math.round(card.temp)}°
                </p>
                <p className="truncate text-xs text-fg">{card.name}</p>
                <p className="mt-2 text-xs text-muted">Max {round(card.tMax)}°</p>
                <p className="text-xs text-muted">CAPE {card.cape == null ? "–" : Math.round(card.cape)}</p>
                <p className="text-xs text-rain">{mm(card.rain)}</p>
              </article>
            ))}
          </div>
        </Section>

        <Section kicker="Stations">
          {f.observations.length ? (
            <div className={f.observations.length > 2 ? "grid grid-cols-3 gap-2" : "grid grid-cols-2 gap-2"}>
              {f.observations.map((station) => (
                <article key={`${station.role}-${station.id}`} className="rounded-xl bg-surface p-3">
                  <p className="text-xs tracking-widest text-muted uppercase">{station.role}</p>
                  <p className="mt-2 font-serif text-2xl text-fg">
                    {station.temp == null ? "–" : Math.round(station.temp)}°
                  </p>
                  <p className="truncate text-xs text-fg">{station.name}</p>
                  <p className="mt-2 text-xs text-muted">{station.windText ?? "–"}</p>
                  {station.change != null ? (
                    <p className="text-xs text-muted">
                      {station.change > 0 ? "+" : ""}
                      {station.change.toFixed(1)}°
                    </p>
                  ) : null}
                  <p className="text-xs text-muted">
                    {station.when}
                    {station.distanceKm != null ? ` · ${station.distanceKm} km` : ""}
                  </p>
                </article>
              ))}
            </div>
          ) : null}
          {f.obsNote ? <p className="mt-2 text-xs text-muted">{f.obsNote}</p> : null}
        </Section>

        <Section kicker="Next 36 hours">
          <div className="scroller -mx-4 flex gap-2 overflow-x-auto px-4 pb-2">
            {f.hourly.map((hour) => (
              <article
                key={hour.time}
                className="min-w-16 shrink-0 rounded-xl bg-surface px-2 py-3 text-center"
              >
                <p className="text-xs whitespace-nowrap text-muted">{hour.label}</p>
                <div className="mt-2 flex justify-center text-fg">
                  <WeatherGlyph code={hour.code} time={hour.time} />
                </div>
                <p className="mt-2 text-sm text-fg">{round(hour.temp)}°</p>
                <p className="text-xs text-rain">{hour.pop != null && hour.pop >= 0.15 ? pct(hour.pop) : "·"}</p>
              </article>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted">
            {f.hourlyFrom === "ensemble"
              ? "Chance of at least 1 mm. Under 15% is a dot."
              : "Ensembles missed. Percent is how many models reach 1 mm."}
          </p>
        </Section>

        <Section kicker="Ten days">
          <div className="rounded-xl bg-surface px-3">
            {f.days.map((day) => (
              <DayRow key={day.date} day={day} />
            ))}
          </div>
        </Section>

        <Section kicker="Model desk">
          <p className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
            <span className="text-accent">Median</span>
            <span className="text-fg">Mean</span>
            <span>Every model</span>
          </p>
          <div className="rounded-xl bg-surface p-3">
            <FanChart points={f.fan} />
          </div>
          <Note summary="Each model this hour">
            <ModelBars models={f.modelsNow} medianTemp={f.now.temp} />
          </Note>
        </Section>

        <Section kicker="Ensemble rain">
          <ul className="space-y-3">
            {f.days.map((day) => {
              const width = day.p90 == null ? 0 : Math.min(100, (day.p90 / 25) * 100)
              const mark = day.rain == null ? 0 : Math.min(100, (day.rain / 25) * 100)
              return (
                <li key={day.date} className="grid grid-cols-5 items-center gap-2 text-sm">
                  <span className="text-muted">
                    {day.weekday} {day.dayNum}
                  </span>
                  <div className="col-span-3">
                    <div className="relative h-2 rounded-full bg-surface-2">
                      <span className="absolute top-0 h-2 rounded-full bg-rain-dim" style={{ width: `${width}%` }} />
                      <span
                        className="absolute top-1/2 size-2.5 -translate-y-1/2 rounded-full bg-rain"
                        style={{ left: `calc(${mark}% - 5px)` }}
                      />
                    </div>
                  </div>
                  <span className="text-right text-rain">{pct(day.pop)}</span>
                </li>
              )
            })}
          </ul>
          <p className="mt-3 text-xs text-muted">
            {f.ensembles} ensembles, one vote each. Dot is the median. Bar is the wettest 1-in-10.
          </p>
        </Section>

        <Section kicker="Storm ingredients">
          <div className="rounded-xl bg-surface p-4">
            <p className="text-sm text-accent">{f.storm.day}</p>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <div>
                <p className="text-xs tracking-widest text-muted uppercase">CAPE</p>
                <p className="mt-1 font-serif text-3xl text-fg">
                  {f.storm.cape == null ? "–" : Math.round(f.storm.cape)}
                </p>
                <p className="text-xs text-muted">J/kg</p>
              </div>
              <div>
                <p className="text-xs tracking-widest text-muted uppercase">1 mm</p>
                <p className="mt-1 font-serif text-3xl text-rain">{pct(f.storm.pop)}</p>
                <p className="text-xs text-muted">ensemble</p>
              </div>
              <div>
                <p className="text-xs tracking-widest text-muted uppercase">Gust</p>
                <p className="mt-1 font-serif text-3xl text-fg">
                  {f.storm.gust == null ? "–" : Math.round(f.storm.gust)}
                </p>
                <p className="text-xs text-muted">km/h</p>
              </div>
              <div>
                <p className="text-xs tracking-widest text-muted uppercase">Shear</p>
                <p className="mt-1 font-serif text-3xl text-fg">
                  {f.storm.shear == null ? "–" : Math.round(f.storm.shear)}
                </p>
                <p className="text-xs text-muted">km/h to 500 hPa</p>
              </div>
            </div>
            <p className="mt-3 text-sm text-muted">
              {f.storm.seaBreeze ? "Onshore afternoon." : "Not a sea breeze."} Shear is surface to 500 hPa
              {f.storm.shearModels ? `, ${f.storm.shearModels} models` : ""}. Not a storm forecast by itself.
            </p>
          </div>
        </Section>

        <Section kicker="Radar">
          <RadarPanel radar={f.radar} placeName={f.placeName} />
        </Section>

        {f.scorecard ? (
          <Section kicker="Scorecard">
            <div className="rounded-xl bg-surface p-4">
              <p className="text-sm text-fg">
                {f.scorecard.mae == null ? "No closed hours yet" : `MAE ${f.scorecard.mae.toFixed(1)}°`}
                {f.scorecard.bias == null ? null : (
                  <span className="text-muted">
                    {" "}
                    · bias {f.scorecard.bias > 0 ? "+" : ""}
                    {f.scorecard.bias.toFixed(1)}°
                  </span>
                )}
                <span className="text-muted">
                  {" "}
                  · {f.scorecard.count} {f.scorecard.count === 1 ? "hour" : "hours"} · {f.scorecard.leadHours} h lead ·{" "}
                  {f.scorecard.station}
                </span>
              </p>
              {f.scorecard.centreMae != null ? (
                <p className="mt-1 text-sm text-muted">
                  Centre MAE {f.scorecard.centreMae.toFixed(1)}°
                  {f.scorecard.centreBias == null
                    ? ""
                    : ` · bias ${f.scorecard.centreBias > 0 ? "+" : ""}${f.scorecard.centreBias.toFixed(1)}°`}
                </p>
              ) : null}
              <Note summary="How this score is kept">{f.scorecard.note}</Note>
              {f.scorecard.byHour.length ? (
                <ul className="mt-3 space-y-1">
                  {f.scorecard.byHour.map((row) => (
                    <li key={row.hour} className="flex justify-between gap-3 text-xs text-muted">
                      <span>{row.hour}</span>
                      <span>
                        bias {row.bias > 0 ? "+" : ""}
                        {row.bias.toFixed(1)}° · MAE {row.mae.toFixed(1)}° · {row.count}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
              {f.scorecard.rows.length ? (
                <ul className="mt-3 space-y-2">
                  {f.scorecard.rows.map((row) => (
                    <li key={row.hourKey} className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="text-muted">{row.label}</span>
                      <span className="text-fg">
                        {round(row.median)}° vs {round(row.obs)}°
                        {row.error == null ? null : (
                          <span className="text-muted">
                            {" "}
                            {row.error > 0 ? "+" : ""}
                            {row.error.toFixed(1)}
                          </span>
                        )}
                        {row.centreError == null ? null : (
                          <span className="text-muted">
                            {" "}
                            · centre {row.centreError > 0 ? "+" : ""}
                            {row.centreError.toFixed(1)}
                          </span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-muted">
                  The first median for each hour is kept. It is scored after that hour, against the station.
                </p>
              )}
            </div>
          </Section>
        ) : null}

        <Section kicker="Fire and air">
          <div className="grid gap-2 sm:grid-cols-2">
            <article className="rounded-xl bg-surface p-4">
              <p className="text-xs tracking-widest text-muted uppercase">McArthur index</p>
              <p className="mt-2 font-serif text-4xl text-fg">{f.fire.ffdi ?? "–"}</p>
              <p className="text-sm text-accent">{f.fire.category}</p>
              <Note summary="What this index is">{f.fire.detail}</Note>
            </article>
            <article className="rounded-xl bg-surface p-4">
              <p className="text-xs tracking-widest text-muted uppercase">Air</p>
              {f.air ? (
                <>
                  <p className="mt-2 font-serif text-4xl text-fg">{f.air.label}</p>
                  <p className="mt-2 text-sm text-muted">
                    PM2.5 {f.air.pm25 == null ? "–" : f.air.pm25.toFixed(1)} µg/m³ · PM10{" "}
                    {f.air.pm10 == null ? "–" : Math.round(f.air.pm10)} · US AQI {f.air.aqi ?? "–"}
                  </p>
                </>
              ) : (
                <p className="mt-2 text-sm text-muted">Air quality did not load.</p>
              )}
            </article>
          </div>
        </Section>

        <section className="mt-10">
          <details>
            <summary className="flex min-h-11 cursor-pointer items-center text-xs font-medium tracking-widest text-muted uppercase">
              How these numbers are made
            </summary>
            <div className="mt-3 space-y-3 text-sm leading-relaxed text-muted">
              {f.gradient ? <p>{f.gradient}</p> : null}
              {f.accessNote ? <p className="text-fg">{f.accessNote}</p> : null}
              <ul className="list-disc space-y-2 pl-4">
                <li>Equal vote for every model that answers. No hand weights. A disagreeing model stays in.</li>
                <li>The headline is the all-model median. The centre median takes over only if it differs by a degree.</li>
                <li>Rain chance is one vote per ensemble, for at least 1 mm. The bar is the wettest 1-in-10, not a pooled band.</li>
                <li>Bureau precis is the nearest published town. It is never mixed into the median.</li>
                <li>Shear is surface to 500 hPa, from the models that publish that level. Not a 0–99 storm score.</li>
                <li>On the ridge the score uses Mudie, a private station, and only forecasts issued at least 3 hours ahead.</li>
                <li>The fire index is the median of each model’s own McArthur number. Dryness is a 14-day rain proxy, not AFDRS.</li>
                <li>Not a Bureau warning service. If a warning is out, the warning wins.</li>
              </ul>
              <p className="flex flex-col gap-1">
                <a className="inline-flex min-h-11 items-center text-accent" href="https://www.bom.gov.au/weather-and-climate/warnings-and-alerts" target="_blank" rel="noreferrer">
                  Bureau warnings
                </a>
                <a className="inline-flex min-h-11 items-center text-accent" href="https://open-meteo.com/" target="_blank" rel="noreferrer">
                  Model data via Open-Meteo
                </a>
              </p>
            </div>
          </details>
        </section>
      </div>
    </main>
  )
}
