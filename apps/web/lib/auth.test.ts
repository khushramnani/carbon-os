import test from "node:test";
import assert from "node:assert/strict";
import { SignJWT, generateKeyPair, createLocalJWKSet, exportJWK } from "jose";
import { makeVerifier } from "./auth.ts";

const url = "https://x.supabase.co";
const { publicKey, privateKey } = await generateKeyPair("ES256");
const jwk = { ...(await exportJWK(publicKey)), alg: "ES256", kid: "k1" };
const verify = makeVerifier(url, createLocalJWKSet({ keys: [jwk] }));
const sign = (o: { iss?: string; aud?: string; exp?: string } = {}) =>
  new SignJWT({ email: "a@b.c" }).setProtectedHeader({ alg: "ES256", kid: "k1" }).setSubject("u1")
    .setIssuer(o.iss ?? `${url}/auth/v1`).setAudience(o.aud ?? "authenticated").setExpirationTime(o.exp ?? "1h").sign(privateKey);

test("valid token", async () => assert.deepEqual(await verify(await sign()), { userId: "u1", email: "a@b.c" }));
test("wrong issuer", async () => assert.rejects(verify(await sign({ iss: "https://evil" }))));
test("wrong audience", async () => assert.rejects(verify(await sign({ aud: "anon" }))));
test("expired", async () => assert.rejects(verify(await sign({ exp: "-1m" }))));
