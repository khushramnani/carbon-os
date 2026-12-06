import { env } from "cloudflare:workers";

// Spike: enqueue {jobId, taskId} only. fail=1 makes the processor throw so the message reaches the DLQ.
export async function POST(req: Request) {
  const { searchParams } = new URL(req.url);
  const msg = { jobId: crypto.randomUUID(), taskId: "spike", fail: searchParams.get("fail") === "1" };
  await (env as unknown as { JOBS: Queue }).JOBS.send(msg);
  return Response.json({ queued: msg });
}
