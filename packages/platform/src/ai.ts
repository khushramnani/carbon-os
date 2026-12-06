import { z } from "zod";

// Port: the rest of the app depends on this, not on Gemini.
export interface StructuredExtractor {
  extract<T extends z.ZodType>(opts: { system: string; document: string; schema: T }): Promise<z.infer<T>>;
}

type Cfg = { apiKey: string; modelId: string; fetch?: typeof fetch };

export const geminiExtractor = ({ apiKey, modelId, fetch: f = fetch }: Cfg): StructuredExtractor => ({
  async extract({ system, document, schema }) {
    const res = await f(`https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        // Document text goes in its own delimited data part; the model has no tools.
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: `<document>\n${document}\n</document>` }] }],
        generationConfig: { temperature: 0, responseMimeType: "application/json", responseJsonSchema: z.toJSONSchema(schema) },
      }),
    });
    if (!res.ok) throw new Error(`gemini ${res.status}`);
    const body = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    const text = body.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error("gemini: empty response");
    return schema.parse(JSON.parse(text)); // schema-valid JSON or throw
  },
});

// Wrap any extractor so each call reserves tokens first. Estimate is deliberately high (3 chars per token + max output)
// so the daily ceiling stops early rather than late. reserve() throws when the budget is used up, and the model is never called.
export const budgeted = (inner: StructuredExtractor, reserve: (tokens: number) => Promise<unknown>, maxOutputTokens = 8192): StructuredExtractor => ({
  async extract(opts) {
    await reserve(Math.ceil((opts.system.length + opts.document.length) / 3) + maxOutputTokens);
    return inner.extract(opts);
  },
});