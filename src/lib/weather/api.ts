import { createServerFn } from "@tanstack/react-start"
import { ENSEMBLE_LABEL, ENSEMBLE_PARAM, MODELS, MODEL_PARAM } from "./models"
import { loadBureau, loadWarnings } from "./bom"
import { loadStations } from "./observations"
import { loadRadar } from "./radar"
import { loadRidgeStation } from "./ridge-obs"
import { latestCycles } from "./runs"
import { BEROWRA, near, onTheRidge, PRESETS, RICHMOND, SYDNEY, trioFor, type Place } from "./places"
import {
  aqiLabel,
  average,
  centreMedian,
  circMean,
  clock,
  conditionLabel,
  daysSinceSoak,
  dirText,
  droughtFactor,
  ensembleSystemId,
  ffdi,
  ffdiCategory,
  finite,
  fraction,
  heroChoice,
  hourLabel,
  indexAt,
  median,
  mm,
  onshore,
  outlierNote,
  prettyUpdated,
  quantile,
  rainEnvelope,
  shearKmh,
  spreadOf,
  summaryFor,
  sydneyStamp,
  weekdayOf,
  writeBrief,
  type Num,
} from "./interpret"
import type {
  AnchorCard,
  BureauDay,
  DayModel,
  DayPoint,
  FanPoint,
  Forecast,
  ForecastResult,
  HourPoint,
  ModelNow,
  ModelRun,
  Scorecard,
  SearchHit,
  StationObs,
} from "./types"

type Cell = number | string | null
type Block = { time: string[] } & Record<string, Cell[]>
type Loc = { hourly?: Block; daily?: Block }

/**
 * An hour counts as wet at 0.2 mm, the smallest amount a raingauge records.
 * The day threshold stays 1 mm. Using 1 mm for a single hour made a 96% wet day
 * show every hour as under 15%.
 */
export const HOUR_WET_MM = 0.2

const cache = new Map<string, { at: number; value: ForecastResult }>()
const CACHE_LIMIT = 40
const inflight = new Map<string, Promise<ForecastResult>>()
const TTL = 8 * 60 * 1000

type PastRain = {
  rain14: number | null
  source: "era5" | "ifs" | "none"
  days: number
  through: string | null
  daily: number[]
}

type IssuedHour = { hourKey: string; median: number | null; centre: number | null }

const HOURLY = [
  "temperature_2m",
  "apparent_temperature",
  "precipitation",
  "weather_code",
  "wind_speed_10m",
  "wind_direction_10m",
  "wind_gusts_10m",
  "wind_speed_500hPa",
  "wind_direction_500hPa",
  "relative_humidity_2m",
  "cloud_cover",
  "cape",
  "uv_index",
  "dew_point_2m",
  "pressure_msl",
].join(",")

const DAILY = [
  "weather_code",
  "temperature_2m_max",
  "temperature_2m_min",
  "precipitation_sum",
  "wind_speed_10m_max",
  "wind_gusts_10m_max",
  "uv_index_max",
  "sunrise",
  "sunset",
].join(",")

function nums(block: Block | undefined, key: string): Num[] | null {
  if (!block) return null
  const raw = block[key]
  if (!Array.isArray(raw)) return null
  return raw.map((v) => (typeof v === "number" && Number.isFinite(v) ? v : null))
}

function at(series: Num[] | null, i: number): Num {
  if (!series || i < 0 || i >= series.length) return null
  return series[i] ?? null
}

async function fetchJson(url: string): Promise<unknown> {
  let last = "Weather service did not respond"
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(20000),
      headers: { Accept: "application/json", "User-Agent": "Ridge/1.0 (Berowra Heights forecast)" },
    })
    if (res.status === 429 || res.status === 503) {
      await res.arrayBuffer().catch(() => undefined)
      last = "Weather service is busy"
      await new Promise((resolve) => setTimeout(resolve, 800 * (attempt + 1)))
      continue
    }
    if (!res.ok) throw new Error(`Weather service responded ${res.status}`)
    const body: unknown = await res.json()
    if (body && typeof body === "object" && "error" in body && (body as { error?: boolean }).error) {
      const reason = (body as { reason?: string }).reason ?? ""
      if (/concurrent|too many/i.test(reason) && attempt < 2) {
        last = reason
        await new Promise((resolve) => setTimeout(resolve, 800 * (attempt + 1)))
        continue
      }
      throw new Error(reason || "Weather service rejected the request")
    }
    return body
  }
  throw new Error(last)
}

function asLocs(body: unknown): Loc[] {
  if (Array.isArray(body)) return body as Loc[]
  if (body && typeof body === "object") return [body as Loc]
  return []
}

function cleanPlace(input: unknown): Place | null {
  if (!input || typeof input !== "object") return null
  const o = input as Record<string, unknown>
  const name = String(o.name ?? "").trim().slice(0, 80)
  const latitude = Number(o.latitude)
  const longitude = Number(o.longitude)
  const elevation = Number(o.elevation)
  if (!name) return null
  if (!Number.isFinite(latitude) || latitude < -44 || latitude > -10) return null
  if (!Number.isFinite(longitude) || longitude < 112 || longitude > 154) return null
  if (!Number.isFinite(elevation) || elevation < -5 || elevation > 2500) return null
  const admin = typeof o.admin === "string" ? o.admin.slice(0, 48) : undefined
  return { name, latitude, longitude, elevation, admin }
}

function roleFor(place: Place): string {
  if (near(place, RICHMOND)) return "The plain"
  if (near(place, SYDNEY)) return "The harbour"
  if (near(place, BEROWRA)) return "The ridge"
  return place.admin || "Selected"
}

