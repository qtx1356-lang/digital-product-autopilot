import test from "node:test";
import assert from "node:assert/strict";
import { buildAgentFactoryReadiness } from "./agent-factory-readiness.js";

const names=[
 "0020_agent_customer_access.sql","0021_agent_customer_execution_runs.sql","0022_agent_customer_execution_idempotency.sql",
 "0023_agent_marketplace_interest.sql","0024_agent_factory_artifacts.sql",
 "0025_agent_factory_promotion_queue.sql","0026_agent_factory_promotion_metrics.sql",
 "0027_agent_factory_platform_connections.sql","0028_agent_factory_oauth_vault.sql",
 "0029_agent_factory_marketplace_attribution.sql","0030_agent_factory_youtube_refresh_lock.sql",
 "0031_agent_customer_version_upgrades.sql","0032_agent_factory_promotion_publication.sql","0033_agent_factory_linkedin_publish_lock.sql","0034_agent_factory_promotion_attribution.sql",
 "0035_agent_factory_order_drafts.sql","0036_agent_factory_order_audit_history.sql","0037_agent_factory_buyer_access.sql",
 "0038_agent_factory_order_entitlements.sql","0039_agent_factory_order_campaign_attribution.sql",
 "0040_preserve_promotion_order_attribution.sql","0041_preserve_paid_order_attribution.sql","0042_agent_factory_inference_budget.sql"
];
const oauthEnv={
 YOUTUBE_CLIENT_ID:"youtube-client",YOUTUBE_CLIENT_SECRET:"youtube-secret",
 LINKEDIN_CLIENT_ID:"linkedin-client",LINKEDIN_CLIENT_SECRET:"linkedin-secret",
 AGENT_FACTORY_OAUTH_ENCRYPTION_KEY:"k".repeat(40)
};

