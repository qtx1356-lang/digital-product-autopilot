# FreelancePilot API (Cloudflare Worker + D1)

This backend foundation is kept on the feature branch and is not deployed automatically. The D1 binding is named `DB`.

## Endpoints

- `GET /health` — public health check.
- `POST /auth/login` — accepts a JSON body with a password and returns a short-lived signed session token.
- `GET /auth/session` — validates a bearer session token.
- `POST /auth/logout` — client-side logout acknowledgement; discard the token in the browser.
- `GET /api/{opportunities|proposals|clients|projects|payments}` — list up to 200 records.
- `GET /api/{resource}/{id}` — retrieve one record.
- `POST /api/{resource}` — create a record.
- `PATCH /api/{resource}/{id}` — update allowed fields.
- `DELETE /api/{resource}/{id}` — delete a record.

All API data routes require a signed session token in `Authorization: Bearer <session>`. The login endpoint checks a server-side password and issues a 30-minute HMAC-SHA256 token. The token must be held in browser memory only, not localStorage, sessionStorage, source control, or a URL.

## Cloudflare configuration

Set these as **Worker secrets** in the Cloudflare dashboard (Settings → Variables and Secrets → Add → Secret):

- `APP_LOGIN_PASSWORD` — a unique, high-entropy login password. Do not reuse an email, GitHub, or Cloudflare password.
- `SESSION_SIGNING_KEY` — a separate random secret of at least 32 bytes. Do not share it or commit it.

Keep `ALLOWED_ORIGIN` set to the exact Pages origin. The D1 binding must remain `DB` and point to the intended `freelancepilot-db` database.

Zero Trust is optional for this design; no card details or paid Zero Trust activation are needed. Do not enable deployment until the secrets have been configured and the frontend login flow has been implemented and tested.

## Important security limitations

This is a single-owner prototype login, not a complete multi-user identity system. Sessions expire after 30 minutes and require another login. A bearer session held in browser memory can still be exposed by malicious browser extensions or cross-site scripting; use a strict Content Security Policy and avoid untrusted scripts. This version does not yet include distributed login rate limiting, account recovery, per-user roles, audit logs, or session revocation. Add rate limiting before exposing the login endpoint publicly, and do not store sensitive client or payment data until the complete application security review is finished.

Payment records are manual only. Razorpay is not integrated; payment status must never be inferred from a browser redirect. Verify signed Razorpay webhooks on the server before marking a payment paid.

Gmail, AI providers, automated job discovery, project execution, invoices and payment collection are not connected. No emails or payments are sent by this Worker.