type EnsSystem = { id: string; cols: number[][] }

function ensembleSystems(block: Block | undefined, field: string): { times: string[]; systems: EnsSystem[] } {
  if (!block) return { times: [], systems: [] }
  const groups = new Map<string, number[][]>()
  for (const key of Object.keys(block)) {
    const system = ensembleSystemId(field, key)
    if (!system) continue
    const series = nums(block, key)
    if (!series || !series.some((v) => v != null)) continue
    const col = series.map((v) => (v == null ? Number.NaN : v))
    const list = groups.get(system) ?? []
    list.push(col)
    groups.set(system, list)
  }
  return {
    times: block.time,
    systems: [...groups.entries()].map(([id, cols]) => ({ id, cols })),
  }
}

function column(cols: number[][], index: number): number[] {
  const out: number[] = []
  for (const col of cols) {
    const v = col[index]
    if (typeof v === "number" && Number.isFinite(v)) out.push(v)
  }
  return out
}

function hoursMatching(times: string[], date: string, from: number, to: number): number[] {
  const out: number[] = []
  times.forEach((t, i) => {
    if (!t.startsWith(date)) return
    const h = Number(t.slice(11, 13))
    if (h >= from && h <= to) out.push(i)
  })
  return out
}

function gradientText(placeName: string, ridge: boolean, cards: AnchorCard[]): string {
  const sel = cards[0]
  const plain = cards.find((c) => c.role === "The plain")
  const harbour = cards.find((c) => c.role === "The harbour")
  if (
    ridge &&
    sel?.role === "The ridge" &&
    sel.temp != null &&
    plain?.temp != null &&
    harbour?.temp != null
  ) {
    const gap = plain.temp - sel.temp
    const coast = sel.temp - harbour.temp
    const plainSide = `Richmond ${Math.round(plain.temp)}°, ridge ${Math.round(sel.temp)}°, harbour ${Math.round(harbour.temp)}°.`
    const shape = `Inland minus ridge is ${gap >= 0 ? "+" : "−"}${Math.abs(Math.round(gap))}°. Ridge minus harbour is ${coast >= 0 ? "+" : "−"}${Math.abs(Math.round(coast))}°. Those are medians, not a corrected story.`
    return `${plainSide} ${shape}`
  }
  if (sel?.temp == null) return ""
  const others = cards.filter((c) => c !== sel && c.temp != null)
  if (!others.length) return ""
  const list = others.map((c) => `${c.name} ${Math.round(c.temp as number)}°`).join(" and ")
  return `${placeName} is ${Math.round(sel.temp)}° this hour, beside ${list}.`
}