test("reports exact pending migrations without implying they were applied",()=>{
 const result=buildAgentFactoryReadiness({migrationTrackingAvailable:true,appliedMigrationNames:names.slice(0,5)});
 assert.deepEqual(result.pendingMigrations,names.slice(5));
 assert.equal(result.migrations.find(x=>x.id==="0024").status,"applied");
 assert.equal(result.migrations.find(x=>x.id==="0030").status,"pending");
 assert.equal(result.note.includes("never applies migrations"),true);
});
test("does not infer readiness when migration tracking is unavailable",()=>{
 const result=buildAgentFactoryReadiness({migrationTrackingAvailable:false,env:{AGENT_FACTORY_CREDENTIAL_PEPPER:"x".repeat(40)}});
 assert.equal(result.migrations[0].applied,null);
 assert.equal(result.capabilities.find(x=>x.id==="promotion_queue").status,"unknown");
 assert.equal(result.capabilities.find(x=>x.id==="customer_credentials").status,"unknown");
});
test("R2 and sandbox capabilities require every dependency",()=>{
 const env={AGENT_SANDBOX_TOKEN:"s".repeat(40)};
 const noBindings=buildAgentFactoryReadiness({migrationTrackingAvailable:true,appliedMigrationNames:names,env});
 assert.equal(noBindings.capabilities.find(x=>x.id==="artifact_storage").ready,false);
 assert.equal(noBindings.capabilities.find(x=>x.id==="isolated_sandbox").status,"missing_r2_binding");
 const ready=buildAgentFactoryReadiness({migrationTrackingAvailable:true,appliedMigrationNames:names,env,hasR2Bucket:true,hasSandboxService:true});
 assert.equal(ready.capabilities.find(x=>x.id==="isolated_sandbox").ready,true);
});
test("customer runtime requires both customer migrations and the credential pepper",()=>{
 const result=buildAgentFactoryReadiness({migrationTrackingAvailable:true,appliedMigrationNames:names.slice(2),env:{AGENT_FACTORY_CREDENTIAL_PEPPER:"p".repeat(40)}});
 assert.equal(result.capabilities.find(x=>x.id==="customer_credentials").status,"pending_migration");
 const ready=buildAgentFactoryReadiness({migrationTrackingAvailable:true,appliedMigrationNames:names,env:{AGENT_FACTORY_CREDENTIAL_PEPPER:"p".repeat(40)}});
 assert.equal(ready.capabilities.find(x=>x.id==="customer_credentials").ready,true);
});
test("customer agent execution requires idempotency migration, credential pepper and Workers AI",()=>{
 const withoutAi=buildAgentFactoryReadiness({migrationTrackingAvailable:true,appliedMigrationNames:names,env:{AGENT_FACTORY_CREDENTIAL_PEPPER:"p".repeat(40)}});
 assert.equal(withoutAi.capabilities.find(x=>x.id==="customer_credentials").ready,true);
 assert.equal(withoutAi.capabilities.find(x=>x.id==="customer_agent_execution").status,"missing_ai_binding");
 const withoutIdempotency=buildAgentFactoryReadiness({migrationTrackingAvailable:true,appliedMigrationNames:names.filter(x=>!x.startsWith("0022")),env:{AGENT_FACTORY_CREDENTIAL_PEPPER:"p".repeat(40),AI:{run(){}}}});
 assert.equal(withoutIdempotency.capabilities.find(x=>x.id==="customer_agent_execution").status,"pending_migration");
 const ready=buildAgentFactoryReadiness({migrationTrackingAvailable:true,appliedMigrationNames:names,env:{AGENT_FACTORY_CREDENTIAL_PEPPER:"p".repeat(40),AI:{run(){}}}});
 assert.equal(ready.capabilities.find(x=>x.id==="customer_agent_execution").ready,true);
});
test("YouTube auto-refresh requires migrations, secrets and a live connection",()=>{
 const migrationsOnly=buildAgentFactoryReadiness({migrationTrackingAvailable:true,appliedMigrationNames:names,env:oauthEnv,nowMs:1000});
 assert.equal(migrationsOnly.capabilities.find(x=>x.id==="youtube_auto_refresh").status,"not_connected");
 const connected=buildAgentFactoryReadiness({migrationTrackingAvailable:true,appliedMigrationNames:names,env:oauthEnv,nowMs:1000,platformConnections:[{provider:"youtube",status:"connected",expires_at:"2099-01-01T00:00:00.000Z"}]});
 assert.equal(connected.capabilities.find(x=>x.id==="youtube_auto_refresh").ready,true);
 const expired=buildAgentFactoryReadiness({migrationTrackingAvailable:true,appliedMigrationNames:names,env:oauthEnv,nowMs:Date.parse("2026-01-01T00:00:00Z"),platformConnections:[{provider:"youtube",status:"connected",expires_at:"2025-01-01T00:00:00.000Z"}]});
 assert.equal(expired.capabilities.find(x=>x.id==="youtube_auto_refresh").status,"expired");
});
test("LinkedIn OAuth configuration is not confused with an active connection",()=>{
 const result=buildAgentFactoryReadiness({migrationTrackingAvailable:true,appliedMigrationNames:names,env:oauthEnv});
 assert.equal(result.capabilities.find(x=>x.id==="linkedin_oauth_config").ready,true);
 assert.equal(result.capabilities.find(x=>x.id==="linkedin_connection").status,"not_connected");
});
test("secret values are never returned",()=>{
 const secret="do-not-return-this-secret-value";
 const result=buildAgentFactoryReadiness({migrationTrackingAvailable:true,appliedMigrationNames:names,env:{AGENT_FACTORY_OAUTH_ENCRYPTION_KEY:secret}});
 assert.equal(JSON.stringify(result).includes(secret),false);
});


