/**
 * Supabase/PostgREST caps a single select at 1000 rows (max-rows config).
 * Once attendance_days grows past that limit, an unpaginated `.select("*")`
 * silently drops the newest rows, which makes Present days look lower for
 * every employee. Always page through full-table reads with this helper.
 *
 * `buildQuery` must return a fresh query builder on each call, e.g.:
 *   fetchAllRows(() => supabase.from("attendance_days").select("*").order("day"))
 */
export async function fetchAllRows(buildQuery, pageSize = 1000) {
  const rows = [];
  let offset = 0;
  for (;;) {
    const { data, error } = await buildQuery().range(offset, offset + pageSize - 1);
    if (error) return { data: null, error };
    const page = data || [];
    rows.push(...page);
    // PostgREST's default max-rows can be lower than our requested page size;
    // stop as soon as a short page comes back.
    if (page.length < pageSize) return { data: rows, error: null };
    offset += pageSize;
  }
}
