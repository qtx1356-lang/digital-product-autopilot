# StudentSuccess AI — Product Requirements (v0.1)

Status: Research-backed product hypothesis; MVP scope prepared for design-partner validation.  
Product type: Multi-tenant B2B SaaS.  
First geography: India. Architecture: global-ready.  
Primary customer: small/midsize online coaching and professional-training providers.

## 1. Product promise

Give an education business one vendor-neutral view of learner risk across its existing learning, communication and payment tools, then coordinate the next staff action.

The MVP is a retention control tower, not a full LMS or generic CRM. It does not host courses, replace live-class software, invent academic answers or guarantee learning outcomes. It must prove value beyond features already included in platforms such as Graphy and Learnyst.

## 2. MVP workflows

### A. Cross-platform learner data intake
- Start with a documented CSV import and a signed generic event webhook.
- Normalise learner, cohort, enrolment, attendance/activity, payment-status and renewal events.
- Keep source-system IDs and event timestamps for traceability.
- Detect duplicate/out-of-order events and make imports idempotent.
- Add a native LMS connector only after design partners identify the same system as a must-have.

### B. Risk and follow-up queue
- Configure explainable signals such as no learning activity for N days, missed cohort milestones, incomplete onboarding or upcoming renewal.
- Show the source event, timestamp and rule that created each flag.
- Assign a follow-up task to a staff member and record the outcome.
- Allow staff to snooze, dismiss or resolve a flag with an audit reason.

### C. Consent-aware follow-up
- Store channel consent and purpose separately from learner activity.
- Suggest an appropriate next action; staff approves outbound messages in the MVP.
- Start with in-app tasks and email provider abstraction; add WhatsApp only after official onboarding and policy tests.
- Do not infer a learner's academic ability from sparse data.

### D. Cross-system cohort view
- Compare learner activity and lifecycle status across imported data sources.
- Show cohort-level trends and follow-up completion without claiming causality.
- Show payment/renewal signals only when supplied by a trusted integration or verified import.
- Never mark a payment as paid from a browser redirect alone.

### E. Owner dashboard
- New leads, conversion stages, active learners, onboarding incomplete, inactivity flags, fee follow-up and upcoming renewals.
- Automation run history, delivery status, failures and opt-outs.
- A single Needs attention queue for exceptions.

## 3. MVP exclusions

- Full LMS, course/video hosting, live classroom or content authoring.
- Rebuilding built-in CRM, WhatsApp marketing or AI tutor features already included in incumbent LMS products.
- AI tutor answering open-ended academic questions.
- Automated grading, exam prediction or outcome guarantees.
- Parent messaging or child-focused features in initial release.
- WhatsApp blast tools or purchased contact lists.
- Automatic outbound sales or marketing without approval and documented consent.
- Payment custody, stored balances or proprietary payment gateway.
- Complex school ERP, timetable, attendance hardware or campus management.
- Unverified integrations and unsupported scraping.

## 4. User roles

- Workspace owner: billing, integrations, policies, all records.
- Admin/operations: manage leads, cohorts, workflows and learners.
- Coach/support: assigned cohorts and follow-up tasks only.
- Read-only analyst: reports without message-send permissions.

Use least-privilege access and auditable role changes.

## 5. Core data model (initial)

Every business-owned row includes a tenant_id and tenant-scoped indexes/constraints:
- tenants, tenant_settings, users, memberships, roles
- contacts, consent_records, leads, lead_events
- courses, cohorts, learners, enrolments
- activity_events, risk_flags, followup_tasks
- workflow_definitions, workflow_runs, workflow_steps
- message_templates, message_events, channel_connections
- payment_events, renewal_events
- audit_events, webhook_events, integration_syncs

Never trust a client-supplied tenant ID by itself. Derive tenant access from a verified session/membership and enforce tenant scoping server-side on every query.

## 6. Integrations roadmap

MVP: authenticated learner-event import API (up to 100 events/request), idempotent event deduplication, explainable risk flags, CSV import/export (UI still to build), website lead form, email provider abstraction, web/in-app notifications.

Next: WhatsApp Cloud API via official onboarding/Embedded Signup, webhooks, template status, opt-in capture, opt-out handling and 24-hour service-window checks. Customer connects their own business account/number; messaging charges are disclosed.

Later: LMS/class tools (e.g. Thinkific, LearnWorlds, Graphy/other regional platforms) based on design-partner demand; payment providers selected per geography and customer need.

## 7. Technical architecture

- Separate Cloudflare Worker and hostname for StudentSuccess AI.
- Separate D1 database; no shared tables or production database with BusinessFix AI.
- Cloudflare Pages or Worker static assets for public landing page and authenticated app.
- Durable background processing via Cloudflare Workflows/Queues only after event model and retry/idempotency behavior are tested.
- Email/channel adapters behind a common interface.
- AI generation grounded in tenant-approved content, with citations/source snippets in staff UI and conservative fallback to human review.
- Secrets stored only as Cloudflare secrets; no credentials in Git.
- Observability: structured logs, traces, error tracking, per-tenant usage counters and dead-letter/retry visibility.
- Global-ready: tenant locale, timezone, currency, country, language, date formats and configurable data retention; validate data residency needs before choosing final deployment topology.

## 8. Security and privacy acceptance criteria

- Authentication with secure sessions and password reset/SSO roadmap.
- Tenant isolation tests for every API resource and background job.
- Encryption in transit; managed platform encryption at rest; secrets never logged.
- Consent ledger records purpose, channel, timestamp, source, policy version and revocation.
- One-click unsubscribe/STOP handling where channel supports it; suppression checked before every send.
- Message templates and customer-service-window rules enforced before WhatsApp dispatch.
- Human escalation path is always available for automated conversations.
- Export, correction and deletion workflows designed before public launch.
- Data retention configurable; no default use of identifiable learner data to train shared AI models.
- No student-minor onboarding until parental-consent and jurisdictional requirements are implemented and legally reviewed.

## 9. MVP success metrics

- Time to first imported cohort and first successful workflow.
- Percentage of leads/learners with valid consent and channel preference.
- Follow-up task completion rate.
- Reduction in manual admin hours (customer-reported baseline vs pilot).
- Percentage of flagged inactive learners receiving appropriate follow-up.
- Message delivery/failure/opt-out rates by channel.
- 4-week active workspace rate and paid pilot conversion.
- Support tickets and workflow failure rate.

## 10. Delivery phases

1. Foundation (current): research, product definition, isolated repo path and deployment plan.
2. Design partner validation: interview 15–20 operators; recruit 3–5 pilot providers; map existing tools and data.
3. MVP build: auth, tenant model, contacts/leads, learner/cohort imports, event timeline, attention queue, workflow rules, email/in-app notifications, audit log.
4. Private pilot: real data only with agreements, consent and tenant-isolation tests; observe workflow outcomes.
5. WhatsApp integration: only after official Meta app/business onboarding, webhook verification and policy tests.
6. Paid launch: billing, usage limits, support and documented data-processing terms.
7. International expansion: localization, regional integrations and compliance review.

## 11. Launch gate

Do not call this production-ready until:
- at least 3 design partners validate the same painful workflow;
- at least 2 commit to a paid pilot or equivalent commercial test;
- tenant isolation, consent and deletion tests pass;
- email delivery, retry/idempotency and opt-out tests pass;
- WhatsApp is explicitly marked unavailable until credentials, business verification, templates and webhook tests succeed.
