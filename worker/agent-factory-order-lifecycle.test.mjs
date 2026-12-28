import test from "node:test";
import assert from "node:assert/strict";
import { expireAgentFactoryOrderDrafts, cancelAgentFactoryOrder } from "./agent-factory-order-lifecycle.js";

function fakeDb({due=[],order=null,updateChanges=1}={}) {
  const state={due:[...due],order:order?{...order}:null,audits:[],updates:[]};
  return {
    state,
    prepare(sql) {
      return {
        values:[],
        bind(...values){this.values=values;return this;},
        async all(){return {results:state.due};},
        async first(){return state.order;},
        async run(){
          if(sql.includes("UPDATE af_orders SET status='expired'")) {
            state.updates.push({kind:"expire",values:this.values});
            if(updateChanges) return {meta:{changes:updateChanges}};
            return {meta:{changes:0}};
          }
          if(sql.includes("UPDATE af_orders SET status='cancelled'")) {
            state.updates.push({kind:"cancel",values:this.values});
            if(updateChanges) return {meta:{changes:updateChanges}};
            return {meta:{changes:0}};
          }
          if(sql.includes("INSERT INTO activity_log")) {
            state.audits.push(this.values);
            return {meta:{changes:1}};
          }
          throw new Error("Unexpected SQL in fake DB: "+sql);
        }
      };
    }
  };
}

test("expires only selected overdue active drafts and records a safe audit event",async()=>{
  const db=fakeDb({due:[{id:"order-12345678",status:"draft"},{id:"order-22345678",status:"awaiting_payment"}]});
  const result=await expireAgentFactoryOrderDrafts({db,now:"2026-12-28T10:00:00.000Z",limit:999});
  assert.equal(result.expired,2);
  assert.equal(result.checked,2);
  assert.equal(db.state.updates.length,2);
  assert.equal(db.state.audits.length,2);
  assert.equal(db.state.updates[0].values[1],"order-12345678");
  assert.equal(db.state.updates[0].values[2],"draft");
});

test("does not claim expiry when a concurrent update wins",async()=>{
  const db=fakeDb({due:[{id:"order-12345678",status:"draft"}],updateChanges:0});
  const result=await expireAgentFactoryOrderDrafts({db,now:"2026-12-28T10:00:00.000Z"});
  assert.equal(result.expired,0);
  assert.equal(db.state.audits.length,0);
});

test("owner can cancel an unpaid order and records the transition",async()=>{
  const db=fakeDb({order:{id:"order-12345678",status:"awaiting_payment"}});
  const result=await cancelAgentFactoryOrder({db,orderId:"order-12345678",reason:"Buyer requested cancellation",now:"2026-12-28T10:00:00.000Z"});
  assert.equal(result.status,"cancelled");
  assert.equal(result.previous_status,"awaiting_payment");
  assert.equal(db.state.audits.length,1);
});

test("cannot cancel paid orders, unknown orders or concurrent changes",async()=>{
  const paid=fakeDb({order:{id:"order-12345678",status:"paid"}});
  await assert.rejects(()=>cancelAgentFactoryOrder({db:paid,orderId:"order-12345678"}),/transition is not allowed/);
  const missing=fakeDb();
  await assert.rejects(()=>cancelAgentFactoryOrder({db:missing,orderId:"order-12345678"}),/not found/);
  const race=fakeDb({order:{id:"order-12345678",status:"draft"},updateChanges:0});
  await assert.rejects(()=>cancelAgentFactoryOrder({db:race,orderId:"order-12345678"}),/concurrently/);
});
