import test from "node:test";
import assert from "node:assert/strict";
import {
  confirmVerifiedAgentFactoryOrderPayment,getAgentFactoryOrderEntitlement,
  buildAgentFactoryOrderEntitlementDownload
} from "./agent-factory-order-entitlements.js";

const now="2026-12-28T12:00:00.000Z";
const orderId="order-paid-123456";
const provider="razorpay";
const reference="pay_ref_123456";
const eventId="evt_payment_123456";
const fingerprint="a".repeat(64);
const verified={signatureVerified:true,providerApiConfirmed:true};

function fakeDb({status="awaiting_payment",billingType="one_time",amount=125000,currency="INR"}={}) {
  const state={
    orders:new Map([[orderId,{
      id:orderId,status,payment_provider:provider,provider_reference:null,billing_type:billingType,
      amount_minor:amount,currency,agent_id:"agent-123456",agent_version_id:"version-123456",paid_at:null
    }]]),
    versions:new Set(["agent-123456:version-123456"]),
    paymentEvents:new Map(),entitlements:new Map(),orderEvents:[],entitlementEvents:[]
  };
  const key=(provider,event)=>provider+"|"+event;
  function makeStatement(sql) {
    const normalized=sql.replace(/\s+/g," ").trim();
    let values=[];
    const execute=async(lastChanges=0)=>{
      if(normalized.startsWith("INSERT OR IGNORE INTO af_order_payment_events")) {
        const [id,p,event,order,eventType,hash,status,received]=[
          values[0],values[1],values[2],values[3],"payment_succeeded",values[4],"received",values[5]
        ];
        const k=key(p,event);
        if(state.paymentEvents.has(k)) return {meta:{changes:0}};
        state.paymentEvents.set(k,{id,payment_provider:p,provider_event_id:event,order_id:order,event_type:eventType,payload_sha256:hash,status,received_at:received,processed_at:null});
        return {meta:{changes:1}};
      }
      if(normalized.startsWith("UPDATE af_order_payment_events SET status=?")) {
        const [status,at,id]=values;
        const row=[...state.paymentEvents.values()].find(item=>item.id===id);
        if(row && ["received","rejected"].includes(row.status)){row.status=status;row.processed_at=at;return {meta:{changes:1}};}
        return {meta:{changes:0}};
      }
      if(normalized.startsWith("UPDATE af_orders SET status='paid'")) {
        const [referenceValue,paidAt,updatedAt,id,p,amountValue,currencyValue,uniqueProvider,uniqueReference,otherId]=values;
        const order=state.orders.get(id);
        const duplicate=[...state.orders.values()].some(item=>item.id!==otherId && item.payment_provider===uniqueProvider && item.provider_reference===uniqueReference);
        if(!order || !["awaiting_payment","payment_failed"].includes(order.status) || order.payment_provider!==p ||
          order.billing_type!=="one_time" || order.amount_minor!==amountValue || order.currency!==currencyValue ||
          !order.agent_id || !order.agent_version_id || !state.versions.has(order.agent_id+":"+order.agent_version_id) || duplicate) {
          if(duplicate) throw new Error("unique provider reference");
          return {meta:{changes:0}};
        }
        order.status="paid";order.provider_reference=referenceValue;order.paid_at=paidAt;order.updated_at=updatedAt;
        return {meta:{changes:1}};
      }
      if(normalized.startsWith("INSERT INTO af_order_events")) {
        if(lastChanges!==1) return {meta:{changes:0}};
        const [id,order,from,at]=values;
        state.orderEvents.push({id,order_id:order,event_type:"paid",from_status:from,to_status:"paid",actor:"verified_payment_provider",created_at:at});
        return {meta:{changes:1}};
      }
      if(normalized.startsWith("INSERT INTO af_order_entitlements")) {
        if(lastChanges!==1) return {meta:{changes:0}};
        const [id,createdAt,orderIdValue,ref,paidAt]=values;
        const order=state.orders.get(orderIdValue);
        if(!order || order.status!=="paid" || order.provider_reference!==ref || order.paid_at!==paidAt || state.entitlements.has(orderIdValue)) return {meta:{changes:0}};
        state.entitlements.set(orderIdValue,{id,order_id:orderIdValue,agent_id:order.agent_id,agent_version_id:order.agent_version_id,status:"active",billing_type:"one_time",created_at:createdAt,revoked_at:null});
        return {meta:{changes:1}};
      }
      if(normalized.startsWith("INSERT INTO af_order_entitlement_events")) {
        if(lastChanges!==1) return {meta:{changes:0}};
        if(normalized.includes("'granted'")) {
          const [id,at,orderIdValue]=values;const ent=state.entitlements.get(orderIdValue);
          if(!ent || ent.status!=="active") return {meta:{changes:0}};
          state.entitlementEvents.push({id,order_id:orderIdValue,entitlement_id:ent.id,event_type:"granted",actor:"verified_payment_provider",created_at:at});
          return {meta:{changes:1}};
        }
        const [id,reason,at,orderIdValue,revokedAt]=values;const ent=state.entitlements.get(orderIdValue);
        if(!ent || ent.status!=="revoked" || ent.revoked_at!==revokedAt) return {meta:{changes:0}};
        state.entitlementEvents.push({id,order_id:orderIdValue,entitlement_id:ent.id,event_type:"revoked",actor:"authorized_owner",reason,created_at:at});
        return {meta:{changes:1}};
      }
      if(normalized.startsWith("UPDATE af_order_payment_events SET status='processed'")) {
        const [at,id,orderIdValue,ref]=values;const row=[...state.paymentEvents.values()].find(item=>item.id===id);
        const order=state.orders.get(orderIdValue),ent=state.entitlements.get(orderIdValue);
        if(row && row.status==="received" && order?.status==="paid" && order.provider_reference===ref && ent?.status==="active"){
          row.status="processed";row.processed_at=at;return {meta:{changes:1}};
        }
        return {meta:{changes:0}};
      }
      if(normalized.startsWith("INSERT INTO activity_log")) return {meta:{changes:lastChanges===1?1:0}};
      if(normalized.startsWith("UPDATE af_order_entitlements SET status='revoked'")) {
        const [at,id,orderIdValue]=values;const order=state.orders.get(orderIdValue),ent=state.entitlements.get(id);
        if(order?.status==="refunded" && ent?.status==="active"){ent.status="revoked";ent.revoked_at=at;return {meta:{changes:1}};}
        return {meta:{changes:0}};
      }
      throw new Error("Unexpected SQL run: "+normalized);
    };
    return {
      bind(...args){values=args;return this;},
      async run(){return execute(0);},
      async first(){
        if(normalized.startsWith("SELECT id,status,payment_provider")) return state.orders.get(values[0])||null;
        if(normalized.startsWith("SELECT id,order_id,payload_sha256,status FROM af_order_payment_events")){
          return state.paymentEvents.get(key(values[0],values[1]))||null;
        }
        if(normalized.startsWith("SELECT id FROM af_agent_versions")) return state.versions.has(values[1]+":"+values[0])?{id:values[0]}:null;
        if(normalized.startsWith("SELECT status,payment_provider,provider_reference FROM af_orders")){
          const order=state.orders.get(values[0]);return order?{status:order.status,payment_provider:order.payment_provider,provider_reference:order.provider_reference}:null;
        }
        if(normalized.startsWith("SELECT id,order_id,agent_id,agent_version_id,status,billing_type,created_at,revoked_at FROM af_order_entitlements")){
          return state.entitlements.get(values[0])||null;
        }
        if(normalized.startsWith("SELECT id,status FROM af_orders")) {
          const order=state.orders.get(values[0]);return order?{id:order.id,status:order.status}:null;
        }
        throw new Error("Unexpected SQL first: "+normalized);
      },
      _execute:execute
    };
  }
  return {
    state,
    prepare(sql){return makeStatement(sql);},
    async batch(statements){
      let lastChanges=0;const results=[];
      for(const statement of statements){
        const result=await statement._execute(lastChanges);
        lastChanges=Number(result?.meta?.changes??result?.changes??0);
        results.push(result);
      }
      return results;
    }
  };
}

