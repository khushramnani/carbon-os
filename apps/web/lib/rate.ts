export type Limiter = { limit(o: { key: string }): Promise<{ success: boolean }> };

// A missing limiter fails OPEN in local dev and CLOSED in production: a misconfigured deploy must not silently drop protection.
export async function allowRequest(limiter: Limiter | undefined, key: string, appEnv: string | undefined): Promise<boolean> {
  if (!limiter) return appEnv !== "production";
  return (await limiter.limit({ key })).success;
}

// Per user when known, otherwise per client IP. Never trust a client-supplied header other than Cloudflare's.
export const clientKey = (req: Request, userId?: string) => (userId ? `u:${userId}` : `ip:${req.headers.get("cf-connecting-ip") ?? "unknown"}`);
