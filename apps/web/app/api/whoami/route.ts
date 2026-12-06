import { env } from "cloudflare:workers";
import { bearer, makeVerifier } from "../../../lib/auth";

export async function GET(req: Request) {
  const token = bearer(req);
  if (!token) return Response.json({ error: "unauthorized" }, { status: 401 });
  try {
    const url = (env as unknown as { SUPABASE_URL: string }).SUPABASE_URL;
    return Response.json(await makeVerifier(url)(token));
  } catch {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
}
