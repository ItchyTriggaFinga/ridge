import type { RadarRange, RadarView } from "./types"
import { radarPin } from "./radar-coast"
import { chooseRadar, nearestRadar } from "./radar-sites"

const LOOP_HOST = "https://reg.bom.gov.au"
const ASSET_HOST = "https://www.bom.gov.au"

function frameLabel(path: string): string {
  const match = path.match(/(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})\.png$/)
  if (!match) return "Radar"
  const iso = `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:00Z`
  return new Intl.DateTimeFormat("en-AU", {
    timeZone: "Australia/Sydney",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso))
}

async function fetchText(url: string): Promise<string> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(12000),
    headers: {
      Accept: "text/html",
      "User-Agent": "Mozilla/5.0",
    },
  })
  if (!res.ok) throw new Error(`radar ${res.status}`)
  return res.text()
}

async function loadRange(
  product: { km: number; code: string },
  lat: number,
  lon: number,
  site: { lat: number; lon: number },
): Promise<RadarRange | null> {
  const html = await fetchText(`${LOOP_HOST}/products/${product.code}.loop.shtml`)
  const frames = [...html.matchAll(/theImageNames\[\d+\]\s*=\s*"(\/radar\/IDR\d+\.T\.\d{12}\.png)"/g)].map(
    (match) => ({
      label: frameLabel(match[1]),
      src: `${ASSET_HOST}${match[1]}`,
    }),
  )
  if (!frames.length) return null
  const pin = radarPin(lat, lon, product.km, site)
  return {
    km: product.km,
    code: product.code,
    pinLeft: pin?.left ?? null,
    pinTop: pin?.top ?? null,
    map: `${ASSET_HOST}/products/radar_transparencies/${product.code}.background.png`,
    rings: `${ASSET_HOST}/products/radar_transparencies/${product.code}.range.png`,
    loop: `${LOOP_HOST}/products/${product.code}.loop.shtml`,
    frames,
  }
}

export function emptyRadar(): RadarView {
  const nearest = nearestRadar(-33.7, 151.21)
  return {
    site: nearest.site.name,
    siteLat: nearest.site.lat,
    siteLon: nearest.site.lon,
    distanceKm: null,
    towns: false,
    clutter: false,
    coverage: "inside",
    ranges: [],
  }
}

export async function loadRadar(lat: number, lon: number): Promise<RadarView> {
  const nearest = nearestRadar(lat, lon)
  const choice = chooseRadar(lat, lon)
  const base = {
    site: nearest.site.name,
    siteLat: nearest.site.lat,
    siteLon: nearest.site.lon,
    distanceKm: Math.round(nearest.distanceKm),
    towns: nearest.site.name.startsWith("Sydney"),
  }
  if (!choice) {
    return { ...base, clutter: false, coverage: "outside", ranges: [] }
  }
  const loaded = await Promise.all(
    choice.products.map((product) => loadRange(product, lat, lon, choice.site).catch(() => null)),
  )
  const ranges = loaded.filter((range): range is RadarRange => range != null && range.pinLeft != null)
  return {
    ...base,
    site: choice.site.name,
    siteLat: choice.site.lat,
    siteLon: choice.site.lon,
    distanceKm: Math.round(choice.distanceKm),
    towns: choice.site.name.startsWith("Sydney"),
    clutter: choice.distanceKm < 18,
    coverage: "inside",
    ranges,
  }
}
