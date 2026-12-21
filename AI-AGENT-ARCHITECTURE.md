# AI Agent Architecture — Digital Growth Autopilot

## Scope

This branch adds the first durable coordination layer for the Digital Growth Autopilot agent team. It is additive: existing business discovery, website audits, PageSpeed, proposal drafting, client/project/payment records and legacy workflows are not rewritten.

## Agent roles and allowed tasks

| Role | Allowed tasks |
|---|---|
| Supervisor | coordinate, health_check |
| Discovery | discover_businesses |
| Auditor | audit_website, run_pagespeed |
| Verifier | verify_business, verify_contact |
| Scorer | score_opportunity |
| Proposal | draft_proposal |
| Outreach | prepare_outreach |
| Delivery | plan_project, prepare_deliverable, quality_check |
| Client & revenue | classify_reply, draft_followup, reconcile_revenue |

The role-to-task allowlist is enforced by `worker/agent-orchestration.js`; a role cannot enqueue a task outside its own capabilities.

## Durable task ledger

Migration `0015_ai_agent_orchestration.sql` creates:
- `agent_tasks`: task payload, state, retry count, lease, entity link and idempotency key.
- `agent_events`: append-only activity history for the dashboard and debugging.
- `agent_approvals`: durable owner-approval records for consequential actions.

Queue claiming uses a single conditional SQL UPDATE with RETURNING, so concurrent scheduled invocations cannot claim the same queued task. Expired running leases can be reclaimed, and attempts are bounded by `max_attempts`.

## Approval boundary

These action classes require an explicit owner approval: sending email, sending WhatsApp, sending client replies, creating payment links, committing scope or price, confirming delivery, publishing/modifying a live site, and deleting client data.

The first-stage queue intentionally contains preparation tasks only. It does not send messages, create payment links, alter client websites, accept work or mark delivery complete. The approval table is a persistence foundation; approval API/UI and action execution are not yet wired.

WhatsApp additionally requires recorded opt-in/consent. An owner approval must never substitute for recipient consent.

## Cloudflare architecture research

The planned runtime is Cloudflare Agents SDK on a named SQLite-backed Durable Object for the supervisor's durable identity/state, plus Cloudflare Workflows for long-running multi-step pipelines and approval waits. The existing Worker routes and D1 business records remain in place. The first-stage ledger in D1 is deliberately framework-independent so it can be tested before introducing a Durable Object class or package dependency.

Cloudflare's current guidance for existing Workers requires a SQLite-backed Durable Object for the Agents SDK Lifecycle, `nodejs_compat`, a named object, and a new migration tag. Agent routes must be authenticated before requests reach the Durable Object. Workflow steps should contain durable external side effects; non-durable progress broadcasts may repeat on retries.

## Implementation stages

1. **Foundation (implemented on this branch):** role allowlists, task validation, D1 task/event/approval schema, idempotent enqueue, conditional task claim, bounded retries and expired-lease recovery.
2. **First execution runtime (implemented on this branch):** D1-backed task executor connected to existing business discovery, homepage audit, PageSpeed, contact validation, opportunity scoring and outreach-draft functions. No external message is sent by these handlers.
3. **Supervisor scheduling (implemented on this branch):** five-minute cron runner; supervisor coordination is deduplicated to a 30-minute window. Existing discovery, Gmail-reply and project schedules remain separate.
4. **Dashboard monitoring (implemented on this branch):** authenticated overview endpoint and a single agent-monitoring panel showing queue counts, recent task state, attempts, errors and pending approval count.
5. **Agents SDK runtime (next):** add a named SQLite-backed Durable Object and Agents SDK Lifecycle with authenticated routing. Keep the existing Worker routes and D1 business records intact.
6. **Workflow durability (next):** use Cloudflare Workflows for longer multi-step pipelines, durable retries, pause/resume and owner approval waits.
7. **Controlled rollout:** validate migrations and production bindings, run in shadow mode, then enable owner-approved actions only; measure task success, false positives, duplicate prevention, latency and cost before increasing autonomy.

## Current execution scope

