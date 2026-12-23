import test from "node:test";
import assert from "node:assert/strict";
import { normalizeMarketplaceInterest } from "./agent-factory-interest.js";

test("normalizes email and requires one-time launch notice consent", () => {
  assert.deepEqual(normalizeMarketplaceInterest({email:" Person@Example.com ",consent:true}), {
    email:"Person@Example.com",emailNormalized:"person@example.com"
  });
});
test("rejects missing or invalid email", () => {
  for (const email of ["","not-an-email","a@b","a@b.c","x".repeat(255)+"@example.com"]) {
    assert.throws(()=>normalizeMarketplaceInterest({email,consent:true}),/valid email/);
  }
});
test("rejects absent consent and honeypot submissions", () => {
  assert.throws(()=>normalizeMarketplaceInterest({email:"person@example.com"}),/consent/);
  assert.throws(()=>normalizeMarketplaceInterest({email:"person@example.com",consent:false}),/consent/);
  assert.throws(()=>normalizeMarketplaceInterest({email:"person@example.com",consent:true,website:"spam"}),/accepted/);
});
test("rejects non-object request bodies", () => {
  assert.throws(()=>normalizeMarketplaceInterest(null),/valid request/);
  assert.throws(()=>normalizeMarketplaceInterest([]),/valid request/);
});
