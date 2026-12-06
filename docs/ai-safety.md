# AI safety and honesty

What the AI does here, and the rules the code enforces.

1. **AI proposes, people decide.** Extracted requirements, evidence links and date facts start `pending` and count toward nothing until a human accepts them. Coverage counts only accepted links on the current evidence version.
2. **Quotes are verified.** Every quote the model returns must be found in the source text (case-sensitive, at least 15 characters) and is stored with its offsets. A claim whose quote is not found is dropped, not shown.
3. **Labelled and traceable.** AI output carries an origin of `ai`. Every finding and link can be traced to its quote or dataset rows.
4. **Hedged language.** The UI and reports say "possible", "needs review". The words verified, compliant, valid, certified, approved and guaranteed are banned from product text (`docs/banned-words.txt`, enforced by tests).
5. **Scans are never silently empty.** A PDF with almost no text is flagged as needing OCR instead of being treated as a blank document.
6. **Budget.** Every model call reserves tokens first against a per-organization daily ceiling (`packages/db/src/budget.ts`, one atomic statement). An exhausted budget stops the call before the model is invoked. The estimate is deliberately high.
7. **Untrusted input.** Document text is passed as data, never as instructions; output is parsed against a schema.
8. **Data handling.** Documents are sent to the configured model provider. Check that provider's data-use terms for your tier before uploading client material. The demo is synthetic.

Not yet measured: extraction accuracy against a real methodology. That needs the eval run described in `eval/README.md`.
