const EMAIL_PATTERN = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const ORDER_ID_PATTERN = /^[A-Za-z0-9_-]{8,80}$/;

function clean(value,max) {
  return String(value ?? "").trim().slice(0,max);
}

function toHex(bytes) {
  return Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2,"0")).join("");
}

async function sha256Hex(value) {
  return toHex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value)));
}

async function hmacHex(secret,value) {
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  return toHex(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(value)));
}

function assertPepper(pepper) {
  if(typeof pepper!=="string" || pepper.length<32) throw new Error("Buyer access protection is not configured.");
}

export function normalizeBuyerOrderEmail(value) {
  const email=String(value ?? "").trim().toLowerCase();
  if(email.length>254 || !EMAIL_PATTERN.test(email)) throw new Error("A valid buyer email address is required.");
  return email;
}

export function createOpaqueBuyerOrderToken() {
  const bytes=crypto.getRandomValues(new Uint8Array(32));
  let binary="";
  for(const byte of bytes) binary+=String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
}

export async function recordBuyerOrderAccessAttempt({db,orderId,email,ipAddress,pepper,now=new Date().toISOString(),windowSeconds=900,maxAttempts=5}) {
  if(!db?.prepare || typeof db.batch!=="function") throw new Error("Buyer access storage is unavailable.");
  assertPepper(pepper);
  const id=clean(orderId,80);
  if(!ORDER_ID_PATTERN.test(id)) throw new Error("A valid order ID is required.");
  const normalizedEmail=normalizeBuyerOrderEmail(email);
  const ip=clean(ipAddress,128) || "unknown";
  const windowStart=new Date(Date.parse(now)-Math.max(60,Math.min(3600,Number(windowSeconds)||900))*1000).toISOString();
  const scopes=["ip:"+ip,"email:"+normalizedEmail,"order:"+id];
  const hashes=await Promise.all(scopes.map(scope=>hmacHex(pepper,"agent-factory-buyer-access-rate:v1:"+scope)));
  const statements=[];
  for(const hash of hashes) {
    statements.push(db.prepare(`
      INSERT INTO af_order_access_rate_limits(scope_hash,window_started_at,attempts,updated_at)
      VALUES(?,?,1,?)
      ON CONFLICT(scope_hash) DO UPDATE SET
        attempts=CASE WHEN af_order_access_rate_limits.window_started_at <= ? THEN 1 ELSE af_order_access_rate_limits.attempts+1 END,
        window_started_at=CASE WHEN af_order_access_rate_limits.window_started_at <= ? THEN excluded.window_started_at ELSE af_order_access_rate_limits.window_started_at END,
        updated_at=excluded.updated_at
    `).bind(hash,now,now,windowStart,windowStart));
    statements.push(db.prepare("SELECT attempts FROM af_order_access_rate_limits WHERE scope_hash=? LIMIT 1").bind(hash));
  }
  const results=await db.batch(statements);
  const attempts=[1,3,5].map(index=>Number(results?.[index]?.results?.[0]?.attempts)||0);
  return {allowed:attempts.every(count=>count<=Math.max(1,Math.min(20,Number(maxAttempts)||5))),attempts};
}

export async function recordBuyerOrderVerificationAttempt({db,orderId,ipAddress,pepper,now=new Date().toISOString(),windowSeconds=900,maxAttempts=12}) {
  if(!db?.prepare || typeof db.batch!=="function") throw new Error("Buyer access storage is unavailable.");
  assertPepper(pepper);
  const id=clean(orderId,80);
  if(!ORDER_ID_PATTERN.test(id)) throw new Error("A valid order ID is required.");
  const ip=clean(ipAddress,128) || "unknown";
  const windowStart=new Date(Date.parse(now)-Math.max(60,Math.min(3600,Number(windowSeconds)||900))*1000).toISOString();
  const scopes=["verify-ip:"+ip,"verify-order:"+id];
  const hashes=await Promise.all(scopes.map(scope=>hmacHex(pepper,"agent-factory-buyer-access-rate:v1:"+scope)));
  const statements=[];
  for(const hash of hashes) {
    statements.push(db.prepare(`
      INSERT INTO af_order_access_rate_limits(scope_hash,window_started_at,attempts,updated_at)
      VALUES(?,?,1,?)
      ON CONFLICT(scope_hash) DO UPDATE SET
        attempts=CASE WHEN af_order_access_rate_limits.window_started_at <= ? THEN 1 ELSE af_order_access_rate_limits.attempts+1 END,
        window_started_at=CASE WHEN af_order_access_rate_limits.window_started_at <= ? THEN excluded.window_started_at ELSE af_order_access_rate_limits.window_started_at END,
        updated_at=excluded.updated_at
    `).bind(hash,now,now,windowStart,windowStart));
    statements.push(db.prepare("SELECT attempts FROM af_order_access_rate_limits WHERE scope_hash=? LIMIT 1").bind(hash));
  }
  const results=await db.batch(statements);
  const attempts=[1,3].map(index=>Number(results?.[index]?.results?.[0]?.attempts)||0);
  return {allowed:attempts.every(count=>count<=Math.max(1,Math.min(30,Number(maxAttempts)||12))),attempts};
}

