import {
  enqueueAgentTask,
  claimNextAgentTask,
  transitionAgentTask
} from "./agent-orchestration.js";
import {
  runBusinessDiscovery,
  auditBusinessWebsite,
  runPageSpeedAudit,
  createBusinessOutreachDraft,
  isValidPublicEmail
} from "./business-discovery.js";
import { runProjectDeliveryAgentTask } from "./project-delivery-agent.js";

const SUPPORTED_TASKS = new Set([
  "coordinate", "health_check", "discover_businesses", "audit_website",
  "run_pagespeed", "verify_business", "verify_contact", "score_opportunity",
  "draft_proposal", "prepare_outreach", "plan_project", "prepare_deliverable", "quality_check"
]);

async function coordinatePipeline(env) {
  const [unverified, verified, draftable] = await Promise.all([
    env.DB.prepare("SELECT id FROM business_leads WHERE qualification_status='legacy_unverified' AND website_url IS NOT NULL AND website_url!='' ORDER BY created_at ASC LIMIT 5").all(),
    env.DB.prepare("SELECT b.id FROM business_leads b WHERE b.qualification_status='homepage_verified' AND NOT EXISTS (SELECT 1 FROM agent_tasks t WHERE t.agent_role='scorer' AND t.task_type='score_opportunity' AND t.entity_type='business_lead' AND t.entity_id=b.id) ORDER BY b.updated_at ASC LIMIT 10").all(),
    env.DB.prepare("SELECT b.id FROM business_leads b WHERE b.qualification_status='homepage_verified' AND COALESCE(b.email_suppressed,0)=0 AND (b.public_email IS NOT NULL OR b.contact_url IS NOT NULL) AND NOT EXISTS (SELECT 1 FROM business_outreach_drafts d WHERE d.business_id=b.id AND d.channel='email') ORDER BY b.updated_at ASC LIMIT 5").all()
  ]);
  let queued = 0;
  for (const row of unverified.results || []) {
    const result = await enqueueAgentTask(env, {
      agentRole: "auditor", taskType: "audit_website", entityType: "business_lead",
      entityId: row.id, dedupeKey: "audit:" + row.id,
      payload: { businessId: row.id }
    });
    if (!result.deduplicated) queued++;
  }
  for (const row of verified.results || []) {
    const result = await enqueueAgentTask(env, {
      agentRole: "scorer", taskType: "score_opportunity", entityType: "business_lead",
      entityId: row.id, dedupeKey: "score:" + row.id,
      payload: { businessId: row.id }
    });
    if (!result.deduplicated) queued++;
  }
  for (const row of draftable.results || []) {
    const result = await enqueueAgentTask(env, {
      agentRole: "proposal", taskType: "draft_proposal", entityType: "business_lead",
      entityId: row.id, dedupeKey: "draft:" + row.id,
      payload: { businessId: row.id }
    });
    if (!result.deduplicated) queued++;
  }
  return {
    queued,
    candidates: {
      unverifiedForAudit: (unverified.results || []).length,
      verifiedForScoring: (verified.results || []).length,
      qualifiedForDraft: (draftable.results || []).length
    }
  };
}

export function validateAiOpportunityAssessment(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const score = Number(value.score);
  const fit = String(value.fit || "");
  const offers = ["quick_fix", "seo_aeo_sprint", "monthly_care", "website_build", "manual_review"];
  if (!Number.isInteger(score) || score < 0 || score > 100) return null;
  if (!["high", "medium", "low"].includes(fit)) return null;
  if (!offers.includes(String(value.recommended_offer || ""))) return null;
  const evidence = Array.isArray(value.evidence)
    ? value.evidence.filter(item => typeof item === "string").slice(0, 4).map(item => item.slice(0, 220))
    : [];
  return {
    score, fit, recommendedOffer: String(value.recommended_offer),
    rationale: String(value.rationale || "").slice(0, 700), evidence
  };
}

