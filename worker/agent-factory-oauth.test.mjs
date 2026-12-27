import test from "node:test";
import assert from "node:assert/strict";
import { buildAgentFactoryOAuthUrl, normalizeOAuthTokenResponse, normalizeOAuthRefreshResponse, encryptOAuthTokenBundle, decryptOAuthTokenBundle, hashOAuthState, createOAuthState, oauthRedirectUri } from "./agent-factory-oauth.js";

test("LinkedIn authorization URL requests the approved minimum posting scope and exact callback", () => {
  const url=new URL(buildAgentFactoryOAuthUrl("linkedin",{clientId:"client",redirectUri:oauthRedirectUri("linkedin"),state:"random-state"}));
  assert.equal(url.origin,"https://www.linkedin.com");
  assert.equal(url.searchParams.get("response_type"),"code");
  assert.equal(url.searchParams.get("scope"),"openid profile w_member_social");
  assert.equal(url.searchParams.get("redirect_uri"),oauthRedirectUri("linkedin"));
  assert.equal(url.searchParams.get("state"),"random-state");
});

test("YouTube requests offline access and the upload scope", () => {
  const url=new URL(buildAgentFactoryOAuthUrl("youtube",{clientId:"client",redirectUri:oauthRedirectUri("youtube"),state:"random-state"}));
  assert.equal(url.origin,"https://accounts.google.com");
  assert.equal(url.searchParams.get("scope"),"https://www.googleapis.com/auth/youtube.upload");
  assert.equal(url.searchParams.get("access_type"),"offline");
  assert.equal(url.searchParams.get("include_granted_scopes"),"true");
});

test("token response validation requires the requested scope and bounded lifetime", () => {
  assert.equal(normalizeOAuthTokenResponse("linkedin",{access_token:"abcdefgh",expires_in:3600,scope:"openid profile w_member_social"}).scope.includes("w_member_social"),true);
  assert.throws(()=>normalizeOAuthTokenResponse("linkedin",{access_token:"abcdefgh",expires_in:3600,scope:"r_liteprofile"}),/required publishing scope/);
  assert.throws(()=>normalizeOAuthTokenResponse("youtube",{access_token:"abcdefgh",expires_in:10,scope:"https://www.googleapis.com/auth/youtube.upload"}),/lifetime/);
  assert.throws(()=>normalizeOAuthTokenResponse("youtube",{access_token:"short",expires_in:3600,scope:"https://www.googleapis.com/auth/youtube.upload"}),/invalid access token/);
});

test("YouTube refresh response preserves refresh token and validates scope", () => {
  const previous={refresh_token:"previous-refresh",scope:["https://www.googleapis.com/auth/youtube.upload"]};
  const refreshed=normalizeOAuthRefreshResponse({access_token:"refreshed-access-token",expires_in:3600,scope:"https://www.googleapis.com/auth/youtube.upload"},previous);
  assert.equal(refreshed.refresh_token,"previous-refresh");
  assert.equal(refreshed.scope[0],"https://www.googleapis.com/auth/youtube.upload");
  assert.throws(()=>normalizeOAuthRefreshResponse({access_token:"refreshed-access-token",expires_in:3600,scope:"openid"},previous),/upload scope/);
  assert.throws(()=>normalizeOAuthRefreshResponse({access_token:"refreshed-access-token",expires_in:30,scope:previous.scope},previous),/lifetime/);
});

test("AES-GCM encrypts tokens at rest and detects tampering or wrong keys", async () => {
  const bundle={access_token:"private-access-token",refresh_token:"private-refresh-token",scope:["w_member_social"]};
  const encrypted=await encryptOAuthTokenBundle(bundle,"x".repeat(40));
  assert.equal(typeof encrypted.ciphertext,"string");
  assert.ok(!encrypted.ciphertext.includes(bundle.access_token));
  assert.deepEqual(await decryptOAuthTokenBundle({...encrypted,token_bundle_ciphertext:encrypted.ciphertext,token_iv:encrypted.iv}, "x".repeat(40)),bundle);
  await assert.rejects(()=>decryptOAuthTokenBundle({...encrypted,token_bundle_ciphertext:encrypted.ciphertext,token_iv:encrypted.iv},"y".repeat(40)));
});

test("OAuth state is random, URL-safe and stored as a one-way hash", async () => {
  const first=createOAuthState(), second=createOAuthState();
  assert.notEqual(first,second);
  assert.match(first,/^[A-Za-z0-9_-]{40,50}$/);
  assert.equal((await hashOAuthState(first)).length,64);
  assert.notEqual(await hashOAuthState(first),first);
});
