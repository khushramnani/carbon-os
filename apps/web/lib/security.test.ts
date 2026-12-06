import test from "node:test";
import assert from "node:assert/strict";
import { BudgetExceededError, ForbiddenError, InvalidTransitionError, NotFoundError, ValidationError } from "@carbonos/db";
import { MappingError } from "@carbonos/core/monitoring";
import { errorResponse } from "./errors.ts";
import { allowRequest, clientKey } from "./rate.ts";
import { spikeGuard } from "./spike.ts";

const read = async (r: Response) => ({ status: r.status, body: await r.json() as Record<string, string>, rid: r.headers.get("x-request-id") });

test("known errors map to fixed statuses and codes; only our own validation messages are shown", async () => {
  assert.deepEqual((await read(errorResponse(new ForbiddenError("secret detail"), "r1"))).body, { error: "forbidden", requestId: "r1" });
  for (const [e, status, code] of [[new NotFoundError("x"), 404, "not_found"], [new InvalidTransitionError("x"), 409, "conflict"], [new BudgetExceededError("x"), 429, "budget_exceeded"]] as const) {
    const r = await read(errorResponse(e, "r"));
    assert.deepEqual([r.status, r.body.error, "message" in r.body], [status, code, false]);
  }
  const v = await read(errorResponse(new ValidationError("a reason is required"), "r"));
  assert.deepEqual([v.status, v.body.message], [400, "a reason is required"]);
  assert.equal((await read(errorResponse(new MappingError('column "x" not found'), "r"))).status, 400);
});

test("unknown errors: generic 500, request id returned, full detail only in the server log", async () => {
  const logged: string[] = [];
  const orig = console.error; console.error = (s: string) => logged.push(s);
  try {
    const r = await read(errorResponse(new Error("connect ECONNREFUSED db.internal.example:5432 password=hunter2"), "req-9"));
    assert.deepEqual([r.status, r.body, r.rid], [500, { error: "internal_error", requestId: "req-9" }, "req-9"]);
    assert.ok(!JSON.stringify(r.body).includes("hunter2"));
    assert.match(logged[0], /hunter2/);
    assert.equal(JSON.parse(logged[0]).requestId, "req-9");
    assert.equal((await read(errorResponse("a string"))).status, 500); // non-Error throwables are handled too
  } finally { console.error = orig; }
});

const T = "a-long-enough-spike-token";
const req = (token?: string) => new Request("https://x/api/jobs", { headers: token ? { "x-spike-token": token } : {} });

test("spike routes answer 404 unless the secret is set, long enough, and sent exactly", async () => {
  assert.equal(await spikeGuard(req(T), T), null);
  for (const [r, t] of [[req(), T], [req("wrong"), T], [req(T), undefined], [req(T), ""], [req("short"), "short"], [req(T + "x"), T]] as const)
    assert.equal((await spikeGuard(r, t))?.status, 404);
});

test("rate limit: uses the limiter's verdict; missing limiter fails closed in production only", async () => {
  const deny = { limit: async () => ({ success: false }) }, allow = { limit: async () => ({ success: true }) };
  assert.equal(await allowRequest(deny, "k", "production"), false);
  assert.equal(await allowRequest(allow, "k", "production"), true);
  assert.equal(await allowRequest(undefined, "k", "production"), false);
  assert.equal(await allowRequest(undefined, "k", "development"), true);
  assert.equal(clientKey(new Request("https://x", { headers: { "cf-connecting-ip": "1.2.3.4" } })), "ip:1.2.3.4");
  assert.equal(clientKey(new Request("https://x"), "user-1"), "u:user-1");
  assert.equal(clientKey(new Request("https://x", { headers: { "x-forwarded-for": "9.9.9.9" } })), "ip:unknown"); // spoofable header ignored
});
