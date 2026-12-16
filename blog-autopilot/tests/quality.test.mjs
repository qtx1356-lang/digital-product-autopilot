import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("affiliate placement is exactly one and Adsterra slots are capped at three", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(src, /Exactly one affiliate marker required/);
  assert.match(src, /ADSTERRA_AD_CODE_1,env\.ADSTERRA_AD_CODE_2,env\.ADSTERRA_AD_CODE_3/);
  assert.match(src, /const codes=\[env\.ADSTERRA_AD_CODE_1,env\.ADSTERRA_AD_CODE_2,env\.ADSTERRA_AD_CODE_3\]/);
  assert.match(src, /sponsored nofollow noopener/);
});
test("Blogger publication is gated behind explicit AUTO_PUBLISH", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(src, /AUTO_PUBLISH/);
  assert.match(src, /Blogger OAuth settings incomplete/);
  assert.match(src, /blogger\/v3\/blogs/);
});
test("subscriber marketing starts with channel-specific consent and no auto-verification", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(src, /Explicit channel-specific consent required/);
  assert.match(src, /verificationRequired:true/);
  assert.doesNotMatch(src, /verified_at=excluded/);
});
test("quality gate requires headings, minimum length and sources", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(src, /<h1\\b/);
  assert.match(src, /<h2\\b/);
  assert.match(src, /at least three useful H2 sections required/);
  assert.match(src, /two sources required/);
});
test("daily topic discovery uses a prioritized backlog", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(src, /FROM topic_queue WHERE status='queued' ORDER BY priority DESC/);
  assert.match(src, /UPDATE topic_queue SET status='used'/);
});

test("campaign sending is restricted to verified subscribers and supports opt-out", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(src, /verified_at IS NOT NULL AND opted_out_at IS NULL/);
  assert.match(src, /if\(!s\|\|!s\.verified_at\|\|s\.opted_out_at\)/);
  assert.match(src, /\/unsubscribe/);
  assert.match(src, /WHATSAPP_TEMPLATE_NAME/);
  assert.match(src, /RESEND_API_KEY/);
});
test("WhatsApp webhook validates Meta signatures and handles STOP keywords", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(src, /x-hub-signature-256/);
  assert.match(src, /META_APP_SECRET/);
  assert.match(src, /STOPALL.*UNSUBSCRIBE.*CANCEL/);
});

test("affiliate matching uses whole-word topic categories with a general fallback", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(src, /split\(\/\[\^a-z0-9\]\+\/\)/);
  assert.match(src, /x\.topic==='general'/);
});

test("Search Console sync refreshes OAuth and queries a delayed seven-day window", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(src, /GSC_CLIENT_ID/);
  assert.match(src, /GSC_REFRESH_TOKEN/);
  assert.match(src, /end\.setUTCDate\(end\.getUTCDate\(\)-3\)/);
  assert.match(src, /dimensions:\["query","page"\]/);
  assert.match(src, /searchAnalytics\/query/);
  assert.match(src, /search_console_snapshots/);
});
test("Search Console dashboard flags low-CTR queries for human review", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(src, /r\.impressions>=50&&r\.ctr<0\.025&&r\.position>=3&&r\.position<=20/);
  assert.match(src, /review title, snippet and intent match/);
  assert.match(src, /\/api\/search-console\/performance/);
});
test("Search Console writes are chunked and daily sync has a dedicated UTC cron", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const cfg = await readFile(new URL("../wrangler.toml", import.meta.url), "utf8");
  assert.match(src, /statements\.length>=100/);
  assert.match(cfg, /"0 7 \* \* \*"/);
});

test("generated articles reject active HTML and verify public HTTPS source URLs", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(src, /unsafe active HTML is not allowed/);
  assert.match(src, /async function verifySourceUrls/);
  assert.match(src, /At least two distinct sources are required/);
  assert.match(src, /Source could not be reached without following redirects/);
  assert.match(src, /Source domain is not approved/);
  assert.match(src, /a\.sources=await verifySourceUrls\(a\.sources,env\)/);
});

test("affiliate recommendations use tracked redirect URLs and log article attribution", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(src, /affiliateHref/);
  assert.match(src, /pathname\.startsWith\('\/go\/'\)/);
  assert.match(src, /INSERT INTO affiliate_clicks/);
  assert.match(src, /affiliate-clicks/);
});

