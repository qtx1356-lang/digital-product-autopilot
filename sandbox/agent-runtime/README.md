# Agent Factory isolated execution runner

This is a separate, private Cloudflare Worker intended to run untrusted JavaScript agent code inside a per-run Cloudflare Container. It is not wired into the production BusinessFix Worker yet.

## Architecture

- Main Worker authenticates the owner/customer, checks tenant and immutable release permissions, and calls this runner through a Cloudflare service binding.
- Runner requires a separate high-entropy `AGENT_SANDBOX_TOKEN`; do not reuse `AGENT_FACTORY_CREDENTIAL_PEPPER` or any other secret.
- Sandbox identity is a SHA-256-derived name of tenant + run + immutable agent version. The clear identifiers are never used as the Durable Object name.
- Each run starts a fresh container, disables Internet access, stages only bounded agent source and task input, runs a fixed harness, validates bounded JSON output, and destroys the container.
- The exact code body is checked against the SHA-256 digest supplied from its immutable release record. The Durable Object caches the result for 24 hours and rejects reuse of the same run identity with changed code or input.
- The harness does not expose Node APIs, process, filesystem, network, timers or credentials to agent code. Node's `vm` is defense-in-depth only; the Cloudflare microVM is the isolation boundary.
- No generated agent code is evaluated inside the main Worker.

## Endpoint

`POST /internal/run` (service binding only; `workers_dev=false`, preview URLs disabled)

Required JSON:
- `tenantId`, `runId`, `agentVersionId`: opaque IDs matching `[A-Za-z0-9_-]{1,100}`
- `code`: JavaScript function body, 1–16,384 characters; it must return a non-empty string
- `codeSha256`: SHA-256 hex digest of the exact UTF-8 code body, taken from the immutable release record
- `input`: plain text, 1–4,000 characters

Request must include `Authorization: Bearer <AGENT_SANDBOX_TOKEN>`.

## Local checks

From this directory:
```sh
node --experimental-default-type=module --test policy.test.mjs harness.test.mjs
node --check worker.js
```

Local harness tests exercise the Node VM boundary. A real Cloudflare container integration test still requires Docker + Workers Paid + a staging deployment.

## Staging setup still required

1. Confirm Workers Paid / Containers availability and review current instance pricing.
2. Generate a unique 32+ character runner token and set it as `AGENT_SANDBOX_TOKEN` on this Worker only.
3. Deploy this Worker as a separate staging service; it has no public Workers.dev or preview hostname.
4. Add a Cloudflare service binding from the main Worker after staging is verified.
5. Keep container Internet disabled. Do not add outbound destinations or credentials.
6. Only then add the authenticated main-Worker execution route and persist sandbox run metadata.

No live deployment, paid resource creation, or secret provisioning is performed by this change.
