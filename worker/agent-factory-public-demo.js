export function resolvePublishedAgentDemo({ listing, version }) {
  if (!listing || listing.status !== "published") throw new Error("Only published listings can run public demos.");
  if (!version || !listing.agent_version_id || version.id !== listing.agent_version_id || version.agent_id !== listing.agent_id) {
    throw new Error("The listing is not pinned to a matching immutable agent version.");
  }
  let snapshot;
  try { snapshot = JSON.parse(String(version.snapshot_json || "")); }
  catch { throw new Error("The published agent version snapshot is invalid."); }
  if (!snapshot || snapshot.schema_version !== 1 || !snapshot.agent || typeof snapshot.workflow_json !== "string") {
    throw new Error("The published agent version snapshot is incomplete.");
  }
  let workflow;
  try { workflow = JSON.parse(snapshot.workflow_json); }
  catch { throw new Error("The published agent workflow is invalid."); }
  if (!workflow || typeof workflow !== "object" || Array.isArray(workflow)) {
    throw new Error("The published agent workflow is invalid.");
  }
  const agent = snapshot.agent;
  if (String(agent.id || "") !== String(listing.agent_id || "") || !String(agent.name || "").trim()) {
    throw new Error("The published agent version does not match this listing.");
  }
  return {
    listingId: String(listing.id),
    versionId: String(version.id),
    version: String(version.version),
    agent: {
      id: String(agent.id),
      name: String(agent.name).slice(0, 120),
      description: String(agent.description || "").slice(0, 1800),
      target_customer: String(agent.target_customer || "").slice(0, 400)
    },
    workflow
  };
}

/** Prevent shared or browser caches from retaining user-submitted demo prompts and model output. */
export function applyAgentFactoryDemoNoStore(response) {
  if (!(response instanceof Response)) throw new Error("A demo Response is required.");
  const headers=new Headers(response.headers);
  headers.set("Cache-Control","private, no-store, max-age=0");
  headers.set("Pragma","no-cache");
  headers.set("X-Content-Type-Options","nosniff");
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}