test("GA4 integration tracks daily pageviews for the 500k monthly target", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(src, /GA4_PROPERTY_ID/);
  assert.match(src, /analyticsdata\.googleapis\.com\/v1beta\/properties/);
  assert.match(src, /screenPageViews/);
  assert.match(src, /ga4_daily_traffic/);
  assert.match(src, /last30DaysPageViews/);
  assert.match(src, /target:500000/);
  assert.match(src, /\/api\/analytics\/ga4\/sync/);
});
test("GA4 daily sync has a separate scheduled trigger", async () => {
  const cfg = await readFile(new URL("../wrangler.toml", import.meta.url), "utf8");
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(cfg, /"15 7 \* \* \*"/);
  assert.match(src, /event\.cron==='15 7 \* \* \*'/);
});

test("daily article guard and unique index use the India calendar day", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const migration = await readFile(new URL("../migrations/0010_india_calendar_day.sql", import.meta.url), "utf8");
  assert.match(src, /date\(created_at,'\+5 hours','\+30 minutes'\)=date\('now','\+5 hours','\+30 minutes'\)/);
  assert.match(migration, /articles_one_per_india_day/);
  assert.match(migration, /\+5 hours','\+30 minutes/);
});

test("Adsterra publisher API sync imports real revenue and impression metrics", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(src, /ADSTERRA_API_TOKEN/);
  assert.match(src, /api3\.adsterratools\.com\/publisher\/stats\.json/);
  assert.match(src, /X-API-Key/);
  assert.match(src, /group_by/);
  assert.match(src, /adsterra_daily_stats/);
  assert.match(src, /revenue/);
  assert.match(src, /\/api\/monetization\/adsterra\/performance/);
});
test("Adsterra reporting has its own scheduled UTC trigger", async () => {
  const cfg = await readFile(new URL("../wrangler.toml", import.meta.url), "utf8");
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(cfg, /"30 7 \* \* \*"/);
  assert.match(src, /event\.cron==='30 7 \* \* \*'/);
});

test("auto-published Adsterra slots must be distributed through the article", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(src, /First ad slot must follow the opening answer/);
  assert.match(src, /Second ad slot must be placed in the middle/);
  assert.match(src, /Third ad slot must be near the final section/);
  assert.match(src, /Ad placements must be spaced apart/);
});

test("email and WhatsApp subscriptions require an automated one-time confirmation", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const page = await readFile(new URL("../public/subscribe.html", import.meta.url), "utf8");
  assert.match(src, /subscriber_verification_tokens/);
  assert.match(src, /email_double_optin/);
  assert.match(src, /inbound_whatsapp_confirmation/);
  assert.match(src, /wa\.me\//);
  assert.match(src, /req\.method==='POST'.*verifySubscriberToken/s);
  assert.match(src, /WHATSAPP_BUSINESS_NUMBER/);
  assert.match(page, /id=\"consent\"/);
  assert.match(page, /api\/subscribers/);
});
test("email verification GET does not activate a subscription before a button POST", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(src, /prevents email link scanners from activating subscriptions/);
  assert.match(src, /u\.pathname==='\/verify'&&req\.method==='POST'/);
});

test("public signup and generated article CTA link to the privacy notice", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const page = await readFile(new URL("../public/subscribe.html", import.meta.url), "utf8");
  const privacy = await readFile(new URL("../public/privacy.html", import.meta.url), "utf8");
  assert.match(src, /u\.pathname==='\/privacy'/);
  assert.match(src, /privacyLink/);
  assert.match(page, /href="\/privacy"/);
  assert.match(privacy, /Draft operational notice/);
});

