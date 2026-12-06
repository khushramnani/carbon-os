import { collapseRequirements, graphToList, type Graph, layoutColumns } from "@carbonos/core/traceability";

const COLS = ["Project", "Methodology", "Requirements", "Evidence", "Findings", "Decisions"];
const clip = (s: string, n = 26) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// Collapsed by default: requirement categories stay grouped until listed in `expanded`.
// Pending (unreviewed) AI links are dashed lines. The list below is the full alternative and the small-screen view.
export function ProvenanceGraph({ graph, expanded = [] }: { graph: Graph; expanded?: string[] }) {
  const g = collapseRequirements(graph, new Set(expanded));
  const l = layoutColumns(g);
  const list = graphToList(g);
  return (
    <section className="graph">
      <svg className="graph-svg" viewBox={`0 0 ${l.width} ${l.height + 24}`} role="img" aria-label={`Provenance graph: ${g.nodes.length} nodes, ${g.edges.length} relationships. The list below has the same content.`}>
        {COLS.map((c, i) => <text key={c} x={16 + i * 220} y={12} className="col-title">{c}</text>)}
        <g transform="translate(0,20)">
          {l.edges.map((e, i) => (
            <line key={i} x1={e.a.x + e.a.w} y1={e.a.y + e.a.h / 2} x2={e.b.x} y2={e.b.y + e.b.h / 2} className={e.kind.startsWith("link:pending") ? "edge dashed" : "edge"} />
          ))}
          {l.nodes.map((n) => (
            <g key={n.id} transform={`translate(${n.x},${n.y})`}>
              <rect width={n.w} height={n.h} rx="6" className={`gnode gnode-${n.type}`} />
              <text x="8" y={n.h / 2 + 4} className="gtext">{clip(n.label)}</text>
            </g>
          ))}
        </g>
      </svg>
      <div className="graph-list">
        <h3>List view</h3>
        {list.map((s) => (
          <div key={s.heading}><strong>{s.heading}</strong>{s.items.length ? <ul>{s.items.map((it, i) => <li key={i}>{it}</li>)}</ul> : <p className="muted">No evidence or findings linked.</p>}</div>
        ))}
      </div>
    </section>
  );
}
