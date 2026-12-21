# AI Agent Factory

Standalone AI Agent Factory workspace hosted under `/agent-factory/`. It is intentionally isolated from the existing ProductPilot and FreelancePilot interfaces and data.

## Current release: foundation UI

- Opportunity intake and evidence capture.
- Agent specification builder (problem, audience, workflow, safety boundaries, pricing model).
- Product catalog view and listing preparation.
- Channel-specific promotion draft creation.
- One-time and monthly pricing fields.
- Explicit status messaging so a draft is never represented as a working agent, live listing, sent promotion, or sale.
- Browser-local storage for this initial UI only.

Open the workspace at `/agent-factory/` on the existing static-assets host.

## Important current limitations

This is not yet an autonomous production system. The current browser release does **not** perform live web research, call an LLM, generate executable agent code, run sandbox tests, publish a product, collect payments, or post to Quora/Reddit/LinkedIn. It saves local drafts only. Do not accept payment for a listing until a real deliverable and customer delivery path have passed validation.

The database migration `worker/migrations/0015_ai_agent_factory.sql` creates isolated `af_*` tables but has not been applied. Existing production tables are untouched.

## Target architecture

1. **Research orchestrator** — scheduled workflow discovers public demand signals from approved sources, deduplicates evidence, stores source URLs and timestamps, and scores demand/competition/willingness-to-pay. Research output remains a candidate, not proof of market demand.
2. **Product strategist** — turns validated opportunities into a versioned agent specification with explicit inputs, outputs, tool permissions, expected cost, evaluation set and safety policy.
3. **Builder** — uses an approved model provider to generate source code, tests, docs and a deployment manifest. Generated code is untrusted.
4. **Isolated executor** — runs generated code in a constrained sandbox with CPU/time/memory limits, no default secrets, restricted outbound network and test fixtures. Never run generated code inside the main API Worker.
5. **Quality gate** — functional, regression, prompt-injection, data-leakage, permission, dependency and cost tests. A failed gate blocks publishing.
6. **Publisher** — creates a draft listing and artifact bundle in R2. Production publishing requires explicit owner approval until the release process is proven safe.
7. **Growth agents** — prepare platform-specific educational content and answer outlines. Posting is disabled until an official/authorized integration is configured and a human approves the destination and content. No scraping behind logins, fake accounts, repetitive link drops or unsolicited bulk messaging.
8. **Commerce** — one-time and recurring checkout, signed payment webhooks, idempotency, entitlement/license records, refunds and automated delivery. Do not trust browser payment callbacks.
9. **Observability** — every run records model/provider, prompt/version, token and cost usage, retries, artifacts, test results, approval actor and outcome.

## Cloudflare mapping

- Existing Worker `freelancepilot-api`: add a separately namespaced `/api/agent-factory/*` router only after inspecting the current router and authentication middleware.
- Existing D1 binding `DB`: isolated `af_*` schema from migration 0015.
- R2: generated code bundles, docs, test reports and customer artifacts (not yet configured).
- Workflows + Queues: durable multi-step jobs and bounded retries (not yet configured).
- Cron Triggers: scheduled research and reporting (not enabled for this module).
- Workers AI or a separately configured model provider: generation and evaluation (no provider credentials assumed).
- AI Gateway: model usage observability and budget controls.
- Sandbox/Dynamic Workers: untrusted generated-code execution, selected only after verifying account availability and isolation controls.

## Approval and safety defaults

- Routine research and internal test jobs may be automated after a budget and source policy are configured.
- Generated code cannot access production secrets or customer data during tests.
- Publishing a paid product requires passing test suites and owner approval.
- Social/community publishing requires channel-specific permission and owner approval.
- Payments, refunds, account changes, destructive actions and spending above configured limits require owner approval.
- Every automated run has a unique idempotency key, bounded retries, maximum runtime and maximum cost.
- Store only necessary customer data and provide deletion/export controls.

## Next implementation sequence

1. Inspect and extend the existing Worker router with isolated authenticated API endpoints.
2. Apply migration 0015 to the intended D1 database after confirming target account/environment.
3. Replace browser storage with D1 API calls and add authentication/CSRF protections.
4. Add a durable Workflow/Queue for research → specification → build → test → approval.
5. Add constrained execution and evaluation harness; never auto-deploy generated code.
6. Add artifact storage and versioned draft listings.
7. Integrate payment checkout/webhooks and entitlement delivery.
8. Add authorized marketing integrations and approval queue.
9. Add schedule triggers, budgets, alerting and end-to-end tests.

## Release status

Foundation UI and isolated schema are committed. Backend routes, migration application, external credentials, schedules and production deployment remain pending verification.
