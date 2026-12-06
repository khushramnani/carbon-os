import test from "node:test";
import assert from "node:assert/strict";
import { MAX_UPLOAD_BYTES, safeFileName, validateUpload } from "./index.ts";

const bytes = (s: string | number[]) => (typeof s === "string" ? new TextEncoder().encode(s) : new Uint8Array(s));
const v = (head: Uint8Array | string | number[], declaredType?: string, size = 100) => validateUpload({ head: typeof head === "object" && head instanceof Uint8Array ? head : bytes(head), size, declaredType });

test("PDF: detected by signature, stored type is ours; wrong declared type is refused", () => {
  assert.deepEqual(v("%PDF-1.7\n..."), { ok: true, kind: "pdf", mime: "application/pdf" });
  assert.equal(v("%PDF-1.7", "application/pdf").ok, true);
  assert.equal(v("%PDF-1.7", "application/octet-stream").ok, true);
  assert.equal(v("%PDF-1.7", "text/csv").ok, false);
  assert.equal(v("  %PDF-1.7").ok, false); // must start at byte 0
});

test("CSV: plain UTF-8 text passes, BOM and a cut multibyte tail are fine, declared type must be CSV-like", () => {
  assert.deepEqual(v("date,value\r\n2025-01,5\r\n"), { ok: true, kind: "csv", mime: "text/csv" });
  assert.equal(v("\uFEFFdate,value\n", "text/csv; charset=utf-8").ok, true);
  const cut = new Uint8Array([...bytes("a,b\n"), 0xe2, 0x82]); // first 2 bytes of a 3-byte character
  assert.equal(v(cut).ok, true);
  assert.equal(v("a,b\n1,2", "application/pdf").ok, false);
  assert.equal(v("a,b\n1,2", "image/png").ok, false);
  assert.equal(v("a,b\n1,2", "application/vnd.ms-excel").ok, true);
});

test("everything else is refused: binaries, NUL bytes, control characters, bad UTF-8, markup, empty, oversized", () => {
  assert.equal(v([0x4d, 0x5a, 0x90, 0x00, 0x03]).ok, false); // Windows executable header
  assert.equal(v([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).ok, false); // PNG
  assert.equal(v("a,b\u0001").ok, false);
  assert.equal(v([0x61, 0x2c, 0xff, 0xfe, 0x62]).ok, false); // invalid UTF-8
  for (const m of ["<!DOCTYPE html><html>", "<html>", "  <script>alert(1)</script>", "<svg onload=x>", "<?xml version='1.0'?>"]) assert.equal(v(m).ok, false, m);
  assert.deepEqual(v("a,b", undefined, 0), { ok: false, reason: "file is empty" });
  assert.deepEqual(v("a,b", undefined, MAX_UPLOAD_BYTES + 1), { ok: false, reason: "file is too large" });
  assert.equal(v("a,b", undefined, MAX_UPLOAD_BYTES).ok, true);
});

test("file names: paths stripped, odd characters replaced, never empty", () => {
  assert.equal(safeFileName("../../etc/passwd"), "passwd");
  assert.equal(safeFileName("C:\\Users\\x\\report.pdf"), "report.pdf");
  assert.equal(safeFileName("a\r\nb<script>.pdf"), "a__b_script_.pdf");
  assert.equal(safeFileName("...."), "file");
  assert.equal(safeFileName(""), "file");
  assert.equal(safeFileName("x".repeat(300)).length, 100);
});
