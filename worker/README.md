# FreelancePilot API (Cloudflare Worker + D1)

This backend foundation adds health checks and a short-lived, revocable login session. It is on the feature branch and is not deployed automatically.

## Safety and scope

- Uses the existing D1 database through the \`DB\` binding.
- Creates only one additional table: \`freelancepilot_sessions\`.
- Does not alter or delete the existing \`clients\`, \`opportunities\`, \`payments\`, \`projects\`, or \`proposals\` tables.
- Stores an HMAC-SHA256 digest of each random session token in D1.
- Session lifetime is 30 minutes.
- No client-data CRUD endpoints are exposed yet. Inspect the existing five table schemas before connecting application records.

## Endpoints

- \`GET /health\` — checks Worker and D1 connectivity.
- \`POST /auth/login\` — accepts JSON \`{"password":"..."}\` and returns a short-lived bearer token.
- \`GET /auth/session\` — validates a bearer session token.
- \`POST /auth/logout\` — revokes the bearer token.

## Cloudflare configuration

In Worker **Settings → Variables and Secrets**, add these as **Secrets**:

- \`APP_LOGIN_PASSWORD\` — a unique, high-entropy workspace password. Do not reuse an email, GitHub, or Cloudflare password.
- \`SESSION_SIGNING_KEY\` — a separate random secret of at least 32 characters. Never commit or share it.

The D1 binding must be named exactly \`DB\` and point to the intended \`freelancepilot-db\` database. Keep \`ALLOWED_ORIGIN\` or \`ALLOWED_ORIGINS\` restricted to the exact Pages origin hosting FreelancePilot.

## Deploy

From the repository root:

\`\`\`bash
npx wrangler deploy --config worker/wrangler.toml
\`\`\`

Before deployment, verify the Worker name, D1 database ID, binding name, secrets and allowed frontend origin in Cloudflare.

## Important limitations

This is a single-owner prototype login, not a complete multi-user identity system. Sessions expire after 30 minutes. Add distributed login rate limiting, account recovery, audit logs and a security review before exposing it to real client information. The frontend must validate the session and send the bearer token with protected API calls before real data is connected.

Payment records remain manual. Razorpay is not integrated; never infer payment from a browser redirect. Verify signed Razorpay webhooks server-side before marking a payment paid.

Gmail, AI providers, automated job discovery, project execution, invoices and payment collection are not connected. No emails or payments are sent by this Worker.
