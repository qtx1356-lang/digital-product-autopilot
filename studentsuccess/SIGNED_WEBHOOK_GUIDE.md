# Signed webhook integration guide

Status: implemented in the isolated development branch. The migration is committed but application to the preview database is not yet confirmed; Worker deployment and end-to-end verification are pending.

## Create an integration

Sign in to the workspace and call:

`POST /api/integrations`

JSON body:

```json
{"name":"Moodle production"}
```

The response contains an integration ID and a 64-character signing token. The token is returned once only. Store it in the source system's secret manager. The database stores only its SHA-256 hash.

## Send one learner event

Endpoint:

`POST /api/webhooks/{integration_id}/events`

JSON body example:

```json
{
  "learnerEmail": "learner@example.com",
  "eventType": "attendance_missed",
  "occurredAt": "2026-12-15T10:30:00.000Z",
  "metadata": {"courseCode":"DEMO-101"}
}
```

Supported event types: `activity`, `attendance_missed`, `onboarding_incomplete`, `renewal_due`, `payment_overdue`. Identify the learner by a tenant-local learner ID or email. The endpoint does not create learners.

Required headers:
- `Authorization: Bearer <signing-token>`
- `x-ss-timestamp: <10-digit Unix timestamp in seconds>`
- `x-ss-event-id: <unique source event ID, 8–160 safe characters>`
- `x-ss-signature: <64-character lowercase hex HMAC-SHA256>`

## Signature algorithm

1. Compute SHA-256 of the raw signing token. Treat the resulting 32 bytes as the HMAC key.
2. Construct the exact UTF-8 message: `{timestamp}.{eventId}.{exactRawRequestBody}`.
3. Compute HMAC-SHA256 with that key and send its lowercase hexadecimal digest in `x-ss-signature`.
4. Do not reformat JSON after signing. The signature covers the exact raw request body.

Requests outside a five-minute clock window are rejected. Event timestamps must be within the last 365 days and no more than five minutes in the future. Repeated event IDs for the same integration are acknowledged as duplicates and are not reprocessed. Payloads are limited to 16 KB measured as UTF-8 bytes. The receipt, event, audit and related learner/risk changes are processed in a single D1 batch transaction, so a failed statement rolls the whole batch back. Each event is scoped to the integration's tenant; cross-tenant learner IDs/emails do not resolve.

## Example signing code (Node.js)

```js
import { createHash, createHmac } from "node:crypto";

const token = process.env.STUDENTSUCCESS_WEBHOOK_TOKEN;
const timestamp = Math.floor(Date.now() / 1000).toString();
const eventId = crypto.randomUUID();
const body = JSON.stringify({
  learnerEmail: "learner@example.com",
  eventType: "activity",
  occurredAt: new Date().toISOString()
});
const key = createHash("sha256").update(token, "utf8").digest();
const signature = createHmac("sha256", key)
  .update(`${timestamp}.${eventId}.${body}`, "utf8")
  .digest("hex");

await fetch(process.env.STUDENTSUCCESS_WEBHOOK_URL, {
  method: "POST",
  headers: {
    "content-type": "application/json",
    authorization: `Bearer ${token}`,
    "x-ss-timestamp": timestamp,
    "x-ss-event-id": eventId,
    "x-ss-signature": signature
  },
  body
});
```

## Revoke an integration

Disable an integration immediately with the authenticated endpoint:

`POST /api/integrations/{integration_id}/revoke`

The operation is tenant-scoped and audited. The integrations panel provides a Revoke control for enabled integrations. A revoked token stops working immediately. To rotate a credential, create a replacement integration, switch the source system, then revoke the old integration.

## Security notes and remaining work

- Never put the signing token in browser code, source control, analytics, or logs.
- Integration creation and revocation are restricted to workspace owners/admins. The dashboard exposes a Revoke control; revocation is tenant-scoped and audited.
- This increment does not yet include per-integration quotas, automatic credential rotation, dead-letter retries, or connector-specific adapters.
- Do not connect real learner data until the Worker deployment, browser/API tests, tenant-isolation tests, data deletion/export, and privacy review are complete.
