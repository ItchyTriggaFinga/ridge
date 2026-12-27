import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react"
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

/** Full-bleed row: cancels the page padding at each size so a bar can run to the edge. */
const BLEED = "-mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8"

function Section({ kicker, children }: { kicker: string; children: ReactNode }) {
  return (
    <section className="mt-14">
      <h2 className="text-[11px] tracking-[0.14em] text-muted uppercase">{kicker}</h2>
      <div className="mt-2 border-t border-line pt-4">{children}</div>
    </section>
  )
}

function Note({ summary, children }: { summary: string; children: ReactNode }) {
  return (
    <details className="mt-2">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm text-muted">{summary}</summary>
      <div className="pb-2 text-sm leading-relaxed text-muted">{children}</div>
    </details>
  )
}

function Fact({ label, value, tone = "fg" }: { label: string; value: string; tone?: "fg" | "rain" }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] tracking-wide text-muted">{label}</p>
      <p className={tone === "rain" ? "mt-1 truncate font-figure text-lg font-medium tracking-tight text-rain" : "mt-1 truncate font-figure text-lg font-medium tracking-tight text-fg"}>{value}</p>
    </div>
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
          <div className="relative mt-2 h-0.5 bg-surface-2">
            {model.temp != null ? (
              <span className="absolute inset-y-0 bg-fg/70" style={{ width: `${Math.max(8, at(model.temp))}%` }} />
            ) : null}
            {medianTemp != null ? (
              <span className="absolute -top-1 h-2.5 w-px bg-accent" style={{ left: `${at(medianTemp)}%` }} />
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  )
}

/** One shared scale for the ten-day bars, so a hot day stands out at a glance. */
type Scale = { lo: number; hi: number }

function RangeBar({ min, max, scale }: { min: number | null; max: number | null; scale: Scale }) {
  const span = Math.max(1, scale.hi - scale.lo)
  const has = min != null && max != null && Number.isFinite(min) && Number.isFinite(max)
  const left = has ? ((min - scale.lo) / span) * 100 : 0
  const width = has ? Math.max(4, ((max - min) / span) * 100) : 0
  return (
    <div className="relative h-0.5 flex-1 bg-surface-2" aria-hidden="true">
      {has ? (
        <span
          className="absolute inset-y-0 bg-accent"
          style={{ left: `${left}%`, width: `${Math.min(width, 100 - left)}%` }}
        />
      ) : null}
    </div>
  )
}

