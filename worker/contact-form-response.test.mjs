import test from "node:test";
import assert from "node:assert/strict";
import { classifyContactFormResponse } from "./contact-form-response.js";

const origin = "https://example.test";

test("only explicit same-origin message confirmation is classified submitted", () => {
  assert.deepEqual(
    classifyContactFormResponse({ status: 200, bodyText: "Thank you. Your message has been received.", finalUrl: origin + "/contact/thanks", expectedOrigin: origin }),
    { status: "submitted", reason: "The response contains an explicit message-received confirmation." }
  );
});

test("bare 2xx responses remain uncertain", () => {
  assert.equal(classifyContactFormResponse({ status: 200, bodyText: "<html>OK</html>" }).status, "uncertain");
  assert.equal(classifyContactFormResponse({ status: 204 }).status, "uncertain");
});

test("validation and CAPTCHA responses are rejected", () => {
  assert.equal(classifyContactFormResponse({ status: 200, bodyText: "Please verify you are human." }).status, "rejected");
  assert.equal(classifyContactFormResponse({ status: 422, bodyText: "Invalid email." }).status, "rejected");
});

test("timeouts, throttling, server errors, redirects and network failures remain uncertain", () => {
  for (const status of [302, 408, 425, 429, 500, 503]) {
    assert.equal(classifyContactFormResponse({ status, bodyText: "OK" }).status, "uncertain");
  }
  assert.equal(classifyContactFormResponse({ networkError: true }).status, "uncertain");
});

test("cross-origin redirects are never reported as submitted", () => {
  assert.equal(classifyContactFormResponse({
    status: 200,
    bodyText: "Thank you, message received.",
    finalUrl: "https://other.test/thanks",
    expectedOrigin: origin
  }).status, "uncertain");
});
