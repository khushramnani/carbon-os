import test from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { budgeted, geminiExtractor } from "./ai.ts";

const schema = z.object({ requirements: z.array(z.object({ page: z.number(), quote: z.string() })) });
const reply = (text: string, ok = true) => (async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status: ok ? 200 : 500 })) as typeof fetch;
const mk = (f: typeof fetch) => geminiExtractor({ apiKey: "k", modelId: "m", fetch: f });
const args = { system: "s", document: "d", schema };

test("valid JSON passes", async () =>
  assert.deepEqual(await mk(reply('{"requirements":[{"page":1,"quote":"q"}]}')).extract(args), { requirements: [{ page: 1, quote: "q" }] }));
test("schema-invalid JSON throws", async () => assert.rejects(mk(reply('{"requirements":[{"page":"x"}]}')).extract(args)));
test("non-JSON throws", async () => assert.rejects(mk(reply("nope")).extract(args)));
test("HTTP error throws", async () => assert.rejects(mk(reply("{}", false)).extract(args)));
test("sends key in header, temperature 0, doc delimited", async () => {
  let seen: any;
  await mk((async (_u: any, init: any) => { seen = init; return reply('{"requirements":[]}')(_u, init); }) as typeof fetch).extract(args);
  assert.equal(seen.headers["x-goog-api-key"], "k");
  const b = JSON.parse(seen.body);
  assert.equal(b.generationConfig.temperature, 0);
  assert.match(b.contents[0].parts[0].text, /^<document>/);
});

test("budgeted: reserves a conservative estimate before the call, and never calls the model when refused", async () => {
  let reserved = 0, calls = 0;
  const inner = { extract: async () => { calls++; return { ok: true } as never; } };
  const ok = budgeted(inner, async (t) => { reserved = t; }, 100);
  await ok.extract({ system: "a".repeat(30), document: "b".repeat(60), schema: z.object({}) });
  assert.deepEqual([reserved, calls], [30 + 100, 1]); // (30+60)/3 + 100
  const refused = budgeted(inner, async () => { throw new Error("budget"); });
  await assert.rejects(refused.extract({ system: "s", document: "d", schema: z.object({}) }), /budget/);
  assert.equal(calls, 1);
});