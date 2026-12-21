import test from "node:test";
import assert from "node:assert/strict";
import { hashApprovalPayload, requestAgentApproval } from "./agent-approvals.js";

test("approval payload hashes are deterministic and bind the exact JSON payload", async () => {
  const first = await hashApprovalPayload({ action: "send_email", recipient: "client@example.com" });
  const same = await hashApprovalPayload({ action: "send_email", recipient: "client@example.com" });
  const changed = await hashApprovalPayload({ action: "send_email", recipient: "other@example.com" });
  assert.equal(first, same);
  assert.notEqual(first, changed);
  assert.match(first, /^[a-f0-9]{64}$/);
});

test("approval requests reject actions outside the explicit approval allowlist", async () => {
  await assert.rejects(
    requestAgentApproval({ DB: {} }, { taskId: "task-1", actionType: "unknown_action", payload: {} }),
    /not in the approval allowlist/
  );
});

test("approval requests reject non-object and oversized payloads before database writes", async () => {
  await assert.rejects(
    requestAgentApproval({ DB: {} }, { taskId: "task-1", actionType: "send_email", payload: "not-object" }),
    /must be an object/
  );
  await assert.rejects(
    requestAgentApproval({ DB: {} }, { taskId: "task-1", actionType: "send_email", payload: { body: "x".repeat(17000) } }),
    /exceeds 16 KB/
  );
});

test("approval requests require a currently running task", async () => {
  const DB = {
    prepare(sql) {
      return { bind() { return this; }, async first() { return { id: "task-1", status: "completed" }; } };
    }
  };
  await assert.rejects(
    requestAgentApproval({ DB }, { taskId: "task-1", actionType: "send_email", payload: { recipient: "client@example.com" } }),
    /Only a running task/
  );
});

test("owner approval decision is bound to the stored payload and never executes the side effect", async () => {
  const { decideAgentApproval } = await import("./agent-approvals.js");
  const payload = { recipient: "client@example.com", subject: "Website review" };
  const payloadSha256 = await hashApprovalPayload(payload);
  const row = {
    id: "approval-00000000-0000-4000-8000-000000000001",
    task_id: "task-1", action_type: "send_email", payload_json: JSON.stringify(payload),
    payload_sha256: payloadSha256, status: "pending",
    expires_at: new Date(Date.now() + 3600000).toISOString()
  };
  const statements = [];
  const DB = {
    prepare(sql) {
      return {
        sql, values: [],
        bind(...values) { this.values = values; return this; },
        async first() {
          if (/SELECT \* FROM agent_approvals/.test(this.sql)) return { ...row };
          if (/UPDATE agent_approvals/.test(this.sql) && /RETURNING/.test(this.sql)) {
            row.status = this.values[0];
            return { id: row.id, task_id: row.task_id, action_type: row.action_type, status: row.status, expires_at: row.expires_at };
          }
          return null;
        },
        async run() { statements.push({ sql: this.sql, values: this.values }); return { meta: { changes: 1 } }; }
      };
    }
  };
  let sentEvent = null;
  const env = {
    DB,
    AGENT_APPROVAL_WORKFLOW: {
      async get(id) {
        assert.equal(id, row.id);
        return { async sendEvent(event) { sentEvent = event; } };
      }
    }
  };
  const result = await decideAgentApproval(env, row.id, "approved", "Reviewed");
  assert.equal(result.status, "approved");
  assert.equal(result.workflowNotified, true);
  assert.equal(result.sideEffectExecuted, false);
  assert.equal(sentEvent.payload.payloadSha256, payloadSha256);
  assert.ok(statements.some(item => item.values.includes("approval_approved")));
});

test("approval decision cannot be replayed after it is no longer pending", async () => {
  const { decideAgentApproval } = await import("./agent-approvals.js");
  const DB = { prepare(sql) { return { bind() { return this; }, async first() { return { id: "approval-1", status: "rejected" }; } }; } };
  await assert.rejects(decideAgentApproval({ DB }, "approval-1", "approved"), /already been decided/);
});

test("approval request atomically moves a running task into the waiting state and starts its workflow", async () => {
  const prepared = [];
  const DB = {
    prepare(sql) {
      return {
        sql, values: [],
        bind(...values) { this.values = values; return this; },
        async first() { return { id: "task-1", status: "running" }; },
        async run() { prepared.push({ sql: this.sql, values: this.values }); return { meta: { changes: 1 } }; }
      };
    },
    async batch(statements) {
      assert.match(statements[0].sql, /status='waiting_approval'/);
      assert.match(statements[0].sql, /NOT EXISTS/);
      assert.match(statements[1].sql, /INSERT INTO agent_approvals/);
      assert.match(statements[1].sql, /payload_sha256/);
      return [{ meta: { changes: 1 } }, { meta: { changes: 1 } }];
    }
  };
  let created = null;
  const env = { DB, AGENT_APPROVAL_WORKFLOW: { async create(input) { created = input; } } };
  const result = await requestAgentApproval(env, {
    taskId: "task-1", actionType: "send_email",
    payload: { recipient: "client@example.com", subject: "Website review" }
  });
  assert.equal(result.status, "pending");
  assert.equal(result.workflowStatus, "started");
  assert.equal(created.id, result.id);
  assert.equal(created.params.approvalId, result.id);
  assert.equal(prepared.length, 2);
});

