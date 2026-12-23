function safeText(value, max = 180) {
  return String(value ?? "").replace(/[\r\n\t]+/g, " ").replace(/[<>]/g, "").trim().slice(0, max);
}

function safeSources(value) {
  if (!Array.isArray(value)) return [];
  const sources = [];
  for (const candidate of value.slice(0, 20)) {
    try {
      const url = new URL(String(candidate));
      if (["http:", "https:"].includes(url.protocol) && !url.username && !url.password) {
        sources.push(url.href);
      }
    } catch {}
  }
  return [...new Set(sources)];
}

export function buildAgentRunMarkdown(run) {
  if (!run || run.status !== "completed") {
    throw new Error("Only completed agent runs can be exported.");
  }
  let stored = {};
  try {
    stored = typeof run.output_json === "string" ? JSON.parse(run.output_json) : (run.output_json || {});
  } catch {
    throw new Error("The saved run output is invalid and cannot be exported.");
  }
  const output = typeof stored.preview === "string" ? stored.preview.trim() : "";
  if (!output) throw new Error("This completed run has no deliverable output.");
  const agentName = safeText(run.agent_name || "AI Agent", 100) || "AI Agent";
  const runId = safeText(run.id, 100) || "unknown";
  const createdAt = safeText(run.created_at || run.finished_at || "Not recorded", 80);
  const mode = safeText(stored.mode || "prototype", 80);
  const review = stored.deliverableReview && typeof stored.deliverableReview === "object"
    ? stored.deliverableReview : {};
  const sources = safeSources(review.sourceUrls);
  const lines = [
    "# " + agentName + " — Agent Deliverable",
    "",
    "- Run ID: " + runId,
    "- Created: " + createdAt,
    "- Execution mode: " + mode,
    "- Structural review: " + safeText(review.status || "not available", 40),
    "",
    "---",
    "",
    output.slice(0, 8000),
    "",
    "---",
    "",
    "## Source links recorded by this run",
    ""
  ];
  if (sources.length) {
    lines.push(...sources.map((url, index) => (index + 1) + ". " + url));
  } else {
    lines.push("No source URLs were recorded from tool results.");
  }
  lines.push(
    "",
    "## Review limitations",
    "",
    "The structural review checks deliverable formatting and required sections only. It does not establish factual accuracy, source validity, completeness, professional quality, or successful completion of real-world actions.",
    "",
    "This file is an export of a prototype run, not evidence that the agent is a released standalone product."
  );
  return {
    filename: (agentName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "agent") + "-run-" + runId.slice(0, 8) + ".md",
    content: lines.join("\n")
  };
}
