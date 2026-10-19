import assert from "node:assert/strict"
import test from "node:test"
import {
  circMean,
  daysSinceSoak,
  droughtFactor,
  ffdi,
  heroChoice,
  rainEnvelope,
  shearKmh,
  summaryFor,
  sydneyLocalToUtc,
} from "./interpret.ts"

test("drizzle is not called cloud when the chance of 1 mm is low", () => {
  assert.equal(summaryFor(0.21, 0.3, 51, 100), "Drizzle")
  assert.equal(summaryFor(0.21, 0.3, 3, null), "Cloudy spells")
  assert.equal(summaryFor(0.7, 1.4, 53, null), "Rain likely")
  assert.equal(summaryFor(0.35, 0.2, 51, null), "Shower risk")
})

test("circular mean stays northerly across 0°", () => {
  const dir = circMean([
    { w: 1, d: 350 },
    { w: 1, d: 10 },
  ])
  assert.ok(dir != null)
  assert.ok(dir < 5 || dir > 355, `expected near north, got ${dir}`)
})

test("McArthur FFDI matches a known warm dry case", () => {
  assert.equal(ffdi(35, 15, 20, 10), 38)
})

test("rain envelope is the outer edge, not a pooled percentile", () => {
  const edge = rainEnvelope([0, 5], [2, 20])
  assert.deepEqual(edge, { dry: 0, wet: 20 })
})

test("centre median becomes the hero only past one degree", () => {
  assert.equal(heroChoice(22, 22.4), "models")
  assert.equal(heroChoice(22, 23), "centre")
  assert.equal(heroChoice(22, null), "models")
})

test("days since a soaking rain, and the dryness floor", () => {
  assert.deepEqual(daysSinceSoak([0, 12, 0, 1]), { days: 2, capped: false })
  assert.deepEqual(daysSinceSoak([1, 2, 3]), { days: 3, capped: true })
  const floored = droughtFactor(14, { capped: true })
  assert.ok(floored.df >= 8)
  const soaked = droughtFactor(40, { capped: false })
  assert.ok(soaked.df < 8)
})

test("shear of a calm surface under a 40 km/h west wind is 40", () => {
  const shear = shearKmh(0, 0, 40, 270)
  assert.ok(shear != null)
  assert.ok(Math.abs(shear - 40) < 0.01)
})

test("a Sydney local hour converts to AEDT", () => {
  const utc = sydneyLocalToUtc("2026-10-19T16:00")
  assert.equal(utc, Date.parse("2026-10-19T16:00:00+11:00"))
})
