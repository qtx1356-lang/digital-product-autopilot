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

1. **Foundation (this branch):** role allowlists, task validation, D1 task/event/approval schema, idempotent enqueue, conditional task claim, state-transition rules and CI tests.
2. **Supervisor runtime:** add a named SQLite-backed Durable Object and Agents SDK Lifecycle with authenticated routing; keep existing Worker routes intact.
3. **Specialist executors:** connect the existing discovery, website audit, PageSpeed, contact verification, proposal, delivery and client/revenue functions through bounded task handlers.
4. **Workflow durability:** add Workflows for discovery-to-audit-to-verification-to-scoring pipelines, retries, pause/resume and owner approval.
5. **Dashboard:** agent health, queued/running/failed tasks, activity timeline, pending approvals and per-lead/project task history.
6. **Controlled rollout:** shadow mode first, then owner-approved actions only; measure task success, false positives, duplicate prevention, latency and cost before enabling scheduled autonomy.

## Not yet implemented

No AI model invocation, Durable Object Agent class, workflow binding, agent API routes, dashboard UI, production migration or deployment is included in this first foundation commit. The existing production Worker is unchanged until the staged runtime and tests are complete.
