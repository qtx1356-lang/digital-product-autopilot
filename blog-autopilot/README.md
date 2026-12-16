# Blogger Affiliate Autopilot

A separate project folder and development branch for the new Blogger + Adsterra + affiliate business. It does not modify StudentSuccess AI or FreelancePilot services.

## Fixed product requirements
- One SEO/AEO-oriented article per day.
- Maximum three Adsterra ad placements per article; unconfigured slots are omitted.
- Exactly one relevant affiliate recommendation/link per article, with disclosure and sponsored/nofollow attributes.
- Affiliate recommendations can use the Worker redirect endpoint to record article-attributed outbound clicks without storing visitor IP addresses.
- Target: 500,000 monthly pageviews (a goal, not a forecast or guarantee).
- Marketing must use permission-based email and official WhatsApp Business Cloud API. No scraped contact lists, unsolicited blasts, bots or fake traffic.

## Current implementation
- Cloudflare Worker API and daily cron entry point (12:00 India time).
- D1 schema for settings, a 30-topic prioritized evergreen backlog, affiliate products, articles, subscriber consent, campaign queue, delivery logs and audit events.
- OpenAI-compatible content-generation adapter with baseline quality checks: H1/H2, at least three useful H2 sections, two or more distinct inline source citations linked to an approved HTTPS source list, and exactly one affiliate marker.
- Blogger OAuth authorization-code callback with single-use expiring state, encrypted refresh-token storage in D1, and Blogger API publishing path, gated by AUTO_PUBLISH=false by default.
- Adsterra snippets are injected only from configured slots 1–3.
- Public signup page at /subscribe captures channel-specific consent. Email subscribers confirm through a one-time 24-hour email link with a human confirmation button; WhatsApp subscribers send a one-time prefilled confirmation message to the business number. Campaign delivery is limited to verified subscribers and supports unsubscribe plus signed WhatsApp STOP webhook handling.
- Responsive control panel for topic setup, affiliate product setup, manual generation and article status.

