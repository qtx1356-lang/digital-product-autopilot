import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeBuyerOrderEmail,createOpaqueBuyerOrderToken,recordBuyerOrderAccessAttempt,recordBuyerOrderVerificationAttempt,
  createBuyerOrderAccessChallenge,invalidateBuyerOrderAccessChallenge,exchangeBuyerOrderAccessChallenge,getVerifiedBuyerOrder,
  revokeBuyerOrderAccessSession
} from "./agent-factory-buyer-access.js";

const pepper="test-buyer-access-pepper-that-is-longer-than-thirty-two-characters";
const now="2026-12-28T10:00:00.000Z";
const orderId="order-12345678";
const email="buyer@example.com";

function fakeDb() {
  const state={
    orders:new Map([[orderId,{
      id:orderId,customer_email:email,agent_id:"agent-123456",product_title:"Research Helper",
      billing_type:"one_time",amount_minor:120000,currency:"INR",status:"draft",
      created_at:now,updated_at:now,expires_at:"2026-12-29T10:00:00.000Z",
      product_snapshot_json:'{"version":"1.2.0"}',
      commercial_terms_json:'{"license":"Business use"}'
    }]]),
    limits:new Map(),challenges:new Map(),sessions:new Map(),entitlements:new Map(),events:new Map([[orderId,[
      {event_type:"cancelled",from_status:"draft",to_status:"cancelled",created_at:now,actor:"authorized_owner",reason:"private"}
    ]]])
  };
  function statement(sql,values=[]) {
    const normalized=sql.replace(/\s+/g," ").trim();
    const run=async()=>{
      if(normalized.startsWith("SELECT attempts FROM af_order_access_rate_limits")) return {results:[state.limits.get(values[0])].filter(Boolean)};
      if(normalized.startsWith("INSERT INTO af_order_access_rate_limits")) {
        const [scopeHash,windowStartedAt,updatedAt,cutoff]=values;
        const old=state.limits.get(scopeHash);
        if(!old || old.window_started_at<=cutoff) state.limits.set(scopeHash,{scope_hash:scopeHash,window_started_at:windowStartedAt,attempts:1,updated_at:updatedAt});
        else state.limits.set(scopeHash,{...old,attempts:old.attempts+1,updated_at:updatedAt});
        return {meta:{changes:1}};
      }
      if(normalized.startsWith("UPDATE af_order_access_challenges SET invalidated_at") && normalized.includes("WHERE id=?")) {
        const [at,id]=values; const row=state.challenges.get(id);
        if(row && !row.consumed_at && !row.invalidated_at){row.invalidated_at=at;return {meta:{changes:1}};}
        return {meta:{changes:0}};
      }
      if(normalized.startsWith("UPDATE af_order_access_challenges SET invalidated_at")) {
        const [at,id]=values; let changes=0;
        for(const [key,row] of state.challenges) if(row.order_id===id && !row.consumed_at && !row.invalidated_at){row.invalidated_at=at;changes++;}
        return {meta:{changes}};
      }
      if(normalized.startsWith("INSERT INTO af_order_access_challenges")) {
        const [id,order_id,email_scope_hash,token_hash,created_at,expires_at]=values;
        if([...state.challenges.values()].some(row=>row.token_hash===token_hash)) throw new Error("unique token hash");
        state.challenges.set(id,{id,order_id,email_scope_hash,token_hash,created_at,expires_at,consumed_at:null,consumed_session_id:null,invalidated_at:null});
        return {meta:{changes:1}};
      }
      if(normalized.startsWith("UPDATE af_order_access_challenges SET consumed_at")) {
        const [consumed_at,consumed_session_id,id,order_id,token_hash,expiry]=values;
        const row=state.challenges.get(id);
        if(row && row.order_id===order_id && row.token_hash===token_hash && !row.consumed_at && !row.invalidated_at && row.expires_at>expiry){
          row.consumed_at=consumed_at;row.consumed_session_id=consumed_session_id;
          return {meta:{changes:1}};
        }
        return {meta:{changes:0}};
      }
      if(normalized.startsWith("INSERT INTO af_order_buyer_sessions")) {
        const [id,session_token_hash,created_at,expires_at,last_seen_at,challengeId,consumedSessionId,consumedAt]=values;
        const challenge=state.challenges.get(challengeId);
        if(!challenge || challenge.consumed_session_id!==consumedSessionId || challenge.consumed_at!==consumedAt) return {meta:{changes:0}};
        state.sessions.set(id,{id,order_id:challenge.order_id,email_scope_hash:challenge.email_scope_hash,session_token_hash,created_at,expires_at,last_seen_at,revoked_at:null});
        return {meta:{changes:1}};
      }
      if(normalized.startsWith("UPDATE af_order_buyer_sessions SET last_seen_at")) {
        const [at,hash]=values; const row=[...state.sessions.values()].find(item=>item.session_token_hash===hash && !item.revoked_at);
        if(row) row.last_seen_at=at;
        return {meta:{changes:row?1:0}};
      }
      if(normalized.startsWith("UPDATE af_order_buyer_sessions SET revoked_at")) {
        const [at,id,hash]=values; const row=[...state.sessions.values()].find(item=>item.order_id===id && item.session_token_hash===hash && !item.revoked_at);
        if(row) row.revoked_at=at;
        return {meta:{changes:row?1:0}};
      }
      throw new Error("Unexpected SQL run: "+normalized);
    };
    return {
      bind(...args){values=args;return this;},
      async run(){return run();},
      async first(){
        if(normalized.startsWith("SELECT id FROM af_orders")) {
          const row=state.orders.get(values[0]);
          return row && row.agent_id && row.customer_email.trim().toLowerCase()===values[1] ? {id:row.id}:null;
        }
        if(normalized.startsWith("SELECT attempts FROM af_order_access_rate_limits")) return state.limits.get(values[0])||null;
        if(normalized.startsWith("SELECT id FROM af_order_access_challenges")) {
          const [id,hash,at]=values;
          return [...state.challenges.values()].find(row=>row.order_id===id && row.token_hash===hash && !row.consumed_at && !row.invalidated_at && row.expires_at>at) ? {id:[...state.challenges.values()].find(row=>row.order_id===id && row.token_hash===hash && !row.consumed_at && !row.invalidated_at && row.expires_at>at).id}:null;
        }
        if(normalized.startsWith("SELECT status,billing_type,created_at,revoked_at FROM af_order_entitlements")) return state.entitlements.get(values[0])||null;
        if(normalized.startsWith("SELECT o.id")) {
          const [id,hash,at]=values; const order=state.orders.get(id);
          const session=[...state.sessions.values()].find(row=>row.order_id===id && row.session_token_hash===hash && !row.revoked_at && row.expires_at>at);
          return order && session ? {...order,email_scope_hash:session.email_scope_hash}:null;
        }
        throw new Error("Unexpected SQL first: "+normalized);
      },
      async all(){
        if(normalized.startsWith("SELECT event_type")) return {results:state.events.get(values[0])||[]};
        throw new Error("Unexpected SQL all: "+normalized);
      },
      _run:run
    };
  }
  return {
    state,
    prepare(sql){return statement(sql);},
    async batch(statements){
      const results=[];
      for(const item of statements) {
        if(item._run) results.push(await item._run());
        else {
          const sql=item.sql;
          results.push(await statement(sql,item.values)._run());
        }
      }
      return results;
    }
  };
}

