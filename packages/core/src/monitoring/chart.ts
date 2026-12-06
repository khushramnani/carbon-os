export type SeriesPoint = { id: string; rowNumber: number; period: string; value: number; flagged: boolean };

// Rows without a readable period or value cannot be plotted; they are listed by the missing-values finding instead.
export function buildSeries(obs: { id: string; rowNumber: number; period: string | null; value: number | null }[], flagged: Set<string>): SeriesPoint[] {
  return obs.filter((o): o is typeof o & { period: string; value: number } => o.period !== null && o.value !== null)
    .map((o) => ({ id: o.id, rowNumber: o.rowNumber, period: o.period, value: o.value, flagged: flagged.has(o.id) }))
    .sort((a, b) => a.period.localeCompare(b.period) || a.rowNumber - b.rowNumber);
}

export function layout(points: SeriesPoint[], w: number, h: number, pad = 32) {
  if (!points.length) return [];
  const xs = points.map((p) => Date.parse(p.period)), ys = points.map((p) => p.value);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const sx = (x: number) => (x1 === x0 ? w / 2 : pad + ((x - x0) / (x1 - x0)) * (w - 2 * pad));
  const sy = (y: number) => (y1 === y0 ? h / 2 : h - pad - ((y - y0) / (y1 - y0)) * (h - 2 * pad));
  return points.map((p, i) => ({ ...p, x: sx(xs[i]), y: sy(p.value) }));
}
