import type { ModelRun } from "./types"

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** A run older than this is a stale metadata file, not the forecast on the desk. */
const FRESH_MS = 36 * 60 * 60 * 1000

const TRACKED = [
  ["ecmwf_ifs", "IFS"],
  ["bom_access_global", "ACCESS-G"],
] as const

/**
 * Age line from Open-Meteo's model metadata. Two small JSON files, not a probe of
 * every recent cycle. A timestamp older than a day and a half is ignored: ACCESS-G's
 * file has sat unchanged while the forecast itself moved on.
 */
export function runFromInit(name: string, initUnix: number, now = Date.now()): ModelRun | null {
  if (!Number.isFinite(initUnix)) return null
  const started = initUnix * 1000
  const ageMs = now - started
  if (ageMs < 0 || ageMs > FRESH_MS) return null
  const date = new Date(started)
  const ageHours = Math.max(0, Math.round(ageMs / 3_600_000))
  const hour = date.getUTCHours()
  const day = date.getUTCDate()
  const month = MONTHS[date.getUTCMonth()] ?? ""
  return { name, label: `${name} ${hour}z ${day} ${month}, ${ageHours} h old`, ageHours }
}

async function metaRun(model: string, name: string): Promise<ModelRun | null> {
  try {
    const res = await fetch(`https://api.open-meteo.com/data/${model}/static/meta.json`, {
      signal: AbortSignal.timeout(8000),
      headers: { Accept: "application/json", "User-Agent": "Ridge/1.0 (Berowra Heights forecast)" },
    })
    if (!res.ok) return null
    const body = (await res.json()) as { last_run_initialisation_time?: unknown }
    const init = body.last_run_initialisation_time
    if (typeof init !== "number") return null
    return runFromInit(name, init)
  } catch {
    return null
  }
}

/** One metadata read per tracked model. A miss leaves that model off the age line. */
export async function latestCycles(): Promise<ModelRun[]> {
  const runs = await Promise.all(TRACKED.map(([id, name]) => metaRun(id, name)))
  return runs.filter((run): run is ModelRun => run != null)
}
