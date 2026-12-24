import test from "node:test";
import assert from "node:assert/strict";
import { buildPromotionQueueRecord, normalizePromotionSchedule, normalizePromotionQueueDecision } from "./agent-factory-promotion-queue.js";

const now = Date.parse("2026-12-24T10:00:00.000Z");
const draft = "A sufficiently detailed promotion draft describing a real workflow, the audience problem, and practical steps without unsupported claims. ".repeat(2);

test("normalizes a valid scheduled time to UTC", () => {
  assert.equal(normalizePromotionSchedule("2026-12-25T12:00:00+05:30",now),"2026-12-25T06:30:00.000Z");
});

test("rejects missing timezone, past and too-distant schedules", () => {
  assert.throws(() => normalizePromotionSchedule("2026-12-25T12:00",now),/explicit timezone/);
  assert.throws(() => normalizePromotionSchedule("2026-12-24T10:04:00Z",now),/five minutes/);
  assert.throws(() => normalizePromotionSchedule("2027-02-01T10:00:00Z",now),/30 days/);
});

test("dedupe key is stable for same listing, channel and content", async () => {
  const input = {listingId:"listing_123",channel:"Quora answer outline",content:draft,scheduledAt:"2026-12-25T12:00:00Z",nowMs:now};
  const first = await buildPromotionQueueRecord(input);
  const second = await buildPromotionQueueRecord({...input,scheduledAt:"2026-12-26T12:00:00Z"});
  assert.equal(first.dedupeKey,second.dedupeKey);
  assert.equal(first.scheduledAt,"2026-12-25T12:00:00.000Z");
});

test("different listing, channel or content gets a different dedupe key", async () => {
  const input = {listingId:"listing_123",channel:"Quora answer outline",content:draft,scheduledAt:"2026-12-25T12:00:00Z",nowMs:now};
  const first = await buildPromotionQueueRecord(input);
  const otherListing = await buildPromotionQueueRecord({...input,listingId:"listing_456"});
  const otherChannel = await buildPromotionQueueRecord({...input,channel:"SEO article brief"});
  const otherContent = await buildPromotionQueueRecord({...input,content:draft+"A different paragraph adds a distinct audience insight."});
  assert.notEqual(first.dedupeKey,otherListing.dedupeKey);
  assert.notEqual(first.dedupeKey,otherChannel.dedupeKey);
  assert.notEqual(first.dedupeKey,otherContent.dedupeKey);
});

test("queue decisions only allow explicit approval or cancellation", () => {
  assert.deepEqual(normalizePromotionQueueDecision({status:"approved"}),{status:"approved"});
  assert.deepEqual(normalizePromotionQueueDecision({status:"cancelled"}),{status:"cancelled"});
  assert.throws(() => normalizePromotionQueueDecision({status:"published"}),/approved or cancelled/);
});
