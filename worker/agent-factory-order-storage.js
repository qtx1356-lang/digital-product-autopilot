import { buildAgentFactoryOrderSnapshot } from "./agent-factory-orders.js";
import { normalizePromotionAttributionId, promotionAttributionDimensions } from "./agent-factory-marketplace-attribution.js";

function clean(value, max) {
  return String(value ?? "").trim().slice(0,max);
}

async function hmacHex(secret, value) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), {name:"HMAC",hash:"SHA-256"}, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(signature), byte => byte.toString(16).padStart(2,"0")).join("");
}

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2,"0")).join("");
}

function stableFingerprintInput(order) {
  return JSON.stringify({
    listing_id: order.listing_id,
    agent_id: order.agent_id,
    agent_version_id: order.agent_version_id,
    billing_type: order.billing_type,
    amount_minor: order.amount_minor,
    currency: order.currency,
    product_title: order.product_title,
    product_snapshot: order.product_snapshot,
    commercial_terms_snapshot: order.commercial_terms_snapshot
  });
}

async function resolveOrderPromotionAttribution(db, listingId, supplied, now) {
  if (!supplied || typeof supplied !== "object" || Array.isArray(supplied)) return null;
  const queueId = normalizePromotionAttributionId(supplied.queueId);
  if (!queueId) return null;
  const campaign = await db.prepare("SELECT id,channel FROM af_promotion_queue WHERE id=? AND listing_id=? AND status='approved' AND publication_status='posted' LIMIT 1")
    .bind(queueId,listingId).first();
  if (!campaign) return null;
  const dimensions = promotionAttributionDimensions(campaign.channel);
  const source = clean(supplied.source,40).toLowerCase();
  const medium = clean(supplied.medium,40).toLowerCase().replace(/_/g,"-");
  const expectedMedium = String(dimensions?.medium || "").replace(/_/g,"-");
  if (!dimensions || source !== dimensions.source || medium !== expectedMedium) return null;
  return {queue_id:campaign.id,source:dimensions.source,medium:dimensions.medium,captured_at:now};
}

export async function createAgentFactoryOrderDraft({ db, listingId, customerEmail, billingType, idempotencyKey, pepper, promotionAttribution, now = new Date().toISOString() }) {
  if (!db?.prepare) throw new Error("Order storage is unavailable.");
  if (typeof pepper !== "string" || pepper.length < 32) throw new Error("Order identity protection is not configured.");
  const listingKey = clean(listingId,80);
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(listingKey)) throw new Error("A valid marketplace listing ID is required.");
  const email = clean(customerEmail,254).toLowerCase();
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(email)) throw new Error("A valid buyer email address is required.");
  const key = clean(idempotencyKey,128);
  if (key.length < 16 || !/^[A-Za-z0-9._:-]+$/.test(key)) throw new Error("A valid idempotency key is required.");

  const row = await db.prepare(`
    SELECT l.id,l.agent_id,l.title,l.summary,l.one_time_price_minor,l.monthly_price_minor,l.currency,l.status,l.agent_version_id,
           v.id AS version_id,v.version,v.snapshot_json
    FROM af_listings l
    JOIN af_agents a ON a.id=l.agent_id
    JOIN af_agent_versions v ON v.id=l.agent_version_id AND v.agent_id=l.agent_id
    WHERE l.id=? AND l.status='published'
    LIMIT 1
  `).bind(listingKey).first();
  if (!row) throw new Error("The published listing or its pinned immutable release was not found.");

  const orderId = crypto.randomUUID();
  const attribution = await resolveOrderPromotionAttribution(db,listingKey,promotionAttribution,now);
  const order = {...buildAgentFactoryOrderSnapshot({
    listing: {...row, agent_version_id:row.agent_version_id},
    version: {id:row.version_id,agent_id:row.agent_id,version:row.version,snapshot_json:row.snapshot_json},
    customerEmail:email,
    billingType,
    idempotencyKey:key,
    orderId,
    createdAt:now
  }),promotion_attribution:attribution};
  const buyerScopeHash = await hmacHex(pepper,"agent-factory-order-buyer:v1:"+email);
  const requestFingerprint = await sha256Hex(stableFingerprintInput(order));
  const productSnapshot = JSON.stringify(order.product_snapshot);
  const termsSnapshot = JSON.stringify(order.commercial_terms_snapshot);
  const orderSnapshot = JSON.stringify(order);

  await db.prepare(`
    INSERT OR IGNORE INTO af_orders
      (id,listing_id,customer_email,payment_provider,provider_reference,billing_type,amount_minor,currency,status,
       agent_id,agent_version_id,buyer_scope_hash,idempotency_key,request_fingerprint,product_title,
       product_snapshot_json,commercial_terms_json,order_snapshot_json,updated_at,expires_at,
       promotion_queue_id,attribution_source,attribution_medium,attribution_captured_at)
    VALUES (?,?,?,'not_selected',NULL,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `).bind(
    order.id,order.listing_id,email,order.billing_type,order.amount_minor,order.currency,"draft",
    order.agent_id,order.agent_version_id,buyerScopeHash,key,requestFingerprint,order.product_title,
    productSnapshot,termsSnapshot,orderSnapshot,now,new Date(Date.parse(now)+24*60*60*1000).toISOString(),
    attribution?.queue_id||null,attribution?.source||null,attribution?.medium||null,attribution?.captured_at||null
  ).run();

  const saved = await db.prepare("SELECT id,listing_id,customer_email,billing_type,amount_minor,currency,status,agent_id,agent_version_id,buyer_scope_hash,idempotency_key,request_fingerprint,product_title,product_snapshot_json,commercial_terms_json,order_snapshot_json,created_at,updated_at,expires_at,promotion_queue_id,attribution_source,attribution_medium,attribution_captured_at FROM af_orders WHERE buyer_scope_hash=? AND idempotency_key=? LIMIT 1")
    .bind(buyerScopeHash,key).first();
  if (!saved) throw new Error("The order draft could not be persisted.");
  if (saved.request_fingerprint !== requestFingerprint) throw new Error("This idempotency key was already used for a different order request.");
  return {
    order: {
      id:saved.id,listing_id:saved.listing_id,agent_id:saved.agent_id,agent_version_id:saved.agent_version_id,
      billing_type:saved.billing_type,amount_minor:saved.amount_minor,currency:saved.currency,status:saved.status,
      product_title:saved.product_title,product_snapshot:JSON.parse(saved.product_snapshot_json || "{}"),
      commercial_terms_snapshot:JSON.parse(saved.commercial_terms_json || "{}"),
      promotion_attribution:saved.promotion_queue_id?{queue_id:saved.promotion_queue_id,source:saved.attribution_source,medium:saved.attribution_medium,captured_at:saved.attribution_captured_at}:null,
      created_at:saved.created_at,updated_at:saved.updated_at,expires_at:saved.expires_at
    },
    reused:saved.id !== order.id,
    note:"Pre-payment order draft only. No checkout, charge, payment confirmation or product delivery was started."
  };
}
