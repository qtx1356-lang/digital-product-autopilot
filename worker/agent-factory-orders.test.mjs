import test from "node:test";
import assert from "node:assert/strict";
import { buildAgentFactoryOrderSnapshot, transitionAgentFactoryOrder, agentFactoryOrderIdempotencyScope } from "./agent-factory-orders.js";

const listing = {
  id:"listing-123", agent_id:"agent-123", agent_version_id:"version-123", status:"published",
  title:"Research Helper", summary:"Public-source research assistant",
  one_time_price_minor:120000, monthly_price_minor:9000, currency:"INR"
};
const version = {
  id:"version-123", agent_id:"agent-123", version:"1.2.0",
  snapshot_json:JSON.stringify({agent:{name:"Research Helper"},workflow_json:JSON.stringify({
    commercial_terms:{license:"Business use",support:"Email support",refunds:"Case review"}
  })})
};
const valid = () => buildAgentFactoryOrderSnapshot({
  listing,version,customerEmail:"buyer@example.com",billingType:"one_time",
  idempotencyKey:"buyer-order-request-0001",orderId:"order-12345678",
  createdAt:"2026-12-28T00:00:00.000Z"
});

test("creates an immutable order snapshot using only server-published price and pinned release",()=>{
  const order=valid();
  assert.equal(order.amount_minor,120000);
  assert.equal(order.currency,"INR");
  assert.equal(order.agent_version_id,"version-123");
  assert.equal(order.status,"draft");
  assert.equal(order.commercial_terms_snapshot.license,"Business use");
  assert.equal(Object.hasOwn(order.commercial_terms_snapshot,"refunds"),false);
  assert.equal(order.product_snapshot.version,"1.2.0");
  assert.equal(Object.isFrozen(order),true);
  assert.equal(Object.isFrozen(order.product_snapshot),true);
});

test("supports subscription amount from the published listing, not client input",()=>{
  const order=buildAgentFactoryOrderSnapshot({
    listing,version,customerEmail:"buyer@example.com",billingType:"subscription",
    idempotencyKey:"buyer-order-request-0002",orderId:"order-22345678"
  });
  assert.equal(order.amount_minor,9000);
  assert.equal(order.billing_type,"subscription");
});

test("rejects unpublished, version-substituted, free and malformed order requests",()=>{
  assert.throws(()=>buildAgentFactoryOrderSnapshot({listing:{...listing,status:"draft"},version,customerEmail:"buyer@example.com",billingType:"one_time",idempotencyKey:"buyer-order-request-0001",orderId:"order-12345678"}),/published/);
  assert.throws(()=>buildAgentFactoryOrderSnapshot({listing,version:{...version,id:"other-version"},customerEmail:"buyer@example.com",billingType:"one_time",idempotencyKey:"buyer-order-request-0001",orderId:"order-12345678"}),/immutable release/);
  assert.throws(()=>buildAgentFactoryOrderSnapshot({listing:{...listing,one_time_price_minor:0},version,customerEmail:"buyer@example.com",billingType:"one_time",idempotencyKey:"buyer-order-request-0001",orderId:"order-12345678"}),/price/);
  assert.throws(()=>buildAgentFactoryOrderSnapshot({listing,version,customerEmail:"buyer@example.com",billingType:"one_time",idempotencyKey:"short",orderId:"order-12345678"}),/idempotency/);
  const ignoresClientPrice=buildAgentFactoryOrderSnapshot({listing,version,customerEmail:"buyer@example.com",billingType:"one_time",idempotencyKey:"buyer-order-request-0001",orderId:"order-12345678",amountMinor:1});
  assert.equal(ignoresClientPrice.amount_minor,120000);
  assert.throws(()=>buildAgentFactoryOrderSnapshot({listing,version,customerEmail:"not-an-email",billingType:"one_time",idempotencyKey:"buyer-order-request-0001",orderId:"order-12345678"}),/email/);
});

test("only verified payment confirmation can transition an order to paid",()=>{
  assert.throws(()=>transitionAgentFactoryOrder({currentStatus:"awaiting_payment",nextStatus:"paid",actor:"buyer"}),/verified server-side/);
  assert.deepEqual(transitionAgentFactoryOrder({currentStatus:"awaiting_payment",nextStatus:"paid",actor:"verified_payment_provider"}),{status:"paid",previous_status:"awaiting_payment"});
  assert.deepEqual(transitionAgentFactoryOrder({currentStatus:"payment_failed",nextStatus:"paid",actor:"verified_payment_provider"}),{status:"paid",previous_status:"payment_failed"});
  assert.throws(()=>transitionAgentFactoryOrder({currentStatus:"paid",nextStatus:"awaiting_payment",actor:"system"}),/not allowed/);
  assert.throws(()=>transitionAgentFactoryOrder({currentStatus:"paid",nextStatus:"refunded",actor:"authorized_owner"}),/Unsupported order status/);
});

test("idempotency identity is scoped to the authenticated buyer",()=>{
  assert.deepEqual(agentFactoryOrderIdempotencyScope({authenticatedBuyerId:"buyer-42",idempotencyKey:"buyer-order-request-0001"}),{
    scope:"agent_marketplace_order",buyer_id:"buyer-42",idempotency_key:"buyer-order-request-0001"
  });
  assert.throws(()=>agentFactoryOrderIdempotencyScope({authenticatedBuyerId:"",idempotencyKey:"buyer-order-request-0001"}),/buyer-scoped/);
});