test("sandbox customer execution readiness exposes each missing dependency",()=>{
 const env={AGENT_FACTORY_CREDENTIAL_PEPPER:"p".repeat(40),AGENT_SANDBOX_TOKEN:"s".repeat(40)};
 const migrations=names;
 const missingR2=buildAgentFactoryReadiness({migrationTrackingAvailable:true,appliedMigrationNames:migrations,env,hasSandboxService:true});
 assert.equal(missingR2.capabilities.find(x=>x.id==="sandbox_customer_execution").status,"missing_r2_binding");
 const missingSandbox=buildAgentFactoryReadiness({migrationTrackingAvailable:true,appliedMigrationNames:migrations,env,hasR2Bucket:true});
 assert.equal(missingSandbox.capabilities.find(x=>x.id==="sandbox_customer_execution").status,"missing_sandbox_binding");
 const missingToken=buildAgentFactoryReadiness({migrationTrackingAvailable:true,appliedMigrationNames:migrations,env:{AGENT_FACTORY_CREDENTIAL_PEPPER:"p".repeat(40)},hasR2Bucket:true,hasSandboxService:true});
 assert.equal(missingToken.capabilities.find(x=>x.id==="sandbox_customer_execution").status,"missing_runner_secret");
 const ready=buildAgentFactoryReadiness({migrationTrackingAvailable:true,appliedMigrationNames:migrations,env,hasR2Bucket:true,hasSandboxService:true});
 assert.equal(ready.capabilities.find(x=>x.id==="sandbox_customer_execution").ready,true);
});

test("sandbox customer execution remains distinct from portable Workers AI execution",()=>{
 const env={AGENT_FACTORY_CREDENTIAL_PEPPER:"p".repeat(40),AI:{run(){}}};
 const portable=buildAgentFactoryReadiness({migrationTrackingAvailable:true,appliedMigrationNames:names,env});
 assert.equal(portable.capabilities.find(x=>x.id==="customer_agent_execution").ready,true);
 assert.equal(portable.capabilities.find(x=>x.id==="sandbox_customer_execution").ready,false);
});

test("promotion campaign attribution requires the attribution, marketplace and publication migrations",()=>{
 const applied=buildAgentFactoryReadiness({migrationTrackingAvailable:true,appliedMigrationNames:names});
 assert.equal(applied.migrations.find(x=>x.id==="0034").status,"applied");
 assert.equal(applied.capabilities.find(x=>x.id==="promotion_campaign_attribution").ready,true);
 const pending=buildAgentFactoryReadiness({migrationTrackingAvailable:true,appliedMigrationNames:names.filter(x=>!x.startsWith("0034"))});
 assert.equal(pending.capabilities.find(x=>x.id==="promotion_campaign_attribution").status,"pending_migration");
 assert.ok(pending.pendingMigrations.includes("0034_agent_factory_promotion_attribution.sql"));
});

test("tracks customer upgrades and promotion publication migrations as distinct capabilities",()=>{
 const applied=buildAgentFactoryReadiness({migrationTrackingAvailable:true,appliedMigrationNames:names});
 assert.equal(applied.migrations.find(x=>x.id==="0031").status,"applied");
 assert.equal(applied.migrations.find(x=>x.id==="0032").status,"applied");
 assert.equal(applied.capabilities.find(x=>x.id==="customer_version_upgrades").ready,true);
 assert.equal(applied.capabilities.find(x=>x.id==="promotion_publication_tracking").ready,true);
 const pending=buildAgentFactoryReadiness({migrationTrackingAvailable:true,appliedMigrationNames:names.filter(x=>!x.startsWith("0031")&&!x.startsWith("0032"))});
 assert.equal(pending.capabilities.find(x=>x.id==="customer_version_upgrades").status,"pending_migration");
 assert.equal(pending.capabilities.find(x=>x.id==="promotion_publication_tracking").status,"pending_migration");
 assert.ok(pending.pendingMigrations.includes("0031_agent_customer_version_upgrades.sql"));
 assert.ok(pending.pendingMigrations.includes("0032_agent_factory_promotion_publication.sql"));
});

