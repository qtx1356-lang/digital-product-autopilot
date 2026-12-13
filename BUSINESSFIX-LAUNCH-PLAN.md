# BusinessFix AI — service-first launch plan

## Positioning

BusinessFix AI is the new business-discovery and problem-solving workflow built inside the existing FreelancePilot repository. It finds operating businesses with observable website and customer-enquiry friction, documents the evidence, and prepares a specific fixed-scope service offer.

**Initial market:** India and international markets.

**Initial segments:**
- Home services: plumbing, HVAC, electrical, cleaning, roofing and repair businesses.
- Coaching and training: coaching centres, tutoring institutes and training academies.

**Launch model:** sell services first. Build a SaaS subscription around the repeatable discovery, audit and reporting workflow only after the first paid service jobs validate demand.

## Initial productized services

The following are test ranges for early customer interviews and proposals, not validated market prices or guaranteed revenue.

| Offer | Typical scope | India test range | International test range |
|---|---|---:|---:|
| Website Quick Fix | One clearly scoped mobile, contact-path or website issue | ₹2,999–₹4,999 | $49–$99 |
| Enquiry Conversion Setup | Landing page improvements, enquiry form, WhatsApp/call CTA and basic lead tracking | ₹7,999–₹14,999 | $149–$299 |
| AI Search / AEO Readiness Sprint | Audit and improve entity clarity, expert information, useful Q&A, service facts, crawlability and appropriate structured data; measure AI visibility where data is available | ₹4,999–₹9,999 | $99–$199 |\n| Growth Care | Monthly checks, small updates, form checks and a short monthly report | ₹2,999–₹5,999/month | $49–$99/month |

Never promise increased revenue, search ranking, AI citations or conversion rates without measurement. AEO is an additional service layer, not a replacement for SEO. The AEO audit reports detectable gaps and does not claim that missing FAQ or Organization markup automatically prevents AI visibility. Quote only after confirming the client's requirements, access, acceptance criteria and delivery timeline.

## Prospect qualification

1. Find official business websites through the configured public search provider.
2. Exclude social profiles, job boards, directories, marketplaces and obvious editorial pages.
3. Audit a limited public homepage sample for observable signals: HTTPS, title, meta description, viewport, contact form presence, direct contact links, enquiry/booking language.
4. Store the source URL, checked page, findings and audit timestamp.
5. Prioritize leads with multiple relevant findings. A score is a triage signal, not proof of lost sales.
6. Recheck findings manually before making a claim to the business.

The first audit intentionally does not claim that a form is broken, a website is insecure, or revenue is being lost. Those claims require separate verification.

## AEO and SEO assessment model\n\nThe discovery audit reports two distinct scores: (1) visible website/SEO foundation issues and (2) AI answer-readiness signals. AEO checks include entity clarity, relevant structured data where appropriate, useful question-and-answer content, expertise, service-area facts, contact identity, proof and semantic page structure. These are diagnostic heuristics, not Google ranking factors or proof of inclusion/exclusion from an AI answer. Google says its generative search features continue to use core Search systems and helpful content; structured data is not a special requirement for AI answers. Do not sell llms.txt or schema snippets as magic ranking fixes.\n\n## Outreach policy

- Prepare a personalised draft that names only findings actually observed.
- A publicly listed email address is a contact detail, not automatic marketing consent.
- No automatic cold-email sending in this phase.\n- WhatsApp drafts may open a prefilled click-to-chat link for owner review.\n- API-based WhatsApp marketing messages require documented explicit opt-in, a configured Meta WhatsApp Business Cloud API account, and an approved marketing template. A public phone number is not consent. Sending is owner-triggered; do not automate unsolicited bulk messages. Outside the 24-hour customer-service window, use an approved template.
- Review the recipient, message, local marketing/privacy rules and opt-out history before any contact.
- Suppress bounces and opt-outs; do not repeatedly contact non-responders.
- Never fabricate a prior relationship, a website test, a client result or an urgency claim.

## Sales and delivery flow

Discovery → evidence-backed audit → qualified prospect → owner-reviewed outreach → interested reply → fixed-scope quotation → client approval → payment/deposit → project workspace → production → QA → client review → delivery → recurring-care offer.

Client project creation and work commencement remain behind owner approval. Draft deliverables must pass quality review before delivery.

## First validation target

The first milestone is **three paid projects successfully delivered**, not a large volume of scraped leads.

Track:
- Official websites discovered and successfully audited.
- Percentage with at least one verified, commercially relevant issue.
- Qualified prospects by segment and market.
- Drafts reviewed, contacts made, positive replies and opt-outs.
- Proposals sent, paid projects won and revenue collected.
- Delivery hours, gross margin, revision load and monthly-care retention.

After 30–50 manually reviewed prospects, compare home services versus coaching and India versus international by positive-reply rate and paid conversion. Narrow the target segment if one is clearly outperforming.

## Implementation sequence

1. Business lead schema, discovery, homepage audit and dashboard — implemented on the feature branch.
2. Manual review queue, contact verification and outreach draft lifecycle.
3. Fixed-scope quote builder and service catalogue with editable prices.
4. Razorpay deposits, approval-gated project creation and delivery templates.
5. Reply tracking, recurring-care renewals and reliable Overview reporting.
6. SaaS accounts, subscriptions, usage limits and self-serve onboarding after service validation.

## WhatsApp integration prerequisites\n\nConfigure the following as Cloudflare Worker secrets/vars after completing Meta Business setup: `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TEMPLATE_NAME`, and optionally `WHATSAPP_TEMPLATE_LANGUAGE` / `WHATSAPP_GRAPH_API_VERSION`. The approved template must contain four positional body variables: business name, website URL, short AEO finding summary, and recommended offer. The current send route is deliberately blocked unless the lead has an explicit opt-in record with evidence source. Confirm template approval and test with an opted-in test number before using any real prospect.

Suggested English marketing template body for Meta review (the template must be approved before use):

`Hi {{1}}, we reviewed the public website {{2}} and identified a few opportunities to improve how customers and AI-powered answer experiences understand your services: {{3}}. We can prepare a focused plan for {{4}}. Would you like us to share it? Reply STOP if you do not want further messages.`

Do not assume Meta will approve this exact wording or category; submit it in WhatsApp Manager and use the actual approved template name/language.\n\n## Current integration prerequisites

- Existing Cloudflare Worker and D1 binding are reused.
- Public discovery uses the existing `TAVILY_API_KEY` Worker secret.
- Migration `0010_business_discovery.sql` must be applied before deploying the new Worker code.
- The scheduled discovery job is configured twice daily; the first real run must be checked for provider quota, candidate quality and D1 writes.
- No production migration or deployment is performed by this feature branch.
