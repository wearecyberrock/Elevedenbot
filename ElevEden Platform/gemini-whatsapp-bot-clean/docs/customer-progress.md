# Customer progress and staff continuity

The bot derives `profile.journey` from the saved chat before a reply. Primary chats persist it in `contacts.json`; each business instance persists it in its isolated profile store. The state contains recognized actions, their original text/sender/time, the current stage and the next unfinished action. It survives a restart and does not infer completion from the number of bot replies.

The continuation stages are name, account, verification for a newly created account, experience, motivation, learning, schedule, capital, offer, decision, payment timeline, payment route, payment, staff payment review, onboarding and support. Existing-account customers skip duplicate signup. Discussed packages do not imply selection. Reported payments do not imply cleared funds. Conditional staff access promises retain their payment dependency.

Current customer questions come first. The playbook supplies wording for unfinished stages; completed steps and staff commitments take precedence over new-lead examples. Normal replies use a compact recent-history window plus the saved progress; recall questions get a larger retrieval budget. Full stored history is retained.

Phone staff messages enter history with sender/time/ID and pause automatic replies until the staff handoff is resolved. A staff intervention while generation is running suppresses the stale reply. Payment review and pending access requests enter the staff attention queue. The bot does not promise a notification, a cleared payment or an access delivery time just because it generated text about one.

Before sending, a continuation check rejects repeated signup/qualification, unrequested package recaps, reopened payment during an access commitment, and claims of unexecuted staff actions. The primary bot allows one repair attempt, then uses a reply grounded in the saved stage. Staff-memory fallback quotes the recorded commitment and its date instead of substituting a sales question.

Recognized statements are not an exhaustive natural-language parser. Original messages remain available to the model for clarification. Missing records/timestamps remain unknown. Historical prices and example offers never establish current pricing.

## Verification

- `node tests/test_customer_journey.js`: day/week fixtures, staff-first contact, intervening staff, next actions, corrections, conditional promises, restart/tenant isolation, actual phone event handlers and in-flight primary/instance suppression.
- `node tests/test_customer_journey_live.js --live`: paid opt-in Gemini test through the real platform with the actual system prompt and playbook; nine synthetic scenarios, no WhatsApp delivery. Results are saved under ignored `work/customer-journey-live-report.json`.
- `node tests/run_all_tests.js`: full offline regression suite, including startup and provider failover.

Existing customers are hydrated from available phone history on the next conversation. Up to 1,000 prior messages are requested; trusted contact aliases support both phone and WhatsApp LID identifiers without admitting another customer's messages. A deployment must load the updated code and restart; a Git push alone does not update an already-running process.
