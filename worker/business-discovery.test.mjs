import test from "node:test";
import assert from "node:assert/strict";
import {
  setBusinessWhatsAppConsent,
  sendBusinessWhatsAppTemplate,
  buildBusinessWhatsAppApprovalPayload,
  createBusinessOutreachDraft,
  createBusinessWhatsAppDraft,
  isRelevantBusinessHomepage,
  auditAeo,
  inspectPage,
  runPageSpeedAudit
} from "./business-discovery.js";

const lead = {
  id: "lead-1",
  business_name: "Example Home Services",
  website_url: "https://example.org/",
  phone_number: "919999999999",
  whatsapp_opt_in: 1,
  qualification_status: "homepage_verified",
  whatsapp_opt_in_source: "Explicit website form opt-in",
  aeo_findings_json: "[]",
  recommended_offer: "Website improvement plan"
};

class MockDB {
  constructor(leadOverride = {}) {
    this.lead = { ...lead, ...leadOverride };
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
        if (sql.startsWith("SELECT * FROM business_leads")) return { ...db.lead };
        if (sql.startsWith("SELECT id,business_name,website_url,qualification_status FROM business_leads")) return { id:db.lead.id,business_name:db.lead.business_name,website_url:db.lead.website_url,qualification_status:db.lead.qualification_status };
        if (sql.startsWith("SELECT id,phone_number,whatsapp_opt_in")) return { id: db.lead.id, phone_number: db.lead.phone_number, whatsapp_opt_in: db.lead.whatsapp_opt_in, qualification_status: db.lead.qualification_status };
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


const homepage = (title, text) => ({ title, text });
test("homepage qualification rejects an unrelated financial-services site tagged as coaching", () => {
  assert.equal(isRelevantBusinessHomepage(
    { website: "https://mywfg.com/", segment: "coaching", market: "international" },
    homepage("MyWFG", "Financial services and insurance solutions for families. Contact our team to learn about retirement planning and financial protection.")
  ), false);
});
test("homepage qualification rejects a US plumbing site from the India market", () => {
  assert.equal(isRelevantBusinessHomepage(
    { website: "https://example.org/", segment: "home_services", market: "india" },
    homepage("Plumbing and Drain Services", "We provide plumbing repair, drain cleaning, water heater installation and emergency plumbing services in Houston, Texas. Contact our team for a quote.")
  ), false);
});
test("homepage qualification accepts an India-based home-services business with matching evidence", () => {
  assert.equal(isRelevantBusinessHomepage(
    { website: "https://example.in/", segment: "home_services", market: "india" },
    homepage("Plumbing and Drain Services in Dhanbad", "We provide plumbing repair, drain cleaning and water heater installation across Dhanbad, Jharkhand, India. Contact our team for service quotes and emergency repairs.")
  ), true);
});
test("homepage qualification accepts a matching international local-service business", () => {
  assert.equal(isRelevantBusinessHomepage(
    { website: "https://example.co.uk/", segment: "home_services", market: "international" },
    homepage("Heating and Plumbing Services London", "Our heating, plumbing and boiler repair team serves homes across London, United Kingdom. Contact us for a quote, emergency callouts and scheduled maintenance.")
  ), true);
});
test("homepage qualification rejects known hotel booking aggregators", () => {
  assert.equal(isRelevantBusinessHomepage(
    { website: "https://www.booking.com/", segment: "hospitality", market: "india" },
    homepage("Hotels and Accommodation", "Book hotels, resorts and accommodation around the world. Contact customer support for help with reservations and travel.")
  ), false);
});
test("missing optional FAQ or entity schema does not reduce AEO heuristic score", () => {
  const result = auditAeo("<html><h1>Home services</h1><h2>Our services</h2></html>", "Our team provides plumbing services and product installation. Contact us at our address. Read customer testimonials and learn about our qualifications and service area.");
  assert.equal(result.findings.find(x => x.key === "entity_schema")?.points, 0);
  assert.equal(result.findings.find(x => x.key === "faq_content")?.points, 0);
});

test("email outreach drafts are blocked for legacy unverified prospects", async () => {
  const db = new MockDB({ qualification_status: "legacy_unverified" });
  await assert.rejects(createBusinessOutreachDraft(envWith(db), "lead-1"), /has not passed homepage business-fit verification/i);
  assert.equal(db.statements.length, 0);
});
test("WhatsApp drafts are blocked for legacy unverified prospects", async () => {
  const db = new MockDB({ qualification_status: "legacy_unverified" });
  await assert.rejects(createBusinessWhatsAppDraft(envWith(db), "lead-1"), /has not passed homepage business-fit verification/i);
  assert.equal(db.statements.length, 0);
});

test("PageSpeed test refuses a legacy prospect before making an external request", async () => {
  const db = new MockDB({ qualification_status: "legacy_unverified" });
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error("must not be called"); };
  try {
    await assert.rejects(runPageSpeedAudit(envWith(db), "lead-1"), /homepage business-fit verification/i);
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(called, false);
  assert.equal(db.statements.length, 0);
});

test("PageSpeed test stores mobile Lighthouse scores and real-user metrics separately", async () => {
  const db = new MockDB();
  const originalFetch = globalThis.fetch;
  let requested = "";
  globalThis.fetch = async url => {
    requested = String(url);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        lighthouseResult: {
          finalDisplayedUrl: "https://example.org/",
          categories: {
            performance: { score: 0.82 },
            accessibility: { score: 0.96 },
            "best-practices": { score: 1 },
            seo: { score: 0.91 }
          },
          audits: {
            "largest-contentful-paint": { score: 0.8, title: "Largest Contentful Paint", displayValue: "2.8 s" },
            "total-blocking-time": { score: 0.9, title: "Total Blocking Time", displayValue: "150 ms" },
            "unused-javascript": { score: 0.2, title: "Reduce unused JavaScript", displayValue: "Potential savings 300 ms", details: { overallSavingsMs: 300, type: "opportunity" } }
          }
        },
        loadingExperience: {
          metrics: {
            LARGEST_CONTENTFUL_PAINT_MS: { percentile: 2400, category: "AVERAGE" },
            INTERACTION_TO_NEXT_PAINT: { percentile: 180, category: "GOOD" }
          }
        }
      })
    };
  };
  try {
    const result = await runPageSpeedAudit(envWith(db), "lead-1");
    assert.equal(result.scores.performance, 82);
    assert.equal(result.scores.accessibility, 96);
    assert.equal(result.fieldMetrics.LCP.percentile, 2400);
    assert.equal(result.fieldDataAvailable, true);
    assert.equal(result.opportunities[0].savingsMs, 300);
    assert.match(requested, /strategy=mobile/);
    assert.match(requested, /category=accessibility/);
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(db.statements.length, 1);
  assert.match(db.statements[0].sql, /INSERT INTO business_audits/);
  assert.match(db.statements[0].params[6], /"type":"pagespeed"/);
});

