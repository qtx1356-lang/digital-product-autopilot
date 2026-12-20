# Digital Growth Autopilot — service-first operating plan

## Positioning

Digital Growth Autopilot is a business-discovery and problem-solving workspace built by extending the existing FreelancePilot codebase. It finds operating businesses with observable website and enquiry friction, verifies that the website belongs to the intended business category and market, documents the evidence, and prepares a fixed-scope service offer.

**Revenue goal:** average ₹1,000/day (approximately ₹30,000/month) in collected service revenue. This is a planning target, not a forecast or guarantee.

**Initial markets:** India and selected international markets (United States, United Kingdom, Canada, Australia, New Zealand and UAE).

**Active business segments:**
- Home services: plumbing, HVAC, electrical, cleaning, roofing, repair and related trades.
- Coaching and training: coaching centres, tutoring institutes and training academies.
- Professional services: accounting, consulting, architecture, legal, design and marketing firms.
- Hospitality: independent hotels, guesthouses, homestays, restaurants and tour operators.
- Ecommerce: independent online stores and retail brands.

**Launch model:** sell services first. Consider a SaaS subscription only after paid service work validates which discovery, audit and reporting tasks are repeatable and valuable. Metricool, social-media scheduling and video-editing services are not part of the current plan.

## Productized services and indicative India pricing

