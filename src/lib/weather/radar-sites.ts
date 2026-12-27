import { radarDistanceKm } from "./radar-coast.ts"

export type RadarProduct = { km: 64 | 128 | 256; code: string }

export type RadarSite = {
  name: string
  lat: number
  lon: number
  products: RadarProduct[]
}

/** Bureau radar dishes. The picture is chosen by distance, not always Terrey Hills. */
export const RADAR_SITES: RadarSite[] = [
  { name: "Darwin (Berrimah)", lat: -12.46, lon: 130.93, products: [{ km: 64, code: "IDR634" }, { km: 128, code: "IDR633" }, { km: 256, code: "IDR632" }] },
  { name: "Gove", lat: -12.27, lon: 136.82, products: [{ km: 64, code: "IDR1124" }, { km: 128, code: "IDR1123" }, { km: 256, code: "IDR1122" }] },
  { name: "Katherine (Tindal)", lat: -14.51, lon: 132.45, products: [{ km: 64, code: "IDR424" }, { km: 128, code: "IDR423" }, { km: 256, code: "IDR422" }] },
  { name: "Warruwi", lat: -11.65, lon: 133.38, products: [{ km: 64, code: "IDR774" }, { km: 128, code: "IDR773" }, { km: 256, code: "IDR772" }] },
  { name: "Alice Springs", lat: -23.82, lon: 133.90, products: [{ km: 64, code: "IDR254" }, { km: 128, code: "IDR253" }, { km: 256, code: "IDR252" }] },
  { name: "Brisbane (Mt Stapylton)", lat: -27.72, lon: 153.24, products: [{ km: 64, code: "IDR664" }, { km: 128, code: "IDR663" }, { km: 256, code: "IDR662" }] },
  { name: "Marburg", lat: -27.61, lon: 152.54, products: [{ km: 64, code: "IDR504" }, { km: 128, code: "IDR503" }, { km: 256, code: "IDR502" }] },
  { name: "Toowoomba", lat: -27.27, lon: 151.99, products: [{ km: 64, code: "IDR1084" }, { km: 128, code: "IDR1083" }, { km: 256, code: "IDR1082" }] },
  { name: "Gympie (Mt Kanigan)", lat: -25.96, lon: 152.58, products: [{ km: 64, code: "IDR084" }, { km: 128, code: "IDR083" }, { km: 256, code: "IDR082" }] },
  { name: "Gladstone", lat: -23.86, lon: 151.26, products: [{ km: 64, code: "IDR234" }, { km: 128, code: "IDR233" }, { km: 256, code: "IDR232" }] },
  { name: "Emerald", lat: -23.55, lon: 148.24, products: [{ km: 64, code: "IDR724" }, { km: 128, code: "IDR723" }, { km: 256, code: "IDR722" }] },
  { name: "Mackay (Mt Bassett)", lat: -21.12, lon: 149.22, products: [{ km: 64, code: "IDR224" }, { km: 128, code: "IDR223" }, { km: 256, code: "IDR222" }] },
  { name: "Bowen (Abbot Point)", lat: -19.88, lon: 148.08, products: [{ km: 64, code: "IDR244" }, { km: 128, code: "IDR243" }, { km: 256, code: "IDR242" }] },
  { name: "Townsville (Hervey Range)", lat: -19.41, lon: 146.77, products: [{ km: 64, code: "IDR1064" }, { km: 128, code: "IDR1063" }, { km: 256, code: "IDR1062" }] },
  { name: "Greenvale", lat: -18.99, lon: 144.99, products: [{ km: 64, code: "IDR744" }, { km: 128, code: "IDR743" }, { km: 256, code: "IDR742" }] },
  { name: "Cairns (Saddle Mountain)", lat: -16.82, lon: 145.68, products: [{ km: 64, code: "IDR194" }, { km: 128, code: "IDR193" }, { km: 256, code: "IDR192" }] },
  { name: "Willis Island", lat: -16.29, lon: 149.97, products: [{ km: 64, code: "IDR414" }, { km: 128, code: "IDR413" }, { km: 256, code: "IDR412" }] },
  { name: "Richmond", lat: -20.75, lon: 143.14, products: [{ km: 64, code: "IDR1074" }, { km: 128, code: "IDR1073" }, { km: 256, code: "IDR1072" }] },
  { name: "Longreach", lat: -23.43, lon: 144.29, products: [{ km: 64, code: "IDR564" }, { km: 128, code: "IDR563" }, { km: 256, code: "IDR562" }] },
  { name: "Mount Isa", lat: -20.71, lon: 139.56, products: [{ km: 64, code: "IDR754" }, { km: 128, code: "IDR753" }, { km: 256, code: "IDR752" }] },
  { name: "Mornington Island", lat: -16.67, lon: 139.17, products: [{ km: 64, code: "IDR364" }, { km: 128, code: "IDR363" }, { km: 256, code: "IDR362" }] },
  { name: "Weipa", lat: -12.67, lon: 141.92, products: [{ km: 64, code: "IDR784" }, { km: 128, code: "IDR783" }, { km: 256, code: "IDR782" }] },
  { name: "Warrego", lat: -26.44, lon: 147.35, products: [{ km: 64, code: "IDR674" }, { km: 128, code: "IDR673" }, { km: 256, code: "IDR672" }] },
  { name: "Taroom", lat: -25.70, lon: 149.90, products: [{ km: 64, code: "IDR984" }, { km: 128, code: "IDR983" }, { km: 256, code: "IDR982" }] },
  { name: "Sydney (Terrey Hills)", lat: -33.70, lon: 151.21, products: [{ km: 64, code: "IDR714" }, { km: 128, code: "IDR713" }, { km: 256, code: "IDR712" }] },
  { name: "Newcastle (Lemon Tree Passage)", lat: -32.73, lon: 152.03, products: [{ km: 64, code: "IDR044" }, { km: 128, code: "IDR043" }, { km: 256, code: "IDR042" }] },
  { name: "Wollongong (Appin)", lat: -34.26, lon: 150.87, products: [{ km: 64, code: "IDR034" }, { km: 128, code: "IDR033" }, { km: 256, code: "IDR032" }] },
  { name: "Canberra (Captain's Flat)", lat: -35.66, lon: 149.51, products: [{ km: 64, code: "IDR404" }, { km: 128, code: "IDR403" }, { km: 256, code: "IDR402" }] },
  { name: "Grafton", lat: -29.62, lon: 152.97, products: [{ km: 64, code: "IDR284" }, { km: 128, code: "IDR283" }, { km: 256, code: "IDR282" }] },
  { name: "Wagga Wagga", lat: -35.17, lon: 147.47, products: [{ km: 64, code: "IDR554" }, { km: 128, code: "IDR553" }, { km: 256, code: "IDR552" }] },
  { name: "Hillston", lat: -33.55, lon: 145.52, products: [{ km: 64, code: "IDR944" }, { km: 128, code: "IDR943" }, { km: 256, code: "IDR942" }] },
  { name: "Yeoval", lat: -32.74, lon: 148.70, products: [{ km: 64, code: "IDR964" }, { km: 128, code: "IDR963" }, { km: 256, code: "IDR962" }] },
  { name: "Moree", lat: -29.50, lon: 149.85, products: [{ km: 64, code: "IDR534" }, { km: 128, code: "IDR533" }, { km: 256, code: "IDR532" }] },
  { name: "Namoi (Blackjack Mountain)", lat: -31.02, lon: 150.19, products: [{ km: 64, code: "IDR694" }, { km: 128, code: "IDR693" }, { km: 256, code: "IDR692" }] },
  { name: "Brewarrina", lat: -29.96, lon: 146.81, products: [{ km: 64, code: "IDR934" }, { km: 128, code: "IDR933" }, { km: 256, code: "IDR932" }] },
  { name: "Norfolk Island", lat: -29.03, lon: 167.93, products: [{ km: 64, code: "IDR624" }, { km: 128, code: "IDR623" }, { km: 256, code: "IDR622" }] },
  { name: "Melbourne (Laverton)", lat: -37.86, lon: 144.76, products: [{ km: 64, code: "IDR024" }, { km: 128, code: "IDR023" }, { km: 256, code: "IDR022" }] },
  { name: "Bairnsdale", lat: -37.89, lon: 147.56, products: [{ km: 64, code: "IDR684" }, { km: 128, code: "IDR683" }, { km: 256, code: "IDR682" }] },
  { name: "Mildura", lat: -34.28, lon: 141.59, products: [{ km: 64, code: "IDR974" }, { km: 128, code: "IDR973" }, { km: 256, code: "IDR972" }] },
  { name: "Rainbow", lat: -35.99, lon: 142.01, products: [{ km: 64, code: "IDR954" }, { km: 128, code: "IDR953" }, { km: 256, code: "IDR952" }] },
  { name: "Yarrawonga", lat: -36.03, lon: 146.03, products: [{ km: 64, code: "IDR494" }, { km: 128, code: "IDR493" }, { km: 256, code: "IDR492" }] },
  { name: "Adelaide (Buckland Park)", lat: -34.62, lon: 138.47, products: [{ km: 64, code: "IDR644" }, { km: 128, code: "IDR643" }, { km: 256, code: "IDR642" }] },
  { name: "Adelaide (Sellicks Hill)", lat: -35.33, lon: 138.50, products: [{ km: 64, code: "IDR464" }, { km: 128, code: "IDR463" }, { km: 256, code: "IDR462" }] },
  { name: "Mt Gambier", lat: -37.75, lon: 140.77, products: [{ km: 64, code: "IDR144" }, { km: 128, code: "IDR143" }, { km: 256, code: "IDR142" }] },
  { name: "Woomera", lat: -31.16, lon: 136.80, products: [{ km: 64, code: "IDR274" }, { km: 128, code: "IDR273" }, { km: 256, code: "IDR272" }] },
  { name: "Ceduna", lat: -32.13, lon: 133.70, products: [{ km: 64, code: "IDR334" }, { km: 128, code: "IDR333" }, { km: 256, code: "IDR332" }] },
  { name: "Perth (Serpentine)", lat: -32.39, lon: 115.87, products: [{ km: 64, code: "IDR704" }, { km: 128, code: "IDR703" }, { km: 256, code: "IDR702" }] },
  { name: "Perth Airport", lat: -31.93, lon: 115.98, products: [{ km: 64, code: "IDR264" }, { km: 128, code: "IDR263" }, { km: 256, code: "IDR262" }] },
  { name: "Albany", lat: -34.94, lon: 117.80, products: [{ km: 64, code: "IDR314" }, { km: 128, code: "IDR313" }, { km: 256, code: "IDR312" }] },
  { name: "Esperance", lat: -33.83, lon: 121.89, products: [{ km: 64, code: "IDR324" }, { km: 128, code: "IDR323" }, { km: 256, code: "IDR322" }] },
  { name: "Geraldton", lat: -28.80, lon: 114.70, products: [{ km: 64, code: "IDR064" }, { km: 128, code: "IDR063" }, { km: 256, code: "IDR062" }] },
  { name: "Carnarvon", lat: -24.88, lon: 113.67, products: [{ km: 64, code: "IDR054" }, { km: 128, code: "IDR053" }, { km: 256, code: "IDR052" }] },
  { name: "Broome", lat: -17.95, lon: 122.23, products: [{ km: 64, code: "IDR174" }, { km: 128, code: "IDR173" }, { km: 256, code: "IDR172" }] },
  { name: "Port Hedland", lat: -20.37, lon: 118.63, products: [{ km: 64, code: "IDR164" }, { km: 128, code: "IDR163" }, { km: 256, code: "IDR162" }] },
  { name: "Karratha", lat: -20.99, lon: 116.87, products: [{ km: 64, code: "IDR1114" }, { km: 128, code: "IDR1113" }, { km: 256, code: "IDR1112" }] },
  { name: "Dampier", lat: -20.65, lon: 116.69, products: [{ km: 64, code: "IDR154" }, { km: 128, code: "IDR153" }, { km: 256, code: "IDR152" }] },
  { name: "Learmonth", lat: -22.10, lon: 114.00, products: [{ km: 64, code: "IDR294" }, { km: 128, code: "IDR293" }, { km: 256, code: "IDR292" }] },
  { name: "Halls Creek", lat: -18.23, lon: 127.66, products: [{ km: 64, code: "IDR394" }, { km: 128, code: "IDR393" }, { km: 256, code: "IDR392" }] },
  { name: "Wyndham", lat: -15.45, lon: 128.12, products: [{ km: 64, code: "IDR074" }, { km: 128, code: "IDR073" }, { km: 256, code: "IDR072" }] },
  { name: "Kalgoorlie-Boulder", lat: -30.79, lon: 121.45, products: [{ km: 64, code: "IDR484" }, { km: 128, code: "IDR483" }, { km: 256, code: "IDR482" }] },
  { name: "Giles", lat: -25.03, lon: 128.30, products: [{ km: 64, code: "IDR444" }, { km: 128, code: "IDR443" }, { km: 256, code: "IDR442" }] },
  { name: "South Doodlakine", lat: -31.78, lon: 117.95, products: [{ km: 64, code: "IDR584" }, { km: 128, code: "IDR583" }, { km: 256, code: "IDR582" }] },
  { name: "Watheroo", lat: -30.36, lon: 116.29, products: [{ km: 64, code: "IDR794" }, { km: 128, code: "IDR793" }, { km: 256, code: "IDR792" }] },
  { name: "Newdegate", lat: -33.10, lon: 119.01, products: [{ km: 64, code: "IDR384" }, { km: 128, code: "IDR383" }, { km: 256, code: "IDR382" }] },
  { name: "Hobart (Mt Koonya)", lat: -43.11, lon: 147.81, products: [{ km: 64, code: "IDR764" }, { km: 128, code: "IDR763" }, { km: 256, code: "IDR762" }] },
  { name: "Hobart Airport", lat: -42.83, lon: 147.51, products: [{ km: 64, code: "IDR374" }, { km: 128, code: "IDR373" }, { km: 256, code: "IDR372" }] },
  { name: "West Takone", lat: -41.18, lon: 145.58, products: [{ km: 64, code: "IDR524" }, { km: 128, code: "IDR523" }, { km: 256, code: "IDR522" }] },
]

