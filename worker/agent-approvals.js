import { APPROVAL_ACTIONS, transitionAgentTask } from "./agent-orchestration.js";
import { isValidPublicEmail, buildBusinessWhatsAppApprovalPayload } from "./business-discovery.js";

const MAX_APPROVAL_PAYLOAD_BYTES = 16000;
const DEFAULT_EXPIRY_HOURS = 168;

function toHex(bytes) {
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function hashApprovalPayload(payload) {
  const serialized = JSON.stringify(payload);
  return toHex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(serialized)));
}

export async function requestAgentApproval(env, input) {
  if (!env?.DB) throw new Error("Database binding is unavailable.");
  const taskId = String(input?.taskId || "").trim();
  const actionType = String(input?.actionType || "").trim();
  const payload = input?.payload;
  if (!taskId) throw new Error("A task ID is required for an approval request.");
  if (!APPROVAL_ACTIONS.includes(actionType)) throw new Error("This action is not in the approval allowlist.");
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("Approval payload must be an object.");
  const serialized = JSON.stringify(payload);
  if (new TextEncoder().encode(serialized).byteLength > MAX_APPROVAL_PAYLOAD_BYTES) throw new Error("Approval payload exceeds 16 KB.");
  const task = await env.DB.prepare("SELECT id,status FROM agent_tasks WHERE id=? LIMIT 1").bind(taskId).first();
  if (!task) throw new Error("Agent task not found.");
  if (task.status !== "running") throw new Error("Only a running task can request approval.");
  const id = crypto.randomUUID();
  const payloadSha256 = await hashApprovalPayload(payload);
  const expiryHours = Math.max(1, Math.min(168, Number(input.expiresHours) || DEFAULT_EXPIRY_HOURS));
  const expiresAt = new Date(Date.now() + expiryHours * 3600000).toISOString();
  const results = await env.DB.batch([
    env.DB.prepare(`UPDATE agent_tasks SET status='waiting_approval',lease_expires_at=NULL,
      updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='running'
      AND NOT EXISTS (SELECT 1 FROM agent_approvals WHERE task_id=? AND status='pending')`).bind(taskId, taskId),
    env.DB.prepare(`INSERT INTO agent_approvals
      (id,task_id,action_type,payload_json,payload_sha256,status,expires_at)
      SELECT ?,?,?,?,?,'pending',?
      WHERE EXISTS (SELECT 1 FROM agent_tasks WHERE id=? AND status='waiting_approval')
      AND NOT EXISTS (SELECT 1 FROM agent_approvals WHERE task_id=? AND status='pending')`)
      .bind(id, taskId, actionType, serialized, payloadSha256, expiresAt, taskId, taskId)
  ]);
  if (Number(results?.[0]?.meta?.changes || 0) !== 1 || Number(results?.[1]?.meta?.changes || 0) !== 1) {
    throw new Error("Task changed or already has a pending approval; refresh before retrying.");
  }
  await env.DB.prepare(`INSERT INTO agent_events (task_id,agent_role,event_type,message,metadata_json)
    SELECT id,agent_role,'approval_requested','Owner approval requested',? FROM agent_tasks WHERE id=?`)
    .bind(JSON.stringify({ approvalId: id, actionType, expiresAt }), taskId).run();

  let workflowStatus = "start_failed";
  try {
    if (!env.AGENT_APPROVAL_WORKFLOW) throw new Error("Approval Workflow binding is unavailable.");
    await env.AGENT_APPROVAL_WORKFLOW.create({ id, params: { approvalId: id } });
    workflowStatus = "started";
  } catch (error) {
    console.warn("Approval Workflow could not be started:", String(error?.message || error));
  }
  await env.DB.prepare("UPDATE agent_approvals SET workflow_status=? WHERE id=?").bind(workflowStatus, id).run();
  return { id, taskId, actionType, status: "pending", expiresAt, workflowStatus, payloadSha256 };
}