test("normalizes buyer email and creates high-entropy opaque tokens",()=>{
  assert.equal(normalizeBuyerOrderEmail(" Buyer@Example.COM "),"buyer@example.com");
  assert.throws(()=>normalizeBuyerOrderEmail("not-an-email"),/valid buyer email/);
  const token=createOpaqueBuyerOrderToken();
  assert.match(token,/^[A-Za-z0-9_-]{43}$/);
});

test("rate limits buyer access by hashed IP, email and order scopes",async()=>{
  const db=fakeDb();
  let result;
  for(let i=0;i<5;i++) result=await recordBuyerOrderAccessAttempt({db,orderId,email,ipAddress:"203.0.113.8",pepper,now});
  assert.equal(result.allowed,true);
  result=await recordBuyerOrderAccessAttempt({db,orderId,email,ipAddress:"203.0.113.8",pepper,now});
  assert.equal(result.allowed,false);
  assert.equal(db.state.limits.size,3);
  for(const key of db.state.limits.keys()) assert.doesNotMatch(key,/buyer|example|203\.0\.113/);
});

test("challenge is bound to the exact order email and stores only token/email digests",async()=>{
  const db=fakeDb(),token=createOpaqueBuyerOrderToken();
  const mismatch=await createBuyerOrderAccessChallenge({db,orderId,email:"other@example.com",token,pepper,now});
  assert.equal(mismatch.created,false);
  const result=await createBuyerOrderAccessChallenge({db,orderId,email:"Buyer@Example.com",token,pepper,now});
  assert.equal(result.created,true);
  const saved=[...db.state.challenges.values()][0];
  assert.notEqual(saved.token_hash,token);
  assert.notEqual(saved.email_scope_hash,email);
  assert.equal(saved.expires_at,"2026-12-28T10:15:00.000Z");
  assert.equal(Object.hasOwn(saved,"customer_email"),false);
});

