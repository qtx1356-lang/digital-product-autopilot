# StudentSuccess AI — Research and Product Update
Updated: 15 December 2026

## Executive decision

Continue with a vendor-neutral learner-retention operations layer for online coaching and professional-training providers. Do not compete as a course-hosting LMS, generic CRM, AI tutor or WhatsApp broadcast tool.

The wedge is: **combine learner activity and operational signals from tools the provider already uses, identify explainable retention risks, and coordinate a measured staff response.**

This is a product hypothesis, not validated demand. Before building expensive native connectors, interview 10–15 providers and secure 3–5 design partners willing to share synthetic or properly authorised test exports.

## Competitive landscape

### Direct and adjacent competitors
- Graphy: course delivery/creator commerce, CRM, marketing automation and WhatsApp capabilities. This makes a generic coaching CRM or WhatsApp reminder product a weak differentiator. Official product/pricing: https://graphy.com/pricing/
- Learnyst: LMS, cohorts, learner management, marketing channels and AI capabilities. Avoid rebuilding its course platform and built-in engagement features. Official pricing: https://www.learnyst.com/pricing
- Kajabi: creator business platform combining courses, marketing, funnels and automation. Global competition is mature; do not position as another all-in-one course platform. Official pricing: https://kajabi.com/pricing

### Integration opportunity, not proof of demand
- Moodle provides web services and event/logging capabilities; its developer API catalogue includes Analytics and Events APIs. This makes it a sensible first integration candidate for providers using self-hosted Moodle. Official docs: https://docs.moodle.org/503/en/Web_services and https://docs.moodle.org/dev/Core_APIs
- Canvas Live Events can emit learner/course events through HTTPS webhooks or AWS SQS. Its documentation explicitly says Live Events are useful for analytics/data collection, not always the freshest immediate state. Official docs: https://sso.canvaslms.com/doc/api/file.data_service_introduction.html
- Google Classroom APIs expose courses, rosters, coursework and submissions; feature access depends on Workspace for Education eligibility and OAuth scopes. It is valuable but access/permission complexity means it should follow a design-partner request. Official docs: https://developers.google.com/workspace/classroom/guides/get-started and https://developers.google.com/workspace/classroom/guides/manage-coursework

### Strategic implication
Start with CSV and a generic signed event webhook. Add Moodle first only if interviews confirm it is common among target providers. Add Canvas or Google Classroom only when a paying design partner needs it. Never advertise a connector as supported until its auth, sync, retries, deletion and tenant isolation are tested end-to-end.

## Customer and positioning

Initial ideal customer profile:
- Independent online coaching, exam-preparation or professional-skills provider.
- Roughly 200–5,000 active learners (validation range, not a market statistic).
- Uses at least two separate tools for learning delivery, communication and payments.
- Has an operations person or owner manually chasing missed activity, incomplete onboarding or renewals.
- Can export learner/event data and can establish lawful authority/consent to process it.

Positioning:
"See which learners need attention across your existing tools, why they were flagged, and what your team did next."

Do not promise that the software itself increases pass rates, prevents all churn or guarantees revenue. Measure operational outcomes: time-to-follow-up, unresolved high-risk flags, staff completion rate, learner reactivation and renewal conversion (when customers provide reliable outcome data).

## Pricing hypothesis to validate

Do not treat these as established market prices. Test willingness to pay in interviews and paid pilots.

India test:
- Starter: ₹1,499/month — one workspace, CSV import, core risk queue, limited learner volume.
- Growth: ₹3,999/month — multiple data sources, cohorts, staff tasks and reporting.
- Scale: ₹9,999/month — higher volume, advanced rules, exports and priority support.

International test:
- Starter: US$29/month.
- Growth: US$79/month.
- Scale: US$199/month.

Charge separately for high-volume event processing or messaging where third-party costs apply. Prefer customer-owned WhatsApp Business accounts and transparent pass-through messaging charges. Validate pricing with real buyer interviews before enabling billing.

## Research-based integration roadmap

1. CSV import/export and manual event entry — now implemented as an early workflow.
2. Generic signed webhook with per-tenant integration credentials, timestamp validation, replay protection and idempotency.
3. Moodle adapter if design-partner demand confirms it.
4. Canvas Live Events adapter or polling fallback, based on customer environment.
5. Google Classroom adapter after confirming eligible Workspace accounts and required scopes.
6. WhatsApp Cloud API only after consent, template, webhook, opt-out and quality-rating tests.

## Privacy and messaging safeguards