function assemble(
  place: Place,
  locs: Loc[],
  ensembleBody: unknown,
  past: PastRain,
  airBody: unknown,
  radar: Forecast["radar"],
  runs: ModelRun[],
  observations: StationObs[],
  obsNote: string | null,
): { forecast: Forecast; issued: IssuedHour[] } {
  const primary = locs[0]
  const hourly = primary?.hourly
  const daily = primary?.daily
  if (!hourly?.time?.length || !daily?.time?.length) {
    throw new Error("The models returned an empty forecast.")
  }
  const times = hourly.time
  const dates = daily.time
  const stamp = sydneyStamp()
  const nowI = indexAt(times, stamp.hourKey)

  const tempByModel = new Map<string, Num[]>()
  for (const model of MODELS) {
    const series = nums(hourly, `temperature_2m_${model.id}`)
    if (series && finite(series).length >= 24) tempByModel.set(model.id, series)
  }
  if (tempByModel.size < 2) throw new Error("Not enough models responded.")

  const available = new Set(tempByModel.keys())
  const active = MODELS.filter((m) => available.has(m.id))

  const field = (name: string, modelId: string, block: Block | undefined = hourly) =>
    nums(block, `${name}_${modelId}`)

  function valuesAt(name: string, index: number, block: Block | undefined = hourly): number[] {
    return finite(active.map((m) => at(field(name, m.id, block), index)))
  }
  function blend(name: string, index: number, block?: Block): number | null {
    return median(valuesAt(name, index, block))
  }
  function blendDir(index: number): number | null {
    return circMean(active.map((m) => ({ w: 1, d: at(field("wind_direction_10m", m.id), index) })))
  }
  function majorityCode(index: number, block: Block | undefined = hourly, name = "weather_code"): number | null {
    const votes = new Map<number, number>()
    for (const model of active) {
      const v = at(field(name, model.id, block), index)
      if (v == null) continue
      const code = Math.round(v)
      votes.set(code, (votes.get(code) ?? 0) + 1)
    }
    let best: number | null = null
    let count = 0
    for (const [code, n] of votes) {
      if (n > count) {
        best = code
        count = n
      }
    }
    return best
  }

  const ens = (ensembleBody ?? {}) as { daily?: Block; hourly?: Block }
  const ensDayRain = ensembleSystems(ens.daily, "precipitation_sum")
  const ensDayMax = ensembleSystems(ens.daily, "temperature_2m_max")
  const ensDayIndex = new Map(ensDayRain.times.map((t, i) => [t, i]))
  const ensHourRain = ensembleSystems(ens.hourly, "precipitation")
  const ensHourIndex = new Map<string, number>()
  ensHourRain.times.forEach((t, i) => {
    ensHourIndex.set(t, i)
    ensHourIndex.set(t.slice(0, 16), i)
  })

  function systemsAt(pack: { systems: EnsSystem[] }, index: number | undefined): EnsSystem[] {
    if (index == null) return []
    return pack.systems.filter((sys) => column(sys.cols, index).length >= 3)
  }

  function ensembleHourPop(time: string): number | null {
    const ei = ensHourIndex.get(time) ?? ensHourIndex.get(time.slice(0, 16))
    const systems = systemsAt(ensHourRain, ei)
    if (!systems.length) return null
    const votes: number[] = []
    for (const sys of systems) {
      const p = fraction(column(sys.cols, ei as number), (v) => v >= HOUR_WET_MM)
      if (p != null) votes.push(p)
    }
    return average(votes)
  }

  const hourlyFrom: "ensemble" | "models" = times.slice(nowI, nowI + 36).some((t) => ensembleHourPop(t) != null)
    ? "ensemble"
    : "models"

  const hourlyOut: HourPoint[] = []
  const fan: FanPoint[] = []
  const issued: IssuedHour[] = []
  for (let i = nowI; i < Math.min(times.length, nowI + 36); i++) {
    const time = times[i] ?? ""
    const hour = Number(time.slice(11, 13))
    const temps = finite(active.map((m) => at(tempByModel.get(m.id) ?? null, i)))
    const mid = median(temps)
    const avg = average(temps)
    const rainVotes = valuesAt("precipitation", i)
    const windDir = blendDir(i)
    const byCentre = new Map<string, number[]>()
    for (const model of active) {
      const t = at(tempByModel.get(model.id) ?? null, i)
      if (t == null) continue
      const list = byCentre.get(model.centre) ?? []
      list.push(t)
      byCentre.set(model.centre, list)
    }
    const { weekday } = weekdayOf(time.slice(0, 10))
    const showDay = i === nowI || hour === 0
    hourlyOut.push({
      time,
      label: showDay ? `${weekday} ${hourLabel(time)}` : hourLabel(time),
      showDay,
      temp: mid,
      apparent: blend("apparent_temperature", i),
      rain: median(rainVotes),
      pop: hourlyFrom === "ensemble" ? ensembleHourPop(time) : fraction(rainVotes, (v) => v >= HOUR_WET_MM),
      wind: blend("wind_speed_10m", i),
      gust: blend("wind_gusts_10m", i),
      dir: windDir,
      dirText: dirText(windDir),
      rh: blend("relative_humidity_2m", i),
      cloud: blend("cloud_cover", i),
      cape: blend("cape", i),
      uv: blend("uv_index", i),
      code: majorityCode(i),
    })
    issued.push({
      hourKey: time.slice(0, 16),
      median: mid,
      centre: centreMedian([...byCentre.values()]),
    })
    if (mid != null && avg != null && temps.length) {
      fan.push({
        time,
        label: hourLabel(time),
        median: mid,
        mean: avg,
        min: Math.min(...temps),
        max: Math.max(...temps),
      })
    }
  }

  const days: DayPoint[] = dates.map((date, d) => {
    const models: DayModel[] = active.map((m) => ({
      id: m.id,
      short: m.short,
      max: at(field("temperature_2m_max", m.id, daily), d),
      min: at(field("temperature_2m_min", m.id, daily), d),
      rain: at(field("precipitation_sum", m.id, daily), d),
    }))
    const maxes = finite(models.map((m) => m.max))
    const afternoon = hoursMatching(times, date, 12, 17)
    const stormWindow = hoursMatching(times, date, 12, 19)
    let seaHours = 0
    let peakCape: number | null = null
    for (const i of afternoon) {
      const dir = blendDir(i)
      const wind = blend("wind_speed_10m", i)
      if (onshore(dir) && (wind ?? 0) >= 12) seaHours += 1
    }
    for (const i of stormWindow) {
      const cape = blend("cape", i)
      if (cape != null) peakCape = peakCape == null ? cape : Math.max(peakCape, cape)
    }
    const seaBreeze = seaHours >= 3
    const ei = ensDayIndex.get(date)
    const rainSystems = systemsAt(ensDayRain, ei)
    const maxSystems = systemsAt(ensDayMax, ei)
    const popEach: number[] = []
    const pop5Each: number[] = []
    const rainMids: number[] = []
    const rainLo: number[] = []
    const rainHi: number[] = []
    for (const sys of rainSystems) {
      const vals = column(sys.cols, ei as number)
      const p1 = fraction(vals, (v) => v >= 1)
      const p5 = fraction(vals, (v) => v >= 5)
      const midRain = quantile(vals, 0.5)
      const lo = quantile(vals, 0.1)
      const hi = quantile(vals, 0.9)
      if (p1 != null) popEach.push(p1)
      if (p5 != null) pop5Each.push(p5)
      if (midRain != null) rainMids.push(midRain)
      if (lo != null) rainLo.push(lo)
      if (hi != null) rainHi.push(hi)
    }
    const maxLo: number[] = []
    const maxHi: number[] = []
    for (const sys of maxSystems) {
      const vals = column(sys.cols, ei as number)
      const lo = quantile(vals, 0.1)
      const hi = quantile(vals, 0.9)
      if (lo != null) maxLo.push(lo)
      if (hi != null) maxHi.push(hi)
    }
    const pop = average(popEach)
    const pop5 = average(pop5Each)
    const p50 = median(rainMids)
    const rainMean = median(models.map((m) => m.rain))
    const edges = rainEnvelope(rainLo, rainHi)
    const code = majorityCode(d, daily)
    const { weekday, dayNum } = weekdayOf(date)
    const sunrise = clock(stringAt(daily, "sunrise", d, active))
    const sunset = clock(stringAt(daily, "sunset", d, active))
    const shearEach: number[] = []
    for (const model of active) {
      let peakShear: number | null = null
      for (const i of stormWindow) {
        const low = at(field("wind_speed_10m", model.id), i)
        const lowDir = at(field("wind_direction_10m", model.id), i)
        const high = at(field("wind_speed_500hPa", model.id), i)
        const highDir = at(field("wind_direction_500hPa", model.id), i)
        if (low == null || lowDir == null || high == null || highDir == null) continue
        const shear = shearKmh(low, lowDir, high, highDir)
        if (shear == null) continue
        peakShear = peakShear == null ? shear : Math.max(peakShear, shear)
      }
      if (peakShear != null) shearEach.push(peakShear)
    }
    return {
      date,
      weekday,
      dayNum,
      tMax: median(models.map((m) => m.max)),
      tMin: median(models.map((m) => m.min)),
      rain: p50 ?? rainMean,
      rainMean,
      pop,
      pop5,
      p10: edges.dry,
      p90: edges.wet,
      ensLo: maxLo.length ? Math.min(...maxLo) : null,
      ensHi: maxHi.length ? Math.max(...maxHi) : null,
      wind: blend("wind_speed_10m_max", d, daily),
      gust: blend("wind_gusts_10m_max", d, daily),
      uv: blend("uv_index_max", d, daily),
      sunrise,
      sunset,
      spread: spreadOf(maxes),
      code,
      summary: summaryFor(pop, p50 ?? rainMean, code, peakCape),
      outlier: outlierNote(models),
      models,
      cape: peakCape,
      seaBreeze,
      voting: models.filter((model) => model.max != null).length,
      shear: median(shearEach),
      shearModels: shearEach.length,
      bureau: null,
    }
  })

  const nowTemps = finite(active.map((m) => at(tempByModel.get(m.id) ?? null, nowI)))
  const nowTemp = median(nowTemps)
  const nowMean = average(nowTemps)
  const lo = nowTemps.length ? Math.min(...nowTemps) : null
  const hi = nowTemps.length ? Math.max(...nowTemps) : null
  const gap = lo != null && hi != null ? hi - lo : 0
  const dir = blendDir(nowI)
  const today = days[0]
  const hourNow = Number(stamp.hourKey.slice(11, 13))
  const spreadDay = hourNow >= 16 ? (days[1] ?? today) : today
  const spreadWhen =
    spreadDay?.date === stamp.dateKey
      ? "Today's maximum"
      : spreadDay?.date === dates[1]
        ? "Tomorrow's maximum"
        : "The next maximum"
  const peak = days.slice(0, 5).reduce<DayPoint | undefined>((best, day) => {
    if (!best) return day
    const cape = day.cape ?? -1
    const bestCape = best.cape ?? -1
    if (cape > bestCape) return day
    if (cape === bestCape && (day.pop ?? -1) > (best.pop ?? -1)) return day
    return best
  }, undefined)

  const byCentre = new Map<string, number[]>()
  for (const model of active) {
    const t = at(tempByModel.get(model.id) ?? null, nowI)
    if (t == null) continue
    const list = byCentre.get(model.centre) ?? []
    list.push(t)
    byCentre.set(model.centre, list)
  }
  const centreTemp = centreMedian([...byCentre.values()])
  const centreCount = byCentre.size

  const modelsNow: ModelNow[] = active.map((m) => ({
    id: m.id,
    label: m.label,
    short: m.short,
    role: m.role,
    kind: m.kind,
    temp: at(tempByModel.get(m.id) ?? null, nowI),
    rainToday: at(field("precipitation_sum", m.id, daily), 0),
    maxToday: at(field("temperature_2m_max", m.id, daily), 0),
  }))

  const anchors: AnchorCard[] = trioFor(place).map((spot, idx) => {
    const loc = locs[idx]
    const h = loc?.hourly
    const dly = loc?.daily
    const tIndex = h?.time ? indexAt(h.time, stamp.hourKey) : nowI
    const date = dly?.time?.[0]
    const aft = h?.time && date ? hoursMatching(h.time, date, 12, 18) : []
    let cape: number | null = null
    for (const i of aft) {
      const c = median(active.map((m) => at(nums(h, `cape_${m.id}`), i)))
      if (c != null) cape = cape == null ? c : Math.max(cape, c)
    }
    const temp = median(active.map((m) => at(nums(h, `temperature_2m_${m.id}`), tIndex)))
    const wind = median(active.map((m) => at(nums(h, `wind_speed_10m_${m.id}`), tIndex)))
    const windDir = circMean(active.map((m) => ({ w: 1, d: at(nums(h, `wind_direction_10m_${m.id}`), tIndex) })))
    const tMax = median(active.map((m) => at(nums(dly, `temperature_2m_max_${m.id}`), 0)))
    const rain = median(active.map((m) => at(nums(dly, `precipitation_sum_${m.id}`), 0)))
    return {
      name: spot.name,
      role: roleFor(spot),
      temp,
      tMax,
      cape,
      rain,
      windText: wind != null && dirText(windDir) ? `${dirText(windDir)} ${Math.round(wind)}` : null,
    }
  })

  const dry = droughtFactor(past.rain14, past.daily.length ? daysSinceSoak(past.daily) : null)
  const soak = past.daily.length ? daysSinceSoak(past.daily) : null
  const fireDay = hourNow >= 18 ? (days[1] ?? today) : today
  const fireHour = fireDay ? indexAt(times, `${fireDay.date}T15:00`) : nowI
  const fireEach: number[] = []
  for (const model of active) {
    const t = at(field("temperature_2m", model.id), fireHour)
    const rh = at(field("relative_humidity_2m", model.id), fireHour)
    const wind = at(field("wind_speed_10m", model.id), fireHour)
    if (t == null || rh == null || wind == null) continue
    fireEach.push(ffdi(t, rh, wind, dry.df))
  }
  const ffdiValue = fireEach.length ? Math.round(median(fireEach) ?? NaN) : null
  const fireTemp = blend("temperature_2m", fireHour)
  const fireRh = blend("relative_humidity_2m", fireHour)
  const fireWind = blend("wind_speed_10m", fireHour)
  const fireCat = ffdiValue == null || !Number.isFinite(ffdiValue) ? "Unknown" : ffdiCategory(ffdiValue)
  const soakText = !soak
    ? ""
    : soak.capped
      ? " No day in that window reached 5 mm, so the proxy is floored."
      : ` ${soak.days} days since a day of 5 mm.`
  const dryness =
    past.source === "era5" && past.rain14 != null
      ? `Dryness is a 14-day rain proxy from ERA5, not a soil-moisture drought factor and not a raingauge: ${mm(past.rain14)} across ${past.days} days${past.through ? ` through ${past.through}` : ""}.${soakText}`
      : past.source === "ifs" && past.rain14 != null
        ? `Dryness is a 14-day rain proxy from IFS, because reanalysis did not load. Not a raingauge: ${mm(past.rain14)}.${soakText}`
        : "Dryness is a neutral guess, because recent rain was missing."
  const fireDetail =
    ffdiValue == null || !Number.isFinite(ffdiValue)
      ? "Not enough temperature, humidity and wind to score fire weather."
      : `McArthur ${fireCat} for ${fireDay?.weekday ?? "the afternoon"} 3pm, the median of ${fireEach.length} model indexes, not the index of the medians. Inputs beside it are still the separate medians: ${Math.round(fireTemp ?? 0)}°, humidity ${Math.round(fireRh ?? 0)}%, wind ${Math.round(fireWind ?? 0)} km/h. ${dryness} This is not an AFDRS rating and not a permit to burn.`

  const airRaw = airBody as { current?: Record<string, number | null> } | null
  const air = airRaw?.current
    ? {
        pm25: typeof airRaw.current.pm2_5 === "number" ? airRaw.current.pm2_5 : null,
        pm10: typeof airRaw.current.pm10 === "number" ? airRaw.current.pm10 : null,
        aqi: typeof airRaw.current.us_aqi === "number" ? airRaw.current.us_aqi : null,
        label: aqiLabel(typeof airRaw.current.us_aqi === "number" ? airRaw.current.us_aqi : null),
      }
    : null

  const ridge = onTheRidge(place)
  const peakDay = peak ?? today
  const dayName =
    peakDay?.date === stamp.dateKey
      ? "Today"
      : peakDay?.date === dates[1]
        ? "Tomorrow"
        : weekdayOf(peakDay?.date ?? stamp.dateKey).long

  let ahead = 0
  for (const hour of hourlyOut) {
    if (!hour.time.startsWith(stamp.dateKey)) break
    if (hour.rain != null) ahead += hour.rain
  }

  const firstEns = ensDayIndex.get(dates[0] ?? "")
  const ensembleIds = systemsAt(ensDayRain, firstEns).map((sys) => ENSEMBLE_LABEL[sys.id] ?? sys.id)
  const ensembleNames = ensembleIds.join(", ")

  const uvNow = blend("uv_index", nowI)
  const uvPeak = hourlyOut.reduce<number | null>((best, hour) => {
    if (hour.uv == null) return best
    return best == null ? hour.uv : Math.max(best, hour.uv)
  }, null)
  const physicsNow = median(finite(active.filter((model) => model.kind === "physics").map((model) => at(tempByModel.get(model.id) ?? null, nowI))))
  const aiNow = median(finite(active.filter((model) => model.kind === "ai").map((model) => at(tempByModel.get(model.id) ?? null, nowI))))
  const hero = heroChoice(nowTemp, centreTemp)

  const brief = writeBrief({
    place: place.name,
    ridge,
    temp: nowTemp,
    mean: nowMean,
    centre: centreTemp,
    centres: centreCount,
    lo,
    hi,
    live: active.length,
    dir,
    wind: blend("wind_speed_10m", nowI),
    pop: today?.pop ?? null,
    rain: today?.rain ?? null,
    p90: today?.p90 ?? null,
    ensembles: ensembleIds.length,
    ensembleNames,
    ahead,
    outlier: today?.outlier ?? null,
    stormDay: dayName,
    stormPop: peakDay?.pop ?? null,
    seaBreeze: peakDay?.seaBreeze ?? false,
    cape: peakDay?.cape ?? null,
    gust: peakDay?.gust ?? null,
    spread: spreadDay?.spread ?? null,
    spreadWhen,
    hero,
  })

  const stormShear =
    peakDay?.shear != null
      ? ` Surface to 500 hPa shear peaks near ${Math.round(peakDay.shear)} km/h, from ${peakDay.shearModels} models that publish that level. It is a deep-layer stand-in, not 0–6 km storm-relative shear.`
      : " No model published 500 hPa wind, so this is instability only."
  const stormDetail = peakDay
    ? `${dayName} is the highest afternoon CAPE in the next five days. The numbers are that CAPE, the ensemble chance of at least 1 mm, and the median gust.${stormShear} High CAPE without organised shear is not a storm forecast. ${
        peakDay.seaBreeze
          ? "The afternoon wind is onshore. That is reported, and it is not a penalty."
          : "The afternoon wind is not a sustained onshore flow."
      }`
    : "No afternoon in the next five days."

  const forecast: Forecast = {
    placeName: place.name,
    admin: place.admin ?? "NSW",
    elevation: Math.round(place.elevation),
    updatedLabel: prettyUpdated(),
    brief,
    gradient: gradientText(place.name, ridge, anchors),
    condition: conditionLabel(majorityCode(nowI)),
    cluster: gap >= 4 ? "Wide split" : gap >= 2 ? "Some spread" : "Tight cluster",
    centreTemp,
    centreCount,
    hero,
    warnings: [],
    warningsChecked: false,
    bureauPlace: null,
    bureauDistanceKm: null,
    runs,
    hourlyFrom,
    now: {
      temp: nowTemp,
      mean: nowMean,
      apparent: blend("apparent_temperature", nowI),
      rh: blend("relative_humidity_2m", nowI),
      dew: blend("dew_point_2m", nowI),
      wind: blend("wind_speed_10m", nowI),
      gust: blend("wind_gusts_10m", nowI),
      dirText: dirText(dir),
      pressure: blend("pressure_msl", nowI),
      cloud: blend("cloud_cover", nowI),
      code: majorityCode(nowI),
      lo,
      hi,
      uv: uvNow,
      uvPeak,
      physics: physicsNow,
      ai: aiNow,
    },
    modelsNow,
    hourly: hourlyOut,
    days,
    fan,
    anchors,
    observations,
    obsNote,
    scorecard: null,
    scoreStatus: "unavailable",
    storm: {
      day: dayName,
      cape: peakDay?.cape ?? null,
      pop: peakDay?.pop ?? null,
      gust: peakDay?.gust ?? null,
      seaBreeze: peakDay?.seaBreeze ?? false,
      shear: peakDay?.shear ?? null,
      shearModels: peakDay?.shearModels ?? 0,
      detail: stormDetail,
    },
    fire: {
      ffdi: ffdiValue != null && Number.isFinite(ffdiValue) ? ffdiValue : null,
      category: fireCat,
      detail: fireDetail,
    },
    air,
    radar,
    accessNote: silentNote(MODELS.filter((m) => !available.has(m.id)).map((m) => m.label)),
    liveModels: available.size,
    askedModels: MODELS.length,
    ensembles: ensembleIds.length,
    ensembleNames,
  }
  return { forecast, issued }
}