async function assessWithWorkersAI(env, lead, baseline) {
  if (!env.AI?.run) return { ...baseline, reasoningMode: "deterministic_fallback", aiReason: "Workers AI binding is unavailable." };
  try {
    let findings = [];
    let aeoFindings = [];
    try { findings = JSON.parse(lead.findings_json || "[]").slice(0, 8); } catch {}
    try { aeoFindings = JSON.parse(lead.aeo_findings_json || "[]").slice(0, 8); } catch {}
    const response = await env.AI.run("@cf/meta/llama-3.3-70b-instruct-fp8-fast", {
      messages: [
        {
          role: "system",
          content: "You are the opportunity-scoring specialist for a small-business website improvement service. Use only the supplied evidence. Do not invent website defects, traffic, rankings, customer intent, budgets, or contact permissions. A public email or phone number is contact data, not consent. Score commercial fit and evidence quality, not the likelihood of AI search rankings. Return only the requested JSON object."
        },
        {
          role: "user",
          content: JSON.stringify({
            business: lead.business_name, segment: lead.segment, market: lead.market,
            homepageAuditScore: Number(lead.audit_score || 0),
            seoScore: Number(lead.seo_score || 0), aeoReadinessScore: Number(lead.aeo_score || 0),
            problemSummary: String(lead.problem_summary || "").slice(0, 1200),
            homepageFindings: findings, aeoFindings,
            hasPublicEmail: Boolean(lead.public_email), hasContactPage: Boolean(lead.contact_url),
            hasPhone: Boolean(lead.phone_number), deterministicScore: baseline.score
          })
        }
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          type: "object",
          properties: {
            score: { type: "integer", minimum: 0, maximum: 100 },
            fit: { type: "string", enum: ["high", "medium", "low"] },
            recommended_offer: { type: "string", enum: ["quick_fix", "seo_aeo_sprint", "monthly_care", "website_build", "manual_review"] },
            rationale: { type: "string" },
            evidence: { type: "array", items: { type: "string" }, maxItems: 4 }
          },
          required: ["score", "fit", "recommended_offer", "rationale", "evidence"]
        }
      },
      max_tokens: 350
    });
    let candidate = response?.response ?? response;
    if (typeof candidate === "string") candidate = JSON.parse(candidate);
    if (candidate?.response && typeof candidate.response === "object") candidate = candidate.response;
    const assessment = validateAiOpportunityAssessment(candidate);
    if (!assessment) throw new Error("Workers AI returned an invalid opportunity assessment.");
    return { ...baseline, ...assessment, reasoningMode: "workers_ai", model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast" };
  } catch (error) {
    return {
      ...baseline, reasoningMode: "deterministic_fallback",
      aiReason: String(error?.message || "Workers AI assessment unavailable.").slice(0, 220)
    };
  }
}

async function scoreBusiness(env, businessId) {
  const lead = await env.DB.prepare(
    "SELECT id,business_name,qualification_status,audit_score,seo_score,aeo_score,public_email,contact_url,phone_number FROM business_leads WHERE id=? LIMIT 1"
  ).bind(businessId).first();
  if (!lead) throw new Error("Business lead not found.");
  if (lead.qualification_status !== "homepage_verified") {
    return { businessId, eligible: false, reason: "Homepage business-fit verification is required before scoring." };
  }
  const audit = Number(lead.audit_score || 0);
  const aeo = Number(lead.aeo_score || 0);
  const seo = Number(lead.seo_score || 0);
  const contact = lead.public_email || lead.contact_url || lead.phone_number ? 1 : 0;
  const score = Math.round(Math.max(0, Math.min(100, audit * 0.35 + aeo * 0.25 + seo * 0.2 + contact * 20)));
  const baseline = {
    businessId, businessName: lead.business_name, eligible: true, score,
    components: { audit, aeo, seo, contactVerified: Boolean(contact) },
    recommendedAction: score >= 60 ? "prepare_owner_reviewed_outreach" : "improve_qualification"
  };
  return assessWithWorkersAI(env, lead, baseline);
}

async function verifyContact(env, businessId) {
  const lead = await env.DB.prepare(
    "SELECT id,business_name,website_url,qualification_status,public_email,contact_url,phone_number FROM business_leads WHERE id=? LIMIT 1"
  ).bind(businessId).first();
  if (!lead) throw new Error("Business lead not found.");
  const emailValid = Boolean(lead.public_email && isValidPublicEmail(lead.public_email, lead.website_url));
  return {
    businessId, businessName: lead.business_name,
    homepageVerified: lead.qualification_status === "homepage_verified",
    emailValid, hasContactPage: Boolean(lead.contact_url), hasPhone: Boolean(lead.phone_number),
    contactReady: emailValid || Boolean(lead.contact_url),
    note: "This is contact-data validation only; it does not establish permission to send unsolicited messages."
  };
}

async function agentHealth(env) {
  const rows = await env.DB.prepare(
    "SELECT status,COUNT(*) AS total FROM agent_tasks GROUP BY status"
  ).all();
  const counts = Object.fromEntries((rows.results || []).map(row => [row.status, Number(row.total || 0)]));
  return { counts, total: Object.values(counts).reduce((sum, value) => sum + value, 0) };
}

