import { env } from "cloudflare:workers";
import { errorResponse } from "../../../lib/errors";
import { spikeGuard } from "../../../lib/spike";

// Spike: enqueue {jobId, taskId} only. fail=1 makes the processor throw so the message reaches the DLQ.
// Gated: 404 unless SPIKE_TOKEN is set and sent (see lib/spike.ts).
export async function POST(req: Request) {
  const e = env as unknown as { JOBS: Queue; SPIKE_TOKEN?: string };
  const denied = await spikeGuard(req, e.SPIKE_TOKEN);
  if (denied) return denied;
  try {
    const { searchParams } = new URL(req.url);
    const msg = { jobId: crypto.randomUUID(), taskId: "spike", fail: searchParams.get("fail") === "1" };
    await e.JOBS.send(msg);
    return Response.json({ queued: msg });
  } catch (err) {
    return errorResponse(err);
  }
}