export async function createBuyerOrderAccessChallenge({db,orderId,email,token,pepper,now=new Date().toISOString(),ttlSeconds=900}) {
  if(!db?.prepare || typeof db.batch!=="function") throw new Error("Buyer access storage is unavailable.");
  assertPepper(pepper);
  const id=clean(orderId,80);
  if(!ORDER_ID_PATTERN.test(id)) throw new Error("A valid order ID is required.");
  const normalizedEmail=normalizeBuyerOrderEmail(email);
  const rawToken=clean(token,100);
  if(!TOKEN_PATTERN.test(rawToken)) throw new Error("A cryptographically random buyer access token is required.");
  const order=await db.prepare("SELECT id FROM af_orders WHERE id=? AND lower(trim(customer_email))=? AND agent_id IS NOT NULL LIMIT 1").bind(id,normalizedEmail).first();
  if(!order) return {created:false};
  const challengeId=crypto.randomUUID();
  const tokenHash=await sha256Hex(rawToken);
  const emailScopeHash=await hmacHex(pepper,"agent-factory-buyer-email:v1:"+normalizedEmail);
  const ttl=Math.max(300,Math.min(1800,Number(ttlSeconds)||900));
  const expiresAt=new Date(Date.parse(now)+ttl*1000).toISOString();
  await db.batch([
    db.prepare("UPDATE af_order_access_challenges SET invalidated_at=? WHERE order_id=? AND consumed_at IS NULL AND invalidated_at IS NULL").bind(now,id),
    db.prepare("INSERT INTO af_order_access_challenges(id,order_id,email_scope_hash,token_hash,created_at,expires_at) VALUES(?,?,?,?,?,?)")
      .bind(challengeId,id,emailScopeHash,tokenHash,now,expiresAt)
  ]);
  return {created:true,challengeId,expiresAt};
}

export async function invalidateBuyerOrderAccessChallenge({db,challengeId,now=new Date().toISOString()}) {
  if(!db?.prepare) throw new Error("Buyer access storage is unavailable.");
  const id=clean(challengeId,80);
  if(!id) return false;
  const result=await db.prepare("UPDATE af_order_access_challenges SET invalidated_at=? WHERE id=? AND consumed_at IS NULL AND invalidated_at IS NULL")
    .bind(now,id).run();
  return Number(result?.meta?.changes ?? result?.changes ?? 0)===1;
}

export async function exchangeBuyerOrderAccessChallenge({db,orderId,token,pepper,now=new Date().toISOString(),sessionTtlSeconds=43200}) {
  if(!db?.prepare || typeof db.batch!=="function") throw new Error("Buyer access storage is unavailable.");
  assertPepper(pepper);
  const id=clean(orderId,80);
  const rawToken=clean(token,100);
  if(!ORDER_ID_PATTERN.test(id) || !TOKEN_PATTERN.test(rawToken)) return {authenticated:false};
  const tokenHash=await sha256Hex(rawToken);
  const challenge=await db.prepare("SELECT id FROM af_order_access_challenges WHERE order_id=? AND token_hash=? AND consumed_at IS NULL AND invalidated_at IS NULL AND expires_at>? LIMIT 1")
    .bind(id,tokenHash,now).first();
  if(!challenge) return {authenticated:false};
  const sessionId=crypto.randomUUID();
  const sessionToken=createOpaqueBuyerOrderToken();
  const sessionHash=await sha256Hex(sessionToken);
  const ttl=Math.max(900,Math.min(86400,Number(sessionTtlSeconds)||43200));
  const expiresAt=new Date(Date.parse(now)+ttl*1000).toISOString();
  const results=await db.batch([
    db.prepare("UPDATE af_order_access_challenges SET consumed_at=?,consumed_session_id=? WHERE id=? AND order_id=? AND token_hash=? AND consumed_at IS NULL AND invalidated_at IS NULL AND expires_at>?")
      .bind(now,sessionId,challenge.id,id,tokenHash,now),
    db.prepare(`
      INSERT INTO af_order_buyer_sessions(id,order_id,email_scope_hash,session_token_hash,created_at,expires_at,last_seen_at)
      SELECT ?,order_id,email_scope_hash,?,?,?,? FROM af_order_access_challenges
      WHERE id=? AND consumed_session_id=? AND consumed_at=?
    `).bind(sessionId,sessionHash,now,expiresAt,now,challenge.id,sessionId,now)
  ]);
  const changed=Number(results?.[0]?.meta?.changes ?? results?.[0]?.changes ?? 0);
  const inserted=Number(results?.[1]?.meta?.changes ?? results?.[1]?.changes ?? 0);
  if(changed!==1 || inserted!==1) return {authenticated:false};
  return {authenticated:true,sessionToken,expiresAt};
}