function silentNote(missing: string[]): string | null {
  if (!missing.length) return null
  const list = missing.length === 1 ? missing[0] : `${missing.slice(0, -1).join(", ")} and ${missing[missing.length - 1]}`
  return `No usable grid this run from ${list}. A missing model is left missing. Nothing is copied in from a related model.`
}

function stringAt(
  block: Block | undefined,
  fieldName: string,
  index: number,
  active: Array<{ id: string }>,
): string | null {
  if (!block) return null
  for (const model of active) {
    const raw = block[`${fieldName}_${model.id}`]
    const v = raw?.[index]
    if (typeof v === "string") return v
  }
  return null
}

function cacheKey(place: Place): string {
  return `v10:${place.latitude.toFixed(3)},${place.longitude.toFixed(3)},${Math.round(place.elevation)}`
}

function placeKeyOf(place: Place): string {
  return `${place.latitude.toFixed(3)},${place.longitude.toFixed(3)}`
}

function shiftDate(dateKey: string, days: number): string {
  const dt = new Date(`${dateKey}T12:00:00Z`)
  dt.setUTCDate(dt.getUTCDate() + days)
  return dt.toISOString().slice(0, 10)
}

function rainSeries(block: Block | undefined): Num[] | null {
  if (!block) return null
  const direct = nums(block, "precipitation_sum")
  if (direct?.some((v) => v != null)) return direct
  const key = Object.keys(block).find((k) => k.startsWith("precipitation_sum"))
  return key ? nums(block, key) : null
}

