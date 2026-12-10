# FreelancePilot Worker

Cloudflare Worker API and scheduled automation for the FreelancePilot dashboard.

## Production resources

- Worker: `freelancepilot-api`
- D1: `freelancepilot-db` (binding `DB`)
- Static assets: `ASSETS`
- AI: `AI`
- Frontend origin: `https://digital-product-autopilot.pages.dev`

## Runtime responsibilities

- Password-based single-owner sessions signed with `SESSION_SIGNING_KEY`.
- D1-backed opportunities, proposals, clients, projects and payments.
- Public job-feed discovery and source-page contact enrichment using `TAVILY_API_KEY`.
- Gmail OAuth, scheduled proposal delivery, inbound reply/bounce checks and reply-draft generation.
- Scheduled project-task processing and AI artifact generation.
- Artifact review/revision and owner-confirmed project delivery.
- Razorpay payment-link creation and signed webhook processing (requires Razorpay secrets).

## Cron triggers

- `*/15 * * * *`: process due queued proposal emails. The rolling limit is 10 sends per 24 hours with at least 60 minutes between sends.
- `30 4-22/2 * * *`: scheduled autopilot cycle for discovery, contact enrichment, Gmail reply/bounce polling and approved project work.

Proposal emails are not sent until the owner schedules them. The Worker does not automatically reply to clients or approve a project.

## Gmail reply polling

The scheduled handler calls the shared `checkGmailReplies` function directly. It must not make an HTTP subrequest back to its own `workers.dev` hostname: Cloudflare can reject that self-fetch with error 1042. The HTTP route and scheduled handler both reuse the same internal function.

## Important endpoints

- `GET /health`
- `POST /auth/login`, `GET /auth/session`, `POST /auth/logout`
- `GET|POST|PATCH|DELETE /api/opportunities`
- `GET|POST|PATCH|DELETE /api/proposals`
- `GET|POST|PATCH|DELETE /api/clients`
- `GET|POST|PATCH|DELETE /api/projects`
- `GET|POST|PATCH|DELETE /api/payments`
- `POST /api/gmail/connect`, `GET /api/gmail/status`, `POST /api/gmail/check-replies`, `POST /api/gmail/disconnect`
- `GET /api/activity`
- `POST /api/payments/:id/razorpay-link`
- `POST /api/razorpay/webhook`
- `POST /api/project-artifacts/:id/review`
- `POST /api/projects/:id/mark-delivered`

All application API routes require a valid bearer session except OAuth callback and the signed Razorpay webhook.

## Worker secrets and bindings

Configured in production: `APP_LOGIN_PASSWORD`, `SESSION_SIGNING_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_TOKEN_ENCRYPTION_KEY`, `TAVILY_API_KEY`; bindings `DB`, `AI`, `ASSETS`, `ALLOWED_ORIGIN`, `ENVIRONMENT`.

Not configured in production at the time of this documentation update:
- `RAZORPAY_KEY_ID`
- `RAZORPAY_KEY_SECRET`
- `RAZORPAY_WEBHOOK_SECRET`

Add these as Worker secrets, then configure a Razorpay webhook for `payment_link.paid` at:

`https://freelancepilot-api.qtx1356.workers.dev/api/razorpay/webhook`

Never commit secrets or place them in frontend code.

## Database safety

The production D1 database already contains application data and migrations. Check `d1_migrations` before applying any migration. Do not rerun initial schema migrations or delete production records as part of routine deployment.

## Deployment safety

Deploy Worker code while preserving all existing bindings and static assets. The Worker must retain the `ASSETS` binding and its asset configuration; an upload that omits them can break dashboard delivery. Verify the latest deployment has 100% traffic and check the bindings after every direct API upload.

## Remaining operational boundaries

- Job discovery depends on third-party public feeds and extraction access; zero new opportunities in a run may mean all results were duplicates or ineligible.
- Client email addresses are only used when verified from a public source that permits email outreach.
- Proposal scheduling is manual; once queued, the scheduler sends automatically subject to rate limits.
- Replies are classified and draft replies are prepared, but no automatic reply is sent.
- Starting a client project requires owner approval of scope, price and deadline.
- AI-generated work is draft output and requires owner review.
- The delivery action records owner confirmation; it does not itself transfer files to a client.
- Payment collection is not ready until the three Razorpay secrets and webhook are configured and tested.
