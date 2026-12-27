import assert from "node:assert/strict"
import test from "node:test"
import { runFromInit } from "./runs.ts"

const NOW = Date.parse("2026-12-27T13:46:00Z")

test("a run from this morning is labelled with its age", () => {
  const init = Date.parse("2026-12-27T06:00:00Z") / 1000
  const run = runFromInit("IFS", init, NOW)
  assert.ok(run)
  assert.equal(run.name, "IFS")
  assert.equal(run.ageHours, 8)
  assert.match(run.label, /IFS 6z 27 Dec, 8 h old/)
})

test("a stale metadata timestamp is not shown as the current run", () => {
  const init = Date.parse("2025-06-26T18:00:00Z") / 1000
  assert.equal(runFromInit("ACCESS-G", init, NOW), null)
})
