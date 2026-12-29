import test from "node:test";
import assert from "node:assert/strict";
import { createAgentFactoryOrderDraft } from "./agent-factory-order-storage.js";

const listing = {
  id:"listing-123456",agent_id:"agent-123456",title:"Research Helper",summary:"Public-source research assistant",
  one_time_price_minor:120000,monthly_price_minor:9000,currency:"INR",status:"published",
  agent_version_id:"version-123456",version_id:"version-123456",version:"1.2.0",
  snapshot_json:JSON.stringify({agent:{name:"Research Helper"},workflow_json:JSON.stringify({
    commercial_terms:{license:"Business use",support:"Email support",updates:"Minor updates",refunds:"Case review"}
  })})
};

function fakeDb({campaigns=[]}={}) {
  const records=new Map();
  const campaignRows=new Map(campaigns.map(row=>[row.id,row]));
  return {
    records,
    prepare(sql) {
      return {
        values:[],
        bind(...values){this.values=values;return this;},
        async first(){
          if(sql.includes("FROM af_listings l")) return this.values[0]===listing.id ? listing : null;
          if(sql.includes("FROM af_promotion_queue")) {
            const row=campaignRows.get(this.values[0]);
            return row && row.listing_id===this.values[1] && row.status==="approved" && row.publication_status==="posted" ? row : null;
          }
          if(sql.includes("FROM af_orders WHERE buyer_scope_hash")) return records.get(this.values[0]+":"+this.values[1]) || null;
          throw new Error("Unexpected SELECT in fake database");
        },
        async run(){
          if(!sql.includes("INSERT OR IGNORE INTO af_orders")) throw new Error("Unexpected write in fake database");
          const v=this.values;
          const key=v[9]+":"+v[10];
          if(!records.has(key)){
            records.set(key,{
              id:v[0],listing_id:v[1],customer_email:v[2],billing_type:v[3],amount_minor:v[4],currency:v[5],status:v[6],
              agent_id:v[7],agent_version_id:v[8],buyer_scope_hash:v[9],idempotency_key:v[10],
              request_fingerprint:v[11],product_title:v[12],product_snapshot_json:v[13],
              commercial_terms_json:v[14],order_snapshot_json:v[15],created_at:v[16],updated_at:v[16],expires_at:v[17],
              promotion_queue_id:v[18],attribution_source:v[19],attribution_medium:v[20],attribution_captured_at:v[21]
            });
          }
          return {meta:{changes:records.size}};
        }
      };
    }
  };
}
const common={listingId:"listing-123456",customerEmail:"Buyer@Example.com",billingType:"one_time",idempotencyKey:"buyer-order-request-0001",pepper:"test-secret-pepper-value-that-is-long-enough",now:"2026-12-28T00:00:00.000Z"};

test("persists pre-payment order draft using server price, exact release and snapshots",async()=>{
  const db=fakeDb();
  const result=await createAgentFactoryOrderDraft({db,...common});
  assert.equal(result.order.status,"draft");
  assert.equal(result.order.amount_minor,120000);
  assert.equal(result.order.currency,"INR");
  assert.equal(result.order.agent_version_id,"version-123456");
  assert.equal(result.order.product_snapshot.version,"1.2.0");
  assert.equal(result.order.commercial_terms_snapshot.license,"Business use");
  assert.equal(result.order.promotion_attribution,null);
  assert.equal(result.reused,false);
  assert.match(result.note,/No checkout, charge/);
});

test("same buyer and key returns the same saved draft without duplication",async()=>{
  const db=fakeDb();
  const first=await createAgentFactoryOrderDraft({db,...common});
  const second=await createAgentFactoryOrderDraft({db,...common,now:"2026-12-28T01:00:00.000Z"});
  assert.equal(second.order.id,first.order.id);
  assert.equal(second.reused,true);
  assert.equal(db.records.size,1);
});

test("rejects reuse of an idempotency key for a different product or billing request",async()=>{
  const db=fakeDb();
  await createAgentFactoryOrderDraft({db,...common});
  await assert.rejects(()=>createAgentFactoryOrderDraft({db,...common,billingType:"subscription"}),/already used for a different order request/);
});

test("rejects malformed identity and unlisted products",async()=>{
  const db=fakeDb();
  await assert.rejects(()=>createAgentFactoryOrderDraft({db,...common,customerEmail:"bad"}),/valid buyer email/);
  await assert.rejects(()=>createAgentFactoryOrderDraft({db,...common,listingId:"missing-123"}),/published listing/);
  await assert.rejects(()=>createAgentFactoryOrderDraft({db,...common,pepper:"short"}),/not configured/);
});


test("captures only a matching approved published campaign for the exact listing",async()=>{
 const campaign={id:"queue_123",listing_id:listing.id,channel:"LinkedIn post",status:"approved",publication_status:"posted"};
 const db=fakeDb({campaigns:[campaign]});
 const result=await createAgentFactoryOrderDraft({db,...common,promotionAttribution:{queueId:"queue_123",source:"linkedin",medium:"social"}});
 assert.deepEqual(result.order.promotion_attribution,{
  queue_id:"queue_123",source:"linkedin",medium:"social",captured_at:common.now
 });
});

test("ignores campaign IDs with mismatched source, medium, listing or publication state",async()=>{
 const campaign={id:"queue_456",listing_id:listing.id,channel:"LinkedIn post",status:"approved",publication_status:"posted"};
 const db=fakeDb({campaigns:[campaign]});
 const mismatched=await createAgentFactoryOrderDraft({db,...common,promotionAttribution:{queueId:"queue_456",source:"reddit",medium:"community"}});
 assert.equal(mismatched.order.promotion_attribution,null);
 const unpublishedDb=fakeDb({campaigns:[{...campaign,publication_status:"not_posted"}]});
 const unpublished=await createAgentFactoryOrderDraft({db:unpublishedDb,...common,promotionAttribution:{queueId:"queue_456",source:"linkedin",medium:"social"}});
 assert.equal(unpublished.order.promotion_attribution,null);
});

test("idempotent retry keeps the first verified campaign attribution",async()=>{
 const campaigns=[
  {id:"queue_first",listing_id:listing.id,channel:"LinkedIn post",status:"approved",publication_status:"posted"},
  {id:"queue_second",listing_id:listing.id,channel:"Reddit discussion contribution",status:"approved",publication_status:"posted"}
 ];
 const db=fakeDb({campaigns});
 const first=await createAgentFactoryOrderDraft({db,...common,promotionAttribution:{queueId:"queue_first",source:"linkedin",medium:"social"}});
 const retry=await createAgentFactoryOrderDraft({db,...common,promotionAttribution:{queueId:"queue_second",source:"reddit",medium:"community"}});
 assert.equal(retry.order.id,first.order.id);
 assert.equal(retry.reused,true);
 assert.equal(retry.order.promotion_attribution.queue_id,"queue_first");
});
