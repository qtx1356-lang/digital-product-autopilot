import test from "node:test";
import assert from "node:assert/strict";
import { shouldRefreshYouTubeToken, refreshYouTubeConnection, YOUTUBE_REFRESH_WINDOW_MS } from "./agent-factory-youtube-refresh.js";
import { encryptOAuthTokenBundle } from "./agent-factory-oauth.js";

test("refresh window begins 45 minutes before expiry",()=>{
 const now=Date.parse("2026-12-24T00:00:00.000Z");
 assert.equal(shouldRefreshYouTubeToken(new Date(now+YOUTUBE_REFRESH_WINDOW_MS).toISOString(),now),true);
 assert.equal(shouldRefreshYouTubeToken(new Date(now+YOUTUBE_REFRESH_WINDOW_MS+1).toISOString(),now),false);
 assert.equal(shouldRefreshYouTubeToken(new Date(now-1).toISOString(),now),true);
});
test("missing or malformed expiry does not trigger an automatic refresh",()=>{
 assert.equal(shouldRefreshYouTubeToken(null,Date.now()),false);
 assert.equal(shouldRefreshYouTubeToken("not-a-date",Date.now()),false);
});
test("manual refresh can explicitly bypass the expiry window",()=>{
 assert.equal(shouldRefreshYouTubeToken("2999-01-01T00:00:00.000Z",Date.now(),true),true);
});


test("a disconnect during provider refresh cannot restore the YouTube connection",async()=>{
 const secret="test-oauth-encryption-secret-at-least-32-chars";
 const now=Date.parse("2026-12-24T00:00:00.000Z");
 const encrypted=await encryptOAuthTokenBundle({
  access_token:"old-access-token-123",
  refresh_token:"refresh-token-123",
  scope:["https://www.googleapis.com/auth/youtube.upload"]
 },secret);
 const connection={
  provider:"youtube",status:"connected",expires_at:new Date(now+1000).toISOString(),
  ...{token_bundle_ciphertext:encrypted.ciphertext,token_iv:encrypted.iv,key_version:encrypted.key_version},
  refresh_lock_until:null
 };
 const db={
  prepare(sql){
   return {
    bind(...values){this.values=values;return this;},
    async first(){
     if(sql.includes("refresh_lock_until=?")) return connection.refresh_lock_until===this.values[0]?{...connection}:null;
     return {...connection};
    },
    async run(){
     if(sql.startsWith("UPDATE af_platform_connections SET refresh_lock_until=?")){
      if(connection.refresh_lock_until && connection.refresh_lock_until>this.values[1]) return {meta:{changes:0}};
      connection.refresh_lock_until=this.values[0];return {meta:{changes:1}};
     }
     if(sql.includes("SET status='connected'")){
      const lease=this.values.at(-1);
      if(connection.refresh_lock_until!==lease || !["connected","expired"].includes(connection.status)) return {meta:{changes:0}};
      connection.status="connected";connection.refresh_lock_until=null;return {meta:{changes:1}};
     }
     if(sql.includes("SET refresh_lock_until=NULL")){
      if(sql.includes("refresh_lock_until=?") && connection.refresh_lock_until!==this.values[0]) return {meta:{changes:0}};
      connection.refresh_lock_until=null;return {meta:{changes:1}};
     }
     return {meta:{changes:1}};
    }
   };
  }
 };
 const result=await refreshYouTubeConnection({
  DB:db,YOUTUBE_CLIENT_ID:"client-id",YOUTUBE_CLIENT_SECRET:"client-secret",
  AGENT_FACTORY_OAUTH_ENCRYPTION_KEY:secret
 },{
  now,
  fetchImpl:async()=> {
   // Simulate the owner disconnecting while the provider request is in flight.
   connection.status="revoked";
   connection.refresh_lock_until=null;
   return new Response(JSON.stringify({
    access_token:"new-access-token-123",expires_in:3600,
    scope:"https://www.googleapis.com/auth/youtube.upload"
   }),{status:200});
  }
 });
 assert.equal(result.status,"lease_lost");
 assert.equal(connection.status,"revoked");
 assert.equal(connection.refresh_lock_until,null);
});