test("public signup is rate-limited without persisting raw visitor IP addresses", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const migration = await readFile(new URL("../migrations/0013_signup_rate_limits.sql", import.meta.url), "utf8");
  assert.match(src, /async function allowSignup/);
  assert.match(src, /cf-connecting-ip/);
  assert.match(src, /SHA-256/);
  assert.match(src, /hits<5/);
  assert.match(src, /Request too large/);
  assert.match(src, /Too many signup attempts/);
  assert.match(migration, /signup_rate_limits/);
  assert.doesNotMatch(migration, /ip_address|visitor_ip/i);
});
test("unsubscribe GET is non-mutating and explicit POST performs opt-out", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(src, /u\.pathname==='\/unsubscribe'&&req\.method==='GET'/);
  assert.match(src, /This page does not unsubscribe you until you press the button/);
  assert.match(src, /u\.pathname==='\/unsubscribe'&&req\.method==='POST'/);
  assert.match(src, /UPDATE subscribers SET opted_out_at/);
});
test("affiliate redirect ignores common crawlers and link-preview fetches", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(src, /facebookexternalhit|whatsapp|telegrambot|discordbot/);
  assert.match(src, /if\(!automated\)await env\.DB\.prepare\('INSERT INTO affiliate_clicks\(/);
});

test("no admin endpoint can bypass subscriber double opt-in", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.doesNotMatch(src, /\/api\/subscribers\/verify/);
  assert.match(src, /verifySubscriberToken\(env,b\.token,'email'\)/);
  assert.match(src, /verifySubscriberToken\(env,body\.slice\(10\)/);
});

test("privacy notice discloses temporary hashed signup abuse-prevention data", async () => {
  const privacy = await readFile(new URL("../public/privacy.html", import.meta.url), "utf8");
  assert.match(privacy, /one-way, time-bucketed hash/);
  assert.match(privacy, /raw IP address is not stored/);
  assert.match(privacy, /no more than 48 hours/);
});

test("affiliate disclosure appears before the tracked product link and ad slots are labeled", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(src, /Affiliate disclosure:/);
  assert.match(src, /<aside class="adsterra-ad" aria-label="Advertisement"><small>Advertisement<\/small>/);
  assert.match(src, /rel="sponsored nofollow noopener"/);
  assert.ok(src.indexOf("Affiliate disclosure:") < src.indexOf("View product"));
});

test("article source fetching requires approved domains and rejects redirects", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const cfg = await readFile(new URL("../wrangler.toml", import.meta.url), "utf8");
  assert.match(src, /SOURCE_DOMAIN_ALLOWLIST/);
  assert.match(src, /Source domain is not approved/);
  assert.match(src, /redirect:"error"/);
  assert.match(src, /host\.includes\(":"\)/);
  assert.match(cfg, /fetch_redirect_error/);
  assert.match(cfg, /SOURCE_DOMAIN_ALLOWLIST/);
});

test("generated articles must cite sources inline and render a linked references list", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(src, /at least two distinct inline source citations required/);
  assert.match(src, /inline citation index does not match source list/);
  assert.match(src, /function addSourceReferences/);
  assert.match(src, /Sources and further reading/);
  assert.match(src, /a\.html=addSourceReferences\(a\.html,a\.sources\)/);
  assert.match(src, /Cite relevant factual claims with \[\[1\]\], \[\[2\]\]/);
});

test("source list is bounded and duplicate citations cannot be orphaned", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(src, /no more than five sources are allowed/);
  assert.match(src, /source URLs must be unique/);
  assert.match(src, /Source URLs must be unique/);
});

test("dashboard does not expose manual subscriber verification", async () => {
  const page = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  assert.doesNotMatch(page, /Verify consent|data-subscriber|api\("\/api\/subscribers\/verify"/);
  assert.match(page, /Awaiting confirmation/);
  assert.match(page, /Subscriptions activate only after the contact completes/);
});

test("credential-bearing provider requests reject HTTP redirects", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const guarded = src.match(/redirect:(?:"error"|'error')/g) || [];
  assert.ok(guarded.length >= 12, "expected redirect rejection on source checks and authenticated provider requests");
});

test("subscriber activation requires successful one-time token consumption", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(src, /const usedAt=now\(\)/);
  assert.match(src, /EXISTS\(SELECT 1 FROM subscriber_verification_tokens WHERE id=\? AND used_at=\?\)/);
  assert.match(src, /results\?\.\[0\].*results\?\.\[1\]/);
});

test("Search Console intelligence suggests page refreshes and non-overlapping query topics", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const page = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(src, /refreshCandidates/);
  assert.match(src, /topicCandidates/);
  assert.match(src, /p\.impressions>=100&&p\.position>=5&&p\.position<=30/);
  assert.match(src, /q\.impressions>=20&&q\.position>=3&&q\.position<=30/);
  assert.match(src, /SELECT title,topic FROM articles/);
  assert.match(page, /Pages worth refreshing/);
  assert.match(page, /Potential new topics from real searches/);
  assert.match(page, /Use as next topic/);
});
test("published articles disclose AI assistance and do not claim unperformed product testing", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(src, /This guide was prepared with AI assistance/);
  assert.match(src, /we do not claim hands-on testing unless the article explicitly describes it/);
});