function DayRow({ day, scale }: { day: DayPoint; scale: Scale }) {
  return (
    <details className="border-b border-line">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 py-3">
        <div className="w-12 shrink-0">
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
        <div
          className="flex w-36 shrink-0 items-center gap-2 text-sm sm:w-52 lg:w-40"
          aria-label={`Low ${round(day.tMin)}°, high ${round(day.tMax)}°`}
        >
          <span className="w-7 text-right text-muted">{round(day.tMin)}°</span>
          <RangeBar min={day.tMin} max={day.tMax} scale={scale} />
          <span className="w-7 text-fg">{round(day.tMax)}°</span>
        </div>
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
  const loadedAt = useRef(Date.now())
  const latest = useRef({ current, pending })
  latest.current = { current, pending }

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
      loadedAt.current = Date.now()
      setHits([])
      setQuery("")
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not refresh the forecast.")
    } finally {
      setPending(false)
    }
  }

  // A phone keeps the page open for hours. Fetch again when it comes back into
  // view, or every so often while it is on screen, once the forecast is stale.
  useEffect(() => {
    const STALE_MS = 10 * 60 * 1000
    function refreshIfStale() {
      if (document.visibilityState !== "visible") return
      if (latest.current.pending) return
      if (Date.now() - loadedAt.current < STALE_MS) return
      void load(latest.current.current)
    }
    document.addEventListener("visibilitychange", refreshIfStale)
    window.addEventListener("pageshow", refreshIfStale)
    window.addEventListener("focus", refreshIfStale)
    const timer = window.setInterval(refreshIfStale, 60 * 1000)
    return () => {
      document.removeEventListener("visibilitychange", refreshIfStale)
      window.removeEventListener("pageshow", refreshIfStale)
      window.removeEventListener("focus", refreshIfStale)
      window.clearInterval(timer)
    }
    // load is recreated each render; the refs carry the latest place and state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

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
  const lows = f.days.map((d) => d.tMin).filter((v): v is number => v != null && Number.isFinite(v))
  const highs = f.days.map((d) => d.tMax).filter((v): v is number => v != null && Number.isFinite(v))
  const scale: Scale = {
    lo: lows.length ? Math.floor(Math.min(...lows)) : 0,
    hi: highs.length ? Math.ceil(Math.max(...highs)) : 1,
  }

  return (
    <main className="mx-auto min-h-dvh max-w-xl px-4 pt-0 pb-20 sm:max-w-2xl sm:px-6 lg:max-w-6xl lg:px-8">
      <div className="h-px bg-line" />
      <header
        className={`sticky top-0 z-10 border-b border-line bg-bg/95 py-4 backdrop-blur [@media(max-height:32rem)]:static ${BLEED}`}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[11px] tracking-[0.22em] text-accent">RIDGE</p>
            <h1 className="mt-1 truncate font-serif text-3xl tracking-tight text-fg sm:text-4xl">{f.placeName}</h1>
            <p className="mt-1.5 text-xs text-muted">
              {f.elevation} m
              <span className="px-1.5 text-muted/40">/</span>
              {f.admin}
              <span className="px-1.5 text-muted/40">/</span>
              {f.liveModels} of {f.askedModels}
              <span className="px-1.5 text-muted/40">/</span>
              {f.updatedLabel}
            </p>
            {f.runs.length ? (
              <p className="mt-0.5 text-xs text-muted" title={f.runs.map((run) => run.label).join(" · ")}>
                {f.runs.map((run) => `${run.name} ${run.ageHours}h`).join(" · ")}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            className="flex size-11 shrink-0 items-center justify-center border border-line text-muted"
            onClick={() => load(current)}
            disabled={pending}
            aria-label="Refresh forecast"
          >
            <RefreshCw className={pending ? "size-4 animate-spin" : "size-4"} />
          </button>
        </div>
      </header>

      <div className="mt-4">
        <div className={`scroller flex gap-6 overflow-x-auto border-b border-line ${BLEED}`}>
          {PRESETS.map((preset) => {
            const on = preset.name === current.name
            return (
              <button
                key={preset.name}
                type="button"
                onClick={() => load(preset)}
                className={
                  on
                    ? "-mb-px h-11 shrink-0 border-b border-accent text-sm text-fg"
                    : "-mb-px h-11 shrink-0 border-b border-transparent text-sm text-muted"
                }
              >
                {preset.name}
              </button>
            )
          })}
        </div>
        <form className="mt-3 flex max-w-md items-center gap-2 border-b border-line" onSubmit={onSearch}>
          <Search className="size-4 shrink-0 text-muted" />
          <label className="min-w-0 flex-1">
            <span className="sr-only">Search an Australian place</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Another town, or 2082"
              className="h-11 w-full bg-transparent text-sm text-fg outline-none placeholder:text-muted/80"
            />
          </label>
          <button type="submit" className="sr-only" disabled={searching}>
            Search
          </button>
          {searching ? <span className="text-xs text-muted">Searching</span> : null}
        </form>
      </div>

      {hits.length ? (
        <ul className="mt-2 max-w-md border-b border-line">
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
        <p className="mt-3 border border-line px-3 py-2 text-sm text-fg" role="status">
          {error}
        </p>
      ) : null}

      {!f.warningsChecked ? (
        <div className="mt-4 border-l-2 border-accent px-4 py-3" role="status">
          <p className="text-sm text-accent">Bureau warnings not checked</p>
          <p className="mt-1 text-sm text-fg">
            The Bureau did not answer this time, so a warning could be out without showing here.
          </p>
          <a
            className="mt-2 inline-flex min-h-11 items-center text-sm text-accent"
            href="https://www.bom.gov.au/weather-and-climate/warnings-and-alerts"
            target="_blank"
            rel="noreferrer"
          >
            Check the Bureau's warnings
          </a>
        </div>
      ) : null}

      {f.warnings.length ? (
        <div className="mt-4 border-l-2 border-accent px-4 py-3" role="status">
          <p className="text-sm text-accent">Bureau warning</p>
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
        <section className="mt-10 lg:grid lg:grid-cols-2 lg:items-end lg:gap-x-16">
          <div>
            <p className="text-sm tracking-wide text-muted">{f.condition}</p>
            <div className="mt-2 flex items-end justify-between gap-6">
              <p className="font-figure text-8xl font-medium leading-none tracking-tight text-fg">
                {heroTemp == null ? "–" : Math.round(heroTemp)}
                <span className="align-top text-3xl font-normal text-accent">°</span>
              </p>
              <div className="pb-2 text-right text-sm leading-6">
                {today ? (
                  <p className="text-fg">
                    <span className="text-muted">High </span>
                    {round(today.tMax)}°
                    <span className="text-muted"> · Low </span>
                    {round(today.tMin)}°
                  </p>
                ) : null}
                <p className="text-muted">Feels {round(f.now.apparent)}°</p>
              </div>
            </div>
            {f.hero === "centre" ? (
              <p className="mt-2 text-xs text-muted">
                Centre median. All models {f.now.temp == null ? "–" : Math.round(f.now.temp)}°.
              </p>
            ) : null}
            {today ? (
              <p className="mt-4 text-sm text-fg">
                Today {today.summary.toLowerCase()}
                <span className="text-rain">
                  {" "}
                  · {pct(today.pop)} chance of rain · {mm(today.rain)}
                </span>
              </p>
            ) : null}
          </div>
          <div className="mt-6 grid grid-cols-3 gap-x-4 gap-y-5 border-t border-line pt-5 lg:mt-0 lg:border-t-0 lg:border-l lg:pt-1 lg:pl-10">
            <Fact label="Wind" value={`${f.now.dirText ?? "–"} ${round(f.now.wind)} km/h`} />
            <Fact label="Gusts" value={`${round(f.now.gust)} km/h`} />
            <Fact label="Humidity" value={`${round(f.now.rh)}%`} />
            <Fact
              label="UV"
              value={
                f.now.uv == null
                  ? "–"
                  : `${Math.round(f.now.uv)}${f.now.uvPeak == null ? "" : ` · peak ${Math.round(f.now.uvPeak)}`}`
              }
            />
            <Fact label="Pressure" value={f.now.pressure == null ? "–" : `${Math.round(f.now.pressure)} hPa`} />
            <Fact label="Dew point" value={`${round(f.now.dew)}°`} />
          </div>
        </section>

        <div className="lg:grid lg:grid-cols-2 lg:gap-x-12">
          <div className="min-w-0">
            <Section kicker="Coast to plain">
              <div className="grid grid-cols-3 divide-x divide-line">
                {f.anchors.map((card) => (
                  <article key={card.name} className="min-w-0 px-3 first:pl-0 last:pr-0">
                    <p className="text-xs text-muted">{card.role}</p>
                    <p className="mt-1 truncate font-figure text-2xl font-medium tracking-tight text-fg">
                      {card.temp == null ? "–" : Math.round(card.temp)}°
                    </p>
                    <p className="truncate text-xs text-fg">{card.name}</p>
                    <p className="mt-2 text-xs text-muted">Max {round(card.tMax)}°</p>
                    <p className="text-xs text-rain">{mm(card.rain)}</p>
                  </article>
                ))}
              </div>
            </Section>

            <Section kicker="Stations">
              {f.observations.length ? (
                <div className={f.observations.length > 2 ? "grid grid-cols-3 divide-x divide-line" : "grid grid-cols-2 divide-x divide-line"}>
                  {f.observations.map((station) => (
                    <article key={`${station.role}-${station.id}`} className="min-w-0 px-3 first:pl-0 last:pr-0">
                      <p className="text-xs text-muted">{station.role}</p>
                      <p className="mt-1 font-figure text-2xl font-medium tracking-tight text-fg">
                        {station.temp == null ? "–" : Math.round(station.temp)}°
                      </p>
                      <p className="truncate text-xs text-fg">{station.name}</p>
                      <p className="mt-2 truncate text-xs text-muted">{station.windText ?? "–"}</p>
                      <p className="mt-2 text-xs text-muted">
                        {station.when}
                        {station.change != null
                          ? ` · ${station.change > 0 ? "+" : ""}${station.change.toFixed(1)}°`
                          : ""}
                        {station.distanceKm != null ? ` · ${station.distanceKm} km` : ""}
                      </p>
                    </article>
                  ))}
                </div>
              ) : null}
              {f.obsNote ? <p className="mt-3 text-xs text-muted">{f.obsNote}</p> : null}
            </Section>

            <Section kicker="Next 36 hours">
              <div className="scroller -mx-4 flex gap-1 overflow-x-auto border-y border-line py-1 sm:-mx-6 lg:mx-0">
                {f.hourly.map((hour) => (
                  <article key={hour.time} className="w-14 shrink-0 px-1 py-3 text-center">
                    <p className="text-[11px] whitespace-nowrap text-muted">{hour.label}</p>
                    <div className="mt-2 flex justify-center text-fg">
                      <WeatherGlyph code={hour.code} time={hour.time} />
                    </div>
                    <p className="mt-2 font-figure text-sm text-fg">{round(hour.temp)}°</p>
                    <div className="mx-auto mt-2 flex h-6 w-3 items-end" aria-hidden="true">
                      {hour.pop != null && hour.pop > 0 ? (
                        <span
                          className="w-full bg-rain"
                          style={{ height: `${Math.max(2, Math.round(hour.pop * 24))}px`, opacity: hour.pop >= 0.15 ? 1 : 0.4 }}
                        />
                      ) : (
                        <span className="h-px w-full bg-line" />
                      )}
                    </div>
                    <p className="mt-1 text-[11px] text-rain">{hour.pop != null && hour.pop >= 0.15 ? pct(hour.pop) : ""}</p>
                  </article>
                ))}
              </div>
              <p className="mt-2 text-xs text-muted">
                {f.hourlyFrom === "ensemble"
                  ? "Bar and percent: chance of 0.2 mm or more in that hour. Under 15% is a dot."
                  : "Ensembles missed. Percent is how many models reach 0.2 mm in that hour."}
              </p>
            </Section>

            <Section kicker="Ten days">
              <div>
                {f.days.map((day) => (
                  <DayRow key={day.date} day={day} scale={scale} />
                ))}
              </div>
              {f.bureauPlace ? null : (
                <p className="mt-3 text-xs text-muted">
                  The Bureau's town forecast did not load this time, so there is no Bureau line under each day.
                </p>
              )}
            </Section>

            <Section kicker="Model desk">
              <div className="mb-4">
                <p className="text-sm text-fg">
                  {f.cluster} · {temps.length} models
                  {lo != null && hi != null ? ` · ${lo}–${hi}° this hour` : ""}
                </p>
                <div className="mt-3 grid grid-cols-4 gap-3">
                  <Fact
                    label={f.centreCount > 1 ? `Centre · ${f.centreCount}` : "Centre"}
                    value={f.centreTemp == null ? "–" : `${Math.round(f.centreTemp)}°`}
                  />
                  <Fact label="Physics" value={f.now.physics == null ? "–" : `${Math.round(f.now.physics)}°`} />
                  <Fact label="AI" value={f.now.ai == null ? "–" : `${Math.round(f.now.ai)}°`} />
                  <Fact label="Models" value={`${f.liveModels} of ${f.askedModels}`} />
                </div>
                {f.now.mean != null && f.now.temp != null && Math.abs(f.now.mean - f.now.temp) >= 0.6 ? (
                  <p className="mt-3 text-xs text-muted">Mean {f.now.mean.toFixed(1)}°, pulled by the tail</p>
                ) : null}
              </div>
              <p className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                <span className="inline-flex items-center gap-2">
                  <span className="h-0.5 w-4 bg-accent" /> Median
                </span>
                <span className="inline-flex items-center gap-2">
                  <span className="h-px w-4 bg-fg" /> Mean
                </span>
                <span className="inline-flex items-center gap-2">
                  <span className="h-2 w-4 bg-line" /> Every model
                </span>
              </p>
              <div className="border border-line px-1 py-2">
                <FanChart points={f.fan} />
              </div>
              <Note summary="Each model this hour">
                <ModelBars models={f.modelsNow} medianTemp={f.now.temp} />
              </Note>
            </Section>
          </div>
          <div className="min-w-0">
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
              <p className="text-sm text-fg">{f.storm.day}</p>
              <div className="mt-3 grid grid-cols-4 gap-3">
                <Fact label="CAPE" value={f.storm.cape == null ? "–" : String(Math.round(f.storm.cape))} />
                <Fact label="1 mm" value={pct(f.storm.pop)} tone="rain" />
                <Fact label="Gust" value={f.storm.gust == null ? "–" : String(Math.round(f.storm.gust))} />
                <Fact label="Shear" value={f.storm.shear == null ? "–" : String(Math.round(f.storm.shear))} />
              </div>
              {f.anchors.some((card) => card.cape != null) ? (
                <p className="mt-3 text-sm text-muted">
                  Today's afternoon CAPE:{" "}
                  {f.anchors
                    .map((card) => `${card.name} ${card.cape == null ? "–" : Math.round(card.cape)}`)
                    .join(" · ")}
                </p>
              ) : null}
              <p className="mt-3 text-xs text-muted">
                {f.storm.seaBreeze ? "Onshore afternoon." : "Not a sea breeze."} Shear is surface to 500 hPa
                {f.storm.shearModels ? `, ${f.storm.shearModels} models` : ""}. Not a storm forecast by itself.
              </p>
            </Section>

            <Section kicker="Radar">
              <RadarPanel radar={f.radar} placeName={f.placeName} />
            </Section>

            {f.scorecard ? (
              <Section kicker="Scorecard">
                <div className="grid grid-cols-2 gap-3">
                  <Fact
                    label={f.scorecard.station || "Median"}
                    value={f.scorecard.mae == null ? "No closed hours" : `MAE ${f.scorecard.mae.toFixed(1)}°`}
                  />
                  <Fact
                    label="Centre"
                    value={f.scorecard.centreMae == null ? "–" : `MAE ${f.scorecard.centreMae.toFixed(1)}°`}
                  />
                  <Fact
                    label="Bias"
                    value={f.scorecard.bias == null ? "–" : `${f.scorecard.bias > 0 ? "+" : ""}${f.scorecard.bias.toFixed(1)}°`}
                  />
                  <Fact
                    label="Sample"
                    value={`${f.scorecard.count} h · ${f.scorecard.leadHours} h lead`}
                  />
                </div>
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
              </Section>
            ) : (
              <Section kicker="Scorecard">
                <p className="text-sm text-muted">
                  {f.scoreStatus === "no-database"
                    ? "Off. The scorecard keeps past forecasts in a database, and none is connected yet."
                    : f.scoreStatus === "not-scored"
                      ? "Only the preset places are scored. Pick one above to see how the median has done."
                      : "The scorecard could not be read this time."}
                </p>
              </Section>
            )}

            <Section kicker="Fire and air">
              <div className="grid grid-cols-2 gap-6">
                <div>
                  <p className="text-xs text-muted">McArthur</p>
                  <p className="mt-1 font-figure text-3xl font-medium tracking-tight text-fg">{f.fire.ffdi ?? "–"}</p>
                  <p className="text-sm text-muted">{f.fire.category}</p>
                  <Note summary="What this index is">{f.fire.detail}</Note>
                </div>
                <div>
                  <p className="text-xs text-muted">Air</p>
                  {f.air ? (
                    <>
                      <p className="mt-1 font-serif text-3xl tracking-tight text-fg">{f.air.label}</p>
                      <p className="mt-2 text-xs text-muted">
                        PM2.5 {f.air.pm25 == null ? "–" : f.air.pm25.toFixed(1)} · PM10{" "}
                        {f.air.pm10 == null ? "–" : Math.round(f.air.pm10)} · AQI {f.air.aqi ?? "–"}
                      </p>
                    </>
                  ) : (
                    <p className="mt-2 text-sm text-muted">Air quality did not load.</p>
                  )}
                </div>
              </div>
            </Section>
          </div>
        </div>

        <section className="mt-10 max-w-2xl">
          <details>
            <summary className="flex min-h-11 cursor-pointer items-center text-sm text-muted">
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
                <li>On the ridge the score uses Mudie, a private station, and only forecasts issued at least 3 hours ahead. Closed hours are kept for 90 days.</li>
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
