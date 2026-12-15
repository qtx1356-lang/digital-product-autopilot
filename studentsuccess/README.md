# StudentSuccess AI

A separate, global-first SaaS product workspace. This directory is isolated from the existing BusinessFix AI application.

## Product thesis
StudentSuccess AI is a student lifecycle and retention operations layer for small and midsize online coaching/training businesses. It complements an existing LMS/course platform.

## Initial customer wedge
Independent online coaching providers with roughly 50–1,000 active learners, an existing course/class delivery system, and recurring operational pain around enquiries, onboarding, attendance/engagement, fee follow-up and renewals. This is an ICP hypothesis to validate, not a market fact.

## Product boundaries
- Digital software only; no onsite or physical services.
- WhatsApp is optional, never the only channel.
- Email and web/in-app workflows work without WhatsApp.
- Customer owns and supplies course content.
- AI answers are grounded in customer-approved material; unknown or sensitive cases escalate.
- No unsolicited bulk outreach. Consent, opt-out and channel policies are product requirements.
- No automated academic grading or guaranteed learning outcomes in the MVP.
- No payment custody; integrate customer-owned payment links/providers later.

## Separation and safety
- Do not modify the existing BusinessFix AI Worker, Pages project, D1 database, routes, secrets or scheduled triggers.
- New product receives its own Worker, D1 database, secrets, hostname and deployment configuration.
- Do not reuse the old single-owner FreelancePilot schema or Razorpay flows.
- Deploy only after a separate D1 database and Worker are provisioned and verified.

## Documents
- RESEARCH.md: market, competitor and compliance research.
- PRODUCT_REQUIREMENTS.md: target user, MVP, workflows, acceptance criteria and roadmap.