Enabled task handlers:
- Supervisor coordination and health checks.
- Business discovery.
- Homepage business-fit audit and verification.
- PageSpeed mobile audit (only after homepage verification).
- Public contact-data validation (not consent validation).
- Opportunity scoring: Workers AI Llama 3.3 70B JSON Mode returns a schema-validated fit score, offer category, evidence and rationale. If inference is unavailable or invalid, the runner records a deterministic fallback; the AI cannot authorize outreach.
- Email outreach draft preparation.

Other registered role/task pairs remain policy definitions only and fail closed if submitted to this executor. In particular, project delivery, client-reply classification, revenue reconciliation and any send/payment/publish action are not yet executed by the agent runtime.

The opportunity scorer uses the existing Workers AI binding with the documented Llama 3.3 70B model and JSON Mode. The model receives only bounded business audit fields and findings; its structured output is validated against an allowlist, and deterministic scoring remains the fallback. AI output cannot create facts, infer consent or authorize a side effect. See the Cloudflare model and JSON Mode documentation: https://developers.cloudflare.com/ai/models/@cf/meta/llama-3.3-70b-instruct-fp8-fast/ and https://developers.cloudflare.com/workers-ai/features/json-mode/.

The five-minute runner can process up to two tasks per scheduled invocation (three on an explicit owner-triggered run). Each task has a bounded lease and retry count. Repeated work is prevented by durable deduplication keys. The supervisor only queues drafts for owner review; it never sends an email or WhatsApp message.

## Deployment boundary

This branch targets the existing businessfix-ai-api configuration in wrangler.businessfix.toml, which is the deployed Worker with the existing D1 binding and project-execution Workflow binding. The root wrangler.toml describes a separate legacy Worker configuration and must not be used as the production deployment target for this change.

The D1 migration is included in the branch but has not been applied to production. The Worker and Pages production deployments have not been changed by this branch. Merge, apply the migration to the intended D1 database, deploy with the BusinessFix config, and verify authenticated monitor/cron behavior before enabling the new schedule.

## Not yet implemented

No Agents SDK Durable Object class, Workflow-based pipeline, approval decision API/UI, or production migration/deployment is included yet. The first executor release is a deterministic, D1-backed orchestration layer that calls existing tested business functions; it is not yet a free-form autonomous AI reasoning loop. The approval table is a persistence foundation only, and the actual side-effect handlers remain blocked until an authenticated approval mechanism and consent checks are implemented.


## Persistent supervisor runtime (PR #76 follow-on)

- Adds the pinned `agents` package and `nodejs_compat` for the existing Worker configuration.
- Adds a named SQLite-backed `SupervisorAgent` Durable Object using `Lifecycle.install(this)`.
- The authenticated agent overview reads the supervisor's durable last-cycle state; manual cycles record a bounded summary.
- D1 remains the business task ledger; the Durable Object stores only supervisor heartbeat/last-cycle metadata.
- New DO migration tag `v1` is separate from D1 migration `0015` and has not been applied to production.
- This does not enable arbitrary model actions, external sending, or autonomous approvals. Long-running client workflows remain on the existing Cloudflare Workflows integration.


## Owner approval workflow (PR #76 follow-on)

- Adds migration 0016 to store a SHA-256 digest of each approval payload, an expiry timestamp and workflow notification state.
- `requestAgentApproval()` accepts only the explicit consequential-action allowlist, requires a currently running agent task, bounds payload size and creates a seven-day approval request.
- A Cloudflare Workflow waits durably for the owner decision event; the dashboard can inspect the exact immutable payload and approve or reject it.
- The authenticated decision endpoint uses a single-owner workspace session, checks the payload digest and expiry, and performs a conditional pending-only update to prevent duplicate or stale decisions.
- Approval records authorization for the exact payload only. It does not send email/WhatsApp, create a payment link, publish a site, change client scope or confirm delivery. Separate guarded executors and action-specific consent checks must be implemented before any of those effects can run.
- If Workflow notification fails after the decision is committed, the decision remains visible in D1 with `workflow_status=notify_failed`; it is not treated as a failed or reversed owner decision.
- Business email outreach now has a guarded approval path: the owner must attest to a lawful basis/required consent, the system snapshots the verified public recipient, sender, subject and exact body, and the owner approves that immutable payload in the dashboard, which immediately invokes the guarded one-time sender.
- Identical pending email approvals are deduplicated; migration 0017 adds one-time execution state and an index for pending payload uniqueness.
- The dashboard invokes the sender immediately after approval; an approved-action card remains available if execution was not started. The sender re-reads the lead and draft, checks the SHA-256 digest, Gmail account, approval expiry, daily/hourly limits and existing send lock before calling Gmail.
- A successful Gmail acceptance marks the approval executed. Definite rejection is recorded as failed; ambiguous outcomes are marked uncertain and locked against retries until Gmail Sent is reconciled. A changed draft or recipient requires a new approval.
- WhatsApp now uses the same owner-approval and one-time execution lifecycle, triggered immediately after approval, but requires a separately recorded recipient opt-in source and timestamp. The approval binds the recipient number, consent evidence, approved Meta template name/language, sender phone-number ID, API version and exact template parameters; all are rechecked before sending. Uncertain Meta outcomes remain locked until the owner checks Meta message history and explicitly reconciles the attempt.
- Other consequential actions remain blocked until their own executors are implemented.

