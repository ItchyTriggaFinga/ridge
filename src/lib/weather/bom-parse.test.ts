import assert from "node:assert/strict"
import test from "node:test"
import { geohash, nearestTown, parseTown } from "./bom-parse.ts"

test("geohash is stable and seven characters", () => {
  const hash = geohash(-33.61211, 151.13754, 7)
  assert.equal(hash.length, 7)
  assert.equal(hash, geohash(-33.61211, 151.13754, 7))
  assert.notEqual(geohash(-33.87, 151.21, 5), geohash(-37.8, 144.96, 5))
})

test("nearest town is Hornsby for the ridge, not a same-named town interstate", () => {
  const towns = [
    { state: "QLD", name: "Richmond", product: "IDQ11295", lat: -20.73, lon: 143.14 },
    { state: "NSW", name: "Hornsby", product: "IDN11060", lat: -33.671, lon: 151.094 },
    { state: "NSW", name: "Terrey Hills", product: "IDN11060", lat: -33.683, lon: 151.233 },
  ]
  const near = nearestTown(-33.612, 151.138, towns)
  assert.equal(near?.name, "Hornsby")
  assert.ok((near?.distanceKm ?? 99) < 15)
})

test("precis parser reads a town and ignores the rest of the product", () => {
  const xml = `
    <area aac="NSW_PT239" description="Hornsby" type="location" parent-aac="NSW_PW005">
      <forecast-period index="1" start-time-local="2026-10-20T00:00:00+11:00" end-time-local="2026-10-21T00:00:00+11:00">
        <element type="air_temperature_minimum" units="Celsius">14</element>
        <element type="air_temperature_maximum" units="Celsius">23</element>
        <element type="precipitation_range">0 to 1 mm</element>
        <text type="precis">Possible shower.</text>
        <text type="probability_of_precipitation">40%</text>
      </forecast-period>
    </area>
    <area aac="NSW_PT131" description="Sydney" type="location">
      <forecast-period index="1" start-time-local="2026-10-20T00:00:00+11:00">
        <element type="air_temperature_maximum" units="Celsius">24</element>
        <text type="precis">Mostly sunny.</text>
      </forecast-period>
    </area>`
  const periods = parseTown(xml, "Hornsby")
  assert.equal(periods.length, 1)
  assert.equal(periods[0]?.date, "2026-10-20")
  assert.equal(periods[0]?.tMax, 23)
  assert.equal(periods[0]?.precis, "Possible shower.")
  assert.equal(periods[0]?.pop, "40%")
  assert.equal(parseTown(xml, "Sydney")[0]?.tMax, 24)
})

test("precis text keeps an ampersand", () => {
  const xml = `<area description="Hornsby" type="location"><forecast-period start-time-local="2026-10-20T00:00:00+11:00"><text type="precis">Rain &amp; wind.</text></forecast-period></area>`
  assert.equal(parseTown(xml, "Hornsby")[0]?.precis, "Rain & wind.")
})
