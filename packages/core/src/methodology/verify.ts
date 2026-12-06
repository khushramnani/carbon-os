import { findQuote, normalize } from "./text.ts";
import type { ExtractedRequirement } from "./extract.ts";
import type { Page } from "./types.ts";

export type Verified = ExtractedRequirement & { quoteVerified: boolean; sourceCharStart: number | null; sourceCharEnd: number | null };

// Deterministic check: the quoted passage must occur on the cited page. A miss is not an error,
// it routes the requirement to review with a warning. The model is never trusted to vouch for itself.
export function verifyRequirements(reqs: ExtractedRequirement[], pages: Page[]): Verified[] {
  const byPage = new Map(pages.map((p) => [p.page, p.text]));
  return reqs.map((r) => {
    const text = byPage.get(r.sourcePage);
    const hit = text === undefined ? null : findQuote(text, r.sourceText);
    return { ...r, quoteVerified: !!hit, sourceCharStart: hit?.start ?? null, sourceCharEnd: hit?.end ?? null };
  });
}

export async function requirementKey(versionId: string, sourceText: string): Promise<string> {
  const data = new TextEncoder().encode(`${versionId}\n${normalize(sourceText).text}`);
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", data))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Overlapping chunks yield the same requirement twice. Collapse on the key; prefer a verified copy.
export async function mergeRequirements(versionId: string, reqs: Verified[]) {
  const out = new Map<string, Verified & { dedupeKey: string }>();
  for (const r of reqs) {
    const dedupeKey = await requirementKey(versionId, r.sourceText);
    const prev = out.get(dedupeKey);
    if (!prev || (!prev.quoteVerified && r.quoteVerified)) out.set(dedupeKey, { ...r, dedupeKey });
  }
  return [...out.values()].sort((a, b) => a.sourcePage - b.sourcePage);
}
