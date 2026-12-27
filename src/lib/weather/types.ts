export type ModelNow = {
  id: string
  label: string
  short: string
  role: string
  kind: "physics" | "ai"
  temp: number | null
  rainToday: number | null
  maxToday: number | null
}

export type HourPoint = {
  time: string
  label: string
  showDay: boolean
  temp: number | null
  apparent: number | null
  rain: number | null
  pop: number | null
  wind: number | null
  gust: number | null
  dir: number | null
  dirText: string | null
  rh: number | null
  cloud: number | null
  cape: number | null
  uv: number | null
  code: number | null
}

export type DayModel = {
  id: string
  short: string
  max: number | null
  min: number | null
  rain: number | null
}

export type DayPoint = {
  date: string
  weekday: string
  dayNum: string
  tMax: number | null
  tMin: number | null
  rain: number | null
  rainMean: number | null
  pop: number | null
  pop5: number | null
  p10: number | null
  p90: number | null
  ensLo: number | null
  ensHi: number | null
  wind: number | null
  gust: number | null
  uv: number | null
  sunrise: string | null
  sunset: string | null
  spread: number | null
  code: number | null
  summary: string
  outlier: string | null
  models: DayModel[]
  cape: number | null
  seaBreeze: boolean
  voting: number
  shear: number | null
  shearModels: number
  bureau: BureauDay | null
}

export type FanPoint = {
  time: string
  label: string
  median: number
  mean: number
  min: number
  max: number
}

export type AnchorCard = {
  name: string
  role: string
  temp: number | null
  tMax: number | null
  cape: number | null
  rain: number | null
  windText: string | null
}

export type BureauDay = {
  place: string
  distanceKm: number | null
  tMax: number | null
  tMin: number | null
  precis: string | null
  rain: string | null
  pop: string | null
}

export type WarningNote = {
  id: string
  title: string
  headline: string
  state: string
  major: boolean
}

export type RadarFrame = {
  label: string
  src: string
}

export type RadarRange = {
  km: number
  code: string
  pinLeft: number | null
  pinTop: number | null
  map: string
  rings: string
  loop: string
  frames: RadarFrame[]
}

export type RadarView = {
  site: string
  siteLat: number
  siteLon: number
  distanceKm: number | null
  /** Sydney town names only belong on the Sydney dish. */
  towns: boolean
  clutter: boolean
  coverage: "inside" | "outside"
  ranges: RadarRange[]
}

export type StationObs = {
  role: string
  name: string
  id: string
  elevation: number | null
  distanceKm: number | null
  temp: number | null
  change: number | null
  windText: string | null
  when: string
}

export type ModelRun = {
  name: string
  label: string
  ageHours: number
}

export type ScoreRow = {
  hourKey: string
  label: string
  median: number | null
  centre: number | null
  obs: number | null
  error: number | null
  centreError: number | null
}

export type HourScore = {
  hour: string
  bias: number
  mae: number
  count: number
}

export type Scorecard = {
  station: string
  stationId: string
  distanceKm: number | null
  mae: number | null
  bias: number | null
  centreMae: number | null
  centreBias: number | null
  count: number
  leadHours: number
  rows: ScoreRow[]
  byHour: HourScore[]
  note: string
}

export type Forecast = {
  placeName: string
  admin: string
  elevation: number
  updatedLabel: string
  brief: string
  gradient: string
  condition: string
  cluster: string
  centreTemp: number | null
  centreCount: number
  hero: "models" | "centre"
  warnings: WarningNote[]
  /** False when the Bureau warnings check failed. No warnings and "could not check" must never look the same. */
  warningsChecked: boolean
  bureauPlace: string | null
  bureauDistanceKm: number | null
  runs: ModelRun[]
  hourlyFrom: "ensemble" | "models"
  now: {
    temp: number | null
    mean: number | null
    apparent: number | null
    rh: number | null
    dew: number | null
    wind: number | null
    gust: number | null
    dirText: string | null
    pressure: number | null
    cloud: number | null
    code: number | null
    lo: number | null
    hi: number | null
    uv: number | null
    uvPeak: number | null
    physics: number | null
    ai: number | null
  }
  modelsNow: ModelNow[]
  hourly: HourPoint[]
  days: DayPoint[]
  fan: FanPoint[]
  anchors: AnchorCard[]
  observations: StationObs[]
  obsNote: string | null
  scorecard: Scorecard | null
  /** Why there is no scorecard, when there isn't one. */
  scoreStatus: "ok" | "no-database" | "unavailable" | "not-scored"
  storm: {
    day: string
    cape: number | null
    pop: number | null
    gust: number | null
    seaBreeze: boolean
    shear: number | null
    shearModels: number
    detail: string
  }
  fire: {
    ffdi: number | null
    category: string
    detail: string
  }
  air: {
    pm25: number | null
    pm10: number | null
    aqi: number | null
    label: string
  } | null
  radar: RadarView
  accessNote: string | null
  liveModels: number
  askedModels: number
  ensembles: number
  ensembleNames: string
}

export type ForecastResult =
  | { ok: true; forecast: Forecast }
  | { ok: false; error: string }

export type SearchHit = {
  name: string
  latitude: number
  longitude: number
  elevation: number
  admin: string
}
