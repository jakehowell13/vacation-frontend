export const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]

export const dateParts = (value) => {
  const match = String(value ?? "").match(/^(\d{4})-(\d{2})/)
  return match ? { year: Number(match[1]), month: Number(match[2]) } : null
}

export const optionKey = (idea) => {
  const name = String(idea.option_set ?? "").trim().toLowerCase()
  return name ? `${idea.target_year}:${name}` : null
}

// A conversion uses the vision UUID as its trip UUID, making retries idempotent.
export const plannedTripId = (idea, trips) => idea.planned_trip_id || trips.find((trip) => trip.tripID === idea.id)?.tripID || null

export function chosenOptionSets(ideas, trips) {
  return new Set(ideas.filter((idea) => plannedTripId(idea, trips)).map(optionKey).filter(Boolean))
}

export function buildVisionForecast(ideas, trips, selectedYear, yearlyBudget) {
  const linkedTripIds = new Set(ideas.map((idea) => plannedTripId(idea, trips)).filter(Boolean))
  const chosenSets = chosenOptionSets(ideas, trips)
  const actualByMonth = Array(12).fill(0)
  const plannedByMonth = Array(12).fill(0)
  trips.forEach((trip) => {
    const date = dateParts(trip.startDate)
    if (date?.year !== selectedYear || date.month < 1 || date.month > 12) return
    const actual = Number(trip.cost ?? 0)
    actualByMonth[date.month - 1] += actual
    plannedByMonth[date.month - 1] += linkedTripIds.has(trip.tripID)
      ? Math.max(actual, Number(trip.estimatedBudget ?? 0)) : actual
  })

  const slots = new Map()
  ideas.forEach((idea) => {
    if (Number(idea.target_year) !== selectedYear || plannedTripId(idea, trips) || chosenSets.has(optionKey(idea))) return
    const key = optionKey(idea) ?? `idea:${idea.id}`
    const month = Number(optionKey(idea) ? idea.option_window_end_month ?? idea.target_month : idea.target_month)
    if (month < 1 || month > 12) return
    const slot = slots.get(key) ?? { month, options: [] }
    slot.month = Math.max(slot.month, month)
    slot.options.push({ low: Number(idea.budget_low ?? 0), high: Number(idea.budget_high ?? idea.budget_low ?? 0) })
    slots.set(key, slot)
  })
  const visionByMonth = Array.from({ length: 12 }, () => ({ low: 0, high: 0 }))
  slots.forEach((slot) => {
    visionByMonth[slot.month - 1].low += Math.min(...slot.options.map((option) => option.low))
    visionByMonth[slot.month - 1].high += Math.max(...slot.options.map((option) => option.high))
  })
  let tripSpend = 0, projected = 0, visionLow = 0, visionHigh = 0
  return months.map((month, index) => {
    tripSpend += actualByMonth[index]
    projected += plannedByMonth[index]
    visionLow += visionByMonth[index].low
    visionHigh += visionByMonth[index].high
    return { month: month.slice(0, 3), tripSpend, visionLow: projected + visionLow, visionHigh: projected + visionHigh, yearlyBudget }
  })
}

export function visionTripDefaults(idea) {
  const destinations = (idea.destination_options ?? []).filter(Boolean)
  const month = Number(idea.target_month)
  const year = Number(idea.target_year)
  return {
    name: idea.title ?? "",
    location: destinations.length === 1 ? destinations[0] : "",
    startDate: year && month >= 1 && month <= 12 ? `${year}-${String(month).padStart(2, "0")}-01` : "",
    endDate: "",
    estimatedBudget: idea.budget_high ?? idea.budget_low ?? "",
  }
}

export async function createOrReuseVisionTrip({ getTrip, saveTrip, idea, form, userId, attendeeIds, newId }) {
  let existing
  try {
    existing = await getTrip({ params: { id: idea.id } })
  } catch (error) {
    if (error.response?.status !== 404) throw error
  }
  if (existing) return existing.tripID ?? existing.tripId ?? existing.id ?? idea.id

  const notes = [idea.description?.trim() ? `Vision notes: ${idea.description.trim()}` : null, ...(idea.saved_items ?? [])].filter(Boolean)
  const trip = await saveTrip({ data: {
    tripID: idea.id,
    name: form.name.trim(), location: form.location.trim(),
    startDate: new Date(form.startDate).toISOString(), endDate: new Date(form.endDate).toISOString(),
    estimatedBudget: form.estimatedBudget === "" ? null : Number(form.estimatedBudget),
    attendeeIds: [...new Set([userId, ...attendeeIds])],
    toDos: notes.map((description) => ({ toDoID: newId(), tripID: idea.id, description, isCompleted: false })),
  } })
  const id = trip?.tripID ?? trip?.tripId ?? trip?.id
  if (!id) throw new Error("The trip API did not return a trip ID. Retry to finish the conversion.")
  return id
}

export async function readVisionConversion(supabase, ideaId) {
  const { data, error } = await supabase.from("vision_boards").select("id, planned_trip_id").eq("id", ideaId).single()
  if (error) throw new Error(`Unable to check vision planning status: ${error.message}`)
  return data
}

export async function linkVisionTrip(supabase, ideaId, tripId) {
  const { data, error } = await supabase.from("vision_boards").update({ planned_trip_id: tripId }).eq("id", ideaId).is("planned_trip_id", null).select("id").maybeSingle()
  if (error) throw error
  if (!data) {
    const existing = await readVisionConversion(supabase, ideaId)
    if (existing?.planned_trip_id !== tripId) throw new Error("This vision could not be marked planned. Check your edit access.")
  }
}
