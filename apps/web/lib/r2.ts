import { env } from "cloudflare:workers";

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
export const files = () => (env as unknown as { FILES: R2Bucket }).FILES;
