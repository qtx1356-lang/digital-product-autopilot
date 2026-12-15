# StudentSuccess AI

A separate, global-first SaaS product workspace. This directory is isolated from the existing BusinessFix AI application.

## Product thesis

StudentSuccess AI is a vendor-neutral learner retention control tower for online coaching/training providers already using an LMS. It aims to unify learner-risk signals across course, communication and payment tools, then coordinate staff follow-up. It is not another LMS or generic WhatsApp chatbot.

## Initial customer wedge

Independent online exam-prep or professional-certification providers with an existing LMS plus fragmented communication/payment/support tools. Initial size hypothesis: 100–2,000 active learners. Validate this before treating it as a fixed ICP.

## Product boundaries

- Digital software only; no onsite or physical services.
- Integrate with existing course systems; do not require migration.
- WhatsApp is optional, never the only channel.
- Email and in-app workflows must work without WhatsApp.
- Customer owns and supplies course content.
- AI suggestions are grounded in customer-approved material; unknown or sensitive cases escalate.
- No unsolicited bulk outreach. Consent, opt-out and channel policies are product requirements.
- No automated academic grading or guaranteed learning outcomes in the MVP.
- No payment custody; integrate customer-owned payment providers later.

## Separation and safety

- Do not modify the existing BusinessFix AI Worker, Pages project, D1 database, routes, secrets or scheduled triggers.
- New product receives its own Worker, D1 database, secrets, hostname and deployment configuration.
- Do not reuse the old single-owner FreelancePilot schema or Razorpay flows.
- No real learner data until authentication, tenant isolation, consent and deletion tests pass.

## Documents

- RESEARCH.md: market, competitor and compliance research.
- PRODUCT_REQUIREMENTS.md: MVP, workflows and technical acceptance criteria.
- VALIDATION_PLAN.md: interviews, pilot metrics and go/no-go gates.
- BUILD_STATUS.md: current infrastructure and deployment status.

## Cloudflare database

- Database: studentsuccess-ai-db
- ID: f45a135a-4c09-4526-a09c-be9fe792788c
- Primary location: APAC; read replication: auto.
- Worker deployment is not yet active.

## Current preview

- StudentSuccess AI preview: https://studentsuccess-ai.sanjivsinha06.workers.dev
- Worker: studentsuccess-ai
- D1 database: studentsuccess-ai-db
- The existing BusinessFix AI application remains separate and unchanged.

This is a private-preview-stage prototype, not a production-ready service. Use synthetic learner data only. Email verification, Turnstile, expanded role controls and end-to-end browser tests remain launch blockers.
