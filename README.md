# FreelancePilot

FreelancePilot is a single-owner freelance opportunity and project workspace built with a Cloudflare Worker, D1, static assets, Gmail OAuth, Workers AI and public job-feed discovery.

## Production workspace

- Dashboard: https://freelancepilot-api.qtx1356.workers.dev/freelancing.html
- Worker: `freelancepilot-api`
- D1 database: `freelancepilot-db`
- Main branch: `main`

## What is implemented

- Opportunity tracking, discovery and source-link retention.
- Scheduled discovery from public WordPress Jobs, Working Nomads and We Work Remotely feeds, with skill, recency, location and freelance/contract filters.
- Contact enrichment from public listing/application pages. Email outreach is only eligible when a public source explicitly verifies the address and permits email contact; the system does not guess addresses.
- Proposal drafting and Gmail OAuth connection. Proposal sending/scheduling remains owner-controlled; queued emails are sent by the Worker scheduler.
- Rolling sending safeguards: maximum 10 messages in a rolling 24-hour window and at least 60 minutes between sends. The email scheduler runs every 15 minutes.
- Gmail reply and bounce polling, reply classification and suggested reply drafts. Replies are not sent automatically.
- Client, project and payment records.
- Project task planning, AI-generated work artifacts, owner review and revision workflow.
- Owner-confirmed delivery status. This records that the owner has delivered the work; it does not upload or send deliverables externally.
- Razorpay payment-link and signed-webhook code paths are present, with webhook event de-duplication.

## Automation schedule

Cloudflare cron triggers:
- Every 15 minutes: process due proposal emails, subject to the rolling sending cap.
- Every two hours: discover opportunities, enrich saved contacts, check Gmail replies/bounces and process eligible approved project tasks.

The scheduled system never accepts a client project, agrees to scope/price/deadline, sends a client reply, or confirms final delivery without the owner's action.

## Main files

- `public/freelancing.html` — dashboard structure.
- `public/freelancing.js` — dashboard interactions and API integration.
- `public/freelancing.css` — responsive UI.
- `worker/index.js` — API, authentication, discovery, Gmail, automation, project workflow and Razorpay webhook logic.
- `worker/migrations/` — additive D1 migrations.
- `wrangler.toml` — Worker configuration.

## Required production configuration

Already configured in the deployed Worker: D1 binding `DB`, Workers AI binding `AI`, Gmail OAuth secrets, encrypted token key, session signing key, app login secret and Tavily API key.

**Razorpay is not yet production-connected.** The deployed Worker currently has no `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` or `RAZORPAY_WEBHOOK_SECRET` secret bindings. Add these in Cloudflare Worker settings and configure the `payment_link.paid` webhook before using payment-link collection.

## Important boundaries

- This is a single-owner workspace, not a multi-user SaaS product.
- Discovery is limited to supported public sources and their access/availability. A discovery cycle may save zero new jobs when results are duplicates or fail eligibility filters.
- Proposal creation, proposal scheduling and sending remain owner-controlled; scheduled emails are sent automatically after scheduling.
- Project work generation is limited to approved projects/tasks. AI output requires review and may need revision.
- Final delivery, client replies and project acceptance remain owner-controlled.
- Razorpay payment status must come from a verified webhook, not a browser redirect.
- Do not treat a generated artifact as verified, production-ready or delivered until it has been checked and approved.

## Local development

The frontend is static. The Worker uses Cloudflare Workers and D1. Review `wrangler.toml` and `worker/README.md` before applying migrations or deploying. Never rerun initial migrations against a populated production database without checking migration state and taking a backup.