test("homepage audit does not flag absent homepage forms or booking language as defects", async () => {
  const originalFetch = globalThis.fetch;
  const html = '<!doctype html><html><head><title>Example Plumbing Services</title><meta name="description" content="Plumbing repairs in a local service area"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><h1>Plumbing repairs</h1><p>We provide residential plumbing repairs, drain cleaning and water heater installation. Call our team for help with your home plumbing needs.</p><a href="tel:+911234567890">Call us</a><a href="mailto:hello@example.org">Email us</a></body></html>';
  globalThis.fetch = async () => new Response(html, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
  try {
    const result = await inspectPage("https://example.org/");
    const keys = result.findings.map(item => item.key);
    assert.equal(keys.includes("contact_form"), false);
    assert.equal(keys.includes("booking_path"), false);
    assert.equal(keys.includes("direct_contact"), false);
    assert.equal(result.phone !== "", true);
    assert.equal(result.email, "hello@example.org");
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("WhatsApp approval snapshot binds consent evidence and Meta template configuration", () => {
  const approvedLead={...lead,whatsapp_opt_in_at:"2026-12-20 10:00:00",aeo_findings_json:JSON.stringify([{label:"Missing entity data",points:12}])};
  const draft={id:"wa-draft-1",business_id:approvedLead.id,channel:"whatsapp",recipient:approvedLead.phone_number,status:"draft"};
  const payload=buildBusinessWhatsAppApprovalPayload({
    WHATSAPP_TEMPLATE_NAME:"approved_template",WHATSAPP_TEMPLATE_LANGUAGE:"en",
    WHATSAPP_PHONE_NUMBER_ID:"phone-id",WHATSAPP_GRAPH_API_VERSION:"v27.0"
  },approvedLead,draft);
  assert.equal(payload.recipient,approvedLead.phone_number);
  assert.equal(payload.consentSource,approvedLead.whatsapp_opt_in_source);
  assert.equal(payload.consentAt,approvedLead.whatsapp_opt_in_at);
  assert.equal(payload.templateName,"approved_template");
  assert.equal(payload.phoneNumberId,"phone-id");
  assert.equal(payload.summary,"Missing entity data");
});

test("WhatsApp sender rejects a changed draft snapshot before calling Meta", async () => {
  const leadWithConsent={...lead,whatsapp_opt_in_at:"2026-12-20 10:00:00"};
  const draft={id:"wa-draft-1",business_id:leadWithConsent.id,channel:"whatsapp",recipient:leadWithConsent.phone_number,status:"draft"};
  const DB={
    prepare(sql){return{bind(){return this;},async first(){if(sql.startsWith("SELECT * FROM business_leads"))return leadWithConsent;if(sql.startsWith("SELECT id,business_id,channel,recipient,status"))return draft;return null;}};}
  };
  const originalFetch=globalThis.fetch;
  let called=false;
  globalThis.fetch=async()=>{called=true;throw new Error("must not call Meta");};
  try{
    await assert.rejects(
      sendBusinessWhatsAppTemplate({
        DB,WHATSAPP_ACCESS_TOKEN:"test-token",WHATSAPP_PHONE_NUMBER_ID:"phone-id",
        WHATSAPP_TEMPLATE_NAME:"approved_template"
      },leadWithConsent.id,{draftId:draft.id,recipient:"wrong-number"})
    ,/changed/);
  }finally{globalThis.fetch=originalFetch;}
  assert.equal(called,false);
});


test("approved WhatsApp send finalizes provider event, draft and approval atomically", async () => {
  const leadWithConsent={...lead,whatsapp_opt_in_at:"2026-12-20 10:00:00",aeo_findings_json:JSON.stringify([{label:"Missing entity data",points:12}])};
  const draft={id:"wa-draft-atomic",business_id:leadWithConsent.id,channel:"whatsapp",recipient:leadWithConsent.phone_number,status:"draft"};
  const statements=[];
  let eventType="send_started";
  const DB={
    prepare(sql){return{sql,values:[],bind(...values){this.values=values;return this;},async first(){if(sql.startsWith("SELECT * FROM business_leads"))return leadWithConsent;if(sql.startsWith("SELECT id,business_id,channel,recipient,status"))return draft;if(sql.startsWith("SELECT event_type"))return{event_type:eventType};return null;},async run(){statements.push({sql,values:this.values});return{meta:{changes:1}};}};},
    async batch(items){statements.push(...items.map(item=>({sql:item.sql,values:item.values})));return items.map(()=>({meta:{changes:1}}));}
  };
  const env={DB,WHATSAPP_ACCESS_TOKEN:"token",WHATSAPP_PHONE_NUMBER_ID:"phone-id",WHATSAPP_TEMPLATE_NAME:"approved_template",WHATSAPP_TEMPLATE_LANGUAGE:"en",WHATSAPP_GRAPH_API_VERSION:"v27.0"};
  const expected=buildBusinessWhatsAppApprovalPayload(env,leadWithConsent,draft);
  const originalFetch=globalThis.fetch;
  globalThis.fetch=async()=>({ok:true,status:200,json:async()=>({messages:[{id:"wamid.test"}]})});
  try{
    const result=await sendBusinessWhatsAppTemplate(env,leadWithConsent.id,expected,"approval-1");
    assert.equal(result.status,"accepted_by_provider");
    assert.equal(result.messageId,"wamid.test");
  }finally{globalThis.fetch=originalFetch;}
  assert.ok(statements.some(x=>x.sql.includes("UPDATE agent_approvals SET execution_status='executed'")));
  assert.ok(statements.some(x=>x.sql.includes("UPDATE business_outreach_drafts SET status='sent'")));
  assert.ok(statements.some(x=>x.sql.includes("INSERT INTO activity_log")));
});