function sumRain(body: unknown, beforeDate: string): { rain14: number; days: number; through: string | null; daily: number[] } | null {
  const daily = (body as { daily?: Block } | null)?.daily
  const times = daily?.time ?? []
  const rain = rainSeries(daily)
  if (!rain) return null
  let sum = 0
  let days = 0
  let through: string | null = null
  const dailyVals: number[] = []
  times.forEach((date, i) => {
    if (date >= beforeDate) return
    const v = rain[i]
    if (v == null) return
    sum += v
    days += 1
    dailyVals.push(v)
    if (!through || date > through) through = date
  })
  if (!days) return null
  return { rain14: sum, days, through, daily: dailyVals }
}

async function fortnightRain(place: Place): Promise<PastRain> {
  const today = sydneyStamp().dateKey
  const archiveUrl = new URL("https://archive-api.open-meteo.com/v1/archive")
  archiveUrl.searchParams.set("latitude", String(place.latitude))
  archiveUrl.searchParams.set("longitude", String(place.longitude))
  archiveUrl.searchParams.set("elevation", String(place.elevation))
  archiveUrl.searchParams.set("start_date", shiftDate(today, -14))
  archiveUrl.searchParams.set("end_date", shiftDate(today, -1))
  archiveUrl.searchParams.set("daily", "precipitation_sum")
  archiveUrl.searchParams.set("timezone", "Australia/Sydney")
  try {
    const summed = sumRain(await fetchJson(archiveUrl.toString()), today)
    if (summed && summed.days >= 7) return { source: "era5", ...summed }
  } catch {
    // Reanalysis can lag or refuse a recent end date. IFS is the fallback.
  }

  const pastUrl = new URL("https://api.open-meteo.com/v1/forecast")
  pastUrl.searchParams.set("latitude", String(place.latitude))
  pastUrl.searchParams.set("longitude", String(place.longitude))
  pastUrl.searchParams.set("elevation", String(place.elevation))
  pastUrl.searchParams.set("daily", "precipitation_sum")
  pastUrl.searchParams.set("past_days", "14")
  pastUrl.searchParams.set("forecast_days", "1")
  pastUrl.searchParams.set("models", "ecmwf_ifs")
  pastUrl.searchParams.set("timezone", "Australia/Sydney")
  try {
    const summed = sumRain(await fetchJson(pastUrl.toString()), today)
    if (summed) return { source: "ifs", ...summed }
  } catch {
    // Missing rain stays a neutral dryness guess inside the fire card.
  }
  return { rain14: null, source: "none", days: 0, through: null, daily: [] }
}