## Search and editorial policy
- “AEO” in this project means answering the reader's real question clearly, using descriptive headings, useful steps, accurate facts and visible source references. It is not treated as a ranking shortcut.
- Do not add `llms.txt`, special AI markup or arbitrary schema solely to chase AI answers. Google's current guidance says these are not required for AI Search visibility; foundational SEO, crawlability, original value and factual accuracy remain central.
- AI-generated drafts must be reviewed for factual accuracy and practical usefulness before publishing. Reachable URLs are not proof that their content supports a claim.
- Official references: [Google AI Search optimization guide](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide), [Google guidance on generative AI content](https://developers.google.com/search/docs/fundamentals/using-gen-ai-content), [Google spam policies](https://developers.google.com/search/docs/essentials/spam-policies).

## Recommended Google OAuth mode for a single-owner blog
- If this automation will be used only by the owner of Practical Digital Solutions, Google **Personal mode** is the cleanest long-term option: Google documents that Personal mode apps are restricted to the creator's Google Account, do not require OAuth verification, do not show the unverified-app warning, and are not subject to the seven-day Testing refresh-token expiry.
- Personal mode is a one-time project setup. Google says an existing External or Internal app cannot be converted to Personal mode. If the current OAuth project is External, keep it for isolated testing and create a separate new Google Cloud project through Google's Personal mode onboarding before production use; then update the Worker Client ID and Client Secret securely.
- Do not attempt to switch the current project or delete its OAuth client until the isolated connection test is complete. If the app will later authorize other people's Google accounts, Personal mode is unsuitable and a separate External production/verification plan will be required.

## Google OAuth operating-mode caveat
- Google documents that an External OAuth app left in **Testing** issues authorizations and refresh tokens that expire after seven days when requesting scopes beyond basic identity. That is acceptable for a short connection test, but it is not suitable for unattended daily publishing long term.
- Before relying on scheduled Blogger publishing, review the Blogger scope classification shown in Google Auth Platform > Data Access and the app's Audience/Publishing status. Move to production and complete any verification Google requires only after the privacy policy, app identity, redirect URI, and user-facing consent explanation are accurate. Do not assume adding the scope alone completes verification.
- The Blogger permission is broad account-management access. The application uses it only to identify the configured blog and create posts; keep the client secret and encrypted refresh token server-side. Google documents the offline access requirement and seven-day testing-token limit in its OAuth guides.

## Content safety
AI-generated article HTML is untrusted input. Before source citations, monetization markup, or Blogger transfer, the Worker runs it through Cloudflare HTMLRewriter with a strict element and attribute allowlist. Scripts, styles, embeds, forms, SVG/MathML, event handlers, unsafe URL schemes, and unsupported tags/attributes are removed. HTTPS links and image sources only are retained.

## Required configuration
Worker variables: SITE_BRAND, SOURCE_DOMAIN_ALLOWLIST (comma-separated approved source domains), AUTO_PUBLISH (false initially), BLOGGER_BLOG_URL (`https://practicaldigitalsolutions.blogspot.com/`).
Secrets: ADMIN_TOKEN, CONTENT_AI_URL, CONTENT_AI_KEY, optional CONTENT_AI_MODEL, BLOGGER_CLIENT_ID, BLOGGER_CLIENT_SECRET, BLOGGER_OAUTH_ENCRYPTION_KEY (long random secret used to encrypt the refresh token at rest), ADSTERRA_AD_CODE_1, ADSTERRA_AD_CODE_2, ADSTERRA_AD_CODE_3. The OAuth callback resolves and stores the Blogger blog ID automatically. Do not configure a static BLOGGER_BLOG_ID or BLOGGER_REFRESH_TOKEN; the callback stores the refresh token encrypted in D1.
Search Console secrets: GSC_CLIENT_ID, GSC_CLIENT_SECRET, GSC_REFRESH_TOKEN; variable GSC_SITE_URL must exactly match the verified Search Console property. GA4 secrets: GA4_CLIENT_ID, GA4_CLIENT_SECRET, GA4_REFRESH_TOKEN; variable GA4_PROPERTY_ID must be the numeric Analytics property ID. Adsterra publisher secret: ADSTERRA_API_TOKEN; optional variable ADSTERRA_DOMAIN_ID filters stats to one approved website.

Marketing secrets: RESEND_API_KEY, MARKETING_FROM_EMAIL, PUBLIC_BASE_URL, WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_TEMPLATE_NAME, WHATSAPP_TEMPLATE_LANGUAGE, WHATSAPP_BUSINESS_NUMBER, META_APP_SECRET, WHATSAPP_VERIFY_TOKEN.

Never commit API keys, OAuth refresh tokens, phone numbers or subscriber data.

## Setup gates
1. Create a NEW D1 database specifically for this project. Do not reuse the StudentSuccess AI or FreelancePilot databases.
2. Replace the database ID placeholder in wrangler.toml.
3. Apply migrations 0001–0014 and deploy only to an isolated preview.
4. Configure a genuine affiliate product and one research topic before the first generation test.
5. Apply migration 0014. Set BLOGGER_CLIENT_ID, BLOGGER_CLIENT_SECRET and a strong random BLOGGER_OAUTH_ENCRYPTION_KEY as Worker secrets. In the dashboard, select Prepare Blogger connection, copy the exact redirect URI displayed, add it to the OAuth client's Authorized redirect URIs in Google Cloud, save, then return and select Continue to Google authorization. Complete consent and confirm the dashboard reports the expected Blogspot URL. Test a private draft before any publishing.
6. Obtain Adsterra ad snippets and ads.txt content from the real publisher account; do not invent them.
7. Confirm Blogger custom metadata behavior, mobile rendering and exact ad placements before enabling AUTO_PUBLISH.
8. Test email and WhatsApp double opt-in end to end; configure approved WhatsApp templates, Meta webhook signature/verification tokens and email sender before campaigns.

## API
- GET /health — public health check.\n- POST /api/blogger/oauth/start — admin-authenticated OAuth start; returns the Google authorization URL and exact callback URL.\n- GET /oauth/blogger/callback — validates one-time OAuth state, exchanges the authorization code and stores the refresh token encrypted in D1.
- POST /api/subscribers — capture explicit channel-specific consent; contact remains unverified.
- GET /subscribe — public email/WhatsApp signup page.
- GET /privacy — draft privacy notice; replace contact details and review legal applicability before launch.
- GET /verify?token=... and POST /verify — one-time email double opt-in confirmation; GET alone does not activate a subscription.
- WhatsApp inbound message `SUBSCRIBE <token>` confirms the number through the signed Meta webhook.
- GET /unsubscribe?subscriber=ID — confirmation page only; POST /unsubscribe — applies the opt-out after an explicit button action.
- GET/POST /webhooks/whatsapp — Meta webhook verification and signed STOP/UNSUBSCRIBE handling.
- POST /api/settings/topic — authenticated next topic.
- POST /api/affiliate-products — authenticated product setup.
- POST /api/articles/generate — authenticated draft generation / optional gated publish.
- POST /api/search-console/sync — authenticated seven-day Search Console query/page snapshot (reporting ends three days before sync).
- GET /api/search-console/performance — authenticated top queries and CTR review opportunities.
- GET /api/affiliate-clicks — authenticated last-30-day affiliate click totals and article attribution.
- POST /api/analytics/ga4/sync — authenticated GA4 last-30-day daily pageview sync.
- GET /api/analytics/ga4/performance — authenticated pageviews, sessions, users and progress toward 500,000 monthly views.
- POST /api/monetization/adsterra/sync — authenticated Adsterra Publisher API statistics sync.
- GET /api/monetization/adsterra/performance — authenticated impressions, clicks, CTR, CPM and reported revenue.
- GET /go/{product_id}?article={article_id} — records an outbound affiliate click and redirects to the active product URL.
- GET /api/dashboard — authenticated counts.
- GET /api/articles — authenticated recent articles.
- GET / — static control panel (requires admin token to call protected APIs).

Admin requests use Authorization: Bearer ADMIN_TOKEN.

## Security hardening added in the current branch
- Signup requests are size-limited and capped at five attempts per source IP per UTC hour. Only a SHA-256-derived bucket key is stored; raw IP addresses are not persisted.
- Affiliate redirect tracking skips obvious bot, crawler and social-preview user agents while still redirecting visitors.
- Affiliate disclosures are displayed before the tracked product link; Adsterra snippets are wrapped with an explicit “Advertisement” label. India-facing disclosure language and the exact presentation still require owner/legal review.
- Adsterra slots retain their configured numbers even when an earlier slot is left empty; active placements are validated against their intended article positions and spacing.
- Article-source requests are limited to domains in `SOURCE_DOMAIN_ALLOWLIST`, reject IP-literal hosts and non-default ports, and use Cloudflare's redirect-error mode so redirect destinations are not fetched. This reduces risk but is not a substitute for network-level SSRF controls against DNS rebinding.
- Credential-bearing requests to the configured AI provider, Blogger, Google APIs, Adsterra, Resend and WhatsApp reject HTTP redirects to prevent authorization headers or API keys being forwarded to a different destination.
- Email unsubscribe links now open a confirmation page; the state-changing opt-out happens only after a POST button action, reducing accidental unsubscribe by link scanners.
- Subscriber verification is performed only through the one-time email token or signed WhatsApp confirmation message; no admin bypass endpoint or manual dashboard verification action remains.
- Generated articles must contain at least two distinct inline source markers; the Worker converts them to linked citations and appends a numbered source list.

## Research strategy
- Use Search Console query/page data as the first-party feedback loop once the site has traffic; its API can omit lower-ranked rows, so recommendations are signals rather than a complete query inventory.
- Google Trends API access is currently limited to an alpha program; do not make the workflow depend on an API key or access that may not be granted. Add an optional integration only after access is approved.
- Do not chase trends outside the site's focus or auto-publish a query suggestion. Review audience fit, affiliate relevance, originality and source quality first.

## Known gaps before production
This is a foundation, not a launch-ready autonomous business. Remaining gaps: a genuine topic/keyword research adapter; stronger claim-to-source verification and editorial review; Turnstile CAPTCHA (current IP-hash rate limiting is only a basic abuse control); subscriber data export/deletion; live Blogger draft/rendering tests; Adsterra ad rendering and policy checks; browser end-to-end tests; social publishing integrations; GA4 revenue and affiliate conversion/postback attribution; delivery reconciliation, error alerting and privacy/legal review. The public signup page, email double opt-in, WhatsApp confirmation/STOP handling, campaign queue and dashboard foundation are implemented. Search ranking and traffic are never guaranteed. AI-generated content must add original value and be checked against authoritative sources; do not mass-publish thin or unverified pages.
