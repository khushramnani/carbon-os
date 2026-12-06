import type { Page } from "./types.ts";

export type Chunk = { index: number; firstPage: number; lastPage: number; text: string };

// Group whole pages into windows of at most maxChars, each starting with the last page of the previous one
// (overlap, so a requirement spanning a page break is seen whole). Page markers let the model cite pages.
// ponytail: windows split on page boundaries only, not headings; refine if eval recall suffers.
export function chunkPages(pages: Page[], maxChars = 12000): Chunk[] {
  const chunks: Chunk[] = [];
  let cur: Page[] = [];
  let size = 0;
  const flush = () => {
    if (!cur.length) return;
    chunks.push({
      index: chunks.length,
      firstPage: cur[0].page,
      lastPage: cur[cur.length - 1].page,
      text: cur.map((p) => `[[page ${p.page}]]\n${p.text}`).join("\n\n"),
    });
  };
  for (const p of pages) {
    if (cur.length && size + p.text.length > maxChars) {
      flush();
      cur = [cur[cur.length - 1]];
      size = cur[0].text.length;
    }
    cur.push(p);
    size += p.text.length;
  }
  // Skip a trailing window that is only the overlap page already emitted.
  if (cur.length && (!chunks.length || cur[cur.length - 1].page > chunks[chunks.length - 1].lastPage)) flush();
  return chunks;
}

// A scan yields almost no text. Never treat it as an empty document: flag it and stop.
export function needsOcr(pages: Page[], minChars = 50): boolean {
  if (!pages.length) return true;
  const sparse = pages.filter((p) => p.text.trim().length < minChars).length;
  return sparse / pages.length > 0.5;
}

