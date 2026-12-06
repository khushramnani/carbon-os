import { layout, type SeriesPoint } from "@carbonos/core/monitoring";

const W = 640, H = 240;

// Flagged points are diamonds with a label in the table; colour only reinforces. The table is the accessible alternative.
export function TimeSeriesChart({ title, unit, points }: { title: string; unit?: string; points: SeriesPoint[] }) {
  const pts = layout(points, W, H);
  const flagged = points.filter((p) => p.flagged).length;
  return (
    <figure className="chart">
      <figcaption>{title}{unit ? ` (${unit})` : ""}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}: ${points.length} points, ${flagged} flagged. Full data in the table below.`}>
        <polyline points={pts.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke="var(--muted)" strokeWidth="1.5" />
        {pts.map((p) => p.flagged
          ? <polygon key={p.id} className="flag" points={`${p.x},${p.y - 6} ${p.x + 6},${p.y} ${p.x},${p.y + 6} ${p.x - 6},${p.y}`} />
          : <circle key={p.id} cx={p.x} cy={p.y} r="3" fill="var(--text)" />)}
      </svg>
      <details>
        <summary>Table of values ({points.length} rows, {flagged} flagged)</summary>
        <table>
          <thead><tr><th>Row</th><th>Period</th><th>Value</th><th>Flag</th></tr></thead>
          <tbody>
            {points.map((p) => (
              <tr key={p.id}><td className="mono">{p.rowNumber}</td><td>{p.period}</td><td>{p.value}</td><td>{p.flagged ? "Flagged" : ""}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
