import test from "node:test";
import assert from "node:assert/strict";
import { isSafePublicSourceUrl } from "./agent-factory-source.js";
test("accepts ordinary public HTTP and HTTPS listing URLs", () => {
  assert.equal(isSafePublicSourceUrl("https://www.example.org/jobs/123"), true);
  assert.equal(isSafePublicSourceUrl("http://jobs.example.org/project"), true);
});
test("rejects non-HTTP protocols, credentials and non-standard ports", () => {
  assert.equal(isSafePublicSourceUrl("file:///etc/passwd"), false);
  assert.equal(isSafePublicSourceUrl("https://user:pass@example.org/listing"), false);
  assert.equal(isSafePublicSourceUrl("https://example.org:8443/listing"), false);
});
test("rejects localhost, private-network IP literals and metadata IP literals", () => {
  for (const url of ["http://localhost/admin","http://127.0.0.1/","http://10.0.0.8/","http://192.168.1.2/","http://169.254.169.254/latest/meta-data/","http://[::1]/"]) assert.equal(isSafePublicSourceUrl(url), false, url);
});
test("rejects internal and reserved host suffixes", () => {
  for (const url of ["https://service.local/","https://db.internal/","https://host.test/","https://site.example/"]) assert.equal(isSafePublicSourceUrl(url), false, url);
});
test("rejects malformed hostnames", () => {
  assert.equal(isSafePublicSourceUrl("https://-bad.example.org/"), false);
  assert.equal(isSafePublicSourceUrl("not a url"), false);
});
