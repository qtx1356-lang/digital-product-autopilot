import { decryptOAuthTokenBundle, encryptOAuthTokenBundle, normalizeOAuthRefreshResponse } from "./agent-factory-oauth.js";

export const YOUTUBE_REFRESH_WINDOW_MS = 45 * 60 * 1000;
const REFRESH_LEASE_MS = 3 * 60 * 1000;

export function shouldRefreshYouTubeToken(expiresAt, now = Date.now(), force = false) {
  if (force) return true;
  const expiry = Date.parse(String(expiresAt || ""));
  return Number.isFinite(expiry) && expiry <= now + YOUTUBE_REFRESH_WINDOW_MS;
}

export async function refreshYouTubeConnection(env, {
  force = false,
  now = Date.now(),
  fetchImpl = fetch
} = {}) {
  if (!env?.DB || !env.YOUTUBE_CLIENT_ID || !env.YOUTUBE_CLIENT_SECRET || !env.AGENT_FACTORY_OAUTH_ENCRYPTION_KEY) {
    return { ok:false, status:"not_configured", message:"YouTube automatic refresh is not configured." };
  }

  let connection;
  try {
    connection = await env.DB.prepare("SELECT provider,status,expires_at,token_bundle_ciphertext,token_iv,key_version FROM af_platform_connections WHERE provider='youtube' LIMIT 1").first();
  } catch {
    return { ok:false, status:"migration_required", message:"Apply migrations 0027, 0028 and 0030 to enable YouTube token refresh." };
  }
  if (!connection || !["connected","expired"].includes(connection.status)) {
    return { ok:false, status:"not_due", message:"No refreshable YouTube connection exists." };
  }
  if (!shouldRefreshYouTubeToken(connection.expires_at,now,force)) {
    return { ok:true, status:"not_due", expires_at:connection.expires_at || null };
  }
  if (!connection.token_bundle_ciphertext) {
    return { ok:false, status:"action_required", message:"Reconnect YouTube to restore encrypted credentials." };
  }

  const leaseNow = new Date(now).toISOString();
  const leaseUntil = new Date(now + REFRESH_LEASE_MS).toISOString();
  let lease;
  try {
    lease = await env.DB.prepare("UPDATE af_platform_connections SET refresh_lock_until=? WHERE provider='youtube' AND status IN ('connected','expired') AND (refresh_lock_until IS NULL OR refresh_lock_until<=?)")
      .bind(leaseUntil,leaseNow).run();
  } catch {
    return { ok:false, status:"migration_required", message:"Apply migration 0030 to enable safe refresh locking." };
  }
  if (Number(lease?.meta?.changes || 0) !== 1) return { ok:true, status:"already_running" };

  try {
    // Reload only after acquiring the lease so a delayed invocation never refreshes a stale token bundle.
    connection = await env.DB.prepare("SELECT provider,status,expires_at,token_bundle_ciphertext,token_iv,key_version FROM af_platform_connections WHERE provider='youtube' AND refresh_lock_until=? LIMIT 1").bind(leaseUntil).first();
    if (!connection?.token_bundle_ciphertext) {
      await env.DB.prepare("UPDATE af_platform_connections SET refresh_lock_until=NULL,updated_at=CURRENT_TIMESTAMP WHERE provider='youtube' AND refresh_lock_until=?").bind(leaseUntil).run();
      return { ok:false, status:"action_required", message:"The YouTube connection changed while refresh was starting. Recheck the connection." };
    }
    if (!shouldRefreshYouTubeToken(connection.expires_at,now,force)) {
      await env.DB.prepare("UPDATE af_platform_connections SET refresh_lock_until=NULL,updated_at=CURRENT_TIMESTAMP WHERE provider='youtube' AND refresh_lock_until=?").bind(leaseUntil).run();
      return { ok:true, status:"not_due", expires_at:connection.expires_at || null };
    }
    const previous = await decryptOAuthTokenBundle(connection,env.AGENT_FACTORY_OAUTH_ENCRYPTION_KEY);
    if (!previous.refresh_token) {
      await env.DB.prepare("UPDATE af_platform_connections SET status='action_required',refresh_lock_until=NULL,updated_at=CURRENT_TIMESTAMP WHERE provider='youtube' AND refresh_lock_until=?").bind(leaseUntil).run();
      return { ok:false, status:"action_required", message:"Reconnect YouTube and grant offline access." };
    }

    const form = new URLSearchParams({
      grant_type:"refresh_token",
      refresh_token:previous.refresh_token,
      client_id:env.YOUTUBE_CLIENT_ID,
      client_secret:env.YOUTUBE_CLIENT_SECRET
    });
    const response = await fetchImpl("https://oauth2.googleapis.com/token",{
      method:"POST",
      headers:{"content-type":"application/x-www-form-urlencoded"},
      body:form,
      signal:AbortSignal.timeout(12000)
    });
    const raw = await response.text();
    if (raw.length > 16000) throw new Error("Provider refresh response exceeded the allowed size.");
    let body;
    try { body = JSON.parse(raw); } catch { throw new Error("Provider returned an invalid refresh response."); }

    if (!response.ok) {
      if (body?.error === "invalid_grant") {
        await env.DB.prepare("UPDATE af_platform_connections SET status='action_required',refresh_lock_until=NULL,updated_at=CURRENT_TIMESTAMP WHERE provider='youtube' AND refresh_lock_until=?").bind(leaseUntil).run();
        return { ok:false, status:"action_required", message:"YouTube refresh token was revoked or expired. Reconnect the account." };
      }
      throw new Error("YouTube rejected the token refresh request.");
    }

    const refreshed = normalizeOAuthRefreshResponse(body,previous);
    const tokenBundle = {
      ...refreshed,
      issued_at:new Date(now).toISOString(),
      expires_at:new Date(now + refreshed.expires_in * 1000).toISOString()
    };
    const encrypted = await encryptOAuthTokenBundle(tokenBundle,env.AGENT_FACTORY_OAUTH_ENCRYPTION_KEY);
    const saved = await env.DB.prepare("UPDATE af_platform_connections SET status='connected',granted_scopes_json=?,expires_at=?,last_verified_at=CURRENT_TIMESTAMP,token_bundle_ciphertext=?,token_iv=?,key_version=?,refresh_lock_until=NULL,updated_at=CURRENT_TIMESTAMP WHERE provider='youtube' AND refresh_lock_until=? AND status IN ('connected','expired')")
      .bind(JSON.stringify(refreshed.scope),tokenBundle.expires_at,encrypted.ciphertext,encrypted.iv,encrypted.key_version,leaseUntil).run();
    if (Number(saved?.meta?.changes || 0) !== 1) {
      return { ok:false, status:"lease_lost", message:"The YouTube connection changed during refresh. No credentials were written; reconnect or retry if needed." };
    }
    return { ok:true, status:"refreshed", expires_at:tokenBundle.expires_at };
  } catch (error) {
    try {
      await env.DB.prepare("UPDATE af_platform_connections SET refresh_lock_until=NULL,updated_at=CURRENT_TIMESTAMP WHERE provider='youtube' AND refresh_lock_until=?").bind(leaseUntil).run();
    } catch {}
    return { ok:false, status:"retryable_error", message:String(error?.message || "YouTube refresh failed.").slice(0,180) };
  }
}
