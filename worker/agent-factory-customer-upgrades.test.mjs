import test from "node:test";
import assert from "node:assert/strict";
import { listCustomerAgentUpdates, upgradeCustomerAgentVersion } from "./agent-factory-customer-upgrades.js";

function dbFor({credential,target,updates=[],changes=1}={}) {
 const calls=[];
 return {calls,prepare(sql){return{bind(...args){calls.push({sql,args});return{
  async first(){return sql.includes("SELECT v.id,v.agent_id")?target:credential;},
  async all(){return{results:updates};},
  async run(){return{meta:{changes}};}
 };}};},async batch(statements){calls.push({batch:statements.length});return [{meta:{changes}}, {meta:{changes:1}}];}};
}
const credential={id:"cred-1",tenant_id:"tenant-1",agent_id:"agent-1",agent_version_id:"v1",status:"active",current_version:"1.0.0"};
const target={id:"v2",agent_id:"agent-1",version:"2.0.0",created_at:"2026-01-02"};
test("lists only published newer versions for the credential's own agent",async()=>{
 const db=dbFor({credential,updates:[{version_id:"v2",version:"2.0.0",created_at:"2026-01-02"}]});
 const result=await listCustomerAgentUpdates({db,tokenHash:"a".repeat(64)});
 assert.equal(result.current_version,"1.0.0"); assert.equal(result.updates[0].version,"2.0.0");
 assert.ok(db.calls[1].sql.includes("l.status='published'")); assert.deepEqual(db.calls[1].args,["agent-1","v1","agent-1"]);
});
test("upgrades credential atomically without touching usage counters or execution rows",async()=>{
 const db=dbFor({credential,target});
 const result=await upgradeCustomerAgentVersion({db,tokenHash:"b".repeat(64),targetVersionId:"v2"});
 assert.equal(result.status,"upgraded"); assert.equal(result.from_version,"1.0.0"); assert.equal(result.version,"2.0.0");
 assert.ok(db.calls.some(call=>call.batch===2)); assert.ok(db.calls.some(call=>call.sql?.includes("agent_version_id=?") && call.sql?.startsWith("UPDATE af_customer_access_credentials")));
 assert.ok(!db.calls[0].sql.includes("runs_used"));
});
test("rejects malformed hashes and target identifiers",async()=>{
 await assert.rejects(()=>listCustomerAgentUpdates({db:dbFor(),tokenHash:"bad"}),/credential hash/);
 await assert.rejects(()=>upgradeCustomerAgentVersion({db:dbFor(),tokenHash:"c".repeat(64),targetVersionId:"../other"}),/target version/);
});
