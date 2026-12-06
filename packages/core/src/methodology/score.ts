import { normalize } from "./text.ts";

export type Labelled = { sourcePage: number; sourceText: string };

// A prediction matches a label if it is on the same page and one normalized passage contains the other.
// Each label can be matched once. Report precision/recall/F1 per prompt version.
export function score(predicted: Labelled[], labelled: Labelled[]) {
  const left = labelled.map((l) => ({ ...l, text: normalize(l.sourceText).text }));
  let tp = 0;
  for (const p of predicted) {
    const t = normalize(p.sourceText).text;
    const i = left.findIndex((l) => l.sourcePage === p.sourcePage && t && (l.text.includes(t) || t.includes(l.text)));
    if (i !== -1) { tp++; left.splice(i, 1); }
  }
  const precision = predicted.length ? tp / predicted.length : 0;
  const recall = labelled.length ? tp / labelled.length : 0;
  const f1 = precision + recall ? (2 * precision * recall) / (precision + recall) : 0;
  return { tp, precision, recall, f1 };
}
