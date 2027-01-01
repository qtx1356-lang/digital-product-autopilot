# AI Agent Factory

AI Agent Factory is deployed as a separate workspace and customer marketplace within the existing BusinessFix Cloudflare Pages project. It uses the existing businessfix-ai-api Worker and businessfix-ai-db D1 database. It does not replace or modify the older FreelancePilot application.

## Live components

- Owner workspace at /agent-factory/: authenticated opportunity research, agent specification creation, build queue, prototype previews, listing preparation and promotional drafts.
- Public marketplace at /agent-marketplace/: read-only catalogue of explicitly published agents, search and category filters, plus individual product detail pages at /agent-marketplace/product.html?slug=... .
- Product detail APIs resolve the listing's exact immutable version snapshot and expose bounded workflow, required-input, declared-tool, limitation and safety information. Version-specific demo links run against that same pinned release.
- Scheduled opportunity research runs on the existing two-hour cron schedule; source snippets are leads for validation, not proof of demand.
- Scheduled specification queue processes at most one queued specification per 15-minute run.
- Research-derived drafts: up to two new internal specification drafts per UTC day when scoring thresholds are met. They remain private until reviewed.
- Public product demos: published agents can expose a limited AI demonstration from their marketplace card or version-specific product detail page. The endpoint permits up to five requests per IP hash per hour, stores only a salted hash rather than a raw IP address, and does not store demo prompts.
- Marketplace discoverability: product pages add canonical URLs, bounded descriptions, social-sharing metadata and factual SoftwareApplication/WebPage JSON-LD. The Pages deployment workflow generates a sitemap from the current published catalogue and smoke-tests sitemap/robots responses.
- Promotion drafts: channel-aware drafts require a real audience question/use case. Quora and Reddit guidance requires a complete helpful contribution, affiliation disclosure and compliance with community rules. Published, version-pinned listings receive a single optional UTM-tagged product URL; drafts never receive a public product link. All promotion remains manual-review copy—no auto-posting, mass messaging or scheduled social publication.
- Automated checks and deployments: GitHub Actions validates Worker/frontend syntax, regression tests, Cloudflare configuration and Pages/Worker smoke tests.

## Current runtime and safety boundaries

The current prototype runtime uses Workers AI and only supports model responses plus narrowly allowlisted read-only public search and local calculator tools in owner previews. Public demos are informational only. They cannot execute generated code, access private accounts, send messages, publish posts, make purchases, or modify external records.

Generated source code is not executed in the production Worker. A separate isolated execution environment is still required before the Factory can safely build and run arbitrary software agents.

- Immutable package artifact adapter: when an `AGENT_ARTIFACTS` R2 binding is configured, release creation stores ZIP and JSON packages under content-addressed keys. The Worker verifies SHA-256, agent/version ownership metadata, MIME type and an 8 MiB size ceiling before serving artifacts. D1 stores only artifact metadata; the existing immutable release snapshot remains the fallback while R2 is unavailable.
- Sandbox policy contract: a tested helper derives opaque per-tenant/per-run/per-version sandbox names, disables network egress, passes no environment secrets, uses a fixed harness command, and bounds task input to 4,000 characters and results to 256 KiB. This is policy groundwork only; it does not start a container or execute generated code.

## Commerce and publishing status

- One-time and monthly pricing fields are available in the owner workspace.
- Marketplace listings are visible only after an explicit owner-approved published status.
- Customer checkout, Razorpay order creation, signed webhook verification, subscription lifecycle, refunds, entitlements and automated paid delivery are not yet connected.
- Promotional copy can be drafted for relevant channels, but no automated Quora, Reddit, LinkedIn or other social publishing is enabled.
- No product is automatically published based solely on research or model output.

Do not promise production execution, completed customer outcomes, subscriptions or automatic delivery until those features have been built and tested.

## Data and deployment

- Existing D1 migration 0015_ai_agent_factory.sql creates the isolated af_* Agent Factory tables.
- Migration 0016_agent_public_demo_usage.sql adds privacy-preserving public-demo rate-limit records.
- Both migrations are additive and isolated from existing BusinessFix and FreelancePilot data.
- Existing cron triggers are reused; no additional account-level Cron Triggers are required.
- Production resources remain on the existing Cloudflare account. Paid resources are not enabled automatically.
- Migrations 0023 (marketplace launch-interest inbox) and 0024 (artifact metadata) are branch-only and have not been applied to live D1.
- R2 is not enabled for the connected Cloudflare account yet; no bucket has been provisioned and no `AGENT_ARTIFACTS` binding is deployed. R2 must be enabled by the account owner before this storage path can be activated.

## Remaining launch work

1. Confirm the first scheduled research run and inspect source quality, duplicate handling and commercial scoring.
2. Enable R2 and create the bucket only after owner approval; apply pending migrations in order (0023, then 0024), add the `AGENT_ARTIFACTS` binding and verify package artifact writes/reads.
3. Integrate Cloudflare Sandbox 1.0 on a separate staging Worker, rehearse the one-way Durable Object/container configuration, and test per-run tenant isolation, disabled Internet egress, secret-free execution, bounded outputs and hostile-code cases.
4. Integrate Razorpay checkout, signature-verified webhooks, subscription state, idempotent entitlements and customer delivery.
5. Add authorized platform integrations with platform-specific permissions and approval controls.
6. Add usage alerts and more accurate provider-cost tracking. Hard daily inference reservations are implemented for internal operations, public demos and customer portable-runtime executions; reserved token ceilings are not provider-billed usage.