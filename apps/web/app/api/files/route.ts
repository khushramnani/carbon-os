import { files, MAX_UPLOAD_BYTES } from "../../../lib/r2";

// Spike: stream request body to R2 while hashing it. Needs Content-Length (R2 requires a known length).
export async function POST(req: Request) {
  const len = Number(req.headers.get("content-length"));
  if (!req.body || !Number.isInteger(len) || len <= 0) return Response.json({ error: "content-length required" }, { status: 411 });
  if (len > MAX_UPLOAD_BYTES) return Response.json({ error: "too large" }, { status: 413 });

  const id = crypto.randomUUID();
  const [forR2, forHash] = req.body.tee();
  const digest = new (crypto as unknown as { DigestStream: new (alg: string) => DigestStream }).DigestStream("SHA-256") // DOM lib shadows the Workers crypto type;
  const fixed = new FixedLengthStream(len);
  const [obj] = await Promise.all([
    files().put(`spike/${id}`, fixed.readable, { httpMetadata: { contentType: req.headers.get("content-type") ?? "application/octet-stream" } }),
    forR2.pipeTo(fixed.writable),
    forHash.pipeTo(digest),
  ]);
  const sha256 = [...new Uint8Array(await digest.digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return Response.json({ id, size: obj.size, sha256 });
}