### Deployment boundary

The agent ledger migration 0015, approval integrity migration 0016, approved-action execution migration 0017, SQLite Durable Object migration and the `AGENT_APPROVAL_WORKFLOW` binding are branch changes only. They have not been applied to the production database or Worker.

## Project delivery agent execution (PR #76 follow-on, 2026-12-21)

- Enables the delivery role's `plan_project`, `prepare_deliverable`, and `quality_check` tasks in the D1 task runner.
- `plan_project` and `prepare_deliverable` delegate to the existing `ProjectExecutionWorkflow`; they only start or resume work for projects in Client approved, In progress, or Review status.
- Workflow IDs are persisted in `project_workspaces`; existing running workflows are reused and errored instances are restarted. The workflow's existing atomic project-task claims and artifact deduplication remain the production guardrails.
- `quality_check` performs deterministic structural checks on a specific artifact: substantive length, readable structure, unresolved placeholders, and explicit acceptance-criteria coverage. It stores a versioned QA report and activity-log event.
- This is not a factual correctness guarantee. Owner review remains mandatory. No agent publishes to a live site, sends client replies, creates payment links, commits scope/price, or confirms final delivery.
- Validation workflow now syntax-checks the new module and runs its deterministic unit tests. A successful CI run is still required before merge.


## Dashboard login regression guard (2026-12-21)

- The cloud-login failure was traced to the dashboard `render()` routine writing to the removed `count-opportunities` element.
- The write is now conditional because the legacy counter is not part of the current Digital Growth Autopilot HTML.
- A Node test parses the shipped dashboard HTML IDs and checks every static element reference inside `render()`, so a future HTML/JavaScript mismatch fails validation before deployment.
- This test validates the static render contract; it does not replace browser-level authentication, Cloudflare API, or mobile-device testing.
- The fix and regression test are branch-only. Production has not been changed.

## Evidence-based SEO and AI-search service positioning (2026-12-21)

- The service is positioned as **SEO + AI-search readiness + conversion improvements**, not as AEO replacing SEO or as a guaranteed route into AI answers.
- Google's current Search Central guidance says AI Overviews and AI Mode are rooted in core Search ranking and quality systems; foundational SEO remains relevant. It prioritizes unique, expert-led, accurate, useful content, crawlability, clear technical structure, page experience, and accurate business details.
- FAQ sections, entity schema and other structured data may be useful where appropriate for users and eligible rich results, but Google says no special AEO schema, `llms.txt`, content chunking, or AI-only rewrite is required for Google AI Search visibility. The existing audit therefore treats absent entity schema and FAQ content as informational, zero-point observations rather than mandatory failures.
- Audit scores are heuristic triage signals based on a limited public homepage fetch. They are not Google rankings, indexability verification, AI citation/mention measurements, or a guarantee of visibility. The report must keep observed facts separate from recommendations and invite manual review of evidence.
- Measurement should use the site's verified Search Console property and available generative-AI reporting/Insights, plus conversions and analytics. Search Console data is not assumed to be available until the owner connects or verifies the property.
- AI-assisted content must be reviewed for originality, factual accuracy and customer usefulness; bulk near-duplicate pages and fabricated expertise/reviews are not acceptable delivery tactics.
- Research source: Google Search Central, “Optimizing your website for generative AI features on Google Search,” last updated 2026-12-02: https://developers.google.com/search/docs/fundamentals/ai-optimization-guide
