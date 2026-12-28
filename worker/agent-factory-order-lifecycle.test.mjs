import test from "node:test";
import assert from "node:assert/strict";
import { expireAgentFactoryOrderDrafts, cancelAgentFactoryOrder, getAgentFactoryOrderDetail } from "./agent-factory-order-lifecycle.js";

function fakeDb({due=[],order=null,updateChanges=1,events=[]}={}) {
  const state={due:[...due],order:order?{...order}:null,events:[...events],audits:[],updates:[],lastChanges:0};
  const db={
    state,
    prepare(sql) {
      return {
        values:[],
        bind(...values){this.values=values;return this;},
        async all(){
          if(sql.includes("FROM af_orders") && sql.includes("expires_at <= ?")) return {results:state.due};
          if(sql.includes("FROM af_order_events")) return {results:state.events};
          throw new Error("Unexpected all SQL: "+sql);
        },
        async first(){
          if(sql.includes("SELECT id,status FROM af_orders")) return state.order;
          if(sql.includes("FROM af_orders o LEFT JOIN af_listings")) return state.order;
          throw new Error("Unexpected first SQL: "+sql);
        },
        async run(){
          if(sql.includes("UPDATE af_orders SET status='expired'") || sql.includes("UPDATE af_orders SET status='cancelled'")) {
            state.updates.push({sql,values:this.values});
            state.lastChanges=updateChanges?1:0;
            return {meta:{changes:state.lastChanges}};
          }
          throw new Error("Unexpected run SQL: "+sql);
        },
        async _batchRun(){
          if(sql.includes("UPDATE af_orders SET status=")) {
            state.updates.push({sql,values:this.values});
            state.lastChanges=updateChanges?1:0;
            return {meta:{changes:state.lastChanges}};
          }
          if(sql.includes("INSERT INTO af_order_events")) {
            if(state.lastChanges===1) state.events.push({
              id:this.values[0],order_id:this.values[1],event_type:this.values[2],
              from_status:this.values[3],to_status:this.values[4],actor:this.values[5],
              reason:this.values[6],created_at:this.values[7]
            });
            state.lastChanges=state.lastChanges===1?1:0;
            return {meta:{changes:state.lastChanges}};
          }
          if(sql.includes("INSERT INTO activity_log")) {
            if(state.lastChanges===1) state.audits.push(this.values);
            state.lastChanges=state.lastChanges===1?1:0;
            return {meta:{changes:state.lastChanges}};
          }
          throw new Error("Unexpected batch SQL: "+sql);
        }
      };
    },
    async batch(statements) {
      const results=[];
      for(const statement of statements) results.push(await statement._batchRun());
      return results;
    }
  };
  return db;
}

test("expires only overdue active drafts and atomically records immutable history",async()=>{
  const db=fakeDb({due:[{id:"order-12345678",status:"draft"},{id:"order-22345678",status:"awaiting_payment"}]});
  const result=await expireAgentFactoryOrderDrafts({db,now:"2026-12-28T10:00:00.000Z",limit:999});
  assert.equal(result.expired,2);
  assert.equal(result.checked,2);
  assert.equal(db.state.updates.length,2);
  assert.equal(db.state.events.length,2);
  assert.equal(db.state.events[0].event_type,"expired");
  assert.equal(db.state.events[0].actor,"system");
});

test("does not write an audit event when a concurrent update wins",async()=>{
  const db=fakeDb({due:[{id:"order-12345678",status:"draft"}],updateChanges:0});
  const result=await expireAgentFactoryOrderDrafts({db,now:"2026-12-28T10:00:00.000Z"});
  assert.equal(result.expired,0);
  assert.equal(db.state.events.length,0);
  assert.equal(db.state.audits.length,0);
});

test("owner can cancel an unpaid order and atomically records the transition",async()=>{
  const db=fakeDb({order:{id:"order-12345678",status:"awaiting_payment"}});
  const result=await cancelAgentFactoryOrder({db,orderId:"order-12345678",reason:"Buyer requested cancellation",now:"2026-12-28T10:00:00.000Z"});
  assert.equal(result.status,"cancelled");
  assert.equal(result.previous_status,"awaiting_payment");
  assert.equal(db.state.events.length,1);
  assert.equal(db.state.events[0].event_type,"cancelled");
  assert.equal(db.state.audits.length,1);
});

test("cannot cancel paid orders, unknown orders or concurrent changes",async()=>{
  const paid=fakeDb({order:{id:"order-12345678",status:"paid"}});
  await assert.rejects(()=>cancelAgentFactoryOrder({db:paid,orderId:"order-12345678"}),/transition is not allowed/);
  const missing=fakeDb();
  await assert.rejects(()=>cancelAgentFactoryOrder({db:missing,orderId:"order-12345678"}),/not found/);
  const race=fakeDb({order:{id:"order-12345678",status:"draft"},updateChanges:0});
  await assert.rejects(()=>cancelAgentFactoryOrder({db:race,orderId:"order-12345678"}),/concurrently/);
  assert.equal(race.state.events.length,0);
});

test("owner order detail includes immutable snapshots and ordered event history",async()=>{
  const db=fakeDb({
    order:{
      id:"order-12345678",listing_id:"listing-123456",agent_id:"agent-123456",agent_version_id:"version-123456",
      product_title:"Research Helper",customer_email:"buyer@example.com",billing_type:"one_time",
      amount_minor:120000,currency:"INR",status:"cancelled",created_at:"2026-12-28T00:00:00.000Z",
      product_snapshot_json:'{"version":"1.2.0"}',commercial_terms_json:'{"license":"Business use"}',
      order_snapshot_json:'{"id":"order-12345678"}'
    },
    events:[{id:"evt-1",event_type:"cancelled",from_status:"draft",to_status:"cancelled",actor:"authorized_owner",created_at:"2026-12-28T01:00:00.000Z"}]
  });
  const result=await getAgentFactoryOrderDetail({db,orderId:"order-12345678"});
  assert.equal(result.order.customer_email,"buyer@example.com");
  assert.equal(result.order.product_snapshot.version,"1.2.0");
  assert.equal(result.order.commercial_terms_snapshot.license,"Business use");
  assert.equal(result.events[0].event_type,"cancelled");
});

test("unknown order detail returns null and malformed IDs are rejected",async()=>{
  const db=fakeDb();
  assert.equal(await getAgentFactoryOrderDetail({db,orderId:"order-12345678"}),null);
  await assert.rejects(()=>getAgentFactoryOrderDetail({db,orderId:"../etc/passwd"}),/valid order ID/);
});