async function executeTask(env, task) {
  const payload = JSON.parse(task.input_json || "{}");
  const businessId = String(payload.businessId || task.entity_id || "");
  switch (task.task_type) {
    case "coordinate":
      return coordinatePipeline(env);
    case "health_check":
      return agentHealth(env);
    case "discover_businesses":
      return runBusinessDiscovery(env, payload);
    case "audit_website":
    case "verify_business":
      if (!businessId) throw new Error("businessId is required.");
      return auditBusinessWebsite(env, businessId);
    case "run_pagespeed":
      if (!businessId) throw new Error("businessId is required.");
      return runPageSpeedAudit(env, businessId);
    case "verify_contact":
      if (!businessId) throw new Error("businessId is required.");
      return verifyContact(env, businessId);
    case "score_opportunity":
      if (!businessId) throw new Error("businessId is required.");
      return scoreBusiness(env, businessId);
    case "draft_proposal":
    case "prepare_outreach":
      if (!businessId) throw new Error("businessId is required.");
      return createBusinessOutreachDraft(env, businessId);
    case "plan_project":
    case "prepare_deliverable":
    case "quality_check":
      return runProjectDeliveryAgentTask(env, task.task_type, payload, task.entity_id);
    default:
      throw new Error("This agent task is not enabled in the current execution release: " + task.task_type);
  }
}

export async function processAgentTasks(env, limit = 2) {
  if (!env?.DB) throw new Error("Database binding is unavailable.");
  const processed = [];
  const max = Math.max(1, Math.min(5, Number(limit) || 2));
  for (let index = 0; index < max; index++) {
    const task = await claimNextAgentTask(env, 240);
    if (!task) break;
    if (!SUPPORTED_TASKS.has(task.task_type)) {
      const error = "Agent task is registered but not enabled in this execution release.";
      await transitionAgentTask(env, task.id, "failed", { error, message: error });
      processed.push({ taskId: task.id, status: "failed", error });
      continue;
    }
    try {
      const result = await executeTask(env, task);
      // An action handler may atomically move its task to waiting_approval.
      // Do not overwrite that durable pause with completed or retry transitions.
      const current = await env.DB.prepare("SELECT status FROM agent_tasks WHERE id=? LIMIT 1").bind(task.id).first();
      if (current?.status === "waiting_approval") {
        processed.push({ taskId: task.id, role: task.agent_role, taskType: task.task_type, status: "waiting_approval", result });
        continue;
      }
      const completed = await transitionAgentTask(env, task.id, "completed", {
        result, message: "Agent task completed successfully"
      });
      processed.push({ taskId: task.id, role: task.agent_role, taskType: task.task_type, status: completed.status, result });
    } catch (error) {
      const message = String(error?.message || error).slice(0, 1000);
      const current = await env.DB.prepare("SELECT status FROM agent_tasks WHERE id=? LIMIT 1").bind(task.id).first();
      if (current?.status === "waiting_approval") {
        processed.push({ taskId: task.id, role: task.agent_role, taskType: task.task_type, status: "waiting_approval", error: message });
        continue;
      }
      const retry = Number(task.attempt_count || 0) < Number(task.max_attempts || 3);
      await transitionAgentTask(env, task.id, retry ? "queued" : "failed", {
        error: message, message: retry ? "Agent task failed; queued for retry" : "Agent task exhausted retries"
      });
      processed.push({ taskId: task.id, role: task.agent_role, taskType: task.task_type, status: retry ? "queued" : "failed", error: message });
    }
  }
  return { processed: processed.length, tasks: processed };
}

export async function getAgentOverview(env) {
  const [counts, recent, approvals, approvedActions, executionAttention] = await Promise.all([
    env.DB.prepare("SELECT status,COUNT(*) AS total FROM agent_tasks GROUP BY status").all(),
    env.DB.prepare("SELECT id,agent_role,task_type,entity_type,entity_id,status,attempt_count,max_attempts,error_message,result_json,created_at,updated_at,completed_at FROM agent_tasks ORDER BY created_at DESC LIMIT 30").all(),
    env.DB.prepare("SELECT id,task_id,action_type,status,payload_json,payload_sha256,expires_at,workflow_status,requested_at,execution_status FROM agent_approvals WHERE status='pending' ORDER BY requested_at ASC LIMIT 30").all(),
    env.DB.prepare("SELECT id,task_id,action_type,status,payload_json,payload_sha256,expires_at,requested_at,execution_status FROM agent_approvals WHERE status='approved' AND execution_status='not_started' AND datetime(expires_at)>CURRENT_TIMESTAMP ORDER BY decided_at ASC LIMIT 30").all(),
    env.DB.prepare("SELECT id,task_id,action_type,status,payload_json,execution_status,execution_started_at,execution_result_json FROM agent_approvals WHERE execution_status IN ('started','uncertain','failed','blocked') ORDER BY execution_started_at DESC LIMIT 20").all()
  ]);
  return {
    counts: Object.fromEntries((counts.results || []).map(row => [row.status, Number(row.total || 0)])),
    recent: recent.results || [],
    pendingApprovals: approvals.results || [],
    approvedActions: approvedActions.results || [],
    executionAttention: executionAttention.results || []
  };
}
