import { databaseConfigured, dbMisconfigured, getSql } from "@/lib/db"
import { sydneyLocalToUtc } from "./interpret"
import type { ForecastResult, HourScore } from "./types"

const LEAD_MS = 3 * 60 * 60 * 1000
const KEEP_DAYS = 90
const KEEP_HOURS = KEEP_DAYS * 24

/** True when a database is connected, so the cache and the scorecard can work. */
export function databaseReady(): boolean {
  return databaseConfigured && !dbMisconfigured
}

export type ScoreHit = {
  hourKey: string
  median: number | null
  centre: number | null
  obs: number | null
}

export type ScorePack = {
  recent: ScoreHit[]
  mae: number | null
  bias: number | null
  centreMae: number | null
  centreBias: number | null
  count: number
  byHour: HourScore[]
}

function num(value: unknown): number | null {
  if (value == null) return null
  const n = typeof value === "number" ? value : Number(value)
  return Number.isFinite(n) ? n : null
}

function mean(values: number[]): number | null {
  if (!values.length) return null
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function leadOk(hourKey: string, issuedAt: number): boolean {
  const valid = sydneyLocalToUtc(hourKey)
  if (valid == null || !Number.isFinite(issuedAt)) return false
  return valid - issuedAt >= LEAD_MS
}

export async function cachedForecast(
  key: string,
  ttlMs: number,
): Promise<{ value: ForecastResult; storedAt: number } | null> {
  try {
    const sql = await getSql()
    const rows = await sql<{ payload: string; stored_at: string | Date }>`
      select payload, stored_at from ridge_cache where cache_key = ${key}
    `
    const row = rows[0]
    if (!row) return null
    const at = new Date(row.stored_at).getTime()
    if (!Number.isFinite(at) || Date.now() - at > ttlMs) return null
    const parsed = JSON.parse(row.payload) as ForecastResult
    if (!parsed || parsed.ok !== true || !Array.isArray(parsed.forecast.observations)) return null
    if (!Array.isArray(parsed.forecast.radar?.ranges)) return null
    return { value: parsed, storedAt: at }
  } catch {
    return null
  }
}

export async function storeForecast(key: string, value: ForecastResult): Promise<void> {
  try {
    const sql = await getSql()
    const payload = JSON.stringify(value)
    await sql`
      insert into ridge_cache (cache_key, payload, stored_at)
      values (${key}, ${payload}, now())
      on conflict (cache_key) do update set payload = excluded.payload, stored_at = now()
    `
    // Searched places leave rows behind. Anything not refreshed for two days goes.
    await sql`delete from ridge_cache where stored_at < now() - interval '2 days'`
  } catch {
    // A cache miss next time is fine. The forecast itself already succeeded.
  }
}

export async function scoreHours(input: {
  placeKey: string
  nowHour: string
  station: string | null
  obs: Record<string, number> | null
  hours: Array<{ hourKey: string; median: number | null; centre: number | null }>
}): Promise<ScorePack | null> {
  try {
    const sql = await getSql()
    const nowMs = Date.now()
    for (const hour of input.hours) {
      if (hour.median == null) continue
      const valid = sydneyLocalToUtc(hour.hourKey)
      if (valid == null || valid - nowMs < LEAD_MS) continue
      await sql`
        insert into ridge_score (place_key, hour_key, median_c, centre_c)
        values (${input.placeKey}, ${hour.hourKey}, ${hour.median}, ${hour.centre})
        on conflict (place_key, hour_key) do nothing
      `
    }
    if (input.obs && input.station) {
      for (const [hourKey, temp] of Object.entries(input.obs)) {
        if (hourKey > input.nowHour) continue
        await sql`
          update ridge_score
          set obs_c = ${temp}, obs_station = ${input.station}, obs_at = now()
          where place_key = ${input.placeKey} and hour_key = ${hourKey} and obs_c is null
        `
      }
    }
    const cutoff = input.nowHour.slice(0, 10)
    const old = new Date(`${cutoff}T12:00:00Z`)
    old.setUTCDate(old.getUTCDate() - KEEP_DAYS)
    const oldKey = old.toISOString().slice(0, 13) + ":00"
    await sql`delete from ridge_score where place_key = ${input.placeKey} and hour_key < ${oldKey}`
    const rows = await sql<{
      hour_key: string
      median_c: unknown
      centre_c: unknown
      obs_c: unknown
      issued_at: string | Date
    }>`
      select hour_key, median_c, centre_c, obs_c, issued_at
      from ridge_score
      where place_key = ${input.placeKey} and obs_c is not null and hour_key <= ${input.nowHour}
      order by hour_key desc
      limit ${KEEP_HOURS}
    `
    const scored = rows
      .map((row) => ({
        hourKey: row.hour_key,
        median: num(row.median_c),
        centre: num(row.centre_c),
        obs: num(row.obs_c),
        issuedAt: new Date(row.issued_at).getTime(),
      }))
      .filter((row) => leadOk(row.hourKey, row.issuedAt))
    const errors = scored
      .map((row) => (row.median != null && row.obs != null ? row.median - row.obs : null))
      .filter((value): value is number => value != null)
    const centreErrors = scored
      .map((row) => (row.centre != null && row.obs != null ? row.centre - row.obs : null))
      .filter((value): value is number => value != null)
    const buckets = new Map<string, number[]>()
    for (const row of scored) {
      if (row.median == null || row.obs == null) continue
      const hour = row.hourKey.slice(11, 13)
      const list = buckets.get(hour) ?? []
      list.push(row.median - row.obs)
      buckets.set(hour, list)
    }
    const byHour = [...buckets.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([hour, values]) => ({
        hour,
        bias: mean(values) ?? 0,
        mae: mean(values.map((value) => Math.abs(value))) ?? 0,
        count: values.length,
      }))
    return {
      recent: scored.slice(0, 12).map(({ hourKey, median, centre, obs }) => ({ hourKey, median, centre, obs })),
      mae: mean(errors.map((value) => Math.abs(value))),
      bias: mean(errors),
      centreMae: mean(centreErrors.map((value) => Math.abs(value))),
      centreBias: mean(centreErrors),
      count: errors.length,
      byHour,
    }
  } catch {
    return null
  }
}
