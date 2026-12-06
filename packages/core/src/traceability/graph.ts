export type GNode = { id: string; type: "project" | "version" | "requirement" | "evidence" | "finding" | "decision"; label: string; meta: Record<string, string | number | boolean | null> };
export type GEdge = { from: string; to: string; kind: string };
export type Graph = { nodes: GNode[]; edges: GEdge[] };

export const COLUMNS = ["project", "version", "requirement", "evidence", "finding", "decision"] as const;

const uniqEdges = (edges: GEdge[]) => [...new Map(edges.map((e) => [`${e.from}|${e.to}|${e.kind}`, e])).values()];

// Collapsed by default: requirements of categories not in `expanded` become one group node, so 100+ requirements stay readable.
export function collapseRequirements(g: Graph, expanded: Set<string>): Graph {
  const groupOf = new Map<string, string>();
  const groups = new Map<string, GNode>();
  for (const n of g.nodes) {
    if (n.type !== "requirement" || expanded.has(String(n.meta.category))) continue;
    const gid = `group:${n.meta.category}`;
    groupOf.set(n.id, gid);
    const prev = groups.get(gid);
    const count = (prev ? Number(prev.meta.count) : 0) + 1;
    groups.set(gid, { id: gid, type: "requirement", label: `${n.meta.category} (${count})`, meta: { category: n.meta.category as string, count, group: true } });
  }
  const dropped = new Set(g.nodes.filter((n) => n.id.startsWith("decision:app:") && groupOf.has(`req:${n.id.slice("decision:app:".length)}`)).map((n) => n.id));
  const re = (id: string) => groupOf.get(id) ?? id;
  return {
    nodes: [...g.nodes.filter((n) => !groupOf.has(n.id) && !dropped.has(n.id)), ...groups.values()],
    edges: uniqEdges(g.edges.filter((e) => !dropped.has(e.to)).map((e) => ({ ...e, from: re(e.from), to: re(e.to) }))),
  };
}

// Keep one category's requirements and what hangs off them. Never pulls in requirements of other categories.
export function filterCategory(g: Graph, category: string): Graph {
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  const keep = new Set(g.nodes.filter((n) => n.type === "project" || n.type === "version" || (n.type === "requirement" && n.meta.category === category)).map((n) => n.id));
  const queue = [...keep].filter((id) => byId.get(id)!.type === "requirement");
  while (queue.length) {
    const cur = queue.pop()!;
    for (const e of g.edges) {
      const other = e.from === cur ? e.to : e.to === cur ? e.from : null;
      if (!other || keep.has(other)) continue;
      const t = byId.get(other)!.type;
      if (t === "requirement" || t === "project" || t === "version") continue;
      keep.add(other);
      queue.push(other);
    }
  }
  return { nodes: g.nodes.filter((n) => keep.has(n.id)), edges: g.edges.filter((e) => keep.has(e.from) && keep.has(e.to)) };
}

// Left-to-right columns: project, version, requirements, evidence, findings, decisions.
export function layoutColumns(g: Graph, o: { colWidth?: number; rowHeight?: number; pad?: number } = {}) {
  const { colWidth = 220, rowHeight = 44, pad = 16 } = o;
  const nodes = COLUMNS.flatMap((type, col) =>
    g.nodes.filter((n) => n.type === type).map((n, row) => ({ ...n, x: pad + col * colWidth, y: pad + row * rowHeight, w: colWidth - 40, h: rowHeight - 12 })));
  const pos = new Map(nodes.map((n) => [n.id, n]));
  return {
    nodes,
    edges: g.edges.filter((e) => pos.has(e.from) && pos.has(e.to)).map((e) => ({ ...e, a: pos.get(e.from)!, b: pos.get(e.to)! })),
    width: pad * 2 + COLUMNS.length * colWidth,
    height: pad * 2 + Math.max(1, ...COLUMNS.map((t) => g.nodes.filter((n) => n.type === t).length)) * rowHeight,
  };
}

// The list alternative: same relationships as text, one block per requirement. Also the small-screen fallback.
export function graphToList(g: Graph) {
  const by = new Map(g.nodes.map((n) => [n.id, n]));
  const out = (id: string) => g.edges.filter((e) => e.from === id);
  const describe = (e: GEdge) => {
    const t = by.get(e.to);
    if (!t) return null;
    if (e.kind.startsWith("link:")) {
      const [, status, origin, who] = e.kind.split(":");
      return `Evidence: ${t.label}, ${status.replaceAll("_", " ")}, suggested by ${origin === "ai" ? "AI" : "a person"}${who ? `, decided by ${who}` : ""}`;
    }
    if (e.kind === "raised") return `Finding: ${t.label} (${t.meta.severity}, ${t.meta.status})`;
    if (e.kind === "decided") return `Decision: ${t.label}`;
    return null;
  };
  const sections = g.nodes.filter((n) => n.type === "requirement").map((n) => ({
    heading: n.label,
    items: out(n.id).map(describe).filter((x): x is string => !!x),
  }));
  const reached = new Set(g.edges.filter((e) => e.kind === "raised").map((e) => e.to));
  const other = g.nodes.filter((n) => n.type === "finding" && !reached.has(n.id)).map((n) => `Finding: ${n.label} (${n.meta.severity}, ${n.meta.status})`);
  return other.length ? [...sections, { heading: "Findings not tied to a requirement", items: other }] : sections;
}
