export type Mapping = { period: string; value: string };
export type Observation = { rowNumber: number; period: string | null; value: number | null; raw: Record<string, string> };

export class MappingError extends Error {}

const isoDate = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d
    ? `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` : null;
};

// Only unambiguous periods are read: YYYY-MM-DD and YYYY-MM (first of the month). Anything else is null and gets flagged,
// because guessing 03/04/2025 would silently be wrong for half the world.
export function parsePeriod(s: string): string | null {
  const t = s.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (m) return isoDate(+m[1], +m[2], +m[3]);
  m = /^(\d{4})-(\d{2})$/.exec(t);
  return m ? isoDate(+m[1], +m[2], 1) : null;
}

export function parseValue(s: string): number | null {
  const t = s.trim();
  return /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(t) ? Number(t) : null;
}

// rows[0] is the header. rowNumber is the 1-based data row, so a finding can point at "row 7 of the CSV".
export function toObservations(rows: string[][], mapping: Mapping) {
  const headers = (rows[0] ?? []).map((h) => h.trim());
  if (new Set(headers).size !== headers.length) throw new MappingError("duplicate column names in header");
  for (const col of [mapping.period, mapping.value])
    if (!headers.includes(col)) throw new MappingError(`column "${col}" not found. Available: ${headers.join(", ")}`);
  const pi = headers.indexOf(mapping.period), vi = headers.indexOf(mapping.value);
  return { headers, observations: rows.slice(1).map((r, i): Observation => ({
    rowNumber: i + 1,
    period: parsePeriod(r[pi] ?? ""),
    value: parseValue(r[vi] ?? ""),
    raw: Object.fromEntries(headers.map((h, j) => [h, r[j] ?? ""])),
  })) };
}