export type RadarChoice = { site: RadarSite; distanceKm: number; products: RadarProduct[] }

/** Nearest dish whose 64, 128 or 256 km picture contains the place. Null past 256 km. */
export function chooseRadar(lat: number, lon: number): RadarChoice | null {
  let best: { site: RadarSite; distanceKm: number } | null = null
  for (const site of RADAR_SITES) {
    const distanceKm = radarDistanceKm(lat, lon, site)
    if (!best || distanceKm < best.distanceKm) best = { site, distanceKm }
  }
  if (!best || best.distanceKm > 256) return null
  const chosen = best
  const covering = chosen.site.products.filter((product) => product.km >= chosen.distanceKm)
  if (!covering.length) return null
  return { site: best.site, distanceKm: best.distanceKm, products: covering.slice(0, 2) }
}

/** Nearest dish even when the place is outside every picture, for the empty-state line. */
export function nearestRadar(lat: number, lon: number): { site: RadarSite; distanceKm: number } {
  let best = { site: RADAR_SITES[0], distanceKm: radarDistanceKm(lat, lon, RADAR_SITES[0]) }
  for (const site of RADAR_SITES) {
    const distanceKm = radarDistanceKm(lat, lon, site)
    if (distanceKm < best.distanceKm) best = { site, distanceKm }
  }
  return best
}