function paymentArgs(db,overrides={}) {
  return {
    db,orderId,paymentProvider:provider,providerReference:reference,providerEventId:eventId,
    payloadSha256:fingerprint,amountMinor:125000,currency:"INR",verification:verified,now,
    ...overrides
  };
}

test("requires both webhook signature validation and server-side provider confirmation",async()=>{
  const db=fakeDb();
  await assert.rejects(()=>confirmVerifiedAgentFactoryOrderPayment(paymentArgs(db,{verification:{signatureVerified:true,providerApiConfirmed:false}})),/signature validation and server-side provider confirmation/);
  assert.equal(db.state.paymentEvents.size,0);
  assert.equal(db.state.entitlements.size,0);
});

test("verified one-time payment atomically marks order paid and creates one pinned entitlement",async()=>{
  const db=fakeDb();
  const result=await confirmVerifiedAgentFactoryOrderPayment(paymentArgs(db));
  assert.equal(result.paid,true);assert.equal(result.duplicate,false);
  assert.equal(db.state.orders.get(orderId).status,"paid");
  assert.equal(db.state.orders.get(orderId).provider_reference,reference);
  assert.equal(result.entitlement.status,"active");
  assert.equal(result.entitlement.agent_version_id,"version-123456");
  assert.equal(db.state.orderEvents.length,1);
  assert.equal(db.state.entitlementEvents.length,1);
  assert.equal([...db.state.paymentEvents.values()][0].status,"processed");
});

