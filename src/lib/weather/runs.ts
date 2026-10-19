import type { ModelRun } from "./types"
import type { Place } from "./places"

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

function cycleSlots(now = new Date()): string[] {
  const t = new Date(now)
  t.setUTCMinutes(0, 0, 0)
  t.setUTCHours(t.getUTCHours() - (t.getUTCHours() % 6))
  const slots: string[] = []
  for (let i = 0; i < 4; i++) {
    const y = t.getUTCFullYear()
    const m = String(t.getUTCMonth() + 1).padStart(2, "0")
    const d = String(t.getUTCDate()).padStart(2, "0")
    const hh = String(t.getUTCHours()).padStart(2, "0")
    slots.push(`${y}-${m}-${d}T${hh}:00`)
    t.setUTCHours(t.getUTCHours() - 6)
  }
  return slots
}

async function probe(model: string, run: string, place: Place): Promise<boolean> {
  const url = new URL("https://single-runs-api.open-meteo.com/v1/forecast")
  url.searchParams.set("latitude", String(place.latitude))
  url.searchParams.set("longitude", String(place.longitude))
  url.searchParams.set("hourly", "temperature_2m")
  url.searchParams.set("models", model)
  url.searchParams.set("forecast_hours", "1")
  url.searchParams.set("run", run)
  url.searchParams.set("timezone", "UTC")
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(8000),
      headers: { Accept: "application/json", "User-Agent": "Ridge/1.0 (Berowra Heights forecast)" },
    })
    if (!res.ok) return false
    const body = (await res.json()) as { hourly?: { time?: string[] }; error?: boolean }
    if (body.error) return false
    return Boolean(body.hourly?.time?.length)
  } catch {
    return false
  }
}

function labelFor(name: string, run: string): ModelRun | null {
  const started = Date.parse(`${run}Z`)
  if (!Number.isFinite(started)) return null
  const ageHours = Math.max(0, Math.round((Date.now() - started) / 3_600_000))
  const hour = Number(run.slice(11, 13))
  const day = Number(run.slice(8, 10))
  const month = MONTHS[Number(run.slice(5, 7)) - 1] ?? ""
  return { name, label: `${name} ${hour}z ${day} ${month}, ${ageHours} h old`, ageHours }
}

/** One parallel pass over the last four cycles. A miss leaves the age line off. It does not block the forecast. */
export async function latestCycles(place: Place): Promise<ModelRun[]> {
  const slots = cycleSlots()
  const models = [
    ["ecmwf_ifs", "IFS"],
    ["bom_access_global", "ACCESS-G"],
  ] as const
  const checks = await Promise.all(
    models.flatMap(([id, name]) =>
      slots.map(async (run) => ({ name, run, ok: await probe(id, run, place) })),
    ),
  )
  const runs: ModelRun[] = []
  for (const [, name] of models) {
    const hit = slots.map((run) => checks.find((row) => row.name === name && row.run === run && row.ok)).find(Boolean)
    if (!hit) continue
    const labelled = labelFor(name, hit.run)
    if (labelled) runs.push(labelled)
  }
  return runs
}
