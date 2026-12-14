import test from "node:test";
import assert from "node:assert/strict";
import {
  auditAeo,
  extractSearchResults,
  searchPublicWebFallback,
  setBusinessWhatsAppConsent,
  sendBusinessWhatsAppTemplate
} from "./business-discovery.js";

const lead = {
  id: "lead-1",
  business_name: "Example Home Services",
  website_url: "https://example.test/",
  phone_number: "919999999999",
  whatsapp_opt_in: 1,
  whatsapp_opt_in_source: "Explicit website form opt-in",
  aeo_findings_json: "[]",
  recommended_offer: "Website improvement plan"
};

class MockDB {
  constructor() {
    this.statements = [];
    this.eventType = "send_started";
    this.eventStatus = "pending";
    this.insertChanges = 1;
  }
  prepare(sql) {
    const db = this;
    let params = [];
    return {
      bind(...values) { params = values; return this; },
      async first() {
        if (sql.startsWith("SELECT * FROM business_leads")) return { ...lead };
        if (sql.startsWith("SELECT id,phone_number,whatsapp_opt_in")) return { id: lead.id, phone_number: lead.phone_number, whatsapp_opt_in: 1 };
        if (sql.startsWith("SELECT event_type")) return { event_type: db.eventType };
        return null;
      },
      async run() {
        db.statements.push({ sql, params });
        if (sql.startsWith("INSERT OR IGNORE")) return { meta: { changes: db.insertChanges } };
        if (sql.includes("SET event_type='send_failed'")) db.eventType = "send_failed";
        if (sql.includes("SET event_type='message_accepted'")) db.eventType = "message_accepted";
        if (sql.includes("SET status='uncertain'")) db.eventStatus = "uncertain";
        if (sql.includes("SET status='accepted'")) db.eventStatus = "accepted";
        return { meta: { changes: 1 } };
      }
    };
  }
}

function envWith(db) {
  return {
    DB: db,
    WHATSAPP_ACCESS_TOKEN: "test-token",
    WHATSAPP_PHONE_NUMBER_ID: "test-phone-id",
    WHATSAPP_TEMPLATE_NAME: "approved_test_template"
  };
}

test("WhatsApp opt-out clears the consent record and logs revocation", async () => {
  const db = new MockDB();
  const result = await setBusinessWhatsAppConsent(envWith(db), "lead-1", {
    optedIn: false,
    confirmed: true,
    consentSource: "Owner revoked consent"
  });
  assert.equal(result.whatsappOptIn, false);
  assert.match(db.statements[0].sql, /whatsapp_opt_in=0/);
  assert.match(db.statements[1].sql, /opt_out_recorded/);
});

test("WhatsApp opt-in requires explicit confirmation and evidence", async () => {
  const db = new MockDB();
  await assert.rejects(
    setBusinessWhatsAppConsent(envWith(db), "lead-1", { optedIn: true, confirmed: false }),
    /explicitly opted in/
  );
  assert.equal(db.statements.length, 0);
});

test("ambiguous network failure retains the send lock", async () => {
  const db = new MockDB();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("simulated network timeout"); };
  try {
    await assert.rejects(
      sendBusinessWhatsAppTemplate(envWith(db), "lead-1"),
      /delivery status is uncertain/i
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(db.eventType, "send_started");
  assert.equal(db.eventStatus, "uncertain");
});

test("a definite provider rejection releases the send lock for a corrected retry", async () => {
  const db = new MockDB();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: false,
    status: 400,
    json: async () => ({ error: { message: "Template rejected" } })
  });
  try {
    await assert.rejects(sendBusinessWhatsAppTemplate(envWith(db), "lead-1"), /Template rejected/);
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(db.eventType, "send_failed");
});