test("duplicate provider events are idempotent and event IDs cannot be rebound to different payloads",async()=>{
  const db=fakeDb();
  await confirmVerifiedAgentFactoryOrderPayment(paymentArgs(db));
  const duplicate=await confirmVerifiedAgentFactoryOrderPayment(paymentArgs(db));
  assert.equal(duplicate.paid,true);assert.equal(duplicate.duplicate,true);
  assert.equal(db.state.entitlementEvents.length,1);
  await assert.rejects(()=>confirmVerifiedAgentFactoryOrderPayment(paymentArgs(db,{payloadSha256:"b".repeat(64)})),/reused with different payment data/);
});

test("distinct duplicate notifications for one payment reference still produce one paid order and entitlement",async()=>{
  const db=fakeDb();
  const first=await confirmVerifiedAgentFactoryOrderPayment(paymentArgs(db));
  const second=await confirmVerifiedAgentFactoryOrderPayment(paymentArgs(db,{
    providerEventId:"evt_payment_duplicate_456",
    payloadSha256:"d".repeat(64)
  }));
  assert.equal(first.paid,true);
  assert.equal(second.paid,true);
  assert.equal(second.duplicate,true);
  assert.equal(db.state.orders.get(orderId).status,"paid");
  assert.equal([...db.state.orders.values()].filter(order=>order.status==="paid").length,1);
  assert.equal(db.state.entitlements.size,1);
  assert.equal(db.state.entitlementEvents.length,1);
  assert.equal([...db.state.paymentEvents.values()].filter(event=>event.status==="processed").length,2);
});

test("amount or currency mismatch rejects payment without granting entitlement",async()=>{
  const db=fakeDb();
  await assert.rejects(()=>confirmVerifiedAgentFactoryOrderPayment(paymentArgs(db,{amountMinor:125001})),/does not match the order/);
  assert.equal(db.state.orders.get(orderId).status,"awaiting_payment");
  assert.equal(db.state.entitlements.size,0);
  assert.equal([...db.state.paymentEvents.values()][0].status,"rejected");
});

test("verified payment can recover an order previously marked payment_failed",async()=>{
  const db=fakeDb({status:"payment_failed"});
  const result=await confirmVerifiedAgentFactoryOrderPayment(paymentArgs(db));
  assert.equal(result.paid,true);
  assert.equal(db.state.orders.get(orderId).status,"paid");
});

test("subscription orders cannot receive one-time entitlements",async()=>{
  const db=fakeDb({billingType:"subscription"});
  await assert.rejects(()=>confirmVerifiedAgentFactoryOrderPayment(paymentArgs(db)),/subscription entitlement lifecycle/);
  assert.equal(db.state.entitlements.size,0);
});

test("one provider payment reference cannot pay two different orders",async()=>{
  const db=fakeDb();
  db.state.orders.set("order-second-123456",{...db.state.orders.get(orderId),id:"order-second-123456",status:"awaiting_payment",provider_reference:null,paid_at:null});
  await confirmVerifiedAgentFactoryOrderPayment(paymentArgs(db));
  await assert.rejects(()=>confirmVerifiedAgentFactoryOrderPayment(paymentArgs(db,{orderId:"order-second-123456",providerEventId:"evt_payment_second_123",payloadSha256:"c".repeat(64)})),/unique provider reference|changed before payment confirmation/);
  assert.equal(db.state.orders.get("order-second-123456").status,"awaiting_payment");
  assert.equal(db.state.entitlements.has("order-second-123456"),false);
});

