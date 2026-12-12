const dayMs = 86_400_000

export function tripDay(value) {
  const date = typeof value === "string" && value.match(/^\d{4}-\d{2}-\d{2}(?=T|$)/)?.[0]
  if (!date || date.startsWith("0001-")) return NaN
  const time = Date.parse(date)
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(date) ? time : NaN
}

export function localTripDay(date = new Date()) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
}

export function getTravelRecap(trips, year, userId, today = localTripDay()) {
  const completed = trips.flatMap((trip) => {
    const start = tripDay(trip.startDate)
    const end = tripDay(trip.endDate)
    if (!(start <= end && end < today) || new Date(end).getUTCFullYear() !== year) return []
    if (trip.attendeeIds?.length && !trip.attendeeIds.includes(userId)) return []
    return [{ trip, start, end, nights: (end - start) / dayMs }]
  }).sort((a, b) => a.start - b.start)

  const destinations = new Map()
  const pins = new Map()
  for (const entry of completed) {
    const visited = new Set()
    entry.pins = []
    entry.destinationKeys = visited
    for (const stop of [entry.trip, ...(entry.trip.legs ?? [])]) {
      const location = stop.location?.trim()
      const key = location?.toLowerCase().replace(/\s+/g, " ")
      if (key && !visited.has(key)) {
        visited.add(key)
        const destination = destinations.get(key) ?? { key, location, visits: 0 }
        destination.visits++
        destinations.set(key, destination)
      }
      const { latitude, longitude } = stop
      if (latitude == null || longitude == null || latitude === "" || longitude === "") continue
      const position = [Number(latitude), Number(longitude)]
      if (!(Math.abs(position[0]) <= 90 && Math.abs(position[1]) <= 180)) continue
      const pin = { position, label: location || "Trip stop" }
      entry.pins.push(pin)
      pins.set(position.join(","), pins.get(position.join(",")) ?? pin)
    }
  }
  const longest = completed.reduce((best, entry) => !best || entry.nights > best.nights ? entry : best, null)
  const months = Array(12).fill(0)
  for (const { end } of completed) months[new Date(end).getUTCMonth()]++
  const busiest = Math.max(...months)
  const busiestMonthIndex = months.filter((count) => count === busiest).length === 1 ? months.indexOf(busiest) : null
  return {
    count: completed.length,
    trips: completed,
    destinations: [...destinations.values()],
    pins: [...pins.values()],
    nights: completed.reduce((sum, entry) => sum + entry.nights, 0),
    shortTrips: completed.filter((entry) => entry.nights <= 3).length,
    longest,
    repeat: [...destinations.values()].sort((a, b) => b.visits - a.visits).find((item) => item.visits > 1),
    busiest,
    busiestMonthIndex,
    busiestMonth: busiestMonthIndex !== null
      ? new Intl.DateTimeFormat(undefined, { month: "long", timeZone: "UTC" }).format(Date.UTC(year, busiestMonthIndex, 1))
      : null,
  }
}

export function recapStats(recap) {
  return [[recap.count, "Trips"], [recap.destinations.length, "Destinations"], [recap.nights, "Nights away"]]
}
