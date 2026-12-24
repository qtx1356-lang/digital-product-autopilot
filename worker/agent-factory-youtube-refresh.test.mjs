import test from "node:test";
import assert from "node:assert/strict";
import { shouldRefreshYouTubeToken, YOUTUBE_REFRESH_WINDOW_MS } from "./agent-factory-youtube-refresh.js";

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