function applyBureau(forecast: Forecast, bureau: Awaited<ReturnType<typeof loadBureau>>): void {
  if (!bureau) return
  forecast.bureauPlace = bureau.place
  forecast.bureauDistanceKm = bureau.distanceKm
  const byDate = new Map(bureau.periods.map((period) => [period.date, period]))
  for (const day of forecast.days) {
    const period = byDate.get(day.date)
    if (!period) continue
    const card: BureauDay = {
      place: bureau.place,
      distanceKm: bureau.distanceKm,
      tMax: period.tMax,
      tMin: period.tMin,
      precis: period.precis,
      rain: period.rain,
      pop: period.pop,
    }
    day.bureau = card
  }
}

function buildScorecard(
  place: Place,
  station: { id: string; name: string; distanceKm: number } | null,
  pack: import("./ledger").ScorePack | null,
): Scorecard | null {
  if (!pack) return null
  const rows = [...pack.recent].reverse().map((hit) => {
    const { weekday } = weekdayOf(hit.hourKey.slice(0, 10))
    const error = hit.median != null && hit.obs != null ? hit.median - hit.obs : null
    const centreError = hit.centre != null && hit.obs != null ? hit.centre - hit.obs : null
    return {
      hourKey: hit.hourKey,
      label: `${weekday} ${hourLabel(hit.hourKey)}`,
      median: hit.median,
      centre: hit.centre,
      obs: hit.obs,
      error,
      centreError,
    }
  })
  const ridge = onTheRidge(place)
  const note = !station
    ? "No station temperature this run. The ledger still keeps the first median issued at least 3 hours ahead."
    : station.id === "MUDIE"
      ? `Mudie is a private station, ${station.distanceKm} km from this point, not a Bureau AWS. Only forecasts issued at least 3 hours before the hour are scored. Error is that median minus the station. Centre error uses the same hours.`
      : `${station.name} (${station.id}) is ${station.distanceKm} km away.${ridge ? " That station is not the ridge." : ""} Only forecasts issued at least 3 hours ahead are scored. Error is the median minus the station.`
  return {
    station: station?.name ?? "No station",
    stationId: station?.id ?? "",
    distanceKm: station?.distanceKm ?? null,
    mae: pack.mae,
    bias: pack.bias,
    centreMae: pack.centreMae,
    centreBias: pack.centreBias,
    count: pack.count,
    leadHours: 3,
    rows,
    byHour: pack.byHour
      .filter((row) => row.count >= 2)
      .map((row) => ({ ...row, hour: hourLabel(`2000-01-01T${row.hour}:00`) })),
    note,
  }
}

