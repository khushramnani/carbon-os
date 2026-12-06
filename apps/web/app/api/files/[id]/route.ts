import { env } from "cloudflare:workers";
import { errorResponse } from "../../../../lib/errors";
import { files } from "../../../../lib/r2";
import { spikeGuard } from "../../../../lib/spike";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await spikeGuard(req, (env as unknown as { SPIKE_TOKEN?: string }).SPIKE_TOKEN);
  if (denied) return denied;
  try {
    const { id } = await params;
    if (!UUID.test(id)) return new Response("not found", { status: 404 });
    const obj = await files().get(`spike/${id}`);
    if (!obj) return new Response("not found", { status: 404 });
    // Always a download, never rendered in the browser, and never sniffed into another type.
    return new Response(obj.body, { headers: { "content-type": "application/octet-stream", "content-length": String(obj.size), "content-disposition": "attachment", "x-content-type-options": "nosniff" } });
  } catch (err) {
    return errorResponse(err);
  }
}
