export async function persistVisionIdea(supabase, { editingId, userId, payload }) {
  const table = supabase.from("vision_boards")

  // Shared editors have UPDATE permission, not INSERT permission for the owner's rows.
  // Keep the board ID and owner unchanged when saving an existing idea.
  if (editingId) {
    const { data, error } = await table.update(payload).eq("id", editingId).select("id").maybeSingle()
    if (error) throw error
    if (!data) throw new Error("This idea could not be updated. It may have been deleted or your edit access may have changed.")
    return
  }

  const { error } = await table.insert({ ...payload, user_id: userId })
  if (error) throw error
}
