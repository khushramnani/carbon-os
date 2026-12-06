// The spike routes (/api/jobs, /api/files) have no user auth yet. They answer 404 unless a long SPIKE_TOKEN secret is set
// AND the caller sends it in x-spike-token. Unset (the default) means the routes do not exist.
const enc = new TextEncoder();
const digest = async (s: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s)));

export async function spikeGuard(req: Request, token: string | undefined): Promise<Response | null> {
  const notFound = () => new Response("Not found", { status: 404 });
  const sent = req.headers.get("x-spike-token");
  if (!token || token.length < 16 || !sent) return notFound();
  // Compare hashes in constant time so the token cannot be guessed byte by byte.
  const [a, b] = await Promise.all([digest(token), digest(sent)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0 ? null : notFound();
}
