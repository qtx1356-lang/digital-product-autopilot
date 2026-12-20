# Digital Growth Autopilot

Digital Growth Autopilot is a single-owner, service-first business workspace built by extending the existing FreelancePilot codebase. Its purpose is to find real businesses with observable website and customer-enquiry problems, verify that each prospect is a genuine match, audit SEO and AI-search readiness, prepare evidence-led proposals, and manage client projects and payments.

The active business is **website problem-solving + SEO/AEO + enquiry conversion**. Metricool and social-media scheduling are not dependencies or part of the current service catalogue. Legacy freelance-job screens and records are retained for historical compatibility, but scheduled freelance-job discovery and scheduled proposal sending are paused.

## Revenue model

Primary planning target: average ₹1,000/day (₹30,000/month) through fixed-scope website/SEO/AEO projects and recurring website-care retainers. This is a goal, not a guaranteed outcome. The dashboard counts only payments marked Paid toward collected revenue.

Current indicative India offers:
- Website Quick-Fix Starter: ₹2,999–₹4,999, one-time.
- Website + SEO + AI Search Care: ₹3,999–₹6,999/month.
- SEO + AI Search Readiness Sprint: ₹7,500–₹15,000, one-time.
- WordPress Website Repair: ₹5,000–₹12,000, one-time.
- Small Business Website: ₹15,000–₹35,000, one-time.
- Local Search & Business Profile Care: ₹5,000–₹10,000/month.
- Helpful Website Content Pack: ₹4,000–₹8,000 for four researched articles.

These are test prices, not market averages. Confirm scope, access, revisions, timelines, taxes and third-party costs before quoting. The service catalogue deliberately excludes social-media management and video-editing packages.

## Production workspace

- Dashboard: https://businessfix-ai-preview.pages.dev/freelancing.html
- API Worker: `businessfix-ai-api`
- D1 database: `businessfix-ai-db`
- Main branch: `main`

## What is implemented

- Five business segments: home services, coaching/training, professional services, hospitality and independent ecommerce.
- India and international market discovery using free public-search fallbacks (DuckDuckGo HTML, then Bing RSS); no paid search API is required.
- Homepage evidence checks that verify the candidate's service category and target market before saving a new lead.
- Explicit lead qualification states: new prospects are marked `homepage_verified`; older records remain `legacy_unverified` until re-audited; failed-fit records are rejected.
- Outreach and project-conversion actions are blocked for unverified prospects. Legacy email drafts are blocked pending re-verification.
- Scheduled requalification of up to two legacy prospects per two-hour operations cycle, prioritising records with public email addresses.
- Limited SEO and AEO diagnostic checks. Missing FAQ or business-entity schema is not treated as a required AI-search ranking factor.
- On-demand Google PageSpeed Insights mobile reports for verified prospects, including Lighthouse performance/accessibility/best-practices/SEO scores, lab metrics, available CrUX field metrics and top performance opportunities. Tests are owner-triggered to manage public API quota; `PAGESPEED_API_KEY` is optional but recommended for frequent use.
- Homepage audit avoids treating a missing homepage form or booking phrase as a defect when phone/email/contact paths are present.
- Productized service catalogue, editable quote planning and revenue target tracking based only on payments marked Paid.
- Email proposal drafting and Gmail OAuth connection. Business prospect emails are never sent by a background job; a specific draft requires owner review, lawful-basis confirmation and an explicit send action.
- WhatsApp draft support. WhatsApp API sending requires verified homepage fit, documented explicit opt-in and an approved Meta template.
- Gmail reply/bounce monitoring, reply classification and suggested reply drafts. Replies are not sent automatically.
- Client, project and payment records; project task planning, AI-generated work artifacts, owner review and revision workflow.
- Owner-confirmed delivery status. This records that the owner has delivered the work; it does not upload or send deliverables externally.
- Razorpay payment-link and signed-webhook code paths are present, with webhook event de-duplication.

## Automation schedule

Cloudflare Worker cron triggers:
- Twice daily (07:30 and 19:30 India time): discover businesses across the five active segments and both markets.
- Every 15 minutes: check replies to business outreach; no outbound prospect emails are sent by this job.
- Every two hours: re-verify up to two legacy business leads, process approved project tasks, check Gmail replies/bounces, recover Razorpay webhook events and prepare eligible business outreach drafts.

Legacy freelance-job discovery and scheduled freelance-proposal sending are paused. Existing historical freelance records are preserved. New business outreach remains owner-reviewed.

## AEO and SEO positioning

AEO complements SEO; it does not replace it. Google says its AI search features rely on existing Search foundations and do not require special AI schema. Structured data should be valid and used only where it accurately describes page content. FAQs should be added when they answer real customer questions, not merely to satisfy an audit. Never promise AI citations, rankings, traffic, leads or revenue.

The homepage audit is a limited diagnostic, not a full technical, accessibility, security or conversion audit. The PageSpeed report separates Lighthouse lab results from CrUX real-user field data and may have no field data for low-traffic URLs. Scores are triage indicators, not Google rankings or proof of AI visibility.

## Main files

- `public/freelancing.html` — dashboard structure.
- `public/freelancing.js` — dashboard interactions and API integration.
- `public/freelancing.css` — responsive UI.
- `worker/index.js` — API, authentication, Gmail, automation, project workflow and Razorpay webhook logic.
- `worker/business-discovery.js` — public business search, homepage audit, qualification and outreach drafting.
- `worker/migrations/` — additive D1 migrations, including homepage qualification state.
- `wrangler.businessfix.toml` — production Worker configuration.

## Production configuration notes

The deployed Worker uses D1 binding `DB`, Workers AI binding `AI`, Gmail OAuth secrets, encrypted token key, session signing key and app-login secret. Public business search currently uses free public-search fallbacks; no paid search API key is configured or required.

Razorpay is not yet production-connected. Before collecting live payments, add `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` as Cloudflare Worker secrets and configure the `payment_link.paid` webhook.

## Important boundaries

- This is a single-owner workspace, not a multi-user SaaS product.
- Discovery is limited to supported public search sources and their availability. A run may save zero leads if results fail homepage-fit checks or are duplicates.
- A publicly listed email address is not automatic marketing consent. Review the recipient, message, lawful basis, local rules and opt-out history before contact.
- No automatic cold-email sending or unsolicited WhatsApp marketing is enabled.
- Client project creation and work commencement require owner approval of scope, price and timeline.
- AI-generated work requires review and may need revision.
- Final delivery and client replies remain owner-controlled.
- Razorpay payment status must come from a verified webhook, not a browser redirect.
- Do not treat a generated artifact as verified, production-ready or delivered until it has been checked and approved.

## Local development

The frontend is static. The Worker uses Cloudflare Workers and D1. Review `wrangler.businessfix.toml`, `worker/README.md` and the migration files before applying schema changes. Never rerun initial migrations against a populated production database without checking the schema and taking a backup.
