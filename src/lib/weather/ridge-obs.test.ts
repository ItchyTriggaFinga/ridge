import assert from "node:assert/strict"
import test from "node:test"
import { BEROWRA } from "./places.ts"
import { parseClientraw } from "./ridge-obs.ts"

test("Mudie clientraw becomes a ridge station card and the current hour", () => {
  const parts = Array.from({ length: 40 }, () => "0")
  parts[0] = "12345"
  parts[1] = "10.0"
  parts[2] = "12.0"
  parts[3] = "69"
  parts[4] = "21.8"
  parts[29] = "16"
  parts[30] = "31"
  parts[32] = "-33.62250"
  parts[33] = "-151.14583"
  const obs = parseClientraw(parts.join(" "), BEROWRA)
  assert.ok(obs)
  assert.equal(obs.card.name, "Mudie")
  assert.equal(obs.card.temp, 21.8)
  assert.ok((obs.card.distanceKm ?? 99) < 5)
  assert.equal(obs.card.windText?.includes("km/h"), true)
  const hours = Object.values(obs.byHour)
  assert.deepEqual(hours, [21.8])
})

test("a far place does not claim the ridge station", () => {
  const parts = Array.from({ length: 40 }, () => "0")
  parts[0] = "12345"
  parts[4] = "21.8"
  parts[32] = "-33.62250"
  parts[33] = "-151.14583"
  const perth = { name: "Perth", latitude: -31.95, longitude: 115.86, elevation: 20 }
  assert.equal(parseClientraw(parts.join(" "), perth), null)
})
