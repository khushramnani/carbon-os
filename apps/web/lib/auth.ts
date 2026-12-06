import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

// Supabase publishes signing keys at /auth/v1/.well-known/jwks.json. No secret key needed in the app.
export function makeVerifier(supabaseUrl: string, getKey?: JWTVerifyGetKey) {
  const issuer = `${supabaseUrl}/auth/v1`;
  const keys = getKey ?? createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`));
  return async (token: string) => {
    const { payload } = await jwtVerify(token, keys, { issuer, audience: "authenticated" });
    return { userId: payload.sub as string, email: payload.email as string | undefined };
  };
}

export const bearer = (req: Request) => req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
