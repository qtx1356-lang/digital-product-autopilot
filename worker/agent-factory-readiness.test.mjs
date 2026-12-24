import test from "node:test";
import assert from "node:assert/strict";
import { buildAgentFactoryReadiness } from "./agent-factory-readiness.js";

const names=[
 "0024_agent_factory_artifacts.sql","0025_agent_factory_promotion_queue.sql",
 "0026_agent_factory_promotion_metrics.sql","0027_agent_factory_platform_connections.sql",
 "0028_agent_factory_oauth_vault.sql","0029_agent_factory_marketplace_attribution.sql",
 "0030_agent_factory_youtube_refresh_lock.sql"
];

test("reports exact pending migrations without implying they were applied",()=>{
 const result=buildAgentFactoryReadiness({migrationTrackingAvailable:true,appliedMigrationNames:names.slice(0,3)});
 assert.deepEqual(result.pendingMigrations,names.slice(3));
 assert.equal(result.migrations.find(x=>x.id==="0024").status,"applied");
 assert.equal(result.migrations.find(x=>x.id==="0030").status,"pending");
 assert.equal(result.note.includes("never applies migrations"),true);
});
test("does not infer readiness when migration tracking is unavailable",()=>{
 const result=buildAgentFactoryReadiness({migrationTrackingAvailable:false,env:{AGENT_FACTORY_CREDENTIAL_PEPPER:"x".repeat(40)}});
 assert.equal(result.migrations[0].applied,null);
 assert.equal(result.capabilities.find(x=>x.id==="promotion_queue").status,"unknown");
});
test("R2 and sandbox capabilities require every dependency",()=>{
 const applied=names;
 const env={AGENT_SANDBOX_TOKEN:"s".repeat(40)};
 const noBindings=buildAgentFactoryReadiness({migrationTrackingAvailable:true,appliedMigrationNames:applied,env});
 assert.equal(noBindings.capabilities.find(x=>x.id==="artifact_storage").ready,false);
 assert.equal(noBindings.capabilities.find(x=>x.id==="isolated_sandbox").status,"missing_r2_binding");
 const ready=buildAgentFactoryReadiness({migrationTrackingAvailable:true,appliedMigrationNames:applied,env,hasR2Bucket:true,hasSandboxService:true});
 assert.equal(ready.capabilities.find(x=>x.id==="isolated_sandbox").ready,true);
});
test("YouTube refresh requires migrations and all OAuth secrets",()=>{
 const env={YOUTUBE_CLIENT_ID:"client",YOUTUBE_CLIENT_SECRET:"secret",AGENT_FACTORY_OAUTH_ENCRYPTION_KEY:"k".repeat(40)};
 const pending=buildAgentFactoryReadiness({migrationTrackingAvailable:true,appliedMigrationNames:names.slice(0,6),env});
 assert.equal(pending.capabilities.find(x=>x.id==="youtube_auto_refresh").status,"pending_migration");
 const ready=buildAgentFactoryReadiness({migrationTrackingAvailable:true,appliedMigrationNames:names,env});
 assert.equal(ready.capabilities.find(x=>x.id==="youtube_auto_refresh").ready,true);
});
test("secret values are never returned",()=>{
 const secret="do-not-return-this-secret-value";
 const result=buildAgentFactoryReadiness({migrationTrackingAvailable:true,appliedMigrationNames:names,env:{AGENT_FACTORY_OAUTH_ENCRYPTION_KEY:secret}});
 assert.equal(JSON.stringify(result).includes(secret),false);
});
