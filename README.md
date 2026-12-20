# Digital Growth Autopilot

Digital Growth Autopilot is a single-owner, service-first business workspace built by extending the existing FreelancePilot codebase. It finds real business websites with fixable problems, audits SEO and AI-search readiness, prepares evidence-led proposals, tracks clients/projects/payments and supports recurring website-care retainers. The legacy freelance opportunity workflow remains available as a secondary module.

## Revenue model\n\nPrimary target: average ₹1,000/day (₹30,000/month) through a mix of fixed-scope website/SEO/AEO projects and recurring website-care retainers. This is a planning goal, not a guaranteed outcome. The dashboard counts only payments marked Paid toward collected revenue.\n\nInitial offers include a ₹2,999–₹4,999 Website Quick-Fix Starter, ₹3,999–₹6,999/month Website + SEO + AI Search Care, and larger fixed-scope website and visibility projects. Confirm scope, pricing, timelines and client approval before work begins.\n\n## Production workspace

- Dashboard: https://businessfix-ai-preview.pages.dev/freelancing.html
- API Worker: `businessfix-ai-api`
- D1 database: `businessfix-ai-db`
- Implementation branch: `feature/digital-growth-autopilot`

## What is implemented\n\n- Productized service catalogue with starter, project and monthly-retainer offers.\n- Revenue target tracking based on payments marked Paid; unpaid quotes and invoices are excluded.\n- Multi-segment business discovery with directory/aggregator filtering and stricter first-party/public-mailbox email validation.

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