test("verification attempts are independently rate limited by hashed IP and order",async()=>{
  const db=fakeDb();
  let result;
  for(let i=0;i<12;i++) result=await recordBuyerOrderVerificationAttempt({db,orderId,ipAddress:"203.0.113.9",pepper,now});
  assert.equal(result.allowed,true);
  result=await recordBuyerOrderVerificationAttempt({db,orderId,ipAddress:"203.0.113.9",pepper,now});
  assert.equal(result.allowed,false);
});

test("failed email delivery can invalidate an unconsumed challenge",async()=>{
  const db=fakeDb(),token=createOpaqueBuyerOrderToken();
  const challenge=await createBuyerOrderAccessChallenge({db,orderId,email,token,pepper,now});
  assert.equal(await invalidateBuyerOrderAccessChallenge({db,challengeId:challenge.challengeId,now}),true);
  assert.equal((await exchangeBuyerOrderAccessChallenge({db,orderId,token,pepper,now})).authenticated,false);
});

test("challenge exchange is single-use and creates a buyer session scoped to one order",async()=>{
  const db=fakeDb(),token=createOpaqueBuyerOrderToken();
  const challenge=await createBuyerOrderAccessChallenge({db,orderId,email,token,pepper,now});
  const session=await exchangeBuyerOrderAccessChallenge({db,orderId,token,pepper,now});
  assert.equal(session.authenticated,true);
  assert.equal((await exchangeBuyerOrderAccessChallenge({db,orderId,token,pepper,now})).authenticated,false);
  const result=await getVerifiedBuyerOrder({db,orderId,sessionToken:session.sessionToken,pepper,now});
  assert.equal(result.order.product_title,"Research Helper");
  assert.equal(result.order.product_snapshot.version,"1.2.0");
  assert.equal(result.order.commercial_terms.license,"Business use");
  assert.equal("customer_email" in result.order,false);
  assert.equal("actor" in result.events[0],false);
  assert.equal("reason" in result.events[0],false);
  assert.equal(await getVerifiedBuyerOrder({db,orderId:"order-87654321",sessionToken:session.sessionToken,pepper,now}),null);
  assert.equal(challenge.created,true);
});

test("expired, invalidated and revoked buyer credentials cannot access an order",async()=>{
  const db=fakeDb(),token=createOpaqueBuyerOrderToken();
  await createBuyerOrderAccessChallenge({db,orderId,email,token,pepper,now});
  assert.equal((await exchangeBuyerOrderAccessChallenge({db,orderId,token,pepper,now:"2026-12-28T10:20:00.000Z"})).authenticated,false);
  const replacement=createOpaqueBuyerOrderToken();
  await createBuyerOrderAccessChallenge({db,orderId,email,token:replacement,pepper,now});
  const session=await exchangeBuyerOrderAccessChallenge({db,orderId,token:replacement,pepper,now});
  assert.equal(session.authenticated,true);
  assert.equal(await revokeBuyerOrderAccessSession({db,orderId,sessionToken:session.sessionToken,pepper,now}),true);
  assert.equal(await getVerifiedBuyerOrder({db,orderId,sessionToken:session.sessionToken,pepper,now}),null);
});
