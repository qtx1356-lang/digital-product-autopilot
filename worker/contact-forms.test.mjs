import test from "node:test";
import assert from "node:assert/strict";
import { discoverContactForms } from "./contact-forms.js";

test("detects a same-origin enquiry form without exposing hidden values", () => {
  const html = `<form id="contact-enquiry" action="/contact/send" method="post">
    <input type="hidden" name="csrf_token" value="do-not-copy">
    <input type="text" name="full_name" required>
    <input type="email" name="email" required>
    <textarea name="message"></textarea>
  </form>`;
  const [form] = discoverContactForms(html, "https://example.test/contact");
  assert.equal(form.actionUrl, "https://example.test/contact/send");
  assert.equal(form.method, "post");
  assert.equal(form.readyForOwnerReview, true);
  assert.deepEqual(form.fields.map(field => field.name), ["full_name", "email", "message"]);
  assert.equal(JSON.stringify(form).includes("do-not-copy"), false);
});

test("blocks CAPTCHA and anti-bot forms for manual completion", () => {
  const html = `<form id="contact-form" action="/contact">
    <input name="email" type="email"><textarea name="message"></textarea>
    <div class="cf-turnstile"></div>
  </form>`;
  const [form] = discoverContactForms(html, "https://example.test/contact");
  assert.equal(form.captchaDetected, true);
  assert.equal(form.readyForOwnerReview, false);
  assert.match(form.blockedReason, /manual completion/i);
});

test("blocks external form actions", () => {
  const html = `<form id="contact-form" action="https://other.test/submit">
    <input name="email" type="email"><textarea name="message"></textarea>
  </form>`;
  const [form] = discoverContactForms(html, "https://example.test/contact");
  assert.equal(form.actionUrl, null);
  assert.equal(form.readyForOwnerReview, false);
});

test("blocks forms containing sensitive fields", () => {
  const html = `<form id="contact-form" action="/send">
    <input name="email" type="email"><input name="password" type="password">
    <textarea name="message"></textarea>
  </form>`;
  const [form] = discoverContactForms(html, "https://example.test/contact");
  assert.equal(form.unsafeFieldsDetected, true);
  assert.equal(form.readyForOwnerReview, false);
});

test("ignores unrelated forms", () => {
  const html = `<form id="newsletter" action="/subscribe">
    <input type="email" name="email"><button>Subscribe</button>
  </form>`;
  assert.deepEqual(discoverContactForms(html, "https://example.test/"), []);
});
