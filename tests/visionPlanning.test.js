import { test } from "node:test"
import assert from "node:assert/strict"
import { buildVisionForecast, chosenOptionSets, createOrReuseVisionTrip, linkVisionTrip, plannedTripId, visionTripDefaults } from "../src/components/vision/visionPlanning.js"

const idea = (overrides = {}) => ({ id: "vision-a", title: "Spring escape", target_year: 2027, target_month: 3, budget_low: 1000, budget_high: 2000, ...overrides })
const trip = (overrides = {}) => ({ tripID: "vision-a", startDate: "2027-03-01", cost: 300, estimatedBudget: 1700, ...overrides })
const forecast = (ideas, trips = [], year = 2027) => buildVisionForecast(ideas, trips, year, 5000)

test("unconverted visions retain the original low/high budget range", () => {
  const data = forecast([idea()])
  assert.equal(data[1].visionHigh, 0)
  assert.equal(data[2].visionLow, 1000)
  assert.equal(data[2].visionHigh, 2000)
})

test("converted vision contributes its trip budget once, while actual spend remains separate", () => {
  const data = forecast([idea({ planned_trip_id: "vision-a" })], [trip()])
  assert.equal(data[2].tripSpend, 300)
  assert.equal(data[2].visionLow, 1700)
  assert.equal(data[2].visionHigh, 1700)
  assert.equal(data[11].visionHigh, 1700)
})

test("when actual cost exceeds the trip budget, the forecast uses actual cost", () => {
  const data = forecast([idea({ planned_trip_id: "vision-a" })], [trip({ cost: 2500 })])
  assert.equal(data[2].visionHigh, 2500)
  assert.equal(data[2].tripSpend, 2500)
})

test("a chosen option removes all alternatives in its year, not matching sets in another year", () => {
  const ideas = [idea({ option_set: "Spring", planned_trip_id: "vision-a" }), idea({ id: "vision-b", option_set: " spring ", budget_high: 8000 }), idea({ id: "vision-c", option_set: "Spring", target_year: 2028 })]
  assert.deepEqual([...chosenOptionSets(ideas, [trip()])], ["2027:spring"])
  assert.equal(forecast(ideas, [trip()])[11].visionHigh, 1700)
  assert.equal(forecast(ideas, [trip()], 2028)[11].visionHigh, 2000)
})

test("a created trip is recognized before the persistent link is saved", () => {
  assert.equal(plannedTripId(idea(), [trip()]), "vision-a")
  assert.equal(forecast([idea()], [trip()])[11].visionHigh, 1700)
})

test("unrelated trips continue to contribute actual spending only", () => {
  const data = forecast([idea()], [trip({ tripID: "unrelated" })])
  assert.equal(data[2].visionHigh, 2300)
})

test("converted trips contribute in their actual travel year rather than the vision year", () => {
  const ideas = [idea({ planned_trip_id: "vision-a" })]
  const trips = [trip({ startDate: "2028-04-01" })]
  assert.equal(forecast(ideas, trips, 2027)[11].visionHigh, 0)
  assert.equal(forecast(ideas, trips, 2028)[3].visionHigh, 1700)
})

test("defaults require a confirmed end date and a destination when alternatives exist", () => {
  assert.deepEqual(visionTripDefaults(idea({ destination_options: ["Quito", "Cuenca"] })), { name: "Spring escape", location: "", startDate: "2027-03-01", endDate: "", estimatedBudget: 2000 })
  assert.equal(visionTripDefaults(idea({ destination_options: ["Quito"] })).location, "Quito")
})

test("linking updates only a currently unlinked vision and accepts an already completed retry", async () => {
  const calls = []
  const client = { from(table) { calls.push(["from", table]); return this }, update(values) { calls.push(["update", values]); return this }, eq(...args) { calls.push(["eq", ...args]); return this }, is(...args) { calls.push(["is", ...args]); return this }, select(...args) { calls.push(["select", ...args]); return this }, async maybeSingle() { return { data: null, error: null } }, async single() { return { data: { id: "vision-a", planned_trip_id: "vision-a" }, error: null } } }
  await linkVisionTrip(client, "vision-a", "vision-a")
  assert.deepEqual(calls.slice(0, 5), [["from", "vision_boards"], ["update", { planned_trip_id: "vision-a" }], ["eq", "id", "vision-a"], ["is", "planned_trip_id", null], ["select", "id"]])
  await assert.rejects(linkVisionTrip(client, "vision-a", "other-trip"), /could not be marked planned/)
})

test("trip creation uses the stable vision ID, confirmed fields, and saved items as to-dos", async () => {
  let payload
  const source = idea({ description: "Explore", saved_items: ["Museum"], destination_options: ["Quito"] })
  const form = { ...visionTripDefaults(source), endDate: "2027-03-06" }
  const result = await createOrReuseVisionTrip({ getTrip: async () => { throw { response: { status: 404 } } }, saveTrip: async (request) => { payload = request.data; return { tripID: request.data.tripID } }, idea: source, form, userId: "user", attendeeIds: ["friend", "user"], newId: () => "todo-id" })
  assert.equal(result, source.id)
  assert.equal(payload.tripID, source.id)
  assert.equal(payload.location, "Quito")
  assert.equal(payload.estimatedBudget, 2000)
  assert.deepEqual(payload.attendeeIds, ["user", "friend"])
  assert.deepEqual(payload.toDos.map((item) => item.description), ["Vision notes: Explore", "Museum"])
})

test("a retry reuses the existing trip rather than overwriting it", async () => {
  const result = await createOrReuseVisionTrip({ getTrip: async () => ({ tripID: "vision-a" }), saveTrip: async () => assert.fail("must not recreate an existing trip"), idea: idea() })
  assert.equal(result, "vision-a")
})
