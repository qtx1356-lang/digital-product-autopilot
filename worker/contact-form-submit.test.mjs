import test from "node:test";
import assert from "node:assert/strict";
import { prepareContactFormSubmission } from "./contact-form-submit.js";

const form = {
  readyForOwnerReview: true, method: "post", actionUrl: "https://example.test/contact/send",
  fields: [
    { name: "name", type: "text", required: true },
    { name: "email", type: "email", required: true },
    { name: "message", type: "textarea", required: true }
  ]
};
const common = {
  form, pageUrl: "https://example.test/contact",
  values: { name: "Sanjiv", email: "owner@example.test", message: "I'd like to share an audit." },
  approved: true, lawfulBasisConfirmed: true, lawfulBasis: "legitimate_interest",
  idempotencyKey: "submission-key-123456"
};

test("builds an encoded POST plan only after owner approval and lawful-basis confirmation", () => {
  const plan = prepareContactFormSubmission(common);
  assert.equal(plan.method, "POST");
  assert.equal(plan.url, form.actionUrl);
  assert.match(plan.body, /name=Sanjiv/);
  assert.equal(plan.idempotencyKey, common.idempotencyKey);
  assert.equal(plan.requiresOwnerApproval, false);
});

test("rejects missing owner approval or lawful basis", () => {
  assert.throws(() => prepareContactFormSubmission({ ...common, approved: false }), /Owner approval/);
  assert.throws(() => prepareContactFormSubmission({ ...common, lawfulBasisConfirmed: false }), /lawful basis/);
});

test("blocks CAPTCHA and unsupported forms", () => {
  assert.throws(() => prepareContactFormSubmission({ ...common, form: { ...form, captchaDetected: true } }), /blocked/);
  assert.throws(() => prepareContactFormSubmission({ ...common, form: { ...form, readyForOwnerReview: false } }), /blocked/);
});

test("blocks GET, cross-origin and private destinations", () => {
  assert.throws(() => prepareContactFormSubmission({ ...common, form: { ...form, method: "get" } }), /POST/);
  assert.throws(() => prepareContactFormSubmission({ ...common, form: { ...form, actionUrl: "https://other.test/send" } }), /Cross-origin/);
  assert.throws(() => prepareContactFormSubmission({ ...common, form: { ...form, actionUrl: "http://127.0.0.1/send" } }), /Cross-origin/);
});

test("blocks sensitive fields, missing required values, and unexpected fields", () => {
  const unsafe = { ...form, fields: [...form.fields, { name: "account_number", type: "text" }] };
  assert.throws(() => prepareContactFormSubmission({ ...common, form: unsafe }), /unsafe or unsupported/);
  assert.throws(() => prepareContactFormSubmission({ ...common, values: { ...common.values, email: "" } }), /Required field/);
  assert.throws(() => prepareContactFormSubmission({ ...common, values: { ...common.values, hidden: "x" } }), /Unexpected form field/);
});

test("requires a stable idempotency key", () => {
  assert.throws(() => prepareContactFormSubmission({ ...common, idempotencyKey: "short" }), /idempotency key/);
});
