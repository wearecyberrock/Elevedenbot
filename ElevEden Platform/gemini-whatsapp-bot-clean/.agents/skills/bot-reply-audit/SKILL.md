---
name: bot-reply-audit
description: >-
  Use after any change to prompts, playbooks, memory or reply code, or before showing the bot to a client. Replays the simulated customers and checks that replies stay correct, on-brand and safe.
owner: claude
---

# Bot reply audit

## Steps
1. Run the customer simulation tests: `node tests/stress_ultimate.js` and `node tests/test_customer_service_and_learning.js`.
2. Compare the score with the last recorded run. A drop of more than 3 points, or any new failure category, blocks the change.
3. Read at least 5 failed or low-scored replies in full. Classify each: wrong fact, wrong tone, missed close, memory failure, unsafe.
4. For the Burmonte instance, confirm the client-approved files in `knowledge/baselines/` are unchanged.
5. Report: score before and after, failure categories, and the specific replies that failed (no real customer data).

## Never
- Judge on one customer type; use the whole set (buyer, skeptic, price shopper, angry, time waster).
- Overwrite the baseline to make a score pass.