test("entitlement lookup is order-scoped",async()=>{
  const db=fakeDb();
  assert.equal(await getAgentFactoryOrderEntitlement({db,orderId}),null);
  assert.equal(await getAgentFactoryOrderEntitlement({db,orderId:"bad"}).catch(()=>null),null);
});


async function buyerSessionDb({entitlementStatus="active",authorized=true,artifact=false}={}) {
  const pepper="buyer-access-pepper-for-download-tests-at-least-32";
  const email="buyer@example.com";
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(pepper),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const sig=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode("agent-factory-buyer-email:v1:"+email));
  const emailScopeHash=Array.from(new Uint8Array(sig),b=>b.toString(16).padStart(2,"0")).join("");
  const row={
    id:orderId,product_title:"Research Helper",billing_type:"one_time",amount_minor:125000,currency:"INR",
    status:"paid",created_at:now,updated_at:now,expires_at:null,paid_at:now,cancelled_at:null,refunded_at:null,
    product_snapshot_json:'{"version":"1.2.0"}',commercial_terms_json:'{"license":"Business use"}',
    customer_email:email,email_scope_hash:emailScopeHash
  };
  const release={
    agent_id:"agent-123456",agent_version_id:"version-123456",version:"1.2.0",
    snapshot_json:JSON.stringify({package:{name:"Research Helper",files:[{path:"README.md",content:"ok"}]}}),
    artifact_id:artifact?"artifact-123":null,artifact_agent_id:"agent-123456",artifact_version:"1.2.0",
    artifact_type:"package_zip",object_key:"packages/agent-123456/1.2.0.zip",size_bytes:4,sha256:"d".repeat(64),etag:"etag-123"
  };
  const db={
    prepare(sql){
      let values=[];
      const normalized=sql.replace(/\s+/g," ").trim();
      return {
        bind(...args){values=args;return this;},
        async first(){
          if(normalized.startsWith("SELECT o.id")) return authorized?row:null;
          if(normalized.startsWith("SELECT status,billing_type,created_at,revoked_at FROM af_order_entitlements")) {
            return entitlementStatus?{status:entitlementStatus,billing_type:"one_time",created_at:now,revoked_at:null}:null;
          }
          if(normalized.startsWith("SELECT o.agent_id,o.agent_version_id")) return release;
          throw new Error("Unexpected buyer download SQL: "+normalized);
        },
        async all(){return {results:[]};},
        async run(){return {meta:{changes:1}};}
      };
    }
  };
  return {db,pepper};
}

test("paid buyer download prefers a verified immutable R2 artifact",async()=>{
  const {db,pepper}=await buyerSessionDb({artifact:true});
  let readArgs;
  const download=await buildAgentFactoryOrderEntitlementDownload({
    db,orderId,sessionToken:"A".repeat(43),pepper,artifactBucket:{},
    readArtifact:async(bucket,expected)=>{readArgs={bucket,expected};return {bytes:new Uint8Array([80,75,3,4]),etag:"etag-verified"};},
    buildAgentPackageZip:async()=>{throw new Error("snapshot fallback should not be used");}
  });
  assert.equal(download.storage,"r2_verified");
  assert.equal(download.etag,"etag-verified");
  assert.equal(readArgs.expected.object_key,"packages/agent-123456/1.2.0.zip");
});

test("paid buyer download requires a valid buyer session and active entitlement",async()=>{
  const {db,pepper}=await buyerSessionDb();
  const token="A".repeat(43);
  const download=await buildAgentFactoryOrderEntitlementDownload({
    db,orderId,sessionToken:token,pepper,
    buildAgentPackageZip:async pkg=>new Uint8Array([80,75,3,4])
  });
  assert.equal(download.version,"1.2.0");
  assert.equal(download.storage,"verified_snapshot_fallback");
  assert.deepEqual([...download.bytes],[80,75,3,4]);
  const unauthorized=await buildAgentFactoryOrderEntitlementDownload({
    db:await buyerSessionDb({authorized:false}).then(x=>x.db),orderId,sessionToken:token,pepper,
    buildAgentPackageZip:async()=>new Uint8Array([1])
  });
  assert.equal(unauthorized,null);
  const revoked=await buildAgentFactoryOrderEntitlementDownload({
    db:await buyerSessionDb({entitlementStatus:"revoked"}).then(x=>x.db),orderId,sessionToken:token,pepper,
    buildAgentPackageZip:async()=>new Uint8Array([1])
  });
  assert.equal(revoked,null);
});

