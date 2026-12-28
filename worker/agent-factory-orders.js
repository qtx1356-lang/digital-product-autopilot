import { normalizeAgentFactoryCommercialTerms } from "./agent-factory-commercial-terms.js";

const ORDER_STATUSES = Object.freeze(["draft","awaiting_payment","payment_failed","paid","cancelled","expired","refunded"]);
const TRANSITIONS = Object.freeze({
  draft: ["awaiting_payment","cancelled","expired"],
  awaiting_payment: ["payment_failed","paid","cancelled","expired"],
  payment_failed: ["awaiting_payment","paid","cancelled","expired"],
  paid: ["refunded"],
  cancelled: [],
  expired: [],
  refunded: []
});

function cleanText(value, max) {
  return String(value ?? "").trim().slice(0,max);
}

export function buildAgentFactoryOrderSnapshot({ listing, version, customerEmail, billingType, idempotencyKey, orderId, createdAt = new Date().toISOString() }) {
  if (!listing || listing.status !== "published") throw new Error("Only a published marketplace listing can be prepared for an order.");
  if (!version || !listing.agent_version_id || version.id !== listing.agent_version_id || version.agent_id !== listing.agent_id) {
    throw new Error("The order must reference the exact immutable release pinned to the published listing.");
  }
  const email = cleanText(customerEmail,254);
  if (email.length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(email)) throw new Error("A valid buyer email address is required.");
  const type = String(billingType || "");
  if (!["one_time","subscription"].includes(type)) throw new Error("Choose a supported billing type.");
  const rawAmount = type === "one_time" ? listing.one_time_price_minor : listing.monthly_price_minor;
  const amountMinor = Number(rawAmount);
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) throw new Error("The selected published price is unavailable.");
  const currency = cleanText(listing.currency || "INR",3).toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error("The published listing has an invalid currency.");
  const key = cleanText(idempotencyKey,128);
  if (key.length < 16 || !/^[A-Za-z0-9._:-]+$/.test(key)) throw new Error("A valid idempotency key is required.");
  const id = cleanText(orderId,80);
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(id)) throw new Error("A valid order ID is required.");
  let snapshot;
  try { snapshot = JSON.parse(version.snapshot_json || "{}"); } catch { throw new Error("The pinned release snapshot is invalid."); }
  const workflow = snapshot && typeof snapshot.workflow_json === "string"
    ? (()=>{ try{return JSON.parse(snapshot.workflow_json);}catch{return {};} })()
    : (snapshot?.workflow_json && typeof snapshot.workflow_json === "object" ? snapshot.workflow_json : {});
  const agent = snapshot?.agent && typeof snapshot.agent === "object" ? snapshot.agent : {};
  const terms = normalizeAgentFactoryCommercialTerms(workflow.commercial_terms);
  return Object.freeze({
    id,
    listing_id: String(listing.id),
    agent_id: String(listing.agent_id),
    agent_version_id: String(version.id),
    agent_version: cleanText(version.version,40),
    product_title: cleanText(listing.title,120),
    customer_email: email,
    billing_type: type,
    amount_minor: amountMinor,
    currency,
    status: "draft",
    idempotency_key: key,
    created_at: cleanText(createdAt,40),
    commercial_terms_snapshot: terms,
    product_snapshot: Object.freeze({
      agent_name: cleanText(agent.name || listing.title,120),
      summary: cleanText(listing.summary,1800),
      version: cleanText(version.version,40)
    })
  });
}

export function transitionAgentFactoryOrder({ currentStatus, nextStatus, actor }) {
  if (!ORDER_STATUSES.includes(currentStatus) || !ORDER_STATUSES.includes(nextStatus)) throw new Error("Unsupported order status.");
  if (!TRANSITIONS[currentStatus].includes(nextStatus)) throw new Error("This order status transition is not allowed.");
  if (nextStatus === "paid" && actor !== "verified_payment_provider") throw new Error("Only verified server-side payment confirmation can mark an order paid.");
  if (nextStatus === "refunded" && actor !== "authorized_owner") throw new Error("Only an authorized owner refund action can mark an order refunded.");
  if (["awaiting_payment","payment_failed","cancelled","expired"].includes(nextStatus) && !["system","buyer","authorized_owner"].includes(actor)) {
    throw new Error("This actor cannot perform the requested order transition.");
  }
  return Object.freeze({ status: nextStatus, previous_status: currentStatus });
}

export function agentFactoryOrderIdempotencyScope({ authenticatedBuyerId, idempotencyKey }) {
  const buyer = cleanText(authenticatedBuyerId,128);
  const key = cleanText(idempotencyKey,128);
  if (!buyer || key.length < 16 || !/^[A-Za-z0-9._:-]+$/.test(key)) throw new Error("A buyer-scoped idempotency identity is required.");
  return Object.freeze({ scope: "agent_marketplace_order", buyer_id: buyer, idempotency_key: key });
}
