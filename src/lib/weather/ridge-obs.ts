import { dirText, sydneyStamp } from "./interpret.ts"
import type { Place } from "./places"
import type { StationObs } from "./types"

const DIRECT = "http://www.mudiefamily.org/weather/clientraw.txt"
const PROXY = `https://berowra-proxy.rodmiles478.workers.dev/?url=${encodeURIComponent(DIRECT)}`

export type RidgeObs = {
  card: StationObs
  byHour: Record<string, number>
}

function num(value: string | undefined): number | null {
  if (value == null) return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

function km(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const r = 6371
  const dLat = ((bLat - aLat) * Math.PI) / 180
  const dLon = ((bLon - aLon) * Math.PI) / 180
  const la1 = (aLat * Math.PI) / 180
  const la2 = (bLat * Math.PI) / 180
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLon / 2) ** 2
  return 2 * r * Math.asin(Math.min(1, Math.sqrt(h)))
}

async function pull(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(8000),
      headers: { Accept: "text/plain", "User-Agent": "Ridge/1.0 (Berowra Heights forecast)" },
    })
    if (!res.ok) return null
    const text = await res.text()
    return text.includes("12345") ? text : null
  } catch {
    return null
  }
}

export function parseClientraw(text: string, place: Place): RidgeObs | null {
  const parts = text.trim().split(/\s+/)
  const temp = num(parts[4])
  if (temp == null || parts[0] !== "12345") return null
  const windKt = num(parts[1])
  const gustKt = num(parts[2])
  const dir = num(parts[3])
  let lat = -33.6225
  let lon = 151.1458
  for (let i = 0; i < parts.length - 1; i++) {
    const a = num(parts[i])
    const b = num(parts[i + 1])
    if (a != null && b != null && a < -10 && a > -45 && Math.abs(b) > 110 && Math.abs(b) < 155) {
      lat = a
      lon = Math.abs(b)
      break
    }
  }
  const distance = Math.round(km(place.latitude, place.longitude, lat, lon))
  if (distance > 30) return null
  const hour = parts[29]
  const minute = parts[30]
  const when = hour && minute ? `${Number(hour) % 12 || 12}:${minute}${Number(hour) >= 12 ? "pm" : "am"}` : "now"
  const wind = windKt == null ? null : Math.round(windKt * 1.852)
  const gust = gustKt == null ? null : Math.round(gustKt * 1.852)
  const dirName = dirText(dir)
  const windText = wind == null ? null : wind < 2 ? "Calm" : `${dirName ?? ""} ${wind} km/h${gust != null ? `, gust ${gust}` : ""}`.trim()
  const hourKey = sydneyStamp().hourKey
  return {
    card: {
      role: "Ridge station",
      name: "Mudie",
      id: "MUDIE",
      elevation: null,
      distanceKm: distance,
      temp,
      change: null,
      windText,
      when,
    },
    byHour: { [hourKey]: temp },
  }
}

export async function loadRidgeStation(place: Place): Promise<RidgeObs | null> {
  const text = (await pull(DIRECT)) ?? (await pull(PROXY))
  if (!text) return null
  return parseClientraw(text, place)
}