These are test prices for early sales, not validated market averages. A December 2026 review of published Indian provider prices found:
- Veridian Code's Q4 2026 index reports a starter-website median of ₹8,745 (middle 50%: ₹5,124–₹12,999) and a business/CMS website median of ₹19,999 (middle 50%: ₹12,999–₹34,999), based on the provider prices it sampled. [Source](https://veridiancode.com/tools/agency-quote-checker)
- ScaleSaathi lists a 5-page starter website at ₹5,999, a 10-page business website at ₹14,999, Local SEO at ₹6,999/month and Standard SEO at ₹12,999/month. [Source](https://scalesaathi.in/website-app-development-seo-services/)
- Dadhich Tech lists a starter website at ₹9,999, a business website at ₹24,999 and Local SEO at ₹7,999/month. [Source](https://dadhichtechnologies.in/pricing)
- Afwan Tech lists Local SEO at ₹15,000/month and a 5–10 page WordPress site from ₹15,999. [Source](https://www.afwantech.com/pricing)
- OneCity lists Local SEO at ₹15,000–₹25,000/month for a broader package including up to 15 pages and technical/local work. [Source](https://onecity.co.in/seo-pricing-india)

These are advertised examples, not a universal market rate. The current quick-fix price is intentionally lower because it covers only two scoped fixes, not a new website. The monthly-care and local-presence prices are entry-level, limited-scope packages; increase the quote when implementation, page count, reporting or competition requires more work.

| Offer | Scope boundary | Indicative price |
|---|---|---:|
| Website Quick-Fix Starter | Up to two agreed homepage/contact-flow fixes, mobile checks, basic metadata corrections and handover | ₹2,999–₹4,999 one-time |
| Website + SEO + AI Search Care | Monthly technical checks, up to two priority page/content improvements, useful answer-led information and reporting | ₹3,999–₹6,999/month |
| SEO + AI Search Readiness Sprint | Up to five priority pages, technical/on-page review, search intent, answer clarity, valid structured-data review and action plan | ₹7,500–₹15,000 one-time |
| WordPress Website Repair | Up to five agreed pages and five scoped fixes, mobile/form checks and basic asset optimisation | ₹5,000–₹12,000 one-time |
| Small Business Website | Up to five core pages, responsive layout, enquiry form, basic SEO and launch handover | ₹15,000–₹35,000 one-time |
| Local Search & Business Profile Care | Business Profile completeness, local details consistency, local landing-page recommendations and monthly review | ₹5,000–₹10,000/month |
| Helpful Website Content Pack | Four researched articles or service-page drafts with search intent, internal-link suggestions and one revision | ₹4,000–₹8,000 per pack |

Quote only after confirming requirements, access, acceptance criteria, revisions, taxes, third-party costs and delivery timeline. Do not promise increased revenue, search ranking, AI citations, traffic or conversion rates without measurement.

**Revenue scenario:** eight monthly-care clients at ₹3,999 each would equal ₹31,992 gross monthly recurring revenue before costs and taxes. This illustrates the target arithmetic; it is not a client-acquisition forecast.

## Research-based SEO and AEO positioning

AEO (Answer Engine Optimization) is an additional service layer, not a replacement for SEO. The offer is to make accurate business information easier to crawl, understand, trust and reuse in answer experiences through:
- Strong technical SEO foundations and indexability.
- Clear business identity, services, locations and contact information.
- Useful, specific answers to real customer questions.
- Evidence of expertise, credentials, customer outcomes and trust where genuine.
- Valid structured data only where it accurately represents visible page content.
- Measurement of search and AI visibility only where reliable data is available.

Google's current December 2026 guidance says AI Search features rely on existing Search foundations, crawlability, helpful and reliable content, and technical eligibility. It explicitly says no special `llms.txt` file or schema is required for AI visibility; structured data remains useful for eligible rich results where supported. Google also points site owners to Search Console's generative-AI reporting to measure actual performance. The audit therefore gives no penalty merely for missing optional FAQ or business-entity schema and does not claim AI citation visibility from a homepage scan.

References: [Google Search Central — AI optimization guide](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) and [structured data supported features](https://developers.google.com/search/docs/appearance/structured-data/search-gallery).

Scores are diagnostic heuristics, not Google rankings, proof of AI visibility, or evidence that a business is losing revenue. The automated homepage check is not a full technical, accessibility, security, content or conversion audit.

## Prospect discovery and qualification

1. Search public web results for official business websites across all five segments and both markets.
2. Exclude social profiles, job boards, directories, marketplaces, aggregators and obvious editorial pages.
3. Inspect the public homepage and check that its content supports the selected service category and target market.
4. Save only prospects that pass the homepage-fit check; retain source URL, checked website, market, segment, audit evidence and timestamp.
5. Keep old records explicitly marked `legacy_unverified` until they pass a fresh homepage audit. Mark confirmed mismatches `rejected`; mark network/audit failures separately.
6. Prioritise verified prospects with specific, observable issues and valid public contact details.
7. Recheck each finding manually before contacting the business.

The first audit intentionally does not claim that a form is broken, a website is insecure, or revenue is being lost. Those claims require separate verification.

## Outreach policy

- Prepare personalised drafts that mention only observed findings and use the verified business website.
- A public email address is a contact detail, not automatic marketing consent. Review lawful basis, recipient, message, local rules and opt-out history before sending.
- Background jobs do not send business prospect emails. A specific email draft requires owner review and an explicit send action.
- WhatsApp drafts may open a prefilled click-to-chat link for owner review.
- WhatsApp API marketing requires documented explicit opt-in, an approved Meta template and a verified prospect. A public phone number is not consent.
- Suppress bounces and opt-outs; do not repeatedly contact non-responders.
- Never fabricate a prior relationship, a website test, a client result or an urgency claim.

## Sales and delivery flow

Discovery → homepage qualification → evidence-backed audit → owner-reviewed outreach → interested reply → fixed-scope quotation → client approval → deposit/payment → project workspace → production → QA → client review → delivery → recurring-care offer.

Client project creation and work commencement remain behind owner approval of scope, price and timeline. Draft deliverables must pass quality review before delivery.

## Automation schedule

Cloudflare Worker schedules:
- Twice daily at 07:30 and 19:30 India time: public business discovery across five segments and both markets.
- Every 15 minutes: check replies to business outreach; no outbound prospect emails are sent.
- Every two hours: re-verify up to two legacy prospects, process approved project tasks, check Gmail replies/bounces, recover payment webhook events and prepare eligible business outreach drafts.

Legacy freelance-job discovery and scheduled freelance-proposal sending are paused. Historical records remain available but are not the active customer-acquisition pipeline.

## First validation target and metrics

The first milestone is **three paid projects successfully delivered**, not a large volume of scraped leads.

Track:
- Search results found, homepages audited, rejected prospects and qualified prospects saved.
- Qualified prospects by segment and market.
- Percentage with at least one verified, commercially relevant issue.
- Public email/contact availability and email-domain match.
- Drafts reviewed, contacts made, positive replies, bounces and opt-outs.
- Proposals sent, paid projects won and revenue collected.
- Delivery hours, gross margin, revision load and monthly-care retention.

After 30–50 manually reviewed qualified prospects, compare segments and markets by positive-reply rate and paid conversion. Narrow the target segment if one is clearly outperforming.

## Current implementation status

- Business discovery covers five segments and India/international markets.
- Homepage-fit qualification is persisted in D1. Legacy records default to `legacy_unverified`; rejected records are marked separately.
- Email and WhatsApp outreach drafts, sending and project conversion are blocked until homepage verification succeeds.
- Existing legacy email drafts for unverified prospects are blocked; a fresh draft is generated after re-verification.
- Two legacy leads are automatically re-audited per two-hour operations cycle, prioritising those with public email addresses.
- AEO scoring no longer penalises missing optional FAQ or entity schema, and optional signals are excluded from proposal claims.
- Homepage audit no longer penalises missing homepage forms or booking wording when direct contact or a contact-page path is present.
- Owner-triggered Google PageSpeed Insights mobile audits report Lighthouse scores, lab metrics, available CrUX field data and prioritized opportunities; tests are not run automatically against every discovered site.
- Social-media and video-editing offers have been removed from the service catalogue.
- Deployment CI runs prospect qualification regression tests before Worker deployment.
- Production D1 includes migration `0014_business_lead_qualification.sql`.

## Next build priorities

1. Verify the first post-fix five-segment discovery run and review the saved homepage qualification samples.
2. Improve contact-page and public-email verification without guessing addresses.
3. Add stronger segment-specific issue evidence and a concise before/after audit report.
4. Improve proposal personalisation using only verified findings and a clear package/scope.
5. Complete the quote approval, deposit, project QA and recurring-care workflow.
6. Add self-serve SaaS features only after the first paid service projects validate demand.

## WhatsApp integration prerequisites

Configure the following as Cloudflare Worker secrets/vars only after completing Meta Business setup: `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TEMPLATE_NAME`, and optionally `WHATSAPP_TEMPLATE_LANGUAGE` / `WHATSAPP_GRAPH_API_VERSION`. The approved template must match the exact variable structure in the Worker. Confirm template approval and test with an opted-in test number before using any real prospect.

Do not assume Meta will approve suggested wording or category; submit it in WhatsApp Manager and use the actual approved template name/language.

## Production configuration notes

- Existing Cloudflare Worker and D1 binding are reused.
- Public discovery uses free DuckDuckGo HTML search with Bing RSS fallback; no paid search API is required.
- Gmail sending is configured for the owner's connected account, but outbound business proposals remain owner-triggered.
- Razorpay is not production-connected until its live secrets and signed payment webhook are configured and verified.