test("approval request is not created if the task transition loses a race", async () => {
  const DB = {
    prepare(sql) {
      return { sql, bind() { return this; }, async first() { return { id: "task-1", status: "running" }; } };
    },
    async batch() { return [{ meta: { changes: 0 } }, { meta: { changes: 0 } }]; }
  };
  await assert.rejects(
    requestAgentApproval({ DB, AGENT_APPROVAL_WORKFLOW: { async create() { throw new Error("must not start"); } } }, {
      taskId: "task-1", actionType: "send_email", payload: { recipient: "client@example.com" }
    }),
    /changed or already has a pending approval/
  );
});


test("business email approval requires a separate lawful-basis attestation", async () => {
  const { requestBusinessEmailApproval } = await import("./agent-approvals.js");
  await assert.rejects(
    requestBusinessEmailApproval({ DB: {} }, { businessId: "lead-1", draftId: "draft-1", lawfulBasisConfirmed: false }),
    /lawful basis or required consent/
  );
});

test("business email approval snapshots the verified recipient and exact draft", async () => {
  const { requestBusinessEmailApproval } = await import("./agent-approvals.js");
  const lead = {
    id: "lead-1", business_name: "Example Plumbing", website_url: "https://example.org/",
    public_email: "hello@example.org", qualification_status: "homepage_verified"
  };
  const draft = {
    id: "draft-1", business_id: "lead-1", channel: "email",
    recipient: "hello@example.org", subject: "Website review",
    body: "A short, evidence-based improvement proposal.", status: "draft"
  };
  const prepared = [];
  const DB = {
    prepare(sql) {
      return {
        sql, values: [],
        bind(...values) { this.values = values; return this; },
        async first() {
          if (this.sql.includes("FROM business_leads")) return lead;
          if (this.sql.includes("FROM business_outreach_drafts")) return draft;
          if (this.sql.includes("FROM gmail_connection")) return { email: "sanjivsinha06@gmail.com" };
          if (this.sql.includes("FROM agent_tasks")) return { id: this.values[0], status: "running" };
          return null;
        },
        async run() { prepared.push({ sql: this.sql, values: this.values }); return { meta: { changes: 1 } }; }
      };
    },
    async batch(statements) {
      prepared.push(...statements.map(item => ({ sql: item.sql, values: item.values })));
      return [{ meta: { changes: 1 } }, { meta: { changes: 1 } }];
    }
  };
  let workflowCreated = false;
  const env = { DB, AGENT_APPROVAL_WORKFLOW: { async create() { workflowCreated = true; } } };
  const result = await requestBusinessEmailApproval(env, {
    businessId: "lead-1", draftId: "draft-1", lawfulBasisConfirmed: true
  });
  assert.equal(result.actionType, "send_email");
  assert.equal(result.status, "pending");
  assert.equal(workflowCreated, true);
  const insert = prepared.find(item => item.sql.includes("INSERT INTO agent_approvals"));
  const payload = JSON.parse(insert.values[3]);
  assert.equal(payload.recipient, "hello@example.org");
  assert.equal(payload.subject, "Website review");
  assert.equal(payload.body, draft.body);
  assert.equal(payload.sender, "sanjivsinha06@gmail.com");
  assert.equal(payload.lawfulBasisConfirmed, true);
});

test("business email approval rejects changed or unverified recipients before task creation", async () => {
  const { requestBusinessEmailApproval } = await import("./agent-approvals.js");
  const statements = [];
  const DB = {
    prepare(sql) {
      return {
        bind() { return this; },
        async first() {
          if (sql.includes("FROM business_leads")) return {
            id: "lead-1", business_name: "Example", website_url: "https://example.org/",
            public_email: "hello@example.org", qualification_status: "homepage_verified"
          };
          if (sql.includes("FROM business_outreach_drafts")) return {
            id: "draft-1", status: "draft", channel: "email", recipient: "other@example.net",
            subject: "Review", body: "A short message."
          };
          if (sql.includes("FROM gmail_connection")) return { email: "sanjivsinha06@gmail.com" };
          return null;
        },
        async run() { statements.push(sql); return { meta: { changes: 1 } }; }
      };
    }
  };
  await assert.rejects(
    requestBusinessEmailApproval({ DB }, { businessId: "lead-1", draftId: "draft-1", lawfulBasisConfirmed: true }),
    /verified public business email/
  );
  assert.equal(statements.length, 0);
});


