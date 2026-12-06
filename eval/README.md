# Extraction evaluation set

Hand-label the requirements of one methodology once, then score every prompt version against it.

`labelled.json` (not committed until a methodology with clear reuse terms is chosen; the repo ships no methodology text):

```json
[{ "sourcePage": 12, "sourceText": "exact verbatim passage" }]
```

Scorer: `score(predicted, labelled)` in `packages/core/src/methodology/score.ts` returns precision, recall and F1. A prediction matches a label on the same page when one normalized passage contains the other; each label matches once.

Next: a script that runs the extractor over `local/` PDF pages and prints the score per `PROMPT_VERSION`, then a CI threshold.
