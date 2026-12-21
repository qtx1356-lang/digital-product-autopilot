// Safe project-delivery agent tools. They orchestrate existing project Workflows and
// perform deterministic artifact checks; they never publish or confirm delivery.
export function assessProjectArtifactQuality(contentValue, acceptanceValue = "") {
  const content = String(contentValue || "").trim();
  const acceptance = String(acceptanceValue || "").trim();
  const checks = [
    { id: "substantive_content", label: "Substantive content (at least 250 characters)", passed: content.length >= 250 },
    { id: "readable_structure", label: "Readable headings or lists", passed: /^#{1,6}\\s/m.test(content) || /^\\s*[-*]\\s/m.test(content) },
    { id: "no_unresolved_placeholders", label: "No obvious unresolved placeholders", passed: !/\\[(?:client input required|insert [^\\]]+|todo|tbd)[^\\]]*\\]|\\bTODO\\b|\\bTBD\\b/i.test(content) },
    { id: "acceptance_criteria", label: "Acceptance criteria are recorded", passed: acceptance.length > 0 && content.toLowerCase().includes(acceptance.toLowerCase().slice(0, Math.min(48, acceptance.length))) }
  ];
  const score = Math.round(100 * checks.filter(item => item.passed).length / checks.length);
  const status = score >= 75 && checks.every(item => item.id !== "no_unresolved_placeholders" || item.passed) ? "passed" : "needs_review";
  return {
    version: 2, score, status, checks,
    note: "Automated structural QA only. Owner must still verify factual accuracy, scope fit, calculations, links, originality and client-specific details."
  };
}

async function startOrResumeProjectWorkflow(env, projectId) {
  if (!env.PROJECT_EXECUTION_WORKFLOW) throw new Error("Project execution Workflow binding is unavailable.");
  const project = await env.DB.prepare("SELECT id,name,status FROM projects WHERE id=? LIMIT 1").bind(projectId).first();
  if (!project) throw new Error("Project not found.");
  if (!["Client approved", "In progress", "Review"].includes(String(project.status || ""))) {
    throw new Error("Project delivery automation is available only after client approval.");
  }
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS project_workspaces (id TEXT PRIMARY KEY, project_id TEXT NOT NULL UNIQUE, status TEXT NOT NULL DEFAULT 'planning', workflow_instance_id TEXT, workflow_started_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
  await env.DB.prepare("INSERT OR IGNORE INTO project_workspaces (id,project_id,status) VALUES (?,?,'planning')").bind(crypto.randomUUID(), projectId).run();
  const workspace = await env.DB.prepare("SELECT workflow_instance_id FROM project_workspaces WHERE project_id=? LIMIT 1").bind(projectId).first();
  const priorId = String(workspace?.workflow_instance_id || "");
  if (priorId) {
    try {
      const prior = await env.PROJECT_EXECUTION_WORKFLOW.get(priorId);
      const state = await prior.status();
      if (["queued", "running", "waiting", "paused", "waitingForPause"].includes(state?.status)) {
        return { projectId, projectName: project.name, workflowId: priorId, status: state.status, reused: true };
      }
      if (state?.status === "errored") {
        await prior.restart();
        await env.DB.prepare("UPDATE project_workspaces SET status='active',workflow_started_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE project_id=?").bind(projectId).run();
        return { projectId, projectName: project.name, workflowId: priorId, status: "restarted", reused: true };
      }
    } catch (error) {
      if (!/404|not found|does not exist/i.test(String(error?.message || error))) throw error;
    }
  }
  const workflowId = "project-" + crypto.randomUUID();
  await env.PROJECT_EXECUTION_WORKFLOW.create({ id: workflowId, params: { projectId, workflowKey: workflowId } });
  await env.DB.prepare("UPDATE project_workspaces SET status='active',workflow_instance_id=?,workflow_started_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE project_id=?")
    .bind(workflowId, projectId).run();
  return { projectId, projectName: project.name, workflowId, status: "started", reused: false };
}

export async function runProjectDeliveryAgentTask(env, taskType, payload = {}, entityId = "") {
  const projectId = String(payload.projectId || entityId || "").trim();
  if (!projectId) throw new Error("projectId is required for project delivery tasks.");
  if (taskType === "plan_project" || taskType === "prepare_deliverable") {
    return startOrResumeProjectWorkflow(env, projectId);
  }
  if (taskType === "quality_check") {
    const artifactId = String(payload.artifactId || "").trim();
    if (!artifactId) throw new Error("artifactId is required for project quality checks.");
    const artifact = await env.DB.prepare("SELECT a.id,a.project_id,a.title,a.content,t.acceptance_criteria,p.status AS project_status FROM project_artifacts a JOIN project_tasks t ON t.id=a.task_id JOIN projects p ON p.id=a.project_id WHERE a.id=? AND a.project_id=? LIMIT 1")
      .bind(artifactId, projectId).first();
    if (!artifact) throw new Error("Project artifact not found for this project.");
    if (!["Client approved", "In progress", "Review"].includes(String(artifact.project_status || ""))) {
      throw new Error("Quality checks are limited to approved or active client projects.");
    }
    const report = assessProjectArtifactQuality(artifact.content, artifact.acceptance_criteria);
    await env.DB.prepare("UPDATE project_artifacts SET qa_score=?,qa_status=?,qa_report_json=? WHERE id=? AND project_id=?")
      .bind(report.score, report.status, JSON.stringify(report), artifactId, projectId).run();
    await env.DB.prepare("INSERT INTO activity_log (event_type,entity_type,entity_id,summary,details) VALUES ('project_artifact_qa_checked','project',?,?,?)")
      .bind(projectId, "Automated structural QA completed", JSON.stringify({ artifactId, score: report.score, status: report.status })).run();
    return { projectId, artifactId, title: artifact.title, ...report };
  }
  throw new Error("Unsupported project delivery task: " + String(taskType));
}
