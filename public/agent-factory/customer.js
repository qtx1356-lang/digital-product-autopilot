import { buildCustomerSupportDiagnostics } from "./customer-support-diagnostics.js";
(() => {
  const API_BASE = "https://businessfix-ai-api.sanjivsinha06.workers.dev";
  const $ = id => document.getElementById(id);
  const agentId = new URLSearchParams(location.search).get("agentId") || "";
  $("agent-id").value = agentId;
  const task = $("task-input");
  let pendingIdempotencyKey = "", pendingTask = "", pendingAgent = "", pendingCredential = "";
  task.addEventListener("input", () => $("char-count").textContent = String(task.value.length));
  async function fetchPackageWithRetry(credential) {
    const retryableStatus=new Set([502,503,504]);
    let lastError;
    for(let attempt=0;attempt<3;attempt++) {
      try {
        const response=await fetch(API_BASE+"/api/agent-runtime/package.zip",{headers:{authorization:"Bearer "+credential},cache:"no-store"});
        if(!response.ok) {
          if(retryableStatus.has(response.status)&&attempt<2) {
            $("status").textContent="Temporary server issue. Retrying package download ("+(attempt+1)+"/2)…";
            await new Promise(resolve=>setTimeout(resolve,500*(attempt+1)));
            continue;
          }
          const data=await response.json().catch(()=>({}));
          throw new Error(data.error||"Could not download your agent package.");
        }
        return {blob:await response.blob(),version:response.headers.get("x-agent-version")||"latest"};
      } catch(error) {
        lastError=error;
        if(error?.name!=="TypeError"||attempt>=2) throw error;
        $("status").textContent="Network interrupted. Retrying package download ("+(attempt+1)+"/2)…";
        await new Promise(resolve=>setTimeout(resolve,500*(attempt+1)));
      }
    }
    throw lastError||new Error("Download unavailable.");
  }
  $("download-button").addEventListener("click", async () => {
    const credential=$("access-token").value.trim(), button=$("download-button");
    if (!credential.startsWith("af_live_")) { $("status").textContent="Enter your customer credential first."; return; }
    button.disabled=true; button.textContent="Preparing download…";
    try {
      const result=await fetchPackageWithRetry(credential);
      const url=URL.createObjectURL(result.blob), link=document.createElement("a");
      link.href=url; link.download="agent-package-"+result.version+".zip";
      document.body.appendChild(link); link.click(); link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
      $("status").textContent="Agent package download started · version "+result.version+".";
    } catch(error) { $("status").textContent=error.message||"Download unavailable."; }
    finally { button.disabled=false; button.textContent="Download my agent package (.zip)"; }
  });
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
        "Daily AI allowance for this credential:",
        "Reserved model calls: "+Number((data.daily_inference||{}).calls_used||0)+" / "+Number((data.daily_inference||{}).calls_limit||50),
        "Model calls remaining today: "+Number((data.daily_inference||{}).calls_remaining||0),
        "Reserved output tokens: "+Number((data.daily_inference||{}).output_tokens_reserved||0).toLocaleString("en-IN")+" / "+Number((data.daily_inference||{}).output_tokens_limit||60000).toLocaleString("en-IN"),
        "Daily reset (UTC): "+((data.daily_inference||{}).reset_at_utc||"Unavailable"),
        (data.daily_inference||{}).note||"",
        "Execution health (15-minute check):",
        "Currently running: "+Number((data.health||{}).running||0),
        "Running longer than 15 minutes: "+Number((data.health||{}).stale_running||0),
        "Oldest long-running execution: "+((data.health||{}).oldest_stale_at||"None"),
        "Last execution: "+((data.health||{}).latest_at||"Never"),
        "Last used: "+(c.last_used_at||"Never"),"Expires: "+(c.expires_at||"No expiry"),"",
        "Recent runs:",...(runs.length?runs.map(run=>(run.status||"unknown")+" · "+(run.created_at||"")+(run.error_code?" · "+run.error_code:"")):["No executions recorded."])
      ].join("\n");
      $("support-diagnostics-button").classList.remove("hidden");
      $("support-diagnostics-button").onclick=async()=>{
        try {
          const report=buildCustomerSupportDiagnostics(data);
          await navigator.clipboard.writeText(JSON.stringify(report,null,2));
          $("status").textContent="Safe support diagnostics copied. Review them before sharing.";
        } catch {
          $("status").textContent="Could not copy diagnostics. Check clipboard permission and try again.";
        }
      };
      $("status").textContent="Usage loaded.";
    } catch(error) { panel.textContent=error.message||"Could not load usage."; $("status").textContent="Usage unavailable."; }
    finally { button.disabled=false; }
  });
  let historyCursor = null, historyCredential = "", historyHasMore = false;
  async function loadExecutionHistory() {
    const credential=$("access-token").value.trim(), button=$("history-button"), panel=$("history-panel");
    if (!credential.startsWith("af_live_")) { $("status").textContent="Enter your customer credential first."; return; }
    if (historyCredential !== credential) { historyCursor=null; historyCredential=credential; panel.replaceChildren(); }
    button.disabled=true; button.textContent=historyCursor?"Loading more…":"Loading history…";
    panel.classList.remove("hidden");
    try {
      const params=new URLSearchParams({limit:"20"});
      if(historyCursor) params.set("cursor",historyCursor);
      const response=await fetch(API_BASE+"/api/agent-runtime/history?"+params.toString(),{headers:{authorization:"Bearer "+credential}});
      const data=await response.json().catch(()=>({}));
      if(!response.ok) throw new Error(data.error||"Could not load execution history.");
      if(!historyCursor) panel.replaceChildren();
      const items=Array.isArray(data.items)?data.items:[];
      if(!items.length && !panel.children.length) {
        const empty=document.createElement("p"); empty.textContent="No agent executions have been recorded yet."; panel.appendChild(empty);
      }
      for(const run of items) {
        const entry=document.createElement("div"); entry.style.padding="10px 0"; entry.style.borderBottom="1px solid #344462";
        const heading=document.createElement("strong"); heading.textContent=String(run.status||"unknown").toUpperCase(); entry.appendChild(heading);
        const meta=document.createElement("p"); meta.className="meta";
        meta.textContent=String(run.created_at||"Date unavailable")+" · "+String(run.input_chars||0)+" input characters";
        entry.appendChild(meta);
        if(run.diagnostic) { const note=document.createElement("p"); note.className="muted"; note.textContent=String(run.diagnostic); entry.appendChild(note); }
        panel.appendChild(entry);
      }
      historyCursor=typeof data.next_cursor==="string"?data.next_cursor:null;
      historyHasMore=Boolean(data.has_more && historyCursor);
      button.textContent=historyHasMore?"Load more runs":"Refresh execution history";
      $("status").textContent=items.length?"Execution history loaded.":"No additional executions.";
    } catch(error) {
      $("status").textContent=error.message||"Execution history unavailable.";
      button.textContent="Retry execution history";
    } finally { button.disabled=false; }
  }
  $("history-button").addEventListener("click",async()=>{
    if(!historyHasMore) historyCursor=null;
    await loadExecutionHistory();
  });

  async function loadAgentUpdates() {
    const credential=$("access-token").value.trim(), panel=$("updates-panel");
    if (!credential.startsWith("af_live_")) { $("status").textContent="Enter your customer credential first."; return; }
    const button=$("updates-button"); button.disabled=true; panel.classList.remove("hidden"); panel.textContent="Checking published versions…";
    try {
      const response=await fetch(API_BASE+"/api/agent-runtime/updates",{headers:{authorization:"Bearer "+credential}});
      const data=await response.json().catch(()=>({}));
      if(!response.ok) throw new Error(data.error||"Could not check for updates.");
      panel.replaceChildren();
      const current=document.createElement("p"); current.textContent="Current version: "+(data.current_version||"Unknown"); panel.appendChild(current);
      const updates=Array.isArray(data.updates)?data.updates:[];
      if(!updates.length) { const empty=document.createElement("p"); empty.textContent="You are using the latest published version."; panel.appendChild(empty); }
      for(const update of updates) {
        const item=document.createElement("div"); item.style.marginTop="12px"; item.style.paddingTop="12px"; item.style.borderTop="1px solid #344462";
        const detail=document.createElement("p"); detail.textContent="Version "+update.version+" · published "+(update.published_at||"date unavailable"); item.appendChild(detail);
        const changesLabel=document.createElement("p"); changesLabel.textContent="What changed:"; changesLabel.style.fontWeight="650"; changesLabel.style.marginBottom="4px"; item.appendChild(changesLabel);
        const changes=document.createElement("ul"); changes.style.margin="4px 0 8px"; changes.style.paddingLeft="22px";
        for(const change of (Array.isArray(update.changes)?update.changes:[]).slice(0,8)) {
          const entry=document.createElement("li"); entry.textContent=String(change).slice(0,120); changes.appendChild(entry);
        }
        if(!changes.children.length) { const entry=document.createElement("li"); entry.textContent="Change details unavailable."; changes.appendChild(entry); }
        item.appendChild(changes);
        const certification=update.certification||{};
        const evidence=document.createElement("p"); evidence.style.fontSize="0.92em"; evidence.style.margin="8px 0";
        if(certification.status==="passed" && certification.acceptance && certification.deliverables) {
          const parts=["Release checks: "+certification.acceptance.passed+"/"+certification.acceptance.total+" acceptance scenarios passed","deliverable checks: "+certification.deliverables.passed+"/"+certification.deliverables.total+" passed"];
          if(certification.safety_regression) parts.push("bounded safety regression: "+certification.safety_regression.passed+"/"+certification.safety_regression.scenarios+" passed");
          evidence.textContent=parts.join(" · ")+". "+String(certification.note||"");
        } else {
          evidence.textContent="Release check details are unavailable or incomplete for this version.";
        }
        item.appendChild(evidence);
        const upgrade=document.createElement("button"); upgrade.type="button";
        const upgradeAllowed=update.upgrade_allowed===true && certification.status==="passed";
        upgrade.textContent=upgradeAllowed?"Upgrade to "+update.version:(certification.status!=="passed"?"Upgrade unavailable · release checks incomplete":"Upgrade unavailable · package incompatible");
        upgrade.disabled=!upgradeAllowed;
        if(!upgradeAllowed) upgrade.title=certification.status!=="passed"?"This version cannot be installed until all required release checks pass.":"This version does not contain a complete supported customer package.";
        upgrade.addEventListener("click",async()=>{
          if(!upgradeAllowed) return;
          if(!confirm("Upgrade this customer credential to version "+update.version+"? Your usage allowance and execution history will be preserved.")) return;
          upgrade.disabled=true; upgrade.textContent="Upgrading…";
          try {
            const result=await fetch(API_BASE+"/api/agent-runtime/upgrade",{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+credential},body:JSON.stringify({targetVersionId:update.version_id})});
            const payload=await result.json().catch(()=>({}));
            if(!result.ok) throw new Error(payload.error||"Upgrade failed.");
            $("status").textContent="Agent upgraded from "+payload.from_version+" to "+payload.version+". Usage history and allowance were preserved.";
            await loadAgentUpdates();
          } catch(error) { $("status").textContent=error.message||"Upgrade failed."; upgrade.disabled=false; upgrade.textContent="Upgrade to "+update.version; }
        });
        item.appendChild(upgrade); panel.appendChild(item);
      }
      const history=Array.isArray(data.upgrade_history)?data.upgrade_history:[];
      const historyTitle=document.createElement("h3"); historyTitle.textContent="Your upgrade history"; historyTitle.style.marginTop="18px"; panel.appendChild(historyTitle);
      if(!history.length) {
        const emptyHistory=document.createElement("p"); emptyHistory.textContent="No upgrades have been recorded for this customer credential yet."; panel.appendChild(emptyHistory);
      } else {
        const historyList=document.createElement("ul"); historyList.style.paddingLeft="22px";
        for(const record of history.slice(0,20)) {
          const entry=document.createElement("li");
          entry.textContent="Version "+String(record.from_version||"?")+" → "+String(record.to_version||"?")+" · "+String(record.upgraded_at||"date unavailable");
          historyList.appendChild(entry);
        }
        panel.appendChild(historyList);
      }
            $("status").textContent=updates.length?"A newer published version is available.":"Your agent is up to date.";
    } catch(error) { panel.textContent=error.message||"Could not check for updates."; $("status").textContent="Update check unavailable."; }
    finally { button.disabled=false; }
  }
  $("updates-button").addEventListener("click",loadAgentUpdates);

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
