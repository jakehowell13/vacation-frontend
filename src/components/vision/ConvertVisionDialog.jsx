import { useState } from "react"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { AttendeePicker } from "@/components/trips/UpsertTrip"
import { supabase } from "@/lib/supabase"
import { getTripById, upsertTrip } from "@/services/trip-service"
import { createOrReuseVisionTrip, linkVisionTrip, months, readVisionConversion, visionTripDefaults } from "./visionPlanning"

const inputClass = "h-11 min-w-0 w-full rounded-xl border border-input bg-background px-3 font-normal outline-none focus:ring-2 focus:ring-primary/20"
const Field = ({ label, children }) => <label className="grid min-w-0 gap-2 text-sm font-bold">{label}{children}</label>

export function ConvertVisionDialog({ idea, user, existingTrip, onClose, onConverted, onTripCreated }) {
  const [form, setForm] = useState(() => visionTripDefaults(idea))
  const [attendeeIds, setAttendeeIds] = useState([user.id])
  const [createdTripId, setCreatedTripId] = useState(existingTrip?.tripID ?? null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }))
  const valid = form.name.trim() && form.location.trim() && form.startDate && form.endDate && form.endDate >= form.startDate
  const destinations = idea.destination_options ?? []

  const submit = async (event) => {
    event.preventDefault()
    if (saving || (!createdTripId && !valid)) return
    setSaving(true); setError("")
    let tripId = createdTripId
    try {
      // Check that the persistent link is available before creating anything.
      const vision = await readVisionConversion(supabase, idea.id)
      if (vision.planned_trip_id) {
        await onConverted(vision.planned_trip_id)
        return
      }
      const { data: canEdit, error: accessError } = await supabase.rpc("can_edit_vision_board", { target_vision_board_id: idea.id })
      if (accessError || !canEdit) throw new Error("You no longer have permission to convert this vision.")
      if (!tripId) {
        tripId = await createOrReuseVisionTrip({ getTrip: getTripById, saveTrip: upsertTrip, idea, form, userId: user.id, attendeeIds, newId: () => crypto.randomUUID() })
        setCreatedTripId(tripId)
        onTripCreated?.()
      }
      await linkVisionTrip(supabase, idea.id, tripId)
      await onConverted(tripId)
    } catch (err) {
      setError(tripId ? `The trip exists, but the vision could not be marked planned. Retry to finish linking it. ${err.message ?? ""}` : (err.message || "Could not create the trip."))
    } finally {
      setSaving(false)
    }
  }

  return <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose() }}>
    <DialogContent showCloseButton={!saving} className="flex max-h-[calc(100dvh-2rem)] min-h-0 flex-col gap-0 overflow-hidden rounded-3xl bg-background p-0 sm:max-w-2xl">
      <DialogHeader className="shrink-0 border-b px-5 py-5 pr-14 text-left sm:px-7 sm:pr-14">
        <DialogTitle className="text-2xl font-black tracking-tight">{createdTripId ? "Finish linking your trip" : "Turn vision into a trip"}</DialogTitle>
        <DialogDescription>{createdTripId ? "Link your existing trip to this vision without creating another." : `Confirm the details for ${idea.title}. Your vision will be marked Planned when the trip is created.`}</DialogDescription>
      </DialogHeader>
      <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-5 sm:px-7">
          {createdTripId ? <p className="text-sm text-muted-foreground">This trip already exists. Finishing the link will keep it from being counted twice in the vision forecast.</p> : <fieldset disabled={saving} className="grid min-w-0 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2"><Field label="Trip name"><input required className={inputClass} value={form.name} onChange={(event) => update("name", event.target.value)} /></Field></div>
            <div className="sm:col-span-2"><Field label="Destination"><input required className={inputClass} list="vision-destinations" placeholder="Choose or enter a destination" value={form.location} onChange={(event) => update("location", event.target.value)} /><datalist id="vision-destinations">{destinations.map((destination, index) => <option key={index} value={destination} />)}</datalist></Field></div>
            <p className="sm:col-span-2 text-sm text-muted-foreground">Target: {months[Number(idea.target_month) - 1]} {idea.target_year}. Confirm your actual travel dates.</p>
            <Field label="Start date"><input required type="date" className={inputClass} value={form.startDate} onChange={(event) => update("startDate", event.target.value)} /></Field>
            <Field label="End date"><input required type="date" min={form.startDate} className={inputClass} value={form.endDate} onChange={(event) => update("endDate", event.target.value)} /></Field>
            <div className="sm:col-span-2"><Field label="Estimated budget ($)"><input type="number" min="0" step="0.01" className={inputClass} value={form.estimatedBudget} onChange={(event) => update("estimatedBudget", event.target.value)} /></Field></div>
            <div className="sm:col-span-2"><AttendeePicker attendeeIds={attendeeIds} onChange={setAttendeeIds} currentUser={user} /></div>
            {(idea.description || idea.saved_items?.length > 0) && <p className="text-sm text-muted-foreground sm:col-span-2">Your vision description and saved items will be copied into the trip's to-do list.</p>}
            {idea.option_set && <p className="rounded-xl bg-primary/5 p-3 text-sm text-primary sm:col-span-2">The remaining alternatives in “{idea.option_set}” will stay on the board but won't contribute to the forecast.</p>}
          </fieldset>}
        </div>
        <div className="shrink-0 border-t px-5 py-4 sm:px-7">
          {error && <p role="alert" className="mb-3 rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-3"><button type="button" disabled={saving} onClick={onClose} className="rounded-xl border px-4 py-2.5 text-sm font-bold disabled:opacity-50">Cancel</button><button type="submit" disabled={saving || (!createdTripId && !valid)} className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground disabled:opacity-50">{saving ? "Saving..." : createdTripId ? "Finish linking" : "Create trip"}</button></div>
        </div>
      </form>
    </DialogContent>
  </Dialog>
}