- Import does not imply communication consent. The CSV importer explicitly creates no email or WhatsApp consent.
- Collect only data needed for the stated service; provide clear notice, purpose, retention and deletion workflows.
- Do not include children in the first commercial pilot. The India DPDP Act/Rules impose special obligations for children's data; commencement is staged. Obtain jurisdiction-specific legal review before processing such data.
- WhatsApp policies and local law must both be followed. Use approved templates where required, respect user expectations and opt-outs, and do not use purchased or scraped lists.
- Keep human approval before outbound messaging in the initial release.

Primary India sources:
- DPDP Rules 2025 Gazette notification: https://egazette.gov.in/WriteReadData/2025/267650.pdf
- PIB summary: https://www.pib.gov.in/PressReleasePage.aspx?PRID=2190655
- DPDP Act child-data section: https://indiacode.ecourtsindia.com/digital-personal-data-protection-act-2023/section/9/
- WhatsApp Business messaging best practices: https://whatsappbusiness.com/wp-content/uploads/2026/04/Best-Practices-for-Marketing-Messages-on-WhatsApp-.pdf

## Current implementation increment

- Added tenant-scoped CSV learner import endpoint (maximum 500 rows/request).
- Added CSV parsing UI and template download.
- Deduplicates by email and phone within the authenticated tenant.
- Invalid name/contact rows are skipped; dates are accepted only in YYYY-MM-DD format.
- Import leaves email/WhatsApp consent false and displays this clearly.
- No real student data should be entered until the remaining security launch gates are completed.

## Remaining launch gates

- Verify email and add bot protection before public signup.
- Test tenant isolation and role permissions, including cross-tenant ID tampering.
- Add signed webhook credentials, timestamp/signature validation, replay protection and idempotency.
- Add data export, deletion and retention controls.
- Complete runtime/browser smoke tests with synthetic data.
- Add audit trails for risk resolution/dismissal and staff assignments.
- Add per-tenant quotas, usage metering, backups and operational alerts.
- Obtain privacy/security/legal review before real learner data or child data is processed.


## Additional research and design update — 15 December 2026

### Temporal evidence, not a black-box dropout score
A 2026 Scientific Reports study using OULAD data found that trend features and changing engagement patterns added useful predictive information, while performance differed between retrospective and prospective evaluation. This supports measuring within-learner changes (for example, attendance decline versus their own recent baseline) rather than relying only on fixed global thresholds. Its model metrics are dataset-specific and must not be presented as expected StudentSuccess AI accuracy. Source: https://www.nature.com/articles/s41598-026-68508-4

A 2026 systematic review of remedial actions in learning analytics found that many systems are decision-support tools and that evidence for retention improvement is limited; human-mediated interventions were among the more consistently promising approaches. Product implication: keep the staff member in the loop, record the action and measure operational outcomes; do not promise churn reduction based on risk flags alone. Source: https://www.sciencedirect.com/science/article/pii/S1877050926035088

### Privacy-by-design for India
The DPDP Act and Rules were notified in November 2025, with staged commencement dates in the Gazette. The product should therefore design for clear purpose notices, data minimisation, consent history/withdrawal, access/export, erasure workflows and security controls from the start, while checking which provisions are in force at the time and obtaining legal review. The first commercial pilot should exclude children’s data. Official sources:
- Gazette of India, DPDP Rules 2025: https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf
- PIB student-data safeguards: https://www.pib.gov.in/PressReleasePage.aspx?PRID=2202901&lang=2&reg=48
- PIB DPDP Rules summary: https://www.pib.gov.in/PressReleasePage.aspx?PRID=2190014&lang=2&reg=3

### Engineering consequence
Cloudflare D1 `batch()` executes statements in order within one SQLite transaction and rolls back the batch if a statement fails. The webhook receiver now uses a single batch for receipt claim, event insert, audit and the event's activity/risk side effects. This avoids a durable receipt being left behind when a later side effect fails. The branch includes SQLite transaction tests for replay, duplicate risk suppression, rollback and tenant-local lookup. Cloudflare documentation: https://developers.cloudflare.com/d1/worker-api/d1-database/

### Product scope decisions
- Keep risk logic deterministic and explainable for the first release; add ML only after enough representative, consented outcome data exists.
- Every risk item should eventually show the event(s), source, timestamp, baseline/trend, rule version and suggested human action.
- Do not automate outbound messages by default. Consent and channel opt-out state must be checked at send time.
- Prefer operational metrics (time-to-assignment, time-to-follow-up, completion, reactivation) over unvalidated claims about causal retention improvement.