/** Keep the in-memory cache small: searched places would otherwise pile up in a warm instance. */
function remember(key: string, value: ForecastResult, at = Date.now()): void {
  cache.delete(key)
  cache.set(key, { at, value })
  while (cache.size > CACHE_LIMIT) {
    const oldest = cache.keys().next().value
    if (oldest === undefined) break
    cache.delete(oldest)
  }
}

async function load(place: Place): Promise<ForecastResult> {
  const key = cacheKey(place)
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < TTL) return hit.value
  const pending = inflight.get(key)
  if (pending) return pending
  const job = loadFresh(place, key).finally(() => inflight.delete(key))
  inflight.set(key, job)
  return job
}

async function loadFresh(place: Place, key: string): Promise<ForecastResult> {
  try {
    // Loaded lazily so the database client stays out of the browser bundle.
    const { cachedForecast, storeForecast, scoreHours, databaseReady } = await import("./ledger")
    const stored = await cachedForecast(key, TTL)
    if (stored) {
      remember(key, stored.value, stored.storedAt)
      return stored.value
    }

    const spots = trioFor(place)
    const forecastUrl = new URL("https://api.open-meteo.com/v1/forecast")
    forecastUrl.searchParams.set("latitude", spots.map((s) => s.latitude).join(","))
    forecastUrl.searchParams.set("longitude", spots.map((s) => s.longitude).join(","))
    forecastUrl.searchParams.set("elevation", spots.map((s) => s.elevation).join(","))
    forecastUrl.searchParams.set("hourly", HOURLY)
    forecastUrl.searchParams.set("daily", DAILY)
    forecastUrl.searchParams.set("models", MODEL_PARAM)
    forecastUrl.searchParams.set("forecast_days", "10")
    forecastUrl.searchParams.set("timezone", "Australia/Sydney")
    forecastUrl.searchParams.set("wind_speed_unit", "kmh")

    const ensUrl = new URL("https://ensemble-api.open-meteo.com/v1/ensemble")
    ensUrl.searchParams.set("latitude", String(place.latitude))
    ensUrl.searchParams.set("longitude", String(place.longitude))
    ensUrl.searchParams.set("elevation", String(place.elevation))
    ensUrl.searchParams.set("hourly", "precipitation")
    ensUrl.searchParams.set("daily", "precipitation_sum,temperature_2m_max")
    ensUrl.searchParams.set("models", ENSEMBLE_PARAM)
    ensUrl.searchParams.set("forecast_days", "10")
    ensUrl.searchParams.set("timezone", "Australia/Sydney")

    const airUrl = new URL("https://air-quality-api.open-meteo.com/v1/air-quality")
    airUrl.searchParams.set("latitude", String(place.latitude))
    airUrl.searchParams.set("longitude", String(place.longitude))
    airUrl.searchParams.set("current", "pm2_5,pm10,us_aqi")
    airUrl.searchParams.set("timezone", "Australia/Sydney")

    // Everything is fetched at once. Open-Meteo "too many concurrent requests"
    // replies are retried inside fetchJson.
    const [forecast, ensemble, past, air, radar, runs, stations, ridgeObs, bureau, warningCheck] = await Promise.all([
      fetchJson(forecastUrl.toString()),
      fetchJson(ensUrl.toString()).catch(() => null),
      fortnightRain(place),
      fetchJson(airUrl.toString()).catch(() => null),
      loadRadar(place.latitude, place.longitude).catch(() => ({
        site: "Sydney (Terrey Hills)",
        clutter: false,
        coverage: "inside" as const,
        ranges: [],
      })),
      latestCycles(place).catch(() => []),
      loadStations(place),
      loadRidgeStation(place).catch(() => null),
      loadBureau(place).catch(() => null),
      loadWarnings(place).catch(() => ({ checked: false, warnings: [] })),
    ])
    const cards = ridgeObs ? [ridgeObs.card, ...stations.cards].slice(0, 3) : stations.cards
    const obsNote = ridgeObs
      ? "Mudie is a private station on the ridge, not a Bureau AWS. The other cards are METARs."
      : stations.note
    const built = assemble(place, asLocs(forecast), ensemble, past, air, radar, runs, cards, obsNote)
    applyBureau(built.forecast, bureau)
    built.forecast.warnings = warningCheck.warnings
    built.forecast.warningsChecked = warningCheck.checked

    // Only the preset places are scored, so the ledger cannot grow without limit.
    const scored = PRESETS.some((preset) => near(preset, place, 2))
    if (!scored) {
      built.forecast.scoreStatus = "not-scored"
    } else if (!databaseReady()) {
      built.forecast.scoreStatus = "no-database"
    } else {
      const scoreStation = ridgeObs
        ? { id: "MUDIE", name: "Mudie", distanceKm: ridgeObs.card.distanceKm ?? 0 }
        : stations.score
          ? { id: stations.score.id, name: stations.score.name, distanceKm: stations.score.distanceKm }
          : null
      const hits = await scoreHours({
        placeKey: placeKeyOf(place),
        nowHour: sydneyStamp().hourKey,
        station: scoreStation?.id ?? null,
        obs: ridgeObs ? ridgeObs.byHour : (stations.score?.byHour ?? null),
        hours: built.issued,
      })
      built.forecast.scorecard = buildScorecard(place, scoreStation, hits)
      built.forecast.scoreStatus = built.forecast.scorecard ? "ok" : "unavailable"
    }
    const value: ForecastResult = { ok: true, forecast: built.forecast }
    remember(key, value)
    await storeForecast(key, value)
    return value
  } catch (error) {
    const message = error instanceof Error ? error.message : "The forecast could not be loaded."
    return { ok: false, error: message }
  }
}

