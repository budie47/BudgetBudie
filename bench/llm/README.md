# Local AI test (Phase 2)

Checks whether a small local model, run with [llama.cpp](https://github.com/ggml-org/llama.cpp) on the CPU, is good enough for the planned Ask page. The model would only do two jobs:

1. **Read the question**: turn "boleh ke aku beli PS5 hujung tahun?" into `{"intent":"afford","amount":null,"by":"2026-12-31"}`. Tested with 32 questions in English, Malay and Manglish (`questions.json`).
2. **Word the answer**: rewrite the engine's plain answer in friendly English or Malay without changing or adding numbers (`scenarios.json`). Every number in the reply is checked against the facts, and the language is checked too.

All the maths stays in `src/lib/advisor-math.ts`. Nothing here reads BudgetBudie's data.

## Run it on the server

```bash
cd /opt/budgetbudie && git pull && sh bench/llm/pve-bench.sh
```

It downloads four models (about 9 GB), tests each one with at most 3 GB of memory, and writes `bench/llm/results/<model>.json` and `.log`. Remove the models afterwards with `sh bench/llm/pve-bench.sh clean`.

To test against any llama.cpp server: `node bench/llm/run.mjs --url http://host:8080 --label name`.

## Pass mark

- At least 90% of questions read correctly
- No invented numbers and no wrong language once checked (a failed answer falls back to the plain wording, so this decides how often people see the friendlier text)
- Under about 20 seconds for an answer on the server
