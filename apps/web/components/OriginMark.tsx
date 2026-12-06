// Origin of a statement: Rule, Statistic, AI or Person. Icon + word, never colour alone.
const ORIGINS = {
  rule: { label: "Rule", shape: <rect x="1" y="1" width="8" height="8" /> },
  statistic: { label: "Statistic", shape: <polygon points="5,1 9,9 1,9" /> },
  ai: { label: "AI", shape: <polygon points="5,0.5 9.5,5 5,9.5 0.5,5" /> },
  person: { label: "Person", shape: <circle cx="5" cy="5" r="4" /> },
} as const;

export type Origin = keyof typeof ORIGINS;

export function OriginMark({ origin, version }: { origin: Origin; version?: string }) {
  const o = ORIGINS[origin];
  return (
    <span className="origin" title={version ? `${o.label} · ${version}` : o.label}>
      <svg viewBox="0 0 10 10" aria-hidden="true">{o.shape}</svg>
      {o.label}
    </span>
  );
}
