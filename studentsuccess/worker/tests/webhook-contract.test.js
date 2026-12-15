const test = require("node:test");
const assert = require("node:assert/strict");
const { createHash, createHmac, timingSafeEqual } = require("node:crypto");

function signingKey(token) { return createHash("sha256").update(token, "utf8").digest(); }
function signature(token, timestamp, eventId, rawBody) {
  return createHmac("sha256", signingKey(token)).update(timestamp + "." + eventId + "." + rawBody, "utf8").digest("hex");
}
function verify(token, timestamp, eventId, rawBody, supplied) {
  if (!/^\\d{10}$/.test(timestamp) || !/^[a-zA-Z0-9._:-]{8,160}$/.test(eventId) || !/^[a-f0-9]{64}$/.test(supplied)) return false;
  const expected = Buffer.from(signature(token, timestamp, eventId, rawBody), "hex");
  const actual = Buffer.from(supplied, "hex");
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
test("valid signature covers timestamp, event ID and exact raw body", () => {
  const token="a".repeat(64), timestamp="1797350000", eventId="evt-12345678", raw='{"eventType":"activity","learnerEmail":"learner@example.com"}';
  assert.equal(verify(token,timestamp,eventId,raw,signature(token,timestamp,eventId,raw)),true);
});
test("signature rejects altered JSON bytes and event IDs", () => {
  const token="b".repeat(64), timestamp="1797350000", eventId="evt-12345678", raw='{"eventType":"activity"}', signed=signature(token,timestamp,eventId,raw);
  assert.equal(verify(token,timestamp,eventId,raw+" ",signed),false);
  assert.equal(verify(token,timestamp,"evt-87654321",raw,signed),false);
});
test("signature rejects wrong token and malformed headers", () => {
  const token="c".repeat(64), timestamp="1797350000", eventId="evt-12345678", raw='{"eventType":"activity"}', signed=signature(token,timestamp,eventId,raw);
  assert.equal(verify("d".repeat(64),timestamp,eventId,raw,signed),false);
  assert.equal(verify(token,"now",eventId,raw,signed),false);
  assert.equal(verify(token,timestamp,"x",raw,signed),false);
  assert.equal(verify(token,timestamp,eventId,raw,"invalid"),false);
});