export async function decideAgentApproval(env, approvalId, decision, note = "") {
  if (!env?.DB) throw new Error("Database binding is unavailable.");
  if (!["approved", "rejected"].includes(decision)) throw new Error("Decision must be approved or rejected.");
  const row = await env.DB.prepare("SELECT * FROM agent_approvals WHERE id=? LIMIT 1").bind(String(approvalId)).first();
  if (!row) throw new Error("Approval request not found.");
  if (row.status !== "pending") throw new Error("This approval has already been decided.");
  if (!row.expires_at || Date.parse(row.expires_at) <= Date.now()) {
    await env.DB.prepare("UPDATE agent_approvals SET status='expired',decided_at=CURRENT_TIMESTAMP WHERE id=? AND status='pending'").bind(row.id).run();
    throw new Error("This approval request has expired.");
  }
  let payload;
  try { payload = JSON.parse(row.payload_json); } catch { throw new Error("Stored approval payload is invalid."); }
  const actualHash = await hashApprovalPayload(payload);
  if (!row.payload_sha256 || actualHash !== row.payload_sha256) throw new Error("Approval payload integrity check failed.");
  const updated = await env.DB.prepare(`UPDATE agent_approvals
    SET status=?,decided_at=CURRENT_TIMESTAMP,decided_by='workspace_owner',decision_note=?
    WHERE id=? AND status='pending' AND payload_sha256=? AND datetime(expires_at)>CURRENT_TIMESTAMP
    RETURNING id,task_id,action_type,status,decided_at,expires_at`)
    .bind(decision, String(note || "").slice(0, 500), row.id, actualHash).first();
  if (!updated) throw new Error("Approval changed concurrently or expired; refresh the queue.");

  let workflowNotified = false;
  try {
    const instance = await env.AGENT_APPROVAL_WORKFLOW.get(row.id);
    await instance.sendEvent({
      type: "approval-decision",
      payload: { approvalId: row.id, decision, payloadSha256: actualHash, decidedBy: "workspace_owner" }
    });
    workflowNotified = true;
    await env.DB.prepare("UPDATE agent_approvals SET workflow_status='notified' WHERE id=?").bind(row.id).run();
  } catch (error) {
    console.warn("Approval decision persisted but workflow notification failed:", String(error?.message || error));
    await env.DB.prepare("UPDATE agent_approvals SET workflow_status='notify_failed' WHERE id=?").bind(row.id).run();
  }

  await env.DB.prepare(`INSERT INTO agent_events (task_id,agent_role,event_type,message,metadata_json)
    SELECT t.id,t.agent_role,?,?,? FROM agent_tasks t WHERE t.id=?`)
    .bind("approval_" + decision, "Owner " + decision + " approval request", JSON.stringify({ approvalId: row.id, actionType: row.action_type }), row.task_id).run();

  try {
    await transitionAgentTask(env,row.task_id,decision==="approved"?"completed":"cancelled",{message:decision==="approved"?"Owner approved the action; awaiting its guarded executor":"Owner rejected the action request"});
  } catch (error) {
    console.warn("Approval task could not be closed:",String(error?.message || error));
  }

  // Approval is a recorded authorization only. It never sends, charges, publishes or delivers.
  return { ...updated, workflowNotified, sideEffectExecuted: false };
}

export async function requestBusinessEmailApproval(env, input = {}) {
  if (!env?.DB) throw new Error("Database binding is unavailable.");
  if (input.lawfulBasisConfirmed !== true) throw new Error("Confirm that you have a lawful basis or required consent before requesting email approval.");
  const businessId = String(input.businessId || "").trim();
  const draftId = String(input.draftId || "").trim();
  if (!businessId || !draftId) throw new Error("Business and draft IDs are required.");
  const [lead, draft, connection] = await Promise.all([
    env.DB.prepare("SELECT id,business_name,website_url,public_email,qualification_status,email_suppressed,email_suppression_reason FROM business_leads WHERE id=? LIMIT 1").bind(businessId).first(),
    env.DB.prepare("SELECT id,business_id,channel,recipient,subject,body,status FROM business_outreach_drafts WHERE id=? AND business_id=? AND channel='email' LIMIT 1").bind(draftId,businessId).first(),
    env.DB.prepare("SELECT email FROM gmail_connection WHERE id='owner'").first()
  ]);
  if (!lead) throw new Error("Business lead not found.");
  if (lead.qualification_status !== "homepage_verified") throw new Error("Re-audit and verify this business before requesting outreach approval.");
  if (Number(lead.email_suppressed || 0) === 1) throw new Error("Email outreach is suppressed for this business (" + String(lead.email_suppression_reason || "recipient preference") + "). Do not request another email.");
  if (!draft || draft.status !== "draft") throw new Error("Only an existing unsent email draft can be approved.");
  const recipient = String(draft.recipient || "").trim();
  if (!recipient || !isValidPublicEmail(recipient, lead.website_url) ||
      !lead.public_email || recipient.toLowerCase() !== String(lead.public_email).toLowerCase()) {
    throw new Error("The draft must use the verified public business email; do not guess a recipient.");
  }
  if (!connection || String(connection.email || "").toLowerCase() !== "sanjivsinha06@gmail.com") {
    throw new Error("Connect sanjivsinha06@gmail.com before requesting email approval.");
  }
  if (!draft.subject || draft.subject.length > 240 || !draft.body || draft.body.length > 12000) {
    throw new Error("The draft subject or body is empty or exceeds the safe approval size.");
  }
  const payload = {
    channel: "email",
    businessId,
    businessName: lead.business_name,
    draftId,
    recipient,
    subject: String(draft.subject),
    body: String(draft.body),
    sender: "sanjivsinha06@gmail.com",
    lawfulBasisConfirmed: true
  };
  const payloadSha256 = await hashApprovalPayload(payload);
  const existing = await env.DB.prepare("SELECT id,task_id,status,expires_at,workflow_status,execution_status FROM agent_approvals WHERE action_type='send_email' AND payload_sha256=? AND datetime(expires_at)>CURRENT_TIMESTAMP AND (status='pending' OR (status='approved' AND execution_status IN ('not_started','started','uncertain'))) ORDER BY requested_at DESC LIMIT 1").bind(payloadSha256).first();
  if (existing) return { id:existing.id, taskId:existing.task_id, actionType:"send_email", status:existing.status, expiresAt:existing.expires_at, workflowStatus:existing.workflow_status, executionStatus:existing.execution_status, payloadSha256, reused:true };

  const taskId = crypto.randomUUID();
  await env.DB.prepare(`INSERT INTO agent_tasks
    (id,agent_role,task_type,entity_type,entity_id,status,input_json,started_at)
    VALUES (?,'outreach','prepare_outreach','business_lead',?,'running',?,CURRENT_TIMESTAMP)`)
    .bind(taskId,businessId,JSON.stringify({businessId,draftId,approvalRequest:true})).run();
  await env.DB.prepare(`INSERT INTO agent_events (task_id,agent_role,event_type,message,metadata_json)
    VALUES (?,'outreach','email_approval_task_created','Email approval task created from reviewed draft',?)`)
    .bind(taskId,JSON.stringify({businessId,draftId})).run();
  try {
    return await requestAgentApproval(env,{taskId,actionType:"send_email",payload});
  } catch (error) {
    await env.DB.prepare("UPDATE agent_tasks SET status='failed',error_message=?,completed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='running'")
      .bind(String(error?.message || error).slice(0,500),taskId).run();
    throw error;
  }
}

