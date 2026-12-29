import test from "node:test";
import assert from "node:assert/strict";
import { buildPromotionQueueRecord, normalizePromotionSchedule, normalizePromotionQueueDecision, classifyPromotionQueueTiming } from "./agent-factory-promotion-queue.js";

const now = Date.parse("2026-12-24T10:00:00.000Z");
const draft = "A sufficiently detailed promotion draft describing a real workflow, the audience problem, and practical steps without unsupported claims. ".repeat(2);

test("normalizes a valid scheduled time to UTC", () => {
  assert.equal(normalizePromotionSchedule("2026-12-25T12:00:00+05:30",now),"2026-12-25T06:30:00.000Z");
});

test("rejects missing timezone, past and too-distant schedules", () => {
  assert.throws(() => normalizePromotionSchedule("2026-12-25T12:00",now),/explicit timezone/);
  assert.throws(() => normalizePromotionSchedule("2026-12-24T10:04:00Z",now),/five minutes/);
  assert.throws(() => normalizePromotionSchedule("2027-02-01T10:00:00Z",now),/30 days/);
  assert.throws(() => normalizePromotionSchedule("2026-02-30T10:00:00Z",now),/valid scheduled date/);
  assert.throws(() => normalizePromotionSchedule("2026-12-25T24:00:00Z",now),/valid scheduled date/);
  assert.throws(() => normalizePromotionSchedule("2026-12-25T12:00:00+25:00",now),/valid scheduled date/);
  assert.throws(() => normalizePromotionSchedule("2026-12-25T12:00:00+14:30",now),/valid scheduled date/);
  assert.equal(normalizePromotionSchedule("2026-12-25T12:00:00+14:00",now),"2026-12-24T22:00:00.000Z");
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

test("queue decisions only allow explicit approval or cancellation", async () => {
  assert.deepEqual(normalizePromotionQueueDecision({status:"approved"}),{status:"approved"});
  assert.deepEqual(normalizePromotionQueueDecision({status:"cancelled"}),{status:"cancelled"});
  assert.throws(() => normalizePromotionQueueDecision({status:"published"}),/approved or cancelled/);
  await assert.rejects(buildPromotionQueueRecord({listingId:"listing_123",channel:"Unknown channel",content:draft,scheduledAt:"2026-12-25T12:00:00Z",nowMs:now}),/supported promotion channel/);
});


test("classifies overdue review, elapsed manual schedule, due soon and cancelled safely", () => {
  const base = Date.parse("2026-12-24T10:00:00.000Z");
  assert.deepEqual(classifyPromotionQueueTiming({status:"pending_review",scheduled_at:"2026-12-24T09:00:00.000Z"},base),{timing_status:"overdue_review",timing_label:"Overdue · needs operator review",overdue_minutes:60});
  assert.equal(classifyPromotionQueueTiming({status:"approved",scheduled_at:"2026-12-24T09:30:00.000Z"},base).timing_status,"schedule_elapsed");
  assert.equal(classifyPromotionQueueTiming({status:"pending_review",scheduled_at:"2026-12-24T11:00:00.000Z"},base).timing_status,"due_soon");
  assert.equal(classifyPromotionQueueTiming({status:"cancelled",scheduled_at:"invalid"},base).timing_status,"cancelled");
});

test("invalid queue schedule is flagged without throwing", () => {
  assert.equal(classifyPromotionQueueTiming({status:"pending_review",scheduled_at:"bad"},0).timing_status,"invalid_schedule");
});
