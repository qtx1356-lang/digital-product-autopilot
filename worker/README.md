# FreelancePilot API (Cloudflare Worker + D1)

The Cloudflare Worker entrypoint is \`worker/index.js\`. Its deployment configuration is the repository-root \`wrangler.toml\`. This work remains on the feature branch until reviewed and merged.

## Existing D1 data

The schema in \`worker/schema.sql\` defines the five application tables: \`opportunities\`, \`proposals\`, \`clients\`, \`projects\`, and \`payments\`. The Worker uses the existing D1 binding named \`DB\`. Do not run the initial migration again against a populated database unless you have first verified the current schema and backed up the data; the migration uses \`CREATE TABLE IF NOT EXISTS\` but also creates indexes.

## Endpoints

- \`GET /health\` — Worker health response.
- \`POST /auth/login\` — accepts a JSON body with a password and returns a 30-minute HMAC-SHA256 bearer session.
- \`GET /auth/session\` — validates the bearer session.
- \`POST /auth/logout\` — client-side logout acknowledgement; discard the token in the browser.
- \`GET /api/{opportunities|proposals|clients|projects|payments}\` — list up to 200 records.
- \`GET /api/{resource}/{id}\` — retrieve one record.
- \`POST /api/{resource}\` — create a record.
- \`PATCH /api/{resource}/{id}\` — update allowed fields.
- \`DELETE /api/{resource}/{id}\` — delete a record.

All API data routes require a valid bearer token in \`Authorization: Bearer <session>\`.

## Cloudflare configuration

Set these as **Worker secrets** in Cloudflare **Settings → Variables and Secrets**:

- \`APP_LOGIN_PASSWORD\` — a unique, high-entropy login password. Do not reuse an email, GitHub, or Cloudflare password.
- \`SESSION_SIGNING_KEY\` — a separate random secret of at least 32 characters. Never commit or share it.

The D1 binding must be named exactly \`DB\` and point to the intended \`freelancepilot-db\` database. Keep \`ALLOWED_ORIGIN\` set to the exact frontend origin.

## Deploy

The repository root contains \`wrangler.toml\` and already specifies the Worker entrypoint, D1 binding and database ID. From the repository root, deploy with:

\`\`\`bash
npx wrangler deploy
\`\`\`

Before deployment, verify the Worker name, D1 binding, secrets and allowed frontend origin in Cloudflare.

## Important limitations

This is a single-owner prototype login, not a complete multi-user identity system. Sessions expire after 30 minutes. Logout in the current Worker is stateless: the frontend must discard the token, and it remains valid until expiry. Add distributed login rate limiting, account recovery, audit logs and a security review before exposing it to real client information.

The current FreelancePilot browser UI still stores its records in local browser storage. A successful API login does not yet migrate those records to D1 or automatically sync the UI with the API. Keep the data-local notice visible until the frontend CRUD integration is implemented and tested.

Payment records are manual only. Razorpay is not integrated; never infer payment from a browser redirect. Verify signed Razorpay webhooks server-side before marking a payment paid.

Gmail, AI providers, automated job discovery, project execution, invoices and payment collection are not connected. No emails or payments are sent by this Worker.


## Client lifecycle and Razorpay (migration 0007)

Apply the new additive migration before deploying the updated Worker:

`npx wrangler d1 migrations apply freelancepilot-db --remote`

The migration adds reply classification, project delivery/progress fields, invoice fields, an activity log, and idempotent webhook-event storage. It does not delete existing opportunities, proposals, clients, projects or payments.

### Razorpay setup

Add these **Worker secrets** in Cloudflare (never put them in the repository or browser):
- `RAZORPAY_KEY_ID`
- `RAZORPAY_KEY_SECRET`
- `RAZORPAY_WEBHOOK_SECRET`

The authenticated endpoint `POST /api/payments/:id/razorpay-link` creates or reuses an INR payment link for an existing payment record. Configure a Razorpay webhook to call:

`https://freelancepilot-api.qtx1356.workers.dev/api/razorpay/webhook`

Subscribe to `payment_link.paid`. The Worker validates `x-razorpay-signature`, de-duplicates event IDs, and only then marks the matching payment as Paid. A browser redirect or opening a payment link never marks a payment as paid.

### Activity and replies

- `GET /api/activity` returns the latest recorded activity.
- Gmail reply checking classifies a reply as positive, negative, question, or needs_review. This is a triage hint only; it never starts a project or commits to scope, price or deadlines.
- Project delivery URL and progress notes are stored on the project record.
- Starting client work still requires the owner's explicit approval and agreed scope, price and deadline.


## AI-assisted project deliverables

The Worker binds Cloudflare Workers AI as `env.AI` using the `[ai]` section in `wrangler.toml`. An optional `OPENAI_API_KEY` Worker secret can be used instead; `OPENAI_MODEL` optionally selects the model (default: `gpt-4.1-mini`). The project workspace exposes **Generate work output** for approved tasks. Generated content is saved in the `project_artifacts` D1 table and the task moves to **Review**; it is not sent to the client automatically.

AI inference may incur Cloudflare or provider usage charges. Generation is user-triggered in this version; it is not scheduled. Review every generated artifact and verify facts, links, functionality and client requirements before delivery.