test("identical active email approval requests reuse the existing immutable request", async () => {
  const { requestBusinessEmailApproval } = await import("./agent-approvals.js");
  const lead = { id:"lead-1",business_name:"Example Plumbing",website_url:"https://example.org/",public_email:"hello@example.org",qualification_status:"homepage_verified" };
  const draft = { id:"draft-1",business_id:"lead-1",channel:"email",recipient:"hello@example.org",subject:"Website review",body:"A short, evidence-based improvement proposal.",status:"draft" };
  let writes = 0;
  const DB = {
    prepare(sql) {
      return {
        sql,values:[],
        bind(...values){this.values=values;return this;},
        async first(){
          if(sql.includes("FROM business_leads"))return lead;
          if(sql.includes("FROM business_outreach_drafts"))return draft;
          if(sql.includes("FROM gmail_connection"))return {email:"sanjivsinha06@gmail.com"};
          if(sql.includes("FROM agent_approvals"))return {id:"existing-approval",task_id:"existing-task",status:"pending",expires_at:new Date(Date.now()+3600000).toISOString(),workflow_status:"started",execution_status:"not_started"};
          return null;
        },
        async run(){writes++;return {meta:{changes:1}};}
      };
    }
  };
  const result=await requestBusinessEmailApproval({DB},{businessId:"lead-1",draftId:"draft-1",lawfulBasisConfirmed:true});
  assert.equal(result.id,"existing-approval");
  assert.equal(result.reused,true);
  assert.equal(writes,0);
});


test("WhatsApp approval requires recorded recipient opt-in, evidence and timestamp", async () => {
  const { requestBusinessWhatsAppApproval } = await import("./agent-approvals.js");
  const lead={id:"lead-2",business_name:"Example Plumbing",website_url:"https://example.org/",phone_number:"911234567890",qualification_status:"homepage_verified",whatsapp_opt_in:0,whatsapp_opt_in_source:null,whatsapp_opt_in_at:null,aeo_findings_json:"[]",recommended_offer:"AEO readiness sprint"};
  const draft={id:"wa-draft-1",business_id:"lead-2",channel:"whatsapp",recipient:"911234567890",body:"Preview only",status:"draft"};
  let writes=0;
  const DB={prepare(sql){return{sql,bind(){return this;},async first(){if(sql.includes("FROM business_leads"))return lead;if(sql.includes("FROM business_outreach_drafts"))return draft;return null;},async run(){writes++;return{meta:{changes:1}};}};}};
  await assert.rejects(requestBusinessWhatsAppApproval({DB,WHATSAPP_ACCESS_TOKEN:"token",WHATSAPP_PHONE_NUMBER_ID:"phone-id",WHATSAPP_TEMPLATE_NAME:"approved_template"},{businessId:"lead-2",draftId:"wa-draft-1"}),/recorded, timestamped opt-in/);
  assert.equal(writes,0);
});

test("WhatsApp approval snapshots the consented phone and exact Meta template parameters", async () => {
  const { requestBusinessWhatsAppApproval } = await import("./agent-approvals.js");
  const lead={id:"lead-2",business_name:"Example Plumbing",website_url:"https://example.org/",phone_number:"911234567890",qualification_status:"homepage_verified",whatsapp_opt_in:1,whatsapp_opt_in_source:"Website checkbox consent, 2026-12-20",whatsapp_opt_in_at:"2026-12-20 10:00:00",aeo_findings_json:JSON.stringify([{label:"Missing structured entity data",points:10}]),recommended_offer:"AEO readiness sprint"};
  const draft={id:"wa-draft-1",business_id:"lead-2",channel:"whatsapp",recipient:"911234567890",body:"Preview only",status:"draft"};
  const prepared=[];
  const DB={
    prepare(sql){return{sql,values:[],bind(...values){this.values=values;return this;},async first(){if(sql.includes("FROM business_leads"))return lead;if(sql.includes("FROM business_outreach_drafts"))return draft;if(sql.includes("FROM agent_approvals"))return null;if(sql.includes("FROM agent_tasks"))return{id:this.values[0],status:"running"};return null;},async run(){prepared.push({sql,values:this.values});return{meta:{changes:1}};}};},
    async batch(statements){prepared.push(...statements.map(x=>({sql:x.sql,values:x.values})));return[{meta:{changes:1}},{meta:{changes:1}}];}
  };
  let workflowCreated=false;
  const env={DB,WHATSAPP_ACCESS_TOKEN:"token",WHATSAPP_PHONE_NUMBER_ID:"phone-id",WHATSAPP_TEMPLATE_NAME:"approved_template",WHATSAPP_TEMPLATE_LANGUAGE:"en",WHATSAPP_GRAPH_API_VERSION:"v27.0",AGENT_APPROVAL_WORKFLOW:{async create(){workflowCreated=true;}}};
  const result=await requestBusinessWhatsAppApproval(env,{businessId:"lead-2",draftId:"wa-draft-1"});
  assert.equal(result.actionType,"send_whatsapp");
  assert.equal(result.status,"pending");
  assert.equal(workflowCreated,true);
  const insert=prepared.find(x=>x.sql.includes("INSERT INTO agent_approvals"));
  const payload=JSON.parse(insert.values[3]);
  assert.equal(payload.recipient,"911234567890");
  assert.equal(payload.consentSource,lead.whatsapp_opt_in_source);
  assert.equal(payload.consentAt,lead.whatsapp_opt_in_at);
  assert.equal(payload.templateName,"approved_template");
  assert.equal(payload.phoneNumberId,"phone-id");
  assert.equal(payload.summary,"Missing structured entity data");
});
