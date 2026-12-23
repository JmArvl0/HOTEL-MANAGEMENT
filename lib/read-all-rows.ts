type Page<T> = PromiseLike<{ data: T[] | null; error: unknown; count?: number | null }> & { setHeader?(name: string, value: string): unknown };
type Query<T> = { order(column: string): Query<T>; range(from: number, to: number): Page<T> };
const PAGE = 500;

/** Complete reads for totals/open work; an API response cap is not a total.
 * The first page also asks the database how many rows match, so a table that fits in one page
 * takes one trip, and a longer one fetches its other pages together.
 * ponytail: loads the single property's matching history; use SQL aggregates
 * if its history becomes too large to aggregate comfortably in memory. */
export async function readAllRows<T>(build: () => Query<T>, stableKey = "id"): Promise<T[]> {
  // Rebuild each query and append its unique key to existing ordering.
  const page = (from: number) => build().order(stableKey).range(from, from + PAGE - 1);
  const first = page(0), counted = typeof first.setHeader === "function";
  if (counted) first.setHeader!("Prefer", "count=exact");
  const { data, error, count } = await first;
  if (error) throw error;
  if (!data?.length) return [];
  const rows = [...data], total = counted && typeof count === "number" ? count : null;
  if (total !== null && rows.length >= total) return rows;
  if (total !== null && rows.length === PAGE) {
    const rest = await Promise.all(Array.from({ length: Math.ceil(total / PAGE) - 1 }, (_, index) => page((index + 1) * PAGE)));
    for (const next of rest) { if (next.error) throw next.error; rows.push(...next.data ?? []); }
    if (rows.length >= total) return rows;
  }
  // No usable count, or the server sent fewer rows than asked: continue until a page is empty.
  for (;;) {
    const next = await page(rows.length);
    if (next.error) throw next.error;
    if (!next.data?.length) return rows;
    rows.push(...next.data);
  }
}