test("LinkedIn publishing requires its lock migration and a live member connection",()=>{
 const disconnected=buildAgentFactoryReadiness({migrationTrackingAvailable:true,appliedMigrationNames:names,env:oauthEnv});
 assert.equal(disconnected.capabilities.find(x=>x.id==="linkedin_member_publishing").status,"not_connected");
 const connected=buildAgentFactoryReadiness({migrationTrackingAvailable:true,appliedMigrationNames:names,env:oauthEnv,platformConnections:[{provider:"linkedin",status:"connected",expires_at:"2099-01-01T00:00:00.000Z",granted_scopes_json:JSON.stringify(["openid","profile","w_member_social"])}]});
 assert.equal(connected.capabilities.find(x=>x.id==="linkedin_member_publishing").ready,true);
 const pending=buildAgentFactoryReadiness({migrationTrackingAvailable:true,appliedMigrationNames:names.filter(x=>!x.startsWith("0033")),env:oauthEnv,platformConnections:[{provider:"linkedin",status:"connected",expires_at:"2099-01-01T00:00:00.000Z"}]});
 assert.equal(pending.capabilities.find(x=>x.id==="linkedin_member_publishing").status,"pending_migration");
});

test("LinkedIn connection without OIDC profile scopes is not publish-ready",()=>{
 const result=buildAgentFactoryReadiness({migrationTrackingAvailable:true,appliedMigrationNames:names,env:oauthEnv,platformConnections:[{provider:"linkedin",status:"connected",expires_at:"2099-01-01T00:00:00.000Z",granted_scopes_json:JSON.stringify(["w_member_social"])}]});
 assert.equal(result.capabilities.find(x=>x.id==="linkedin_member_publishing").status,"missing_linkedin_scopes");
});


test("reports marketplace order, buyer access and entitlement capabilities from their exact migrations",()=>{
 const applied=buildAgentFactoryReadiness({migrationTrackingAvailable:true,appliedMigrationNames:names});
 for(const id of ["marketplace_order_drafts","order_lifecycle_audit","buyer_order_access","verified_payment_entitlements","order_campaign_attribution_integrity"]){
  assert.equal(applied.capabilities.find(x=>x.id===id).ready,true,id+" should be ready when all dependencies are applied");
 }
 const withoutBuyerAccess=buildAgentFactoryReadiness({migrationTrackingAvailable:true,appliedMigrationNames:names.filter(x=>!x.startsWith("0037"))});
 assert.equal(withoutBuyerAccess.capabilities.find(x=>x.id==="buyer_order_access").status,"pending_migration");
 assert.equal(withoutBuyerAccess.capabilities.find(x=>x.id==="verified_payment_entitlements").ready,true);
 const withoutAttributionProtection=buildAgentFactoryReadiness({migrationTrackingAvailable:true,appliedMigrationNames:names.filter(x=>!x.startsWith("0041"))});
 assert.equal(withoutAttributionProtection.capabilities.find(x=>x.id==="order_campaign_attribution_integrity").status,"pending_migration");
});

test("order capability readiness remains unknown when migration tracking is unavailable",()=>{
 const result=buildAgentFactoryReadiness({migrationTrackingAvailable:false,appliedMigrationNames:names});
 for(const id of ["marketplace_order_drafts","order_lifecycle_audit","buyer_order_access","verified_payment_entitlements","order_campaign_attribution_integrity"]){
  assert.equal(result.capabilities.find(x=>x.id===id).status,"unknown");
  assert.equal(result.capabilities.find(x=>x.id===id).ready,false);
 }
});


test("daily inference budget is ready only when its durable reservation migration is applied",()=>{
 const applied=buildAgentFactoryReadiness({migrationTrackingAvailable:true,appliedMigrationNames:names});
 assert.equal(applied.migrations.find(x=>x.id==="0042").status,"applied");
 assert.equal(applied.capabilities.find(x=>x.id==="inference_budget").ready,true);
 assert.equal(applied.capabilities.find(x=>x.id==="inference_budget").label,"Daily Agent Factory inference budget");
 const pending=buildAgentFactoryReadiness({migrationTrackingAvailable:true,appliedMigrationNames:names.filter(x=>!x.startsWith("0042"))});
 assert.equal(pending.capabilities.find(x=>x.id==="inference_budget").status,"pending_migration");
 assert.ok(pending.pendingMigrations.includes("0042_agent_factory_inference_budget.sql"));
 const unknown=buildAgentFactoryReadiness({migrationTrackingAvailable:false,appliedMigrationNames:names});
 assert.equal(unknown.capabilities.find(x=>x.id==="inference_budget").status,"unknown");
});
