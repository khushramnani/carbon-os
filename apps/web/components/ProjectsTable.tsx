import { type computeCoverage } from "@carbonos/core/evidence";

type Row = { id: string; name: string; coverage: ReturnType<typeof computeCoverage>; open: number };

// Useful with a single project: one row, counts first.
export function ProjectsTable({ rows }: { rows: Row[] }) {
  if (!rows.length) return <p>No projects yet. Create one to start linking evidence to requirements.</p>;
  return (
    <table className="grid">
      <thead><tr><th>Project</th><th>Requirements with accepted evidence</th><th>Open findings</th></tr></thead>
      <tbody>{rows.map((r) => (
        <tr key={r.id}><td>{r.name}</td><td>{r.coverage.evidenced} of {r.coverage.applicable}{r.coverage.percent === null ? "" : ` (${r.coverage.percent}%)`}</td><td>{r.open}</td></tr>
      ))}</tbody>
    </table>
  );
}