export const getForecast = createServerFn({ method: "GET" })
  .validator((input: Place) => input)
  .handler(async ({ data }): Promise<ForecastResult> => {
    const place = cleanPlace(data) ?? BEROWRA
    return load(place)
  })

export const searchPlaces = createServerFn({ method: "GET" })
  .validator((query: string) => query)
  .handler(async ({ data }): Promise<SearchHit[]> => {
    const q = String(data ?? "").trim()
    if (q.length < 2 || q.length > 60) return []
    if (q === "2082" || /berowra\s*heights/i.test(q)) {
      return [{ ...BEROWRA, admin: BEROWRA.admin ?? "NSW" }]
    }
    const url = new URL("https://geocoding-api.open-meteo.com/v1/search")
    url.searchParams.set("name", q)
    url.searchParams.set("count", "8")
    url.searchParams.set("language", "en")
    url.searchParams.set("format", "json")
    url.searchParams.set("countryCode", "AU")
    try {
      const body = (await fetchJson(url.toString())) as {
        results?: Array<{
          name?: string
          latitude?: number
          longitude?: number
          elevation?: number
          admin1?: string
          country_code?: string
        }>
      }
      const hits = (body.results ?? [])
        .filter((r) => r.country_code === "AU" && r.name && r.latitude != null && r.longitude != null)
        .map((r) => ({
          name: r.name as string,
          latitude: r.latitude as number,
          longitude: r.longitude as number,
          elevation: typeof r.elevation === "number" ? r.elevation : 40,
          admin: r.admin1 ?? "Australia",
        }))
      hits.sort((a, b) => Number(b.admin === "New South Wales") - Number(a.admin === "New South Wales"))
      return hits.slice(0, 6)
    } catch {
      return []
    }
  })
