const SESSION_TTL_SECONDS = 30 * 60;
const DEFAULT_ALLOWED_ORIGINS = ["https://digital-product-autopilot.pages.dev"];

function allowedOrigins(env) {
  const configured = env.ALLOWED_ORIGIN || env.ALLOWED_ORIGINS || DEFAULT_ALLOWED_ORIGINS.join(",");
  return new Set(configured.split(",").map((value) => value.trim()).filter(Boolean));
}
function corsHeaders(request, env) {
  const origin = request.headers.get("Origin") || "";
  const headers = new Headers({
    "Vary": "Origin",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400"
  });
  if (allowedOrigins(env).has(origin)) headers.set("Access-Control-Allow-Origin", origin);
  return headers;
}
function json(data, status, headers) {
  const result = new Headers(headers || {});
  result.set("Content-Type", "application/json; charset=utf-8");
  result.set("Cache-Control", "no-store");
  result.set("X-Content-Type-Options", "nosniff");
  return new Response(JSON.stringify(data), { status, headers: result });
}
function base64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}
async function digest(value) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}
async function safeEqual(a, b) {
  const [left, right] = await Promise.all([digest(a), digest(b)]);
  let difference = left.length ^ right.length;
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    difference |= (left.charCodeAt(i) || 0) ^ (right.charCodeAt(i) || 0);
  }
  return difference === 0;
}
async function sessionDigest(token, secret) {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(token));
  return Array.from(new Uint8Array(signature), (b) => b.toString(16).padStart(2, "0")).join("");
}
async function ensureSessionTable(db) {
  await db.prepare(
    "CREATE TABLE IF NOT EXISTS freelancepilot_sessions (token_hash TEXT PRIMARY KEY, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL)"
  ).run();
}
async function getSession(request, env) {
  const match = (request.headers.get("Authorization") || "").match(/^Bearer\s+([A-Za-z0-9_-]{32,})$/);
  if (!match || !env.SESSION_SIGNING_KEY) return null;
  const now = Math.floor(Date.now() / 1000);
  return await env.DB.prepare(
    "SELECT token_hash, expires_at FROM freelancepilot_sessions WHERE token_hash = ? AND expires_at > ?"
  ).bind(await sessionDigest(match[1], env.SESSION_SIGNING_KEY), now).first();
}
async function handle(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const headers = corsHeaders(request, env);
  const origin = request.headers.get("Origin");
  if (origin && !allowedOrigins(env).has(origin)) return json({ error: "Origin not allowed." }, 403, headers);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });

  if (path === "/health" && request.method === "GET") {
    try {
      await ensureSessionTable(env.DB);
      await env.DB.prepare("SELECT 1 AS ok").first();
      return json({ status: "ok", service: "freelancepilot-api", database: "connected" }, 200, headers);
    } catch {
      return json({ status: "error", error: "Database is not available. Check the DB binding." }, 503, headers);
    }
  }
  if (path === "/auth/login" && request.method === "POST") {
    if (!env.APP_LOGIN_PASSWORD || !env.SESSION_SIGNING_KEY) {
      return json({ error: "Authentication is not configured. Add APP_LOGIN_PASSWORD and SESSION_SIGNING_KEY as Worker secrets." }, 503, headers);
    }
    let body;
    try { body = await request.json(); } catch { return json({ error: "Invalid JSON body." }, 400, headers); }
    const password = typeof body.password === "string" ? body.password : "";
    if (!password || password.length > 256) return json({ error: "Enter your workspace password." }, 400, headers);
    if (!(await safeEqual(password, env.APP_LOGIN_PASSWORD))) return json({ error: "Incorrect workspace password." }, 401, headers);
    try {
      await ensureSessionTable(env.DB);
      const token = base64url(crypto.getRandomValues(new Uint8Array(32)));
      const now = Math.floor(Date.now() / 1000);
      const expiresAt = now + SESSION_TTL_SECONDS;
      await env.DB.prepare(
        "INSERT INTO freelancepilot_sessions (token_hash, created_at, expires_at) VALUES (?, ?, ?)"
      ).bind(await sessionDigest(token, env.SESSION_SIGNING_KEY), now, expiresAt).run();
      return json({ token, expiresAt, expiresIn: SESSION_TTL_SECONDS }, 200, headers);
    } catch {
      return json({ error: "Could not create a session. Check the DB binding and database permissions." }, 503, headers);
    }
  }
  if (path === "/auth/session" && request.method === "GET") {
    try {
      const session = await getSession(request, env);
      if (!session) return json({ authenticated: false }, 401, headers);
      return json({ authenticated: true, expiresAt: session.expires_at }, 200, headers);
    } catch {
      return json({ error: "Could not verify the session." }, 503, headers);
    }
  }
  if (path === "/auth/logout" && request.method === "POST") {
    try {
      const match = (request.headers.get("Authorization") || "").match(/^Bearer\s+([A-Za-z0-9_-]{32,})$/);
      if (match && env.SESSION_SIGNING_KEY) {
        await env.DB.prepare("DELETE FROM freelancepilot_sessions WHERE token_hash = ?")
          .bind(await sessionDigest(match[1], env.SESSION_SIGNING_KEY)).run();
      }
      return json({ success: true }, 200, headers);
    } catch {
      return json({ error: "Could not end the session." }, 503, headers);
    }
  }
  return json({ error: "Not found." }, 404, headers);
}
export default {
  async fetch(request, env) {
    try { return await handle(request, env); }
    catch { return json({ error: "Unexpected server error." }, 500, corsHeaders(request, env)); }
  }
};
