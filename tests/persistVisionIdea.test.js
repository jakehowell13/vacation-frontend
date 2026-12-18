import { test } from "node:test"
import assert from "node:assert/strict"
import { persistVisionIdea } from "../src/components/vision/persistVisionIdea.js"

const payload = { title: "Spring getaway", budget_low: 0, budget_high: 1500.50 }

function mockSupabase(result) {
  const calls = []
  const query = {
    update(values) { calls.push(["update", values]); return this },
    eq(column, value) { calls.push(["eq", column, value]); return this },
    select(columns) { calls.push(["select", columns]); return this },
    async maybeSingle() { return result },
    async insert(values) { calls.push(["insert", values]); return result },
  }
  return { calls, client: { from(table) { calls.push(["from", table]); return query } } }
}

test("edits an existing board without inserting or changing its owner", async () => {
  const { client, calls } = mockSupabase({ data: { id: "board-id" }, error: null })
  await persistVisionIdea(client, { editingId: "board-id", userId: "shared-editor", payload })
  assert.deepEqual(calls, [["from", "vision_boards"], ["update", payload], ["eq", "id", "board-id"], ["select", "id"]])
})

test("creates a new idea owned by the current user", async () => {
  const { client, calls } = mockSupabase({ error: null })
  await persistVisionIdea(client, { editingId: null, userId: "owner", payload })
  assert.deepEqual(calls, [["from", "vision_boards"], ["insert", { ...payload, user_id: "owner" }]])
})

test("reports an update that matched no accessible board", async () => {
  const { client } = mockSupabase({ data: null, error: null })
  await assert.rejects(persistVisionIdea(client, { editingId: "board-id", userId: "viewer", payload }), /could not be updated/)
})

test("surfaces database errors instead of treating them as saved", async () => {
  const error = new Error("Permission denied")
  const { client } = mockSupabase({ data: null, error })
  await assert.rejects(persistVisionIdea(client, { editingId: "board-id", userId: "editor", payload }), /Permission denied/)
  await assert.rejects(persistVisionIdea(client, { editingId: null, userId: "owner", payload }), /Permission denied/)
})
