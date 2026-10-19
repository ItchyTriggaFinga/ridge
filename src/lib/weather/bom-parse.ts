export type BomTown = {
  state: string
  name: string
  product: string
  lat: number
  lon: number
}

export type BomPeriod = {
  date: string
  tMax: number | null
  tMin: number | null
  precis: string | null
  rain: string | null
  pop: string | null
}

const BASE32 = "0123456789bcdefghjkmnpqrstuvwxyz"

export function geohash(lat: number, lon: number, precision = 7): string {
  let latMin = -90
  let latMax = 90
  let lonMin = -180
  let lonMax = 180
  let hash = ""
  let bit = 0
  let ch = 0
  let even = true
  while (hash.length < precision) {
    if (even) {
      const mid = (lonMin + lonMax) / 2
      if (lon >= mid) {
        ch = (ch << 1) | 1
        lonMin = mid
      } else {
        ch = ch << 1
        lonMax = mid
      }
    } else {
      const mid = (latMin + latMax) / 2
      if (lat >= mid) {
        ch = (ch << 1) | 1
        latMin = mid
      } else {
        ch = ch << 1
        latMax = mid
      }
    }
    even = !even
    if (++bit === 5) {
      hash += BASE32[ch] ?? ""
      bit = 0
      ch = 0
    }
  }
  return hash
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

export function nearestTown(lat: number, lon: number, towns: BomTown[], maxKm = 160): (BomTown & { distanceKm: number }) | null {
  let best: BomTown | null = null
  let bestD = maxKm
  for (const town of towns) {
    if (!Number.isFinite(town.lat) || !Number.isFinite(town.lon)) continue
    const distance = km(lat, lon, town.lat, town.lon)
    if (distance < bestD) {
      best = town
      bestD = distance
    }
  }
  if (!best) return null
  return { ...best, distanceKm: Math.round(bestD) }
}

function num(text: string | null): number | null {
  if (text == null) return null
  const value = Number(text)
  return Number.isFinite(value) ? value : null
}

function decode(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
}

/** Town precis from a Bureau AMOC forecast product. Not blended into the model median. */
export function parseTown(xml: string, town: string): BomPeriod[] {
  const wanted = town.toLowerCase()
  const blocks = xml.matchAll(/<area\b([^>]*)>([\s\S]*?)<\/area>/g)
  for (const block of blocks) {
    const attrs = block[1] ?? ""
    const body = block[2] ?? ""
    if (!/type="location"/.test(attrs)) continue
    const description = /description="([^"]+)"/.exec(attrs)?.[1]
    if (!description || decode(description).toLowerCase() !== wanted) continue
    const periods: BomPeriod[] = []
    for (const period of body.matchAll(/<forecast-period\b([^>]*)>([\s\S]*?)<\/forecast-period>/g)) {
      const start = /start-time-local="(\d{4}-\d{2}-\d{2})/.exec(period[1] ?? "")?.[1]
      if (!start) continue
      const inner = period[2] ?? ""
      const element = (type: string) => {
        const found = new RegExp(`<element type="${type}"[^>]*>([^<]*)</element>`).exec(inner)
        return found?.[1] ?? null
      }
      const text = (type: string) => {
        const found = new RegExp(`<text type="${type}">([^<]*)</text>`).exec(inner)
        return found?.[1] ? decode(found[1]) : null
      }
      periods.push({
        date: start,
        tMax: num(element("air_temperature_maximum")),
        tMin: num(element("air_temperature_minimum")),
        precis: text("precis"),
        rain: element("precipitation_range"),
        pop: text("probability_of_precipitation"),
      })
    }
    return periods
  }
  return []
}