export async function getVerifiedBuyerOrder({db,orderId,sessionToken,pepper,now=new Date().toISOString()}) {
  if(!db?.prepare) throw new Error("Buyer access storage is unavailable.");
  assertPepper(pepper);
  const id=clean(orderId,80);
  const token=clean(sessionToken,100);
  if(!ORDER_ID_PATTERN.test(id) || !TOKEN_PATTERN.test(token)) return null;
  const sessionHash=await sha256Hex(token);
  const row=await db.prepare(`
    SELECT o.id,o.product_title,o.billing_type,o.amount_minor,o.currency,o.status,o.created_at,o.updated_at,o.expires_at,
      o.paid_at,o.cancelled_at,o.refunded_at,o.product_snapshot_json,o.commercial_terms_json,
      s.email_scope_hash,o.customer_email
    FROM af_orders o JOIN af_order_buyer_sessions s ON s.order_id=o.id
    WHERE o.id=? AND s.session_token_hash=? AND s.revoked_at IS NULL AND s.expires_at>?
    LIMIT 1
  `).bind(id,sessionHash,now).first();
  if(!row) return null;
  const expectedEmailHash=await hmacHex(pepper,"agent-factory-buyer-email:v1:"+normalizeBuyerOrderEmail(row.customer_email));
  if(expectedEmailHash!==row.email_scope_hash) return null;
  await db.prepare("UPDATE af_order_buyer_sessions SET last_seen_at=? WHERE session_token_hash=? AND revoked_at IS NULL").bind(now,sessionHash).run();
  const events=await db.prepare("SELECT event_type,from_status,to_status,created_at FROM af_order_events WHERE order_id=? ORDER BY created_at ASC,id ASC LIMIT 100").bind(id).all();
  const entitlement=await db.prepare("SELECT status,billing_type,created_at,revoked_at FROM af_order_entitlements WHERE order_id=? LIMIT 1").bind(id).first();
  let productSnapshot={},commercialTerms={};
  try { productSnapshot=JSON.parse(row.product_snapshot_json||"{}"); } catch {}
  try { commercialTerms=JSON.parse(row.commercial_terms_json||"{}"); } catch {}
  return {
    order:{
      id:row.id,product_title:row.product_title,billing_type:row.billing_type,
      amount_minor:row.amount_minor,currency:row.currency,status:row.status,
      created_at:row.created_at,updated_at:row.updated_at,expires_at:row.expires_at,
      paid_at:row.paid_at,cancelled_at:row.cancelled_at,refunded_at:row.refunded_at,
      product_snapshot:productSnapshot,commercial_terms:commercialTerms
    },
    entitlement:entitlement ? {status:entitlement.status,billing_type:entitlement.billing_type,created_at:entitlement.created_at,revoked_at:entitlement.revoked_at} : null,
    events:(events.results||[]).map(event=>({
      event_type:event.event_type,from_status:event.from_status,to_status:event.to_status,created_at:event.created_at
    }))
  };
}

export async function revokeBuyerOrderAccessSession({db,orderId,sessionToken,pepper,now=new Date().toISOString()}) {
  if(!db?.prepare) throw new Error("Buyer access storage is unavailable.");
  assertPepper(pepper);
  const id=clean(orderId,80),token=clean(sessionToken,100);
  if(!ORDER_ID_PATTERN.test(id) || !TOKEN_PATTERN.test(token)) return false;
  const tokenHash=await sha256Hex(token);
  const result=await db.prepare("UPDATE af_order_buyer_sessions SET revoked_at=? WHERE order_id=? AND session_token_hash=? AND revoked_at IS NULL")
    .bind(now,id,tokenHash).run();
  return Number(result?.meta?.changes ?? result?.changes ?? 0)===1;
}
