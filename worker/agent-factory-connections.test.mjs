import test from "node:test";
import assert from "node:assert/strict";
import { listAgentFactoryConnectionProviders, validateConnectionRevocation } from "./agent-factory-connections.js";

test("connection catalogue defaults to disconnected and never enables publishing", () => {
  const providers=listAgentFactoryConnectionProviders();
  assert.equal(providers.length,6);
  assert.ok(providers.every(p=>p.status==="not_connected" && p.publishing_enabled===false));
});

test("provider readiness reflects configured OAuth client credentials without claiming connection", () => {
  const providers=listAgentFactoryConnectionProviders({LINKEDIN_CLIENT_ID:"id",LINKEDIN_CLIENT_SECRET:"secret",YOUTUBE_CLIENT_ID:"id",AGENT_FACTORY_OAUTH_ENCRYPTION_KEY:"x".repeat(40)});
  const linkedin=providers.find(p=>p.provider==="linkedin");
  const youtube=providers.find(p=>p.provider==="youtube");
  assert.equal(linkedin.credentials_configured,true);
  assert.equal(linkedin.oauth_flow_enabled,false);
  assert.equal(linkedin.status,"not_connected");
  assert.equal(youtube.credentials_configured,false);
  assert.equal(youtube.oauth_flow_enabled,false);
  assert.deepEqual(youtube.missing_configuration,["YOUTUBE_CLIENT_SECRET"]);
});

test("OAuth connect is exposed only when client credentials, encryption key and state storage are ready", () => {
  const env={LINKEDIN_CLIENT_ID:"id",LINKEDIN_CLIENT_SECRET:"secret",AGENT_FACTORY_OAUTH_ENCRYPTION_KEY:"x".repeat(40)};
  const providers=listAgentFactoryConnectionProviders(env,[],true);
  assert.equal(providers.find(p=>p.provider==="linkedin").oauth_flow_enabled,true);
  assert.equal(providers.find(p=>p.provider==="youtube").oauth_flow_enabled,false);
});

test("expired OAuth credentials are not displayed as connected", () => {
  const [linkedin]=listAgentFactoryConnectionProviders({},[{provider:"linkedin",status:"connected",expires_at:"2000-01-01T00:00:00.000Z"}]);
  assert.equal(linkedin.status,"expired");
  assert.equal(linkedin.publishing_enabled,false);
  const youtube=listAgentFactoryConnectionProviders({},[{provider:"youtube",status:"connected",expires_at:"2999-01-01T00:00:00.000Z"}]).find(p=>p.provider==="youtube");
  assert.equal(youtube.status,"connected");
});

test("connection records expose only safe account metadata and bounded scopes", () => {
  const [linkedin]=listAgentFactoryConnectionProviders({},[{provider:"linkedin",status:"connected",account_label:"Company Page",granted_scopes_json:JSON.stringify(["w_member_social",5,"x".repeat(300)]),connected_at:"2026-12-24"}]);
  assert.equal(linkedin.status,"connected");
  assert.equal(linkedin.account_label,"Company Page");
  assert.deepEqual(linkedin.granted_scopes,["w_member_social"]);
  assert.equal(linkedin.publishing_enabled,false);
});

test("Reddit stays gated and unsupported revocation is rejected", () => {
  const [reddit]=listAgentFactoryConnectionProviders({REDDIT_CLIENT_ID:"id",REDDIT_CLIENT_SECRET:"secret"}).filter(p=>p.provider==="reddit");
  assert.equal(reddit.credentials_configured,true);
  assert.equal(reddit.oauth_flow_enabled,false);
  assert.match(reddit.note,/commercial-use approvals/);
  assert.equal(validateConnectionRevocation("linkedin"),"linkedin");
  assert.throws(()=>validateConnectionRevocation("unknown"),/Unsupported/);
});

test("LinkedIn publishing readiness requires a connected member and all three scopes",()=>{
 const record={provider:"linkedin",status:"connected",expires_at:"2999-01-01T00:00:00.000Z",granted_scopes_json:JSON.stringify(["openid","profile","w_member_social"])};
 const [ready]=listAgentFactoryConnectionProviders({LINKEDIN_CLIENT_ID:"id",LINKEDIN_CLIENT_SECRET:"secret",AGENT_FACTORY_OAUTH_ENCRYPTION_KEY:"x".repeat(40)},[record],true);
 assert.equal(ready.publishing_enabled,true);
 const [incomplete]=listAgentFactoryConnectionProviders({},[{...record,granted_scopes_json:JSON.stringify(["w_member_social"])}]);
 assert.equal(incomplete.publishing_enabled,false);
});
