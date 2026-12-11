export type BoardRow = { slug: string; installs: number };

/**
 * Rank bots that actually have installs, then pad with the published catalog so a
 * quiet board still shows the whole marketplace instead of a single row.
 * Padding keeps catalog order and installs = 0 — it never invents counts.
 */
export function fillBoard(
  rows: BoardRow[],
  catalogSlugs: string[],
  limit: number,
): BoardRow[] {
  const out = rows.slice(0, limit);
  const seen = new Set(out.map((r) => r.slug));
  for (const slug of catalogSlugs) {
    if (out.length >= limit) break;
    if (seen.has(slug)) continue;
    seen.add(slug);
    out.push({ slug, installs: 0 });
  }
  return out;
}
