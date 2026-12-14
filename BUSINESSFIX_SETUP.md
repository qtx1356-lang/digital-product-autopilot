# BusinessFix AI — secure integration setup

## Current endpoints

- Dashboard currently pinned by the owner: https://0a4fa3e7.businessfix-ai-preview.pages.dev/
- BusinessFix API Worker: https://businessfix-ai-api.sanjivsinha06.workers.dev
- Google OAuth authorized redirect URI: https://businessfix-ai-api.sanjivsinha06.workers.dev/oauth/google/callback
- Meta WhatsApp webhook URL: https://businessfix-ai-api.sanjivsinha06.workers.dev/webhooks/whatsapp
- Razorpay webhook URL: https://businessfix-ai-api.sanjivsinha06.workers.dev/api/razorpay/webhook

The dashboard URL above is a deployment-specific Pages URL. Cloudflare Pages does not allow the content of an existing deployment-specific URL to be replaced in place. Keep it unchanged; a new dashboard build requires a new deployment URL or use of the project's stable Pages domain.

## Cloudflare Worker secrets

Set secrets in the `businessfix-ai-api` Worker under **Settings → Variables and Secrets**. Do not commit secret values to GitHub or paste them into chat.

### Gmail

Required secrets:
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GOOGLE_TOKEN_ENCRYPTION_KEY` — use a long random secret for encrypting the stored Gmail refresh token.

Google OAuth setup:
1. Create a Web application OAuth client.
2. Add the exact authorized redirect URI above.
3. Enable the Gmail API.
4. Grant the application the scopes `https://www.googleapis.com/auth/gmail.send` and `https://www.googleapis.com/auth/gmail.readonly`.
5. After the dashboard cloud connection is available, sign in and connect the intended Gmail account.

The owner login/session secrets already exist in the Worker: `APP_LOGIN_PASSWORD` and `SESSION_SIGNING_KEY`. Do not replace them during routine setup.

### WhatsApp Cloud API

Required secrets:
- `WHATSAPP_ACCESS_TOKEN`
- `WHATSAPP_PHONE_NUMBER_ID`
- `WHATSAPP_TEMPLATE_NAME` — the exact approved Meta template name.
- `WHATSAPP_VERIFY_TOKEN` — choose a long random verification token and use the same value in Meta's webhook configuration.
- `WHATSAPP_APP_SECRET` — Meta app secret used to validate `X-Hub-Signature-256`.

In Meta's app webhook configuration:
1. Set the callback URL to the WhatsApp webhook URL above.
2. Enter the same `WHATSAPP_VERIFY_TOKEN`.
3. Subscribe to the WhatsApp `messages` webhook field to receive delivery status callbacks.
4. Use an approved message template and send only to recipients with recorded opt-in.

### Razorpay

Required secrets:
- `RAZORPAY_KEY_ID`
- `RAZORPAY_KEY_SECRET`
- `RAZORPAY_WEBHOOK_SECRET`

In Razorpay's webhook settings:
1. Set the webhook URL to the Razorpay webhook URL above.
2. Use the same webhook secret stored in `RAZORPAY_WEBHOOK_SECRET`.
3. Subscribe to `payment_link.paid`.

## Automation and approval safeguards

- Business discovery uses DuckDuckGo HTML first and Bing RSS as fallback; no Tavily or paid search API key is required.
- Business discovery is scheduled for 02:00 and 14:00 UTC.
- Gmail reply/bounce checks run during scheduled autopilot cycles when Gmail is connected.
- Email proposals remain owner-approved before sending.
- WhatsApp sending requires verified opt-in and an approved template.
- Project scope, price and deadline require client agreement before project execution.
- Razorpay payment links are created only from an owner-authorized payment action.
- The integration status endpoint reports readiness booleans only; it never returns secret values.

## Current live readiness snapshot

At the time this setup guide was added:
- The dedicated BusinessFix Worker and D1 database are deployed and bound.
- The D1 schema and channel-event indexes are present.
- The Worker cron schedules are configured.
- Google OAuth, Meta WhatsApp and Razorpay credentials are not yet configured in the BusinessFix Worker.
- No Gmail connection or business leads have yet been recorded in the BusinessFix database.
- The existing dashboard deployment remains the local-browser preview. The newer cloud-connect UI is in the repository, but cannot be published to the pinned deployment-specific URL in place.
