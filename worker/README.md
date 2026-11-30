# FreelancePilot API (Cloudflare Worker + D1)

This is an initial backend foundation. It is deliberately separate from the static Pages frontend and is not deployed automatically.

## Endpoints

- `GET /health` — public health check.
- `GET /api/{opportunities|proposals|clients|projects|payments}` — list up to 200 records.
- `GET /api/{resource}/{id}` — retrieve one record.
- `POST /api/{resource}` — create a record.
- `PATCH /api/{resource}/{id}` — update allowed fields.
- `DELETE /api/{resource}/{id}` — delete a record.

All `/api/*` routes require `Authorization: Bearer <API_TOKEN>`. Configure `API_TOKEN` as a Cloudflare Worker secret, never in source control or browser JavaScript. Set `ALLOWED_ORIGIN` to the exact Pages origin.

## Setup (after reviewing this branch)

1. Create a Cloudflare D1 database named `freelancepilot-db`.
2. Replace the placeholder `database_id` in `wrangler.toml` with the ID from your Cloudflare dashboard.
3. Apply the schema: `npx wrangler d1 execute freelancepilot-db --remote --file=worker/schema.sql`.
4. Set the API secret: `npx wrangler secret put API_TOKEN`.
5. Deploy only after the frontend is updated to call this API with an authenticated server-side/session design.

## Security and current limits

This API is a protected prototype, not production-ready account authentication. A single bearer secret is suitable only for controlled testing; do not embed it in the public Pages app. Before real client data is used, add per-user authentication, authorization and ownership columns, rate limiting, input validation, audit logging, and stricter CORS. Payment records are manual only. Razorpay is not integrated; payment status must never be inferred from a browser redirect. Verify signed Razorpay webhooks on the server before marking a payment paid.

Gmail, AI providers, automated job discovery, project execution, invoices and payment collection are not connected. No emails or payments are sent by this Worker.
