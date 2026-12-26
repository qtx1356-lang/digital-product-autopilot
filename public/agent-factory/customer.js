(() => {
  const API_BASE = "https://businessfix-ai-api.sanjivsinha06.workers.dev";
  const $ = id => document.getElementById(id);
  const agentId = new URLSearchParams(location.search).get("agentId") || "";
  $("agent-id").value = agentId;
  const task = $("task-input");
  let pendingIdempotencyKey = "", pendingTask = "", pendingAgent = "", pendingCredential = "";
  task.addEventListener("input", () => $("char-count").textContent = String(task.value.length));
  $("usage-button").addEventListener("click", async () => {
    const credential=$("access-token").value.trim(), button=$("usage-button"), panel=$("usage-panel");
    if (!credential.startsWith("af_live_")) { $("status").textContent="Enter your customer credential first."; return; }
    button.disabled=true; panel.classList.remove("hidden"); panel.textContent="Loading your usage…";
    try {
      const response=await fetch(API_BASE+"/api/agent-runtime/usage",{headers:{authorization:"Bearer "+credential}});
      const data=await response.json().catch(()=>({}));
      if(!response.ok) throw new Error(data.error||"Could not load usage.");
      const c=data.credential||{},u=data.usage||{},runs=Array.isArray(data.recent_runs)?data.recent_runs:[];
      panel.textContent=[
        "Credential: "+(c.label||"Customer access"),"Status: "+(c.status||"unknown"),
        "Runs used: "+Number(c.runs_used||0)+" / "+Number(c.max_runs||0),
        "Remaining: "+Number(c.remaining_runs||0),
        "Completed: "+Number(u.completed||0)+" · Failed: "+Number(u.failed||0)+" · Total: "+Number(u.total||0),
        "Last used: "+(c.last_used_at||"Never"),"Expires: "+(c.expires_at||"No expiry"),"",
        "Recent runs:",...(runs.length?runs.map(run=>(run.status||"unknown")+" · "+(run.created_at||"")+(run.error_code?" · "+run.error_code:"")):["No executions recorded."])
      ].join("\n");
      $("status").textContent="Usage loaded.";
    } catch(error) { panel.textContent=error.message||"Could not load usage."; $("status").textContent="Usage unavailable."; }
    finally { button.disabled=false; }
  });
  $("run-form").addEventListener("submit", async event => {
    event.preventDefault();
    const id = $("agent-id").value.trim(), credential = $("access-token").value.trim(), input = task.value;
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) { $("status").textContent = "Enter a valid agent ID."; return; }
    if (!credential.startsWith("af_live_")) { $("status").textContent = "Enter the customer credential supplied by the product owner."; return; }
    if (!pendingIdempotencyKey || pendingTask !== input || pendingAgent !== id || pendingCredential !== credential) {
      pendingIdempotencyKey = crypto.randomUUID();
      pendingTask = input; pendingAgent = id; pendingCredential = credential;
    }
    const button = $("run-button"); button.disabled = true; button.textContent = "Running…";
    $("status").textContent = "Executing the pinned agent version…"; $("result-panel").classList.add("hidden");
    try {
      const response = await fetch(API_BASE + "/api/agent-runtime/" + encodeURIComponent(id) + "/run", {
        method: "POST", headers: {"content-type":"application/json","authorization":"Bearer " + credential,"Idempotency-Key":pendingIdempotencyKey},
        body: JSON.stringify({input})
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok || response.status !== 409) pendingIdempotencyKey = "";
      if (!response.ok) throw new Error(data.error || "Agent run failed (" + response.status + ").");
      pendingIdempotencyKey = "";
      $("output").textContent = data.output || "The agent returned an empty response.";
      $("run-meta").textContent = "Run " + data.runId + " · version " + data.version + " · " + data.mode + " · usage " + data.usage.runsUsed + "/" + data.usage.maxRuns;
      $("run-note").textContent = data.note || "";
      $("result-panel").classList.remove("hidden"); $("status").textContent = "Run completed.";
    } catch (error) {
      $("status").textContent = error.message || "Could not run the agent.";
    } finally {
      button.disabled = false; button.textContent = "Run agent";
    }
  });
  $("copy-output").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText($("output").textContent); $("status").textContent = "Response copied."; }
    catch { $("status").textContent = "Clipboard access unavailable. Select the response to copy it."; }
  });
})();
