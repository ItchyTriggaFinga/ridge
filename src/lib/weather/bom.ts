import towns from "./bom-places.json"
import { geohash, nearestTown, parseTown, type BomPeriod, type BomTown } from "./bom-parse"
import type { WarningNote } from "./types"
import type { Place } from "./places"

export type BureauPack = {
  place: string
  distanceKm: number
  periods: BomPeriod[]
} | null

const places = towns as BomTown[]
const xmlCache = new Map<string, { at: number; xml: string }>()
const XML_TTL = 20 * 60 * 1000

async function fetchText(url: string): Promise<string> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(15000),
    headers: { Accept: "application/xml,text/xml,application/json", "User-Agent": "Ridge/1.0 (Berowra Heights forecast)" },
  })
  if (!res.ok) throw new Error(`bureau ${res.status} for ${new URL(url).pathname}`)
  return res.text()
}

function logBureau(what: string, error: unknown): void {
  // Logged so a failed Bureau fetch shows up in the Vercel logs instead of vanishing.
  console.warn(`[bureau] ${what} failed: ${error instanceof Error ? error.message : String(error)}`)
}

/** `checked: false` means the warnings could not be fetched, not that there are none. */
export type WarningCheck = { checked: boolean; warnings: WarningNote[] }

async function productXml(product: string): Promise<string | null> {
  const hit = xmlCache.get(product)
  if (hit && Date.now() - hit.at < XML_TTL) return hit.xml
  try {
    const xml = await fetchText(`https://www.bom.gov.au/fwo/${product}.xml`)
    if (!xml.includes("<forecast")) return null
    xmlCache.set(product, { at: Date.now(), xml })
    return xml
  } catch (error) {
    logBureau(`précis ${product}`, error)
    return null
  }
}

export async function loadBureau(place: Place): Promise<BureauPack> {
  const town = nearestTown(place.latitude, place.longitude, places)
  if (!town) return null
  const xml = await productXml(town.product)
  if (!xml) return null
  const periods = parseTown(xml, town.name)
  if (!periods.length) return null
  return { place: town.name, distanceKm: town.distanceKm, periods }
}

export async function loadWarnings(place: Place): Promise<WarningCheck> {
  try {
    const hash = geohash(place.latitude, place.longitude, 7)
    const body = (await fetchText(`https://api.weather.bom.gov.au/v1/locations/${hash}/warnings`).then((text) =>
      JSON.parse(text),
    )) as {
      data?: Array<{
        id?: string
        title?: string
        short_title?: string
        state?: string
        warning_group_type?: string
        phase?: string
        expiry_time?: string
      }>
    }
    if (!Array.isArray(body?.data)) throw new Error("warnings reply had no data list")
    const now = Date.now()
    const warnings = body.data
      .filter((row) => row.phase !== "cancelled" && row.id && row.short_title)
      .filter((row) => {
        const expiry = Date.parse(row.expiry_time ?? "")
        return !Number.isFinite(expiry) || expiry > now
      })
      .map((row) => ({
        id: String(row.id),
        title: String(row.title ?? ""),
        headline: String(row.short_title),
        state: String(row.state ?? ""),
        major: row.warning_group_type === "major",
      }))
    return { checked: true, warnings }
  } catch (error) {
    logBureau("warnings", error)
    return { checked: false, warnings: [] }
  }
}