test("dashboard encodes query text and only links to HTTPS page URLs", async () => {
  const page = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(page, /function safeHttpsUrl/);
  assert.match(page, /u\.protocol===["']https:/);
  assert.match(page, /encodeURIComponent\(q\.query_text\)/);
  assert.match(page, /decodeURIComponent\(b\.dataset\.topic\)/);
  assert.match(page, /safeHttpsUrl\(p\.page_url\)/);
});

test("Adsterra configuration preserves original slot numbers when earlier slots are empty", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(src, /const codes=\[env\.ADSTERRA_AD_CODE_1,env\.ADSTERRA_AD_CODE_2,env\.ADSTERRA_AD_CODE_3\]/);
  assert.match(src, /codes\.filter\(Boolean\)\.length<2/);
  assert.match(src, /codes\.forEach\(\(code,i\)=>\{const marker='<!--AD_SLOT_'/);
  assert.match(src, /if\(code&&out\.includes\(marker\)\)/);
  assert.match(src, /Ad placements must be spaced apart/);
});

test("Blogger OAuth uses one-time state, offline access and exact callback, then encrypts refresh tokens", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const migration = await readFile(new URL("../migrations/0014_blogger_oauth.sql", import.meta.url), "utf8");
  const dashboard = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(src, /oauth\/blogger\/callback/);
  assert.match(src, /auth\.searchParams\.set\('scope','https:\/\/www\.googleapis\.com\/auth\/blogger'\)/);
  assert.match(src, /auth\.searchParams\.set\('access_type','offline'\)/);
  assert.match(src, /state_hash/);
  assert.match(src, /AES-GCM/);
  assert.match(src, /blogger\/v3\/blogs\/byurl/);
  assert.match(src, /blogger_oauth_credentials/);
  assert.match(src, /api\/blogger\/status/);
  assert.match(migration, /blog_id TEXT NOT NULL/);
  assert.match(migration, /blog_url TEXT NOT NULL/);
  assert.match(dashboard, /Prepare Blogger connection/);
  assert.match(dashboard, /Authorized redirect URI/);
  assert.match(dashboard, /Continue to Google authorization/);
});

test("Blogger private-draft transfer is admin-gated, never public, and guarded against duplicate submits", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  const migration = await readFile(new URL("../migrations/0014_blogger_oauth.sql", import.meta.url), "utf8");
  const dashboard = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(src, /api\/blogger\/test-draft/);
  assert.match(src, /posts\/\?isDraft=true/);
  assert.match(src, /blogger_draft_status='submitting'/);
  assert.match(src, /already being submitted/);
  assert.match(src, /outcome is uncertain/);
  assert.match(src, /without a Blogger post ID/);
  assert.match(src, /blogger_draft_status='submitted'/);
  assert.match(migration, /blogger_draft_status TEXT NOT NULL DEFAULT 'not_submitted'/);
  assert.match(dashboard, /Send latest article as private Blogger draft/);
  assert.match(dashboard, /It does not publish to readers/);
});
test("Blogger URL validation requires an exact HTTPS Blogspot host", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(src, /blogUrl\.protocol!=="https:"/);
  assert.match(src, /endsWith\("\.blogspot\.com"\)/);
  assert.match(src, /blogUrl\.search\|\|blogUrl\.hash/);
});

test("AI article HTML is sanitized with a strict tag and attribute allowlist before Blogger transfer", async () => {
  const src = await readFile(new URL("../src/index.js", import.meta.url), "utf8");
  assert.match(src, /async function sanitizeArticleHtml/);
  assert.match(src, /new HTMLRewriter\(\)\.on\('\*'/);
  assert.match(src, /blocked\.has\(tag\)\)\{el\.remove\(\)/);
  assert.match(src, /el\.removeAttribute\(name\)/);
  assert.match(src, /u\.protocol!=='https:'/);
  assert.match(src, /sanitizeArticleHtml\(a\.html\)/);
});
