import test from "node:test";
import assert from "node:assert/strict";
import { listAgentFactoryConnectionProviders, validateConnectionRevocation } from "./agent-factory-connections.js";

test("connection catalogue defaults to disconnected and never enables publishing", () => {
  const providers=listAgentFactoryConnectionProviders();
  assert.equal(providers.length,6);
  assert.ok(providers.every(p=>p.status==="not_connected" && p.publishing_enabled===false));
});

test("provider readiness reflects configured OAuth client credentials without claiming connection", () => {
  const providers=listAgentFactoryConnectionProviders({LINKEDIN_CLIENT_ID:"id",LINKEDIN_CLIENT_SECRET:"secret",YOUTUBE_CLIENT_ID:"id"});
  const linkedin=providers.find(p=>p.provider==="linkedin");
  const youtube=providers.find(p=>p.provider==="youtube");
  assert.equal(linkedin.oauth_ready,true);
  assert.equal(linkedin.status,"not_connected");
  assert.equal(youtube.oauth_ready,false);
  assert.deepEqual(youtube.missing_configuration,["YOUTUBE_CLIENT_SECRET"]);
});

test("connection records expose only safe account metadata and bounded scopes", () => {
  const [linkedin]=listAgentFactoryConnectionProviders({},[{provider:"linkedin",status:"connected",account_label:"Company Page",granted_scopes_json:'["w_member_social",5,"x".repeat(300)]',connected_at:"2026-12-24"}]);
  assert.equal(linkedin.status,"connected");
  assert.equal(linkedin.account_label,"Company Page");
  assert.deepEqual(linkedin.granted_scopes,["w_member_social"]);
  assert.equal(linkedin.publishing_enabled,false);
});

test("Reddit stays gated and unsupported revocation is rejected", () => {
  const [reddit]=listAgentFactoryConnectionProviders({REDDIT_CLIENT_ID:"id",REDDIT_CLIENT_SECRET:"secret"}).filter(p=>p.provider==="reddit");
  assert.equal(reddit.oauth_ready,false);
  assert.match(reddit.note,/commercial-use approvals/);
  assert.equal(validateConnectionRevocation("linkedin"),"linkedin");
  assert.throws(()=>validateConnectionRevocation("unknown"),/Unsupported/);
});