export async function requestBusinessWhatsAppApproval(env, input = {}) {
  if (!env?.DB) throw new Error("Database binding is unavailable.");
  const businessId = String(input.businessId || "").trim();
  const draftId = String(input.draftId || "").trim();
  if (!businessId || !draftId) throw new Error("Business and WhatsApp draft IDs are required.");
  if (!env.WHATSAPP_ACCESS_TOKEN || !env.WHATSAPP_PHONE_NUMBER_ID || !env.WHATSAPP_TEMPLATE_NAME) throw new Error("Configure the Meta WhatsApp Cloud API and an approved template before requesting approval.");
  const [lead,draft] = await Promise.all([
    env.DB.prepare("SELECT id,business_name,website_url,phone_number,qualification_status,whatsapp_opt_in,whatsapp_opt_in_source,whatsapp_opt_in_at,aeo_findings_json,recommended_offer FROM business_leads WHERE id=? LIMIT 1").bind(businessId).first(),
    env.DB.prepare("SELECT id,business_id,channel,recipient,body,status FROM business_outreach_drafts WHERE id=? AND business_id=? AND channel='whatsapp' LIMIT 1").bind(draftId,businessId).first()
  ]);
  if (!lead) throw new Error("Business lead not found.");
  if (lead.qualification_status !== "homepage_verified") throw new Error("Re-audit and verify this business before requesting WhatsApp approval.");
  if (!lead.phone_number || Number(lead.whatsapp_opt_in)!==1 || !String(lead.whatsapp_opt_in_source||"").trim() || !lead.whatsapp_opt_in_at) throw new Error("WhatsApp sending requires a recorded, timestamped opt-in and its evidence source. A public phone number is not consent.");
  if (!draft || draft.status !== "draft" || draft.recipient !== lead.phone_number) throw new Error("Only an unsent WhatsApp draft for the opted-in number can be approved.");
  const payload=buildBusinessWhatsAppApprovalPayload(env,lead,draft);
  const payloadSha256=await hashApprovalPayload(payload);
  const existing=await env.DB.prepare("SELECT id,task_id,status,expires_at,workflow_status,execution_status FROM agent_approvals WHERE action_type='send_whatsapp' AND payload_sha256=? AND datetime(expires_at)>CURRENT_TIMESTAMP AND (status='pending' OR (status='approved' AND execution_status IN ('not_started','started','uncertain'))) ORDER BY requested_at DESC LIMIT 1").bind(payloadSha256).first();
  if(existing)return {id:existing.id,taskId:existing.task_id,actionType:"send_whatsapp",status:existing.status,expiresAt:existing.expires_at,workflowStatus:existing.workflow_status,executionStatus:existing.execution_status,payloadSha256,reused:true};
  const taskId=crypto.randomUUID();
  await env.DB.prepare("INSERT INTO agent_tasks (id,agent_role,task_type,entity_type,entity_id,status,input_json,started_at) VALUES (? ,'outreach','prepare_outreach','business_lead',?,'running',?,CURRENT_TIMESTAMP)").bind(taskId,businessId,JSON.stringify({businessId,draftId,approvalRequest:true,channel:"whatsapp"})).run();
  await env.DB.prepare("INSERT INTO agent_events (task_id,agent_role,event_type,message,metadata_json) VALUES (?,'outreach','whatsapp_approval_task_created','WhatsApp approval task created from consent-verified draft',?)").bind(taskId,JSON.stringify({businessId,draftId})).run();
  try { return await requestAgentApproval(env,{taskId,actionType:"send_whatsapp",payload}); }
  catch(error){await env.DB.prepare("UPDATE agent_tasks SET status='failed',error_message=?,completed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='running'").bind(String(error?.message||error).slice(0,500),taskId).run();throw error;}
}
