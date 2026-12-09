# Results: 9 December 2026, on pve001

i5-6500TE (4 cores), BudgetBudie LXC with 4 GB RAM, each model capped at 3 GB, llama.cpp b13043, Q4_K_M files.

| Model | Questions read right | Answers right (numbers + language) | Answers right (meaning, read by hand) | Seconds per question | Seconds per answer | Words/s |
|---|---|---|---|---|---|---|
| Qwen3.5 4B | 30/32 (EN 10/11, MS 11/11, Manglish 9/10) | 12/12 | 12/12 | 41 | 132 | 0.7 |
| Qwen3 4B Instruct 2507 | 28/32 | 12/12 | 10/12 | 21 | 81 | 1.2 |
| Gemma 3 4B | 26/32 | 12/12 | 7/12 | 22 | 66 | 2.7 |
| Qwen3.5 2B | 22/32 (Manglish 5/10) | 10/12 | 7/12 | 5 | 11 | 11.0 |

**Speed:** the 4B times are not the CPU's real speed. A 2.5–2.7 GB model doesn't stay in memory inside a 4 GB container next to the app, so it was re-read from disk all the time (about 6 TB of reads for Qwen3.5 4B). The 2B model fits and ran at 11 words/s. A 4B model kept fully in memory should run at roughly half that: about 10 s to read a question and 20–25 s for an answer. That still needs checking once there is room.

**Accuracy notes:**
- Common slips: "how much to save for X by June" read as a goals question; "which debt first" read as a debts question; "in March" put in March 2026; a missing price made up (PS5 at RM 2,299 or RM 5,999); "hello" turned into an afford question (Gemma invented an RM 9,800 iPhone). Rule checks fix all of these: an amount must appear in the question, a date can't be in the past, and save-for questions count as afford.
- The number check missed real meaning mistakes: Gemma put the credit card before the emergency fund, and Qwen3 4B and the 2B wrote "save RM 2,100" when RM 2,100 was already saved. Gemma also added "Okay, here's a friendly reply…" preambles.
- Qwen3.5 4B was the only model with every answer right in both languages (small slip: English month names inside Malay sentences).

**Verdict:** Qwen3.5 4B is accurate enough, but only if it has about 3 GB of memory to itself. The 2B model is fast but too error-prone, especially in Manglish.
