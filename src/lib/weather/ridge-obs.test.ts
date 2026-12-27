import assert from "node:assert/strict"
import test from "node:test"
import { BEROWRA } from "./places.ts"
import { hourKeyForReading, parseClientraw } from "./ridge-obs.ts"

test("Mudie clientraw becomes a ridge station card and the current hour", () => {
  const parts = Array.from({ length: 40 }, () => "0")
  parts[0] = "12345"
  parts[1] = "10.0"
  parts[2] = "12.0"
  parts[3] = "69"
  parts[4] = "21.8"
  parts[29] = "16"
  parts[30] = "31"
  parts[32] = "-33.62"
  parts[33] = "-151.15"
  const obs = parseClientraw(parts.join(" "), BEROWRA)
  assert.ok(obs)
  assert.equal(obs.card.name, "Mudie")
  assert.equal(obs.card.temp, 21.8)
  assert.ok((obs.card.distanceKm ?? 99) < 5)
  assert.equal(obs.card.windText?.includes("km/h"), true)
  const hours = Object.values(obs.byHour)
  assert.deepEqual(hours, [21.8])
})

test("a reading an hour behind is scored on that hour", () => {
  const now = new Date("2026-06-15T02:10:00Z")
  assert.equal(hourKeyForReading(12, now), "2026-06-15T12:00")
  assert.equal(hourKeyForReading(11, now), "2026-06-15T11:00")
  assert.equal(hourKeyForReading(5, now), "2026-06-15T12:00")
})
test("a far place does not claim the ridge station", () => {
  const parts = Array.from({ length: 40 }, () => "0")
  parts[0] = "12345"
  parts[4] = "21.8"
  parts[32] = "-33.62"
  parts[33] = "-151.15"
  const perth = { name: "Perth", latitude: -31.95, longitude: 115.86, elevation: 20 }
  assert.equal(parseClientraw(parts.join(" "), perth), null)
})
