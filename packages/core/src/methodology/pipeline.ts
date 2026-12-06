import type { StructuredExtractor } from "@carbonos/platform/ai";
import { chunkPages, needsOcr } from "./chunk.ts";
import { ExtractionResult, SYSTEM_PROMPT } from "./extract.ts";
import type { Page } from "./types.ts";
import { mergeRequirements, verifyRequirements } from "./verify.ts";

// parse -> chunk -> extract -> verify -> merge, as one pure function. The queue runs these as separate tasks later.
export async function extractMethodology(opts: { versionId: string; pages: Page[]; extractor: StructuredExtractor; maxChars?: number }) {
  if (needsOcr(opts.pages)) return { status: "needs_ocr" as const, requirements: [] };
  const found = [];
  for (const chunk of chunkPages(opts.pages, opts.maxChars)) {
    const res = await opts.extractor.extract({ system: SYSTEM_PROMPT, document: chunk.text, schema: ExtractionResult });
    found.push(...res.requirements);
  }
  const requirements = await mergeRequirements(opts.versionId, verifyRequirements(found, opts.pages));
  return { status: "awaiting_review" as const, requirements };
}