test("an existing send lock blocks a duplicate request before contacting Meta", async () => {
  const db = new MockDB();
  db.insertChanges = 0;
  const originalFetch = globalThis.fetch;
  let fetchCalled = false;
  globalThis.fetch = async () => { fetchCalled = true; throw new Error("must not be called"); };
  try {
    await assert.rejects(sendBusinessWhatsAppTemplate(envWith(db), "lead-1"), /already sending or was previously accepted/);
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(fetchCalled, false);
});

test("AEO audit parses nested JSON-LD graphs and recognizes business identity signals", () => {
  const html = `<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"LocalBusiness","name":"Example Services","sameAs":["https://www.linkedin.com/company/example"],"address":{"@type":"PostalAddress","streetAddress":"1 Main Street"},"telephone":"+911234567890"},{"@type":"Service","name":"Repairs"}]}</script><h1>Example Services</h1><h2>Repairs</h2>`;
  const result = auditAeo(html, "About us. Certified experts. Areas served in Patna. Customer reviews. Repair services and pricing. Contact our team.");
  assert.ok(result.schemaTypesDetected.includes("LocalBusiness"));
  assert.ok(result.schemaTypesDetected.includes("Service"));
  assert.equal(result.findings.some(item => item.key === "entity_schema"), false);
  assert.equal(result.findings.some(item => item.key === "entity_identity_links"), false);
  assert.equal(result.findings.some(item => item.key === "entity_contact"), false);
});

test("AEO audit reports malformed or missing JSON-LD without pretending it is valid", () => {
  const result = auditAeo('<script type="application/ld+json">{bad json}</script>', "A local service website.");
  assert.deepEqual(result.schemaTypesDetected, []);
  assert.ok(result.findings.some(item => item.key === "entity_schema"));
  assert.ok(result.findings.some(item => item.key === "entity_identity_links"));
});

test("AEO audit recognizes FAQPage JSON-LD", () => {
  const result = auditAeo('<script type="application/ld+json">{"@type":"FAQPage","mainEntity":[{"@type":"Question","name":"What areas do you serve?"}]}</script>', "Services and pricing.");
  assert.equal(result.findings.some(item => item.key === "faq_content"), false);
});

test("DuckDuckGo parser unwraps redirect URLs and extracts business titles", () => {
  const html = '<a rel="nofollow" class="result__a" href="https://duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.org%2F&rut=abc">Example Plumbing</a>';
  const results = extractSearchResults(html, "ddg");
  assert.equal(results.length, 1);
  assert.equal(results[0].url, "https://example.org/");
  assert.equal(results[0].title, "Example Plumbing");
});

test("Bing RSS parser extracts result links, titles and snippets", () => {
  const xml = '<rss><channel><item><title>Example Coaching</title><link>https://coaching.example/</link><description>Local coaching centre</description></item></channel></rss>';
  const results = extractSearchResults(xml, "bing");
  assert.equal(results.length, 1);
  assert.equal(results[0].url, "https://coaching.example/");
  assert.equal(results[0].title, "Example Coaching");
  assert.match(results[0].content, /Local coaching centre/);
});

test("free search falls back to Bing RSS when DuckDuckGo is unavailable", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async url => {
    calls.push(String(url));
    if (calls.length === 1) return new Response("rate limited", { status: 429 });
    return new Response('<rss><channel><item><title>Fallback Business</title><link>https://fallback.example/</link><description>Fallback snippet</description></item></channel></rss>', { status: 200, headers: { "content-type": "application/rss+xml" } });
  };
  try {
    const result = await searchPublicWebFallback("plumbing company India");
    assert.equal(result.source, "bing");
    assert.equal(result.results[0].url, "https://fallback.example/");
    assert.equal(calls.length, 2);
    assert.match(calls[0], /duckduckgo/);
    assert.match(calls[1], /bing.com/);
  } finally { globalThis.fetch = originalFetch; }
});

test("free search reports a retryable error when both public providers fail", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("unavailable", { status: 503 });
  try {
    await assert.rejects(searchPublicWebFallback("coaching centre India"), /Free public search temporarily unavailable/);
  } finally { globalThis.fetch = originalFetch; }
});
