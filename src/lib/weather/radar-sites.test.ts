import assert from "node:assert/strict"
import test from "node:test"
import { BEROWRA } from "./places.ts"
import { chooseRadar, nearestRadar } from "./radar-sites.ts"

test("Berowra Heights stays on the Terrey Hills 64 km picture", () => {
  const choice = chooseRadar(BEROWRA.latitude, BEROWRA.longitude)
  assert.ok(choice)
  assert.equal(choice.site.name, "Sydney (Terrey Hills)")
  assert.deepEqual(
    choice.products.map((product) => product.km),
    [64, 128],
  )
  assert.ok(choice.distanceKm < 18)
})

test("Perth is not given the Sydney loop", () => {
  const choice = chooseRadar(-31.95, 115.86)
  assert.ok(choice)
  assert.match(choice.site.name, /Perth/)
  assert.ok(choice.distanceKm < 64)
})

test("a place past every dish is named, not shown", () => {
  const choice = chooseRadar(-54.5, 158.9)
  assert.equal(choice, null)
  const nearest = nearestRadar(-54.5, 158.9)
  assert.ok(nearest.distanceKm > 256)
})
