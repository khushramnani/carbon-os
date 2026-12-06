import { env } from "cloudflare:workers";
import { HEAD_BYTES, validateUpload } from "@carbonos/core/security";
import { errorResponse } from "../../../lib/errors";
import { files, MAX_UPLOAD_BYTES } from "../../../lib/r2";
import { spikeGuard } from "../../../lib/spike";

// Spike: stream the body to R2 while hashing it, then check what the file really is and delete it if it is not a PDF or CSV.
// Needs Content-Length (R2 requires a known length). Gated like /api/jobs.
export async function POST(req: Request) {
  const denied = await spikeGuard(req, (env as unknown as { SPIKE_TOKEN?: string }).SPIKE_TOKEN);
  if (denied) return denied;
  try {
    const len = Number(req.headers.get("content-length"));
    if (!req.body || !Number.isInteger(len) || len <= 0) return Response.json({ error: "content-length required" }, { status: 411 });
    if (len > MAX_UPLOAD_BYTES) return Response.json({ error: "too large" }, { status: 413 });

    const id = crypto.randomUUID();
    const key = `spike/${id}`;
    const [forR2, forHash] = req.body.tee();
    const digest = new (crypto as unknown as { DigestStream: new (alg: string) => DigestStream }).DigestStream("SHA-256"); // DOM lib shadows the Workers crypto type
    const fixed = new FixedLengthStream(len);
    const [obj] = await Promise.all([files().put(key, fixed.readable), forR2.pipeTo(fixed.writable), forHash.pipeTo(digest as unknown as WritableStream)]);
    if (!obj) throw new Error("R2 put returned no object");
    const sha256 = [...new Uint8Array(await digest.digest)].map((b) => b.toString(16).padStart(2, "0")).join("");

    const headObj = await files().get(key, { range: { offset: 0, length: HEAD_BYTES } });
    const check = validateUpload({ head: new Uint8Array(await (headObj?.arrayBuffer() ?? new ArrayBuffer(0))), size: obj.size, declaredType: req.headers.get("content-type") ?? undefined });
    if (!check.ok) {
      await files().delete(key);
      return Response.json({ error: "unsupported_file", reason: check.reason }, { status: 415 });
    }
    return Response.json({ id, size: obj.size, sha256, kind: check.kind });
  } catch (err) {
    return errorResponse(err);
  }
}
