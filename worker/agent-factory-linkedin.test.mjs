import test from "node:test";
import assert from "node:assert/strict";
import { normalizeLinkedInMemberIdentity, buildLinkedInTextPost, normalizeLinkedInPostResponse, canReconcileLinkedInPublication } from "./agent-factory-linkedin.js";

test("LinkedIn member identity is normalized to a person URN", () => {
  assert.deepEqual(normalizeLinkedInMemberIdentity({sub:"member_123",name:"Example Member"}),{
    authorUrn:"urn:li:person:member_123",accountLabel:"Example Member"
  });
  assert.throws(()=>normalizeLinkedInMemberIdentity({sub:"bad:subject"}),/valid member identity/);
});

test("text post payload is public and restricted to a connected member URN", () => {
  const payload=buildLinkedInTextPost({authorUrn:"urn:li:person:abc_123",commentary:"Useful product note"});
  assert.equal(payload.visibility,"PUBLIC");
  assert.equal(payload.lifecycleState,"PUBLISHED");
  assert.equal(payload.distribution.feedDistribution,"MAIN_FEED");
  assert.throws(()=>buildLinkedInTextPost({authorUrn:"urn:li:organization:123",commentary:"text"}),/member profile/);
  assert.throws(()=>buildLinkedInTextPost({authorUrn:"urn:li:person:abc",commentary:" "}),/1–3,000/);
  assert.throws(()=>buildLinkedInTextPost({authorUrn:"urn:li:person:abc",commentary:"x".repeat(3001)}),/1–3,000/);
});

test("only a confirmed LinkedIn post URN becomes a canonical post URL", () => {
  assert.deepEqual(normalizeLinkedInPostResponse({status:201,postUrn:"urn:li:share:12345"}),{
    postUrn:"urn:li:share:12345",
    publishedUrl:"https://www.linkedin.com/feed/update/urn:li:share:12345"
  });
  assert.throws(()=>normalizeLinkedInPostResponse({status:500,postUrn:"urn:li:share:123"}),/did not confirm/);
  assert.throws(()=>normalizeLinkedInPostResponse({status:201,postUrn:"https://evil.example"}),/unexpected post identifier/);
});

test("LinkedIn reconciliation is limited to approved, locked, unpublished LinkedIn items", () => {
  const eligible = {
    status: "approved",
    channel: "LinkedIn post",
    publicationStatus: "not_posted",
    publicationLockToken: "attempt-123"
  };
  assert.equal(canReconcileLinkedInPublication(eligible), true);
  for (const change of [
    { status: "pending_review" },
    { status: "cancelled" },
    { channel: "Quora answer outline" },
    { publicationStatus: "posted" },
    { publicationLockToken: null },
    { publicationLockToken: "  " }
  ]) assert.equal(canReconcileLinkedInPublication({ ...eligible, ...change }), false);
});
