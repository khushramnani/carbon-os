export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
export const HEAD_BYTES = 8192;

export type UploadCheck = { ok: true; kind: "pdf" | "csv"; mime: string } | { ok: false; reason: string };

const CSV_TYPES = new Set(["text/csv", "application/csv", "application/vnd.ms-excel", "text/plain"]);
const MARKUP = /^\s*<(!doctype|html|script|svg|\?xml)/i;

// Decide what a file IS from its first bytes, never from the name or the declared type. The stored type is ours, not the client's.
export function validateUpload(i: { head: Uint8Array; size: number; declaredType?: string }): UploadCheck {
  if (i.size <= 0) return { ok: false, reason: "file is empty" };
  if (i.size > MAX_UPLOAD_BYTES) return { ok: false, reason: "file is too large" };
  const declared = (i.declaredType ?? "").split(";")[0].trim().toLowerCase();
  const anyType = declared === "" || declared === "application/octet-stream";
  const h = i.head.subarray(0, HEAD_BYTES);

  if (h.length >= 5 && String.fromCharCode(...h.subarray(0, 5)) === "%PDF-") {
    if (!anyType && declared !== "application/pdf") return { ok: false, reason: "declared type does not match content" };
    return { ok: true, kind: "pdf", mime: "application/pdf" };
  }
  if (!anyType && !CSV_TYPES.has(declared)) return { ok: false, reason: "unsupported file type" };

  // Anything else must be plain UTF-8 text: no NUL, no control characters, valid encoding (a cut multibyte tail is allowed).
  for (const b of h) if (b === 0 || (b < 32 && b !== 9 && b !== 10 && b !== 13)) return { ok: false, reason: "file is not text" };
  let text: string;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(h, { stream: true }); } catch { return { ok: false, reason: "file is not valid UTF-8" }; }
  const body = text.replace(/^\uFEFF/, "");
  if (body.trimStart().startsWith("%PDF-")) return { ok: false, reason: "malformed PDF" }; // ambiguous: neither a clean PDF nor a CSV
  if (MARKUP.test(body)) return { ok: false, reason: "file looks like markup, not CSV" };
  return { ok: true, kind: "csv", mime: "text/csv" };
}

// For display and Content-Disposition only. Storage keys never contain user input.
export function safeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const clean = base.replace(/[^A-Za-z0-9._ -]/g, "_").replace(/^\.+/, "").trim().slice(0, 100);
  return clean || "file";
}
