(() => {
  const customerDiagnosticLabels = {
    execution_timeout:"Execution timed out",
    sandbox_not_configured:"Isolated runtime is not configured",
    artifact_unavailable:"Pinned agent artifact is unavailable",
    sandbox_integrity_failure:"Isolated runtime result failed validation",
    invalid_agent_release:"Pinned agent release is invalid",
    search_adapter_unavailable:"Public search adapter is unavailable",
    execution_failed:"Model or tool execution failed"
  };
  const API_BASE = "https://businessfix-ai-api.sanjivsinha06.workers.dev";
  const TOKEN_KEY = "agent-factory.session";
  let token = sessionStorage.getItem(TOKEN_KEY) || "";
  let db = { overview:{}, opportunities:[], agents:[], listings:[], promotions:[], promotionQueue:[], promotionQueueAvailable:false, promotionAnalytics:[], promotionAnalyticsAvailable:false, promotionChannelSummary:[], promotionRecommendations:[], connections:[], connectionsAvailable:false, readiness:null, runs:[], interests:[] };
  const $ = (selector, root=document) => root.querySelector(selector);
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  let toastTimer;
  function toast(message){const el=$("#toast");el.textContent=message;el.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove("show"),2800);}
  async function api(path, options={}) {
    const headers = {"content-type":"application/json", ...(token?{authorization:"Bearer "+token}:{}), ...(options.headers||{})};
    const response = await fetch(API_BASE+path,{...options,headers});
    const data = await response.json().catch(()=>({}));
    if(!response.ok) throw new Error(data.error || "API request failed ("+response.status+").");
    return data;
  }
  function auth(show){$("#auth-overlay").classList.toggle("visible",show);$("#logout").hidden=show;}
  async function refresh(){
    const [overview,opportunities,agents,listings,promotions,queueResult,analyticsResult,channelSummaryResult,recommendationsResult,attributionResult,promotionAttributionResult,connectionResult,readinessResult,runs,interests,inferenceUsageResult]=await Promise.all([
      api("/api/agent-factory/overview"),api("/api/agent-factory/opportunities"),api("/api/agent-factory/agents"),
      api("/api/agent-factory/listings"),api("/api/agent-factory/promotions"),api("/api/agent-factory/promotion-queue").then(items=>({available:true,items})).catch(()=>({available:false,items:[]})),api("/api/agent-factory/promotion-analytics").then(items=>({available:true,items})).catch(()=>({available:false,items:[]})),api("/api/agent-factory/promotion-analytics/channels").then(items=>({available:true,items})).catch(()=>({available:false,items:[]})),api("/api/agent-factory/promotion-analytics/recommendations").then(items=>({available:true,items})).catch(()=>({available:false,items:[]})),api("/api/agent-factory/marketplace-attribution").then(result=>Array.isArray(result)?({available:true,items:result}):result).catch(()=>({available:false,items:[]})),api("/api/agent-factory/promotion-attribution").then(result=>Array.isArray(result)?({available:true,items:result}):result).catch(()=>({available:false,items:[]})),api("/api/agent-factory/connections").catch(()=>({available:false,providers:[]})),api("/api/agent-factory/readiness").catch(()=>null),api("/api/agent-factory/runs"),api("/api/agent-factory/marketplace-interest"),api("/api/agent-factory/inference-usage").then(data=>({available:true,data})).catch(()=>({available:false,data:null}))
    ]);
    const promotionQueue=queueResult.items;
    db={overview,opportunities,agents,listings,promotions,promotionQueue,promotionQueueAvailable:queueResult.available,promotionAnalytics:analyticsResult.items,promotionAnalyticsAvailable:analyticsResult.available,promotionChannelSummary:channelSummaryResult.items||[],promotionChannelSummaryAvailable:channelSummaryResult.available,promotionRecommendations:recommendationsResult.items||[],promotionRecommendationsAvailable:recommendationsResult.available,marketplaceAttribution:attributionResult.items||[],marketplaceAttributionAvailable:attributionResult.available!==false,promotionAttribution:promotionAttributionResult.items||[],promotionAttributionAvailable:promotionAttributionResult.available,connections:connectionResult.providers,connectionsAvailable:connectionResult.available,readiness:readinessResult,runs,interests,inferenceUsage:inferenceUsageResult.data,inferenceUsageAvailable:inferenceUsageResult.available};
    render();
    renderInferenceUsage();
    auth(false);
    $("#mode-pill")?.classList.add("connected");
  }
  async function verifySession(){
    if(!token){auth(true);return;}
    try{const result=await api("/auth/session");if(!result.authenticated)throw new Error("Session expired.");await refresh();const params=new URLSearchParams(window.location.search);const connectionStatus=params.get("connection_status");if(connectionStatus){toast(params.get("connection_message")||("Connection "+connectionStatus+"."));history.replaceState(null,"",window.location.pathname);}}
    catch{token="";sessionStorage.removeItem(TOKEN_KEY);auth(true);}
  }
  $("#login-form").addEventListener("submit",async e=>{
    e.preventDefault();
    const button=$("#login-submit"),help=$("#login-help");
    button.disabled=true;button.textContent="Signing in…";help.textContent="Checking workspace credentials…";
    try{
      const response=await fetch(API_BASE+"/auth/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({password:$("#login-password").value})});
      const data=await response.json().catch(()=>({}));
      if(!response.ok||!data.token)throw new Error(data.error||"Sign-in failed.");
      token=data.token;sessionStorage.setItem(TOKEN_KEY,token);
      await refresh();$("#login-password").value="";toast("Connected to the cloud Agent Factory.");
    }catch(error){help.textContent=error.message||"Could not sign in.";help.dataset.state="error";}
    finally{button.disabled=false;button.textContent="Sign in securely";}
  });
  $("#logout").addEventListener("click",()=>{token="";sessionStorage.removeItem(TOKEN_KEY);db={overview:{},opportunities:[],agents:[],listings:[],promotions:[],promotionQueue:[],promotionQueueAvailable:false,runs:[],interests:[]};render();auth(true);toast("Signed out.");});
  function navigate(view){document.querySelectorAll(".view").forEach(x=>x.classList.toggle("active",x.id==="view-"+view));document.querySelectorAll(".nav-link").forEach(x=>x.classList.toggle("active",x.dataset.view===view));$("#crumb").textContent=({overview:"Overview",research:"Opportunity research",factory:"Agent factory",catalog:"Agent marketplace",marketing:"Marketing studio",settings:"Automation settings"})[view]||"Overview";window.scrollTo({top:0,behavior:"smooth"});}
  document.querySelectorAll("[data-view]").forEach(b=>b.addEventListener("click",()=>navigate(b.dataset.view)));
  document.querySelectorAll("[data-go]").forEach(b=>b.addEventListener("click",()=>navigate(b.dataset.go)));
  function row(title,description,status,actions=""){return '<div class="record"><div><b>'+esc(title)+'</b><p>'+esc(description||"")+'</p><span class="pill">'+esc(status)+'</span></div><div class="record-actions">'+actions+'</div></div>';}
  function safeEvidenceUrl(value){
    try{const url=new URL(String(value||""));return ["http:","https:"].includes(url.protocol)?url.href:"";}catch{return "";}
  }
  function renderOpportunityEvidence(opportunity){
    const assessment=opportunity.demand_evidence;
    const sources=Array.isArray(assessment?.corroborating_sources)?assessment.corroborating_sources:[];
    const duplicates=Array.isArray(assessment?.duplicate_sources)?assessment.duplicate_sources:[];
    const primaryUrl=safeEvidenceUrl(opportunity.evidence_url);
    const primary=primaryUrl?'<li><b>Original source</b> · <a href="'+esc(primaryUrl)+'" target="_blank" rel="noopener noreferrer">Open original source</a> · record added '+esc(opportunity.created_at||"date unavailable")+'</li>':'<li><b>Original source</b> · no safe source URL stored</li>';
    const related=sources.length?sources.map(source=>{
      const url=safeEvidenceUrl(source.url);
      return '<li><b>'+esc(source.source)+'</b> · '+(url?'<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">Open source record</a>':'source URL unavailable')+' · record added '+esc(source.observed_at||"date unavailable")+'</li>';
    }).join(""):'<li>No additional independent source records were stored for this assessment.</li>';
    const duplicateTrail=duplicates.length?'<b>Possible copied or syndicated sources (not counted as independent)</b><ul>'+duplicates.map(source=>{const url=safeEvidenceUrl(source.url);return '<li>'+esc(source.source)+' · '+(url?'<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">Open possible duplicate</a>':'source URL unavailable')+' · text similarity '+Math.round(Number(source.similarity||0)*100)+'%</li>';}).join('')+'</ul>':"";
    const categoryLabels={
      firsthand_problem_report:"Firsthand problem report",
      existing_workaround:"Existing workaround",
      quantified_cost:"Quantified time, money or volume",
      buying_signal:"Commercial / buying signal",
      hypothetical_interest:"Hypothetical interest",
      counter_signal:"Counter-signal"
    };
    const claimSources=Array.isArray(assessment?.source_claims)?assessment.source_claims:[];
    const claimEvidence=claimSources.map(source=>{
      const groups=Object.entries(source.claims||{}).filter(([key,items])=>categoryLabels[key]&&Array.isArray(items)&&items.length);
      if(!groups.length)return "";
      const heading=esc(source.source||"Source");
      const snippets=groups.map(([key,items])=>'<li><b>'+esc(categoryLabels[key])+'</b><ul>'+items.slice(0,2).map(item=>'<li>'+esc(item)+'</li>').join("")+'</ul></li>').join("");
      return '<section class="claim-source"><b>'+heading+'</b>'+ (source.observed_at?' · record added '+esc(source.observed_at):"")+'<ul>'+snippets+'</ul></section>';
    }).filter(Boolean).join("");
    const totals=assessment?.claim_evidence_counts||{};
    const countSummary=Object.entries(categoryLabels).filter(([key])=>Number(totals[key]||0)>0).map(([key,label])=>esc(label)+": "+Number(totals[key])).join(" · ");
    const claims=claimEvidence?'<b>Claim-level evidence (heuristic extraction)</b>'+ (countSummary?'<p class="claim-counts">'+countSummary+'</p>':"")+claimEvidence:'<p>No claim-level evidence phrases were detected in the stored source text.</p>';
    const counterWarning=assessment?.counter_signals_present?'<p class="claim-warning"><b>Contradictory evidence detected.</b> Review the counter-signals alongside positive reports; they are not averaged away.</p>':"";
    const raw=String(opportunity.evidence_summary||"No evidence notes stored.");
    return '<details class="evidence-drilldown"><summary>Inspect source evidence and assessment</summary><div class="evidence-detail"><b>Source trail</b><ul>'+primary+related+'</ul>'+duplicateTrail+claims+counterWarning+'<b>Research notes and original excerpt</b><pre>'+esc(raw)+'</pre><small>Claim labels are conservative pattern-based screening hints, not verified facts or proof that a source supports a claim. Snippets are untrusted source text. Supporting source links are capped at two examples. Record-added dates are not necessarily publication dates. Confidence and payment labels are heuristic screening signals, not statistical proof or verified market demand; open source pages to confirm context and publication dates.</small></div></details>';
  }

  function renderInferenceUsage(){
    const panel=$("#inference-budget-usage");
    if(!panel)return;
    if(!db.inferenceUsageAvailable||!db.inferenceUsage){
      panel.innerHTML='<div class="empty">Daily inference usage could not be loaded. Confirm migration 0042 and refresh the workspace.</div>';
      return;
    }
    const usage=db.inferenceUsage;
    const labels={internal:"Internal builds and research",public_demo:"Public marketplace demos",customer:"Customer agent execution"};
    const buckets=usage.today?.buckets||{};
    panel.innerHTML='<div class="stats">'+["internal","public_demo","customer"].map(name=>{
      const item=buckets[name]||{};
      return '<article class="stat"><span>'+labels[name]+'</span><strong>'+Number(item.calls||0)+' / '+Number(item.limit_calls||0)+' calls</strong><small>'+Number(item.output_tokens||0).toLocaleString("en-IN")+' / '+Number(item.limit_output_tokens||0).toLocaleString("en-IN")+' reserved output tokens</small><small>'+Number(item.remaining_calls||0)+' calls remaining · '+Number(item.remaining_output_tokens||0).toLocaleString("en-IN")+' tokens remaining</small></article>';
    }).join("")+'</div><div class="notice">UTC day: '+esc(usage.current_day||"unknown")+' · Resets at '+esc(usage.reset_at_utc||"next UTC midnight")+'. Last 7 days: '+Number(usage.last_7_days?.total?.calls||0)+' reserved calls and '+Number(usage.last_7_days?.total?.output_tokens||0).toLocaleString("en-IN")+' reserved output tokens. '+esc(usage.note||"")+'</div>';
  }

  function render(){
    const o=db.overview||{};
    $("#stat-opps").textContent=Number(o.opportunities||0);
    $("#stat-agents").textContent=Number(o.agents||0);
    $("#stat-published").textContent=Number(o.published||0);
    $("#stat-promos").textContent=Number(o.promotions||0);
    $("#stat-sales").textContent=Number(o.paid_orders||0);
    $("#stat-revenue").textContent="₹"+(Number(o.revenue_minor||0)/100).toLocaleString("en-IN",{maximumFractionDigits:0});
    $("#research-last-run").textContent=o.last_research_at?"Last automated run: "+new Date(String(o.last_research_at).replace(" ","T")+"Z").toLocaleString():"No scheduled research run recorded yet.";
    $("#recent-agents").innerHTML=db.agents.length?db.agents.slice(0,4).map(a=>row(a.name,a.category+" · "+a.target_customer,a.status,'<button class="small-btn" data-detail="'+a.id+'">Details</button>')).join(""):'<div class="empty">No agent briefs yet. Create the first agent specification.</div>';
    $("#recent-runs").innerHTML=db.runs.length?db.runs.slice(0,6).map(r=>row(r.agent_name,r.stage+" · "+(r.error_text||r.created_at),r.status,r.status==="completed"?'<button class="small-btn" data-export-run="'+esc(r.id)+'">Download deliverable</button>':"")).join(""):'<div class="empty">No runs recorded yet. Scheduled research and build jobs will appear here.</div>';
    $("#factory-list").innerHTML=db.agents.length?db.agents.map(a=>row(a.name,a.description,a.status+" · build "+(a.latest_run_status||"not started")+(a.certification_passed!==null&&a.certification_passed!==undefined?" · certification "+a.certification_passed+"/3":" · not certified"),'<button class="small-btn" data-detail="'+esc(a.id)+'">Details</button> <button class="small-btn" data-preview="'+esc(a.id)+'">Run prototype</button> <button class="small-btn" data-listing="'+esc(a.id)+'">Prepare listing</button> <button class="small-btn" data-rebuild="'+esc(a.id)+'">Rebuild spec</button>'+(a.status==="ready_for_review"?' <button class="small-btn" data-certify="'+esc(a.id)+'">Run 3 tests</button> <button class="small-btn" data-export-package="'+esc(a.id)+'">Download ZIP</button>':''))).join(''):'<div class="empty">No agent specifications yet.</div>';
    $("#catalog-list").innerHTML=db.listings.length?db.listings.map(l=>{const readiness=l.release_readiness||{};const releaseText=l.status==="published"?"Catalogue published":readiness.cataloguePublishable?"Catalogue checks passed; owner approval required":"Release blockers: "+(readiness.blockers||["Release evidence unavailable"]).join("; ");const salesText=readiness.salesReady?"Sales enabled":"Sales disabled: "+(readiness.salesBlockers||[]).join("; ");const action=l.status==="draft"&&readiness.cataloguePublishable?'<button class="small-btn" data-publish-listing="'+esc(l.id)+'">Publish catalogue listing</button>':'<span class="muted">'+(l.status==="published"?"Catalogue only":"Resolve release blockers")+'</span>';return row(l.title,l.summary+" · "+priceText(l)+" · version "+(l.agent_version_id||"not pinned")+" · "+releaseText+" · "+salesText,l.status,action);}).join(""):'<div class="empty">No listings yet. Create an agent and prepare a draft listing.</div>';
    $("#catalog-list").querySelectorAll("[data-publish-listing]").forEach(button=>button.addEventListener("click",()=>publishListing(button.dataset.publishListing,button)));
    const interestFilter=$("#interest-filter")?.value||"";
    const visibleInterests=db.interests.filter(item=>!interestFilter||item.status===interestFilter);
    $("#interest-count").textContent=db.interests.filter(item=>item.status==="pending").length+" pending · "+db.interests.length+" total loaded";
    $("#interest-list").innerHTML=visibleInterests.length?visibleInterests.map(item=>row(item.email,item.listing_title+" · consented "+new Date(String(item.consented_at).replace(" ","T")+"Z").toLocaleString(),item.status,
      '<button class="small-btn" data-copy-interest="'+esc(item.email)+'">Copy email</button>'+
      (item.status==="pending"?'<button class="small-btn" data-draft-interest="'+esc(item.id)+'">Prepare email draft</button><button class="small-btn" data-mark-interest="'+esc(item.id)+'">Mark notified</button>':'')+
      (item.status!=="unsubscribed"?'<button class="small-btn" data-unsubscribe-interest="'+esc(item.id)+'">Unsubscribe</button>':'')
    )).join(""):'<div class="empty">No launch-interest requests match this filter.</div>';
    $("#interest-list").querySelectorAll("[data-copy-interest]").forEach(button=>button.addEventListener("click",async()=>{try{await navigator.clipboard.writeText(button.dataset.copyInterest);toast("Email address copied.");}catch{toast("Clipboard unavailable.");}}));
    $("#interest-list").querySelectorAll("[data-draft-interest]").forEach(button=>button.addEventListener("click",()=>prepareInterestDraft(button.dataset.draftInterest,button)));
    $("#interest-list").querySelectorAll("[data-mark-interest]").forEach(button=>button.addEventListener("click",()=>updateInterest(button.dataset.markInterest,"notified")));
    $("#interest-list").querySelectorAll("[data-unsubscribe-interest]").forEach(button=>button.addEventListener("click",()=>updateInterest(button.dataset.unsubscribeInterest,"unsubscribed")));

    $("#opportunity-list").innerHTML=db.opportunities.length?db.opportunities.map(o=>{const evidence=o.demand_evidence;const evidenceText=evidence?" · "+evidence.independent_source_count+" independent sources · "+evidence.confidence+" heuristic confidence"+(evidence.evidence_balance==="mixed"?" · mixed evidence":"")+(evidence.evidence_balance==="unresolved"?" · evidence unresolved":"")+" · WTP "+evidence.willingness_to_pay_evidence:" · evidence assessment unavailable";return '<div class="record opportunity-record"><div><b>'+esc(o.problem)+'</b><p>'+esc(o.audience||"Audience not specified")+evidenceText+'</p><span class="pill">'+esc(o.status)+" · demand "+esc(o.demand_score)+" · differentiation "+esc(o.competition_score)+" · WTP evidence score "+esc(o.willingness_to_pay_score)+'</span>'+renderOpportunityEvidence(o)+'</div></div>';}).join(""):'<div class="empty">No opportunities saved yet.</div>';
    $("#promo-list").innerHTML=db.promotions.length?db.promotions.map(p=>row(p.channel,p.content,p.approval_status+" · "+p.compliance_status,'<button class="small-btn" data-copy="'+esc(p.id)+'">Copy draft</button>'+(db.promotionQueueAvailable?'<button class="small-btn" data-queue-promotion="'+esc(p.id)+'">Add to review queue</button>':""))).join(""):'<div class="empty">No promotion drafts yet.</div>';
    $("#promotion-queue-list").innerHTML=!db.promotionQueueAvailable?'<div class="empty">Queue activation is pending the database migration. Existing Agent Factory features remain available.</div>':db.promotionQueue.length?db.promotionQueue.map(q=>{
      const trackable=["Quora answer outline","Reddit discussion contribution","LinkedIn post","YouTube demo script"].includes(q.channel);
      const quoraSearch=q.channel==="Quora answer outline"?' <a class="small-btn" href="https://www.quora.com/search?q='+encodeURIComponent(q.listing_title||"")+'" target="_blank" rel="noopener noreferrer">Find a Quora question</a>':"";
      const linkedinConnection=db.connections.find(c=>c.provider==="linkedin");
      const linkedinScopes=linkedinConnection?.granted_scopes||[];
      const linkedinReady=linkedinConnection?.status==="connected"&&["openid","profile","w_member_social"].every(scope=>linkedinScopes.includes(scope));
      const linkedinAction=q.channel==="LinkedIn post"&&q.status==="approved"&&q.publication_status!=="posted"
        ?(q.publication_lock_token?'<input type="url" data-linkedin-reconcile-url-input="'+esc(q.id)+'" maxlength="2048" placeholder="Paste existing LinkedIn post URL" aria-label="Existing LinkedIn post URL"><button class="small-btn" data-reconcile-linkedin="'+esc(q.id)+'">Record existing post</button><button class="small-btn" data-unlock-linkedin="'+esc(q.id)+'">Unlock only if no post exists</button>':linkedinReady?'<button class="small-btn" data-publish-linkedin="'+esc(q.id)+'">Publish on LinkedIn</button>':'<button class="small-btn" data-go="settings">Connect LinkedIn in settings</button>'):"";
      const publication=q.publication_status==="posted"&&q.published_url
        ?'<a class="small-btn" href="'+esc(q.published_url)+'" target="_blank" rel="noopener noreferrer">View published post</a>'
        :q.status==="approved"&&trackable&&!(q.channel==="LinkedIn post"&&q.publication_lock_token)?'<input type="url" data-published-url-input="'+esc(q.id)+'" maxlength="2048" placeholder="Paste published post URL" aria-label="Published post URL"><button class="small-btn" data-mark-published="'+esc(q.id)+'">Record published post</button>':"";
      const trackedLink=q.status==="approved"&&trackable&&q.agent_slug?'<button class="small-btn" data-copy-attribution-link="'+esc(q.id)+'">Copy tracked product link</button>':"";
      const actions=q.status==="pending_review"
        ?'<button class="small-btn" data-queue-decision="approved" data-queue-id="'+esc(q.id)+'">Approve for manual handling</button><button class="small-btn" data-queue-decision="cancelled" data-queue-id="'+esc(q.id)+'">Cancel</button>'
        :q.status==="approved"?quoraSearch+linkedinAction+publication+trackedLink:"";
      const publicationLabel=q.publication_status==="posted"?" · publication recorded":" · not posted";
      return row(q.listing_title||q.channel,q.channel+" · planned "+new Date(q.scheduled_at).toLocaleString()+" · "+q.readiness_status+" · "+q.timing_label+(q.overdue_minutes>0?" ("+q.overdue_minutes+" min elapsed)":"")+publicationLabel,q.status,actions);
    }).join(""):'<div class="empty">No promotion queue entries yet.</div>';
    $("#promotion-channel-summary").innerHTML=!db.promotionAnalyticsAvailable?'<div class="empty">Channel comparison is awaiting migration 0026.</div>':!db.promotionChannelSummaryAvailable?'<div class="empty">Channel comparison is temporarily unavailable.</div>':db.promotionChannelSummary.length?db.promotionChannelSummary.map(m=>row(m.channel,m.campaigns+" campaigns · "+Number(m.campaigns_with_usable_metrics||0)+" with usable snapshots · "+(Number(m.campaigns_with_stale_metrics||0)+Number(m.campaigns_with_future_metrics||0)+Number(m.campaigns_with_unknown_metrics||0))+" stale / invalid snapshots excluded · "+Number(m.impressions||0).toLocaleString()+" eligible impressions · "+Number(m.clicks||0).toLocaleString()+" eligible clicks · "+(Number(m.ctr||0)*100).toFixed(1)+"% CTR · "+Number(m.conversions||0).toLocaleString()+" reported conversions · "+Number(m.product_views||0).toLocaleString()+" product views · "+Number(m.demo_starts||0).toLocaleString()+" demo starts · "+Number(m.demo_completions||0).toLocaleString()+" completed demos · "+Number(m.launch_interests||0).toLocaleString()+" launch interests · "+Number(m.verified_one_time_orders||0).toLocaleString()+" verified one-time purchases"+(Object.entries(m.verified_one_time_value_minor_by_currency||{}).length?" · paid value "+Object.entries(m.verified_one_time_value_minor_by_currency||{}).map(([currency,minor])=>new Intl.NumberFormat("en-IN",{style:"currency",currency,maximumFractionDigits:2}).format(Number(minor)/100)).join(", "):"")+" · "+(m.cost_per_conversion_minor==null?"CPA n/a":m.cost_per_conversion_minor.toLocaleString()+" minor-unit CPA"),"Channel comparison")).join(""):'<div class="empty">No approved campaign channels yet.</div>';
    $("#promotion-strategy-recommendations").innerHTML=!db.promotionRecommendationsAvailable?'<div class="empty">Strategy advice is temporarily unavailable. Existing campaign analytics remain available.</div>':db.promotionRecommendations.length?db.promotionRecommendations.map(m=>row(m.channel,m.recommendation+" · "+m.reason+" Evidence: "+m.campaigns+" published campaign(s), "+m.measured_campaigns+" with platform snapshots"+(m.platform_snapshot_date?"; oldest eligible / observed snapshot "+m.platform_snapshot_date+" ("+(m.platform_snapshot_age_days??"age n/a")+(m.platform_snapshot_freshness==="future_date"?" days in future; ":" days old; ")+String(m.platform_snapshot_freshness||"unknown").replaceAll("_"," ")+")"+(m.platform_latest_eligible_snapshot_date?"; latest eligible snapshot "+m.platform_latest_eligible_snapshot_date:""):"; no platform snapshot yet")+". Platform figures are cumulative; marketplace events cover "+m.first_party_window_days+" days. Next: "+m.next_step+" Cadence: "+m.cadence,m.status.replaceAll("_"," "))).join(""):'<div class="empty">No channel evidence yet. Record approved campaign metrics to unlock evidence-aware recommendations.</div>';
    $("#promotion-analytics-list").innerHTML=!db.promotionAnalyticsAvailable?'<div class="empty">Analytics activation is pending migration 0026. Entered campaign metrics will appear here after activation.</div>':db.promotionAnalytics.length?db.promotionAnalytics.map(m=>row(m.listing_title,m.channel+" · "+(m.snapshot_date||"No snapshot")+" · "+Number(m.impressions||0).toLocaleString()+" impressions · "+Number(m.clicks||0).toLocaleString()+" clicks · "+(Number(m.ctr||0)*100).toFixed(1)+"% CTR · "+(m.cost_per_lead_minor==null?"CPL n/a":"₹"+(m.cost_per_lead_minor/100).toFixed(2)+" CPL"),m.status)).join(""):'<div class="empty">No approved campaigns yet. Approve a queue item for manual handling before recording metrics.</div>';
    $("#promotion-attribution-list").innerHTML=!db.promotionAttributionAvailable?'<div class="empty">Campaign-level attribution is awaiting migration 0034.</div>':db.promotionAttribution.length?db.promotionAttribution.map(m=>row(m.listing_title,m.channel+" · campaign "+String(m.campaign_status||"unknown").replaceAll("_"," ")+" · listing "+String(m.listing_status||"unknown").replaceAll("_"," ")+" · "+Number(m.page_views||0)+" product views · "+Number(m.demo_starts||0)+" demos started · "+Number(m.demo_completions||0)+" completed · "+Number(m.launch_interests||0)+" launch requests · demo starts / view "+(m.demo_start_rate==null?"n/a":(m.demo_start_rate*100).toFixed(1)+"%")+" · demo completions / start "+(m.demo_completion_rate==null?"n/a":(m.demo_completion_rate*100).toFixed(1)+"%")+" · launch requests / view "+(m.launch_interest_rate==null?"n/a":(m.launch_interest_rate*100).toFixed(1)+"%")+" · "+Number(m.verified_one_time_orders||0)+" verified one-time purchases · verified order value "+new Intl.NumberFormat("en-IN",{style:"currency",currency:m.listing_currency||"INR",maximumFractionDigits:2}).format(Number(m.verified_one_time_value_minor||0)/100)+" · "+Number(m.clicks||0)+" reported platform clicks · "+Number(m.leads||0)+" reported platform leads · "+Number(m.conversions||0)+" reported platform conversions · platform snapshot "+String(m.snapshot_freshness||"missing").replaceAll("_"," ")+(m.snapshot_date?" ("+m.snapshot_date+"; "+(m.snapshot_age_days??"age n/a")+(m.snapshot_freshness==="future_date"?" days in future)": " days old)"):"") ,m.last_activity?"Last marketplace activity "+m.last_activity:"No tracked product visits yet")).join(""):'<div class="empty">No published campaign links have generated tracked product activity yet. Copy a tracked product link from a published campaign and use it in the approved promotion.</div>';
    $("#marketplace-attribution-list").innerHTML=!db.marketplaceAttributionAvailable?'<div class="empty">Attribution activation is pending migration 0029.</div>':db.marketplaceAttribution.length?db.marketplaceAttribution.map(m=>row(m.listing_title,(m.source||"direct")+" / "+(m.medium||"none")+" · "+(m.campaign||"no campaign")+" · "+(m.event_date||"")+" · "+Number(m.page_views||0)+" views · "+Number(m.demo_starts||0)+" demos started · "+Number(m.demo_completions||0)+" completed · "+Number(m.launch_interests||0)+" launch requests",m.content||"campaign")).join(""):'<div class="empty">No tracked marketplace visits yet. Tracked campaign links and product interactions will appear here.</div>';
    $("#promotion-metrics-forms").innerHTML=!db.promotionQueueAvailable?'<div class="empty">Queue migration is pending.</div>':db.promotionQueue.filter(q=>q.status==="approved").map(q=>'<form class="metrics-form" data-metrics-form="'+esc(q.id)+'"><b>'+esc(q.listing_title||q.channel)+' · '+esc(q.channel)+'</b><div class="form-grid"><label>Snapshot date<input name="snapshotDate" type="date" max="'+new Date().toISOString().slice(0,10)+'" required></label><label>Impressions<input name="impressions" type="number" min="0" step="1" value="0" required></label><label>Clicks<input name="clicks" type="number" min="0" step="1" value="0" required></label><label>Leads<input name="leads" type="number" min="0" step="1" value="0" required></label><label>Conversions<input name="conversions" type="number" min="0" step="1" value="0" required></label><label>Spend (INR)<input name="spendRupees" type="number" min="0" step="0.01" value="0" required></label><label class="full">Source note<input name="note" maxlength="500" placeholder="e.g. copied from platform analytics export"></label></div><button class="small-btn" type="submit">Save cumulative snapshot</button></form>').join("")||'<div class="empty">Approve a queue item to enter its performance metrics.</div>';
    const readiness=db.readiness;
    $("#release-readiness-list").innerHTML=!readiness?'<div class="empty">Readiness preflight is temporarily unavailable.</div>':(!readiness.migrationTrackingAvailable?'<div class="empty">D1 migration tracking is not available. No migration status is assumed.</div>':'<div class="setting"><div><b>Database migrations</b><small>'+readiness.migrations.filter(m=>m.applied).length+' of '+readiness.migrations.length+' tracked migrations applied. Pending: '+(readiness.pendingMigrations.length?readiness.pendingMigrations.join(", "):"none")+'</small></div><span class="status '+(readiness.pendingMigrations.length?"pending":"approval")+'">'+(readiness.pendingMigrations.length?"Action required":"Up to date")+'</span></div>')+readiness.capabilities.map(c=>'<div class="setting"><div><b>'+esc(c.label)+'</b><small>'+esc(c.requires.join(" · "))+'</small></div><span class="status '+(c.ready?"approval":"pending")+'">'+esc(c.status.replaceAll("_"," "))+'</span></div>').join("");
    $("#connection-provider-list").innerHTML=!db.connectionsAvailable?'<div class="empty">Connection registry activation is pending migration 0027.</div>':db.connections.map(c=>'<div class="setting"><div><b>'+esc(c.label)+'</b><small>'+esc(c.auth_mode)+' · '+esc(c.note)+(c.missing_configuration.length?' Missing Worker secrets: '+esc(c.missing_configuration.join(", ")):"")+(c.requirements.length?' Requirements: '+esc(c.requirements.join("; ")):"")+(c.granted_scopes.length?' Granted scopes: '+esc(c.granted_scopes.join(", ")):"")+(c.documentation_url?' · <a href="'+esc(c.documentation_url)+'" target="_blank" rel="noopener noreferrer">Official setup guide</a>':"")+'</small>'+(c.account_label?'<small>Account: '+esc(c.account_label)+'</small>':"")+(c.provider==="youtube"?'<small>Automatic token refresh checks every 15 minutes when OAuth credentials and migration 0030 are active.</small>':"")+'</div><div><span class="status '+(c.status==="connected"?"approval":"pending")+'">'+esc(c.status.replaceAll("_"," "))+'</span>'+(c.oauth_flow_enabled?'<button class="small-btn" data-connect-provider="'+esc(c.provider)+'">Connect account</button>':"")+(c.provider==="youtube"&&(c.status==="connected"||c.status==="expired")?'<button class="small-btn" data-refresh-provider="youtube">Refresh token</button>':"")+(c.status==="connected"||c.status==="expired"||c.status==="action_required"?'<button class="small-btn" data-disconnect-provider="'+esc(c.provider)+'">Disconnect locally</button>':"")+'</div></div>').join("");
    const customerCurrent=customerAgentSelect.value;
    customerAgentSelect.innerHTML='<option value="">Select an agent</option>'+db.agents.map(a=>'<option value="'+esc(a.id)+'">'+esc(a.name)+'</option>').join("");
    if(db.agents.some(a=>a.id===customerCurrent))customerAgentSelect.value=customerCurrent;
    if(customerAgentSelect.value!==customerCurrent)loadCustomerAccess(customerAgentSelect.value);
    const select=$("#promo-agent"), current=select.value;
    select.innerHTML='<option value="">Select an agent</option>'+db.agents.map(a=>'<option value="'+a.id+'">'+esc(a.name)+'</option>').join("");
    if(db.agents.some(a=>a.id===current))select.value=current;
    $("#recent-agents").querySelectorAll("[data-detail]").forEach(b=>b.addEventListener("click",()=>showAgent(b.dataset.detail)));
    $("#factory-list").querySelectorAll("[data-detail]").forEach(b=>b.addEventListener("click",()=>showAgent(b.dataset.detail)));
    document.querySelectorAll("[data-rebuild]").forEach(b=>b.addEventListener("click",()=>rebuild(b.dataset.rebuild)));
    document.querySelectorAll("[data-export-package]").forEach(b=>b.addEventListener("click",()=>downloadAgentPackage(b.dataset.exportPackage)));
    document.querySelectorAll("[data-certify]").forEach(b=>b.addEventListener("click",()=>certifyAgent(b.dataset.certify,b)));
    document.querySelectorAll("[data-preview]").forEach(b=>b.addEventListener("click",()=>previewAgent(b.dataset.preview)));
    document.querySelectorAll("[data-listing]").forEach(b=>b.addEventListener("click",()=>prepareListing(b.dataset.listing)));
    document.querySelectorAll("[data-copy]").forEach(b=>b.addEventListener("click",()=>copyPromotion(b.dataset.copy)));
    document.querySelectorAll("[data-queue-promotion]").forEach(b=>b.addEventListener("click",()=>queuePromotion(b.dataset.queuePromotion,b)));
    document.querySelectorAll("[data-queue-decision]").forEach(b=>b.addEventListener("click",()=>decidePromotionQueue(b.dataset.queueId,b.dataset.queueDecision,b)));
    document.querySelectorAll("[data-mark-published]").forEach(b=>b.addEventListener("click",()=>markPromotionPublished(b.dataset.markPublished,b)));
    document.querySelectorAll("[data-copy-attribution-link]").forEach(b=>b.addEventListener("click",()=>copyPromotionAttributionLink(b.dataset.copyAttributionLink)));
    document.querySelectorAll("[data-publish-linkedin]").forEach(b=>b.addEventListener("click",()=>publishLinkedInPromotion(b.dataset.publishLinkedin,b)));
    document.querySelectorAll("[data-unlock-linkedin]").forEach(b=>b.addEventListener("click",()=>unlockLinkedInPromotion(b.dataset.unlockLinkedin,b)));
    document.querySelectorAll("[data-reconcile-linkedin]").forEach(b=>b.addEventListener("click",()=>reconcileLinkedInPromotion(b.dataset.reconcileLinkedin,b)));
    document.querySelectorAll("[data-disconnect-provider]").forEach(b=>b.addEventListener("click",()=>disconnectProvider(b.dataset.disconnectProvider,b)));
    document.querySelectorAll("[data-connect-provider]").forEach(b=>b.addEventListener("click",()=>connectProvider(b.dataset.connectProvider,b)));
    document.querySelectorAll("[data-refresh-provider]").forEach(b=>b.addEventListener("click",()=>refreshProvider(b.dataset.refreshProvider,b)));
    document.querySelectorAll("[data-metrics-form]").forEach(form=>form.addEventListener("submit",savePromotionMetrics));
    document.querySelectorAll("[data-export-run]").forEach(b=>b.addEventListener("click",()=>downloadRun(b.dataset.exportRun)));
  }

  const customerAgentSelect=$("#customer-agent");
  const customerVersionSelect=$("#customer-version");
  let issuedCustomerToken="";
  let customerVersions=[];
  let customerExecutionCursor=null, customerExecutionItems=[], customerExecutionLoading=false, customerExecutionSummary=null;
  function renderCustomerExecutions(container,hasMore=false){
    container.innerHTML=customerExecutionItems.length?customerExecutionItems.map(r=>row("Run "+String(r.id).slice(0,8),"Version "+String(r.agent_version_id).slice(0,8)+" · "+(r.execution_mode||"mode unavailable")+" · "+Number(r.input_chars||0)+" input characters · "+(r.created_at||"")+(r.artifact_sha256?" · SHA-256 "+r.artifact_sha256.slice(0,16)+"...":""),r.status+(r.error_text?" · "+(customerDiagnosticLabels[r.error_text]||"Execution failed"):""))).join(""):'<div class="empty">No customer executions recorded yet.</div>';
    const s=customerExecutionSummary||{total:0,completed:0,failed:0,running:0,stale_running:0,latest_at:null,oldest_stale_at:null};
    const health=document.createElement("div");health.className="notice";
    health.textContent="Execution health · "+Number(s.total||0)+" total · "+Number(s.completed||0)+" completed · "+Number(s.failed||0)+" failed · "+Number(s.running||0)+" running · latest activity "+(s.latest_at||"none")+". Counts include all statuses for this agent.";
    container.prepend(health);
    if(Number(s.stale_running||0)>0){
      const warning=document.createElement("div");warning.className="notice warning";
      warning.textContent=Number(s.stale_running)+" execution(s) have remained running for at least 15 minutes. Oldest detected: "+(s.oldest_stale_at||"timestamp unavailable")+". These are read-only alerts; no execution was retried or modified.";
      container.insertBefore(warning,health);
    }
    if(hasMore)container.insertAdjacentHTML("beforeend",'<button class="small-btn" id="load-customer-executions" '+(customerExecutionLoading?'disabled':'')+'>'+(customerExecutionLoading?'Loading…':'Load older executions')+'</button>');
    const more=$("#load-customer-executions");if(more)more.addEventListener("click",()=>loadMoreCustomerExecutions(more));
  }
  async function loadMoreCustomerExecutions(button){
    if(!customerExecutionCursor||customerExecutionLoading)return;
    customerExecutionLoading=true;button.disabled=true;button.textContent="Loading…";
    try{
      const query=new URLSearchParams({agent_id:customerAgentSelect.value,limit:"30",cursor:customerExecutionCursor});
      const status=$("#customer-execution-status")?.value||"";if(status)query.set("status",status);
      const page=await api("/api/agent-factory/customer-executions?"+query.toString());
      customerExecutionItems.push(...(page.items||[]));customerExecutionCursor=page.next_cursor||null;
      customerExecutionLoading=false;renderCustomerExecutions($("#customer-executions"),Boolean(customerExecutionCursor));
    }catch(error){toast(error.message||"Older execution history could not be loaded.");button.disabled=false;button.textContent="Retry loading older executions";}
    finally{customerExecutionLoading=false;}
  }
  function publishedVersionIds(agentId){
    return new Set(db.listings.filter(l=>l.agent_id===agentId&&l.status==="published"&&l.agent_version_id).map(l=>l.agent_version_id));
  }
  async function loadCustomerAccess(agentId){
    const credentials=$("#customer-credentials"), executions=$("#customer-executions");
    if(!agentId){const usagePanel=$("#customer-credential-usage");if(usagePanel){usagePanel.hidden=true;usagePanel.textContent="";}customerExecutionCursor=null;customerExecutionItems=[];const runnerLink=$("#customer-runner-link");if(runnerLink)runnerLink.hidden=true;credentials.textContent="Select an agent to load its credentials.";executions.textContent="Select an agent to load execution history.";customerVersionSelect.innerHTML='<option value="">Select a published version</option>';return;}
    const runnerLink=$("#customer-runner-link");
    if(runnerLink){const target=new URL("/agent-factory/customer.html",window.location.origin);target.searchParams.set("agentId",agentId);runnerLink.href=target.toString();runnerLink.hidden=false;}
    customerExecutionCursor=null;customerExecutionItems=[];customerExecutionSummary=null;const usagePanel=$("#customer-credential-usage");if(usagePanel){usagePanel.hidden=true;usagePanel.textContent="";}credentials.textContent="Loading credentials…";executions.textContent="Loading execution history…";customerVersionSelect.innerHTML='<option value="">Loading versions…</option>';
    try{
      const [versions,keys,runs]=await Promise.all([
        api("/api/agent-factory/agents/"+encodeURIComponent(agentId)+"/versions"),
        api("/api/agent-factory/agents/"+encodeURIComponent(agentId)+"/customer-credentials"),
        api("/api/agent-factory/customer-executions?agent_id="+encodeURIComponent(agentId)+"&limit=30"+($("#customer-execution-status")?.value?"&status="+encodeURIComponent($("#customer-execution-status").value):""))
      ]);
      customerExecutionItems=runs.items||[];customerExecutionCursor=runs.next_cursor||null;customerExecutionSummary=runs.summary||null;
      const allowed=publishedVersionIds(agentId);
      customerVersions=versions.filter(v=>allowed.has(v.id));
      customerVersionSelect.innerHTML='<option value="">Select a published version</option>'+customerVersions.map(v=>{const status=v.provenance_verification?.status;const evidence=status==="manifest_and_artifact_bytes_verified"?" · package integrity verified":status==="manifest_verified_fallback_storage"?" · manifest verified; package not in R2":status==="manifest_verified_storage_unavailable"?" · manifest verified; storage check unavailable":status==="not_available"?" · legacy release; no provenance":status?" · provenance check failed":"";return '<option value="'+esc(v.id)+'">'+esc(v.version)+' · '+esc(v.created_at||"")+evidence+'</option>';}).join("");
      if(!customerVersions.length)customerVersionSelect.innerHTML='<option value="">No published version available</option>';
      credentials.innerHTML=keys.length?keys.map(k=>row(k.label||"Customer credential","Version "+(customerVersions.find(v=>v.id===k.agent_version_id)?.version||k.agent_version_id)+" · "+Number(k.runs_used||0)+"/"+Number(k.max_runs||0)+" runs · "+(k.expires_at?"Expires "+k.expires_at:"No expiry"),k.status+(k.revoked_at?" · revoked":"")+(k.last_used_at?" · last used "+k.last_used_at:""),'<button class="small-btn" data-usage-key="'+esc(k.id)+'">Usage</button> '+(k.status==="active"?'<button class="small-btn" data-revoke-key="'+esc(k.id)+'">Revoke</button>':""))).join(""):'<div class="empty">No customer credentials issued for this agent.</div>';
      credentials.querySelectorAll("[data-revoke-key]").forEach(b=>b.addEventListener("click",()=>revokeCustomerCredential(b.dataset.revokeKey,b)));
      credentials.querySelectorAll("[data-usage-key]").forEach(b=>b.addEventListener("click",()=>loadCustomerCredentialUsage(b.dataset.usageKey,b)));
      renderCustomerExecutions(executions,Boolean(customerExecutionCursor));
    }catch(error){credentials.textContent="Could not load customer access: "+error.message;executions.textContent="Execution history unavailable.";customerVersionSelect.innerHTML='<option value="">Versions unavailable</option>';}
  }
  async function loadCustomerCredentialUsage(id,button){
    const panel=$("#customer-credential-usage");
    if(!panel)return;
    button.disabled=true;panel.hidden=false;panel.textContent="Loading credential usage…";
    try{
      const result=await api("/api/agent-factory/customer-credentials/"+encodeURIComponent(id)+"/usage");
      const c=result.credential||{},u=result.usage||{},runs=Array.isArray(result.recent_runs)?result.recent_runs:[];
      panel.innerHTML='<div class="panel-head"><div><h3>'+esc(c.label||"Customer credential usage")+'</h3><p>'+esc(c.status||"unknown")+' · '+esc(c.id||"")+'</p></div><button class="small-btn" type="button" id="close-customer-usage">Close</button></div>'+
        '<div class="stats"><article class="stat"><span>Runs used</span><strong>'+Number(c.runs_used||0)+' / '+Number(c.max_runs||0)+'</strong><small>'+Number(c.remaining_runs||0)+' remaining</small></article><article class="stat"><span>Completed</span><strong>'+Number(u.completed||0)+'</strong><small>Successful runs</small></article><article class="stat"><span>Failed</span><strong>'+Number(u.failed||0)+'</strong><small>Failed runs</small></article><article class="stat"><span>Total executions</span><strong>'+Number(u.total||0)+'</strong><small>Recorded runs</small></article></div>'+
        '<p class="muted">Last execution: '+esc(u.latest_at||"No runs recorded")+' · Expires: '+esc(c.expires_at||"Never")+'</p>'+
        '<h3>Recent runs</h3>'+(runs.length?runs.map(run=>row("Run "+(run.id||""),"Input length "+Number(run.input_chars||0)+" characters · "+(run.error_code||"No error"),run.status+" · "+(run.created_at||""))).join(""):'<div class="empty">No executions recorded for this credential.</div>');
      $("#close-customer-usage").addEventListener("click",()=>{panel.hidden=true;panel.textContent="";});
    }catch(error){panel.textContent="Could not load credential usage: "+(error.message||"Unknown error.");}
    finally{button.disabled=false;}
  }
  customerAgentSelect.addEventListener("change",()=>{issuedCustomerToken="";$("#customer-token-panel").hidden=true;loadCustomerAccess(customerAgentSelect.value);});
  $("#customer-execution-status")?.addEventListener("change",()=>{if(customerAgentSelect.value)loadCustomerAccess(customerAgentSelect.value);});
  $("#customer-credential-form").addEventListener("submit",async e=>{
    e.preventDefault();const agentId=customerAgentSelect.value;if(!agentId){toast("Select an agent first.");return;}
    const f=new FormData(e.currentTarget),expires=String(f.get("expiresAt")||"");
    const button=$("#issue-customer-credential");button.disabled=true;button.textContent="Issuing…";
    try{
      const result=await api("/api/agent-factory/agents/"+encodeURIComponent(agentId)+"/customer-credentials",{method:"POST",body:JSON.stringify({versionId:f.get("versionId"),label:f.get("label"),maxRuns:Number(f.get("maxRuns")),expiresAt:expires?new Date(expires+"T23:59:59.000Z").toISOString():null})});
      issuedCustomerToken=String(result.credential?.token||"");
      if(!issuedCustomerToken)throw new Error("The server did not return a credential token.");
      $("#customer-token").textContent=issuedCustomerToken;$("#customer-token-note").textContent=result.note||"Copy this token now. It will not be shown again.";$("#customer-token-panel").hidden=false;
      await loadCustomerAccess(agentId);toast("Customer credential issued. Copy it before leaving this page.");
    }catch(error){toast(error.message||"Credential could not be issued.");}
    finally{button.disabled=false;button.textContent="Issue customer credential";}
  });
  $("#copy-customer-setup").addEventListener("click",async()=>{
    const agentId=customerAgentSelect.value;
    if(!agentId){toast("Select an agent first.");return;}
    const target=new URL("/agent-factory/customer.html",window.location.origin);
    target.searchParams.set("agentId",agentId);
    const message=[
      "Your AI agent workspace is ready.",
      "",
      "1. Open this secure workspace link: "+target.toString(),
      "2. Enter the customer access credential I send you separately.",
      "3. Describe your task and select Run agent.",
      "4. Use Check usage to review your remaining execution allowance.",
      "",
      "This access is limited to the published agent version and run allowance assigned to your credential. Do not share your credential."
    ].join("\n");
    try{await navigator.clipboard.writeText(message);toast("Customer setup instructions copied. Send the credential separately.");}
    catch{toast("Clipboard unavailable. Open the customer runner link and share it manually.");}
  });
  $("#copy-customer-token").addEventListener("click",async()=>{
    if(!issuedCustomerToken)return;
    try{await navigator.clipboard.writeText(issuedCustomerToken);toast("Credential copied.");}
    catch{toast("Clipboard unavailable. Select and copy the credential shown above.");}
  });
  async function revokeCustomerCredential(id,button){
    if(!window.confirm("Revoke this customer credential? Existing access will stop immediately."))return;
    button.disabled=true;
    try{const result=await api("/api/agent-factory/customer-credentials/"+encodeURIComponent(id),{method:"DELETE"});if(!result.revoked)throw new Error("Credential was not revoked.");await loadCustomerAccess(customerAgentSelect.value);toast("Customer credential revoked.");}
    catch(error){toast(error.message||"Could not revoke credential.");button.disabled=false;}
  }
  function priceText(l){const values=[];if(l.one_time_price_minor)values.push("₹"+(l.one_time_price_minor/100).toFixed(0)+" one-time");if(l.monthly_price_minor)values.push("₹"+(l.monthly_price_minor/100).toFixed(0)+"/month");return values.join(" · ")||"Pricing to be set";}
  $("#research-search-form").addEventListener("submit",async e=>{
    e.preventDefault();const query=new FormData(e.currentTarget).get("query");const target=$("#search-results");target.textContent="Searching public web sources…";
    try{
      const result=await api("/api/agent-factory/research/search",{method:"POST",body:JSON.stringify({query})});
      target.innerHTML=result.results.length?result.results.map((item,i)=>'<div class="record"><div><b>'+esc(item.title)+'</b><p>'+esc(item.snippet)+'</p><a href="'+esc(item.url)+'" target="_blank" rel="noopener noreferrer">Open source ↗</a></div><button class="small-btn" data-save-search="'+i+'">Save lead</button></div>').join(""):'<div class="empty">No results returned. Try a more specific query.</div>';
      target.querySelectorAll("[data-save-search]").forEach(b=>b.addEventListener("click",async()=>{const item=result.results[Number(b.dataset.saveSearch)];try{await api("/api/agent-factory/opportunities",{method:"POST",body:JSON.stringify({problem:item.title,audience:"To validate",source:item.url,evidenceSummary:item.snippet})});await refresh();toast("Research lead saved.");}catch(error){toast(error.message);}}));
      const note=document.createElement("p");note.className="muted";note.textContent=result.evidenceNote;target.appendChild(note);
    }catch(error){target.textContent=error.message;toast("Research search failed.");}
  });
  $("#process-build-queue").addEventListener("click",async()=>{
    const button=$("#process-build-queue");button.disabled=true;button.textContent="Processing one build…";
    try{const result=await api("/api/agent-factory/queue/process",{method:"POST",body:"{}"});await refresh();toast(result.message||"Build queue checked.");}
    catch(error){toast(error.message);}
    finally{button.disabled=false;button.textContent="Process next build now ↻";}
  });
  $("#run-auto-research").addEventListener("click",async()=>{
    const button=$("#run-auto-research");button.disabled=true;button.textContent="Researching public sources…";
    try{
      const result=await api("/api/agent-factory/research/run",{method:"POST",body:"{}"});
      await refresh();
      const r=result.research||{},q=result.queue||{};
      toast("Research saved "+(r.saved||0)+" leads; queued "+(r.autoCreated||0)+" agent drafts; processed "+(q.processed||0)+" build jobs.");
    }catch(error){toast(error.message);}
    finally{button.disabled=false;button.textContent="Run automated discovery now ↻";}
  });
  $("#opp-form").addEventListener("submit",async e=>{
    e.preventDefault();const f=new FormData(e.currentTarget);
    try{await api("/api/agent-factory/opportunities",{method:"POST",body:JSON.stringify({problem:f.get("problem"),audience:f.get("audience"),source:f.get("source"),evidenceSummary:f.get("value")})});e.currentTarget.reset();await refresh();toast("Opportunity saved to cloud database.");}
    catch(error){toast(error.message);}
  });
  $("#agent-form").addEventListener("submit",async e=>{
    e.preventDefault();const f=new FormData(e.currentTarget);const oneTimePriceMinor=Math.max(0,Number(f.get("oneTimePrice")||0))*100;const monthlyPriceMinor=Math.max(0,Number(f.get("monthlyPrice")||0))*100;const billing=oneTimePriceMinor>0&&monthlyPriceMinor>0?"both":oneTimePriceMinor>0?"one-time":monthlyPriceMinor>0?"monthly":"unpriced";
    const payload={name:f.get("name"),category:f.get("category"),problem:f.get("problem"),audience:f.get("audience"),workflow:f.get("workflow"),safety:f.get("safety"),billing,oneTimePriceMinor,monthlyPriceMinor,commercialTerms:{license:f.get("termLicense"),support:f.get("termSupport"),updates:f.get("termUpdates"),cancellation:f.get("termCancellation"),data:f.get("termData")}};
    const button=e.currentTarget.querySelector("button[type=submit]");button.disabled=true;button.textContent="Queueing specification…";
    try{const result=await api("/api/agent-factory/agents",{method:"POST",body:JSON.stringify(payload)});e.currentTarget.reset();await refresh();toast(result.message||"Agent specification queued.");navigate("factory");}
    catch(error){toast(error.message);}
    finally{button.disabled=false;button.textContent="Create agent specification ↗";}
  });
  $("#promo-form").addEventListener("submit",async e=>{
    e.preventDefault();const f=new FormData(e.currentTarget);
    try{await api("/api/agent-factory/promotions",{method:"POST",body:JSON.stringify({agentId:f.get("agent"),channel:f.get("channel"),angle:f.get("angle")})});e.currentTarget.reset();await refresh();toast("Promotion draft saved. Review before sharing.");}
    catch(error){toast(error.message);}
  });
  async function queuePromotion(id,button){
    const input=$("#promotion-schedule");
    if(!input?.value){toast("Choose a planned date and time first.");return;}
    const scheduledAt=new Date(input.value);
    if(!Number.isFinite(scheduledAt.getTime())){toast("Choose a valid planned date and time.");return;}
    if(button)button.disabled=true;
    try{const result=await api("/api/agent-factory/promotions/"+encodeURIComponent(id)+"/queue",{method:"POST",body:JSON.stringify({scheduledAt:scheduledAt.toISOString()})});await refresh();toast(result.duplicate?"This draft is already queued.":"Added to operator review queue.");}
    catch(error){toast(error.message);}
    finally{if(button)button.disabled=false;}
  }
  async function decidePromotionQueue(id,status,button){
    if(button)button.disabled=true;
    try{const result=await api("/api/agent-factory/promotion-queue/"+encodeURIComponent(id),{method:"PATCH",body:JSON.stringify({status})});await refresh();toast(result.note||"Queue decision saved.");}
    catch(error){toast(error.message);}
    finally{if(button)button.disabled=false;}
  }
  async function reconcileLinkedInPromotion(id,button){
    const input=button?.parentElement?.querySelector("[data-linkedin-reconcile-url-input]");
    const url=String(input?.value||"").trim();
    if(!url){toast("Paste the public URL of the existing LinkedIn post first.");return;}
    if(!window.confirm("Have you checked LinkedIn and confirmed that this exact post was already published? This records the existing post and does not publish anything new."))return;
    if(button)button.disabled=true;
    try{
      const result=await api("/api/agent-factory/promotion-queue/"+encodeURIComponent(id)+"/linkedin-reconcile",{method:"POST",body:JSON.stringify({confirm:"POST_FOUND",url})});
      await refresh();
      toast(result.note||"Existing LinkedIn post recorded.");
    }catch(error){toast(error.message||"Could not reconcile the existing LinkedIn post.");}
    finally{if(button)button.disabled=false;}
  }
  async function unlockLinkedInPromotion(id,button){
    if(!window.confirm("Have you checked your LinkedIn profile and confirmed that this draft was NOT published? Only confirm if no matching post exists. This releases the duplicate-post safety lock."))return;
    if(button)button.disabled=true;
    try{
      const result=await api("/api/agent-factory/promotion-queue/"+encodeURIComponent(id)+"/linkedin-unlock",{method:"POST",body:JSON.stringify({confirm:"NO_POST_FOUND"})});
      await refresh();
      toast(result.note||"LinkedIn publication lock released.");
    }catch(error){toast(error.message||"Could not reconcile LinkedIn publication.");}
    finally{if(button)button.disabled=false;}
  }
  async function publishLinkedInPromotion(id,button){
    if(!window.confirm("Publish this approved draft to your public LinkedIn member profile now? A campaign-tracked product link will be appended. This is a live post and cannot be automatically undone."))return;
    if(button)button.disabled=true;
    try{
      const result=await api("/api/agent-factory/promotion-queue/"+encodeURIComponent(id)+"/linkedin-publish",{method:"POST",body:JSON.stringify({confirm:true})});
      await refresh();
      toast(result.note||"LinkedIn post published.");
    }catch(error){toast(error.message||"LinkedIn publication failed. Check your profile before retrying if the result was uncertain.");}
    finally{if(button)button.disabled=false;}
  }
  async function markPromotionPublished(id,button){
    const input=button?.parentElement?.querySelector("[data-published-url-input]");
    const url=String(input?.value||"").trim();
    if(!url){toast("Paste the public URL of the post first.");return;}
    if(button)button.disabled=true;
    try{
      const result=await api("/api/agent-factory/promotion-queue/"+encodeURIComponent(id)+"/published",{method:"POST",body:JSON.stringify({url})});
      await refresh();
      toast(result.note||"Publication URL recorded.");
    }catch(error){toast(error.message||"Could not record publication.");}
    finally{if(button)button.disabled=false;}
  }
  async function refreshProvider(provider,button){
    if(button)button.disabled=true;
    try{const result=await api("/api/agent-factory/connections/"+encodeURIComponent(provider)+"/refresh",{method:"POST",body:"{}"});await refresh();toast(result.note||"Provider token refreshed.");}
    catch(error){toast(error.message);}
    finally{if(button)button.disabled=false;}
  }
  async function connectProvider(provider,button){
    if(button)button.disabled=true;
    try{
      const result=await api("/api/agent-factory/oauth/"+encodeURIComponent(provider)+"/start",{method:"POST",body:"{}"});
      if(!result.authorizationUrl)throw new Error("The provider did not return an authorization URL.");
      window.location.assign(result.authorizationUrl);
    }catch(error){toast(error.message);if(button)button.disabled=false;}
  }
  async function disconnectProvider(provider,button){
    if(!confirm("Delete the locally stored encrypted "+provider+" tokens and mark the connection revoked? You must also revoke the app in the provider account to invalidate provider-side access."))return;
    if(button)button.disabled=true;
    try{await api("/api/agent-factory/connections/"+encodeURIComponent(provider),{method:"DELETE"});await refresh();toast("Local tokens cleared. Revoke the app in the provider account too.");}
    catch(error){toast(error.message);}
    finally{if(button)button.disabled=false;}
  }
  async function savePromotionMetrics(event){
    event.preventDefault();
    const form=event.currentTarget, data=new FormData(form), button=form.querySelector("button[type=submit]");
    const spend=Number(data.get("spendRupees"));
    if(!Number.isFinite(spend)||spend<0||spend>10000000000){toast("Enter a valid campaign spend amount.");return;}
    const payload={snapshotDate:data.get("snapshotDate"),impressions:Number(data.get("impressions")),clicks:Number(data.get("clicks")),leads:Number(data.get("leads")),conversions:Number(data.get("conversions")),spendMinor:Math.round(spend*100),source:"manual",note:data.get("note")};
    if(button)button.disabled=true;
    try{await api("/api/agent-factory/promotion-queue/"+encodeURIComponent(form.dataset.metricsForm)+"/metrics",{method:"POST",body:JSON.stringify(payload)});await refresh();toast("Campaign metrics snapshot saved.");}
    catch(error){toast(error.message);}
    finally{if(button)button.disabled=false;}
  }
  async function prepareListing(id){try{const result=await api("/api/agent-factory/listings",{method:"POST",body:JSON.stringify({agentId:id})});await refresh();toast(result.note||"Draft listing prepared. It is not publicly available yet.");navigate("catalog");}catch(error){toast(error.message);}}
  async function prepareInterestDraft(id,button){
    button.disabled=true;button.textContent="Preparing…";
    try{
      const result=await api("/api/agent-factory/marketplace-interest/"+encodeURIComponent(id)+"/draft",{method:"POST",body:"{}"});
      const preview=$("#interest-draft-preview");preview.hidden=false;
      preview.innerHTML='<h3>Unsent launch email draft</h3><p class="muted">Recipient: '+esc(result.recipient)+' · '+esc(result.note)+'</p><label>Subject<input readonly value="'+esc(result.draft.subject)+'"></label><label>Message<textarea readonly rows="10">'+esc(result.draft.text)+'</textarea></label><button class="small-btn" id="copy-interest-draft">Copy complete email</button>';
      $("#copy-interest-draft").addEventListener("click",async()=>{try{await navigator.clipboard.writeText("To: "+result.recipient+"\\nSubject: "+result.draft.subject+"\\n\\n"+result.draft.text);toast("Email draft copied. It has not been sent.");}catch{toast("Clipboard unavailable.");}});
      toast("Unsent draft prepared and audit-logged.");
    }catch(error){toast(error.message||"Could not prepare draft.");}
    finally{button.disabled=false;button.textContent="Prepare email draft";}
  }
  async function updateInterest(id,status){
    const prompt=status==="notified"?"Confirm that you already sent this one-time launch email outside this dashboard. This only records the action; it will not send an email.":"Unsubscribe this address so it is excluded from future launch notices?";
    if(!window.confirm(prompt))return;
    try{await api("/api/agent-factory/marketplace-interest",{method:"PATCH",body:JSON.stringify({id,status})});db.interests=await api("/api/agent-factory/marketplace-interest");render();toast(status==="notified"?"Manual notification recorded.":"Address unsubscribed.");}
    catch(error){toast(error.message||"Could not update launch interest.");}
  }

  async function publishListing(id,button){
    if(!window.confirm("Publish this reviewed version in the public catalogue? This does not enable checkout, payments, or customer delivery."))return;
    button.disabled=true;button.textContent="Checking release…";
    try{
      const result=await api("/api/agent-factory/listings/"+encodeURIComponent(id)+"/publish",{method:"POST",body:"{}"});
      await refresh();
      toast(result.note||"Listing published in the public catalogue.");
    }catch(error){toast(error.message||"Listing could not be published.");}
    finally{button.disabled=false;button.textContent="Publish catalogue listing";}
  }
  async function rebuild(id){try{await api("/api/agent-factory/agents/"+encodeURIComponent(id)+"/build",{method:"POST",body:"{}"});await refresh();toast("Specification rebuild queued.");}catch(error){toast(error.message);}}

  async function certifyAgent(id,button){
    if(button){button.disabled=true;button.textContent="Testing…";}
    try{
      const result=await api("/api/agent-factory/agents/"+encodeURIComponent(id)+"/certify",{method:"POST",body:JSON.stringify({})});
      const validation=result.deliverableValidation||{};
      const scenarioLines=(result.results||[]).map(item=>{
        const evidence=item.validation?.status?" · evidence "+item.validation.status:"";
        const retry=item.repairAttempts?" · corrected once":"";
        const issues=item.issues?.length?" ("+item.issues.join(", ")+")":"";
        return (item.passed?"PASS":"FAIL")+" · "+item.test+evidence+retry+issues;
      }).join("\n");
      alert("Acceptance certification: "+String(result.status||"unknown").toUpperCase()+
        "\nAcceptance tests: "+(result.passed||0)+"/3 passed"+
        "\nDeliverable validation: "+String(validation.status||"not recorded")+" ("+(validation.passed||0)+"/3 passed)"+
        "\nAutomatic correction attempts: "+(result.repairAttempts||0)+
        "\n\n"+scenarioLines+
        "\n\nPassing checks verify structure and source URL matches only; they do not prove factual accuracy or source authority.");
      await refresh();
    }catch(error){toast(error.message||"Certification failed.");}
    finally{if(button){button.disabled=false;button.textContent="Run 3 tests";}}
  }
  async function downloadAgentPackage(id){
    try{
      const response=await fetch(API_BASE+"/api/agent-factory/agents/"+encodeURIComponent(id)+"/package.zip",{headers:token?{authorization:"Bearer "+token}:{}});
      if(!response.ok){let message="Could not export this agent package.";try{message=(await response.json()).error||message;}catch{}throw new Error(message);}
      const blob=await response.blob(),url=URL.createObjectURL(blob),link=document.createElement("a");
      const disposition=response.headers.get("content-disposition")||"",match=disposition.match(/filename="([^"]+)"/i);
      link.href=url;link.download=match?match[1]:"agent-package.zip";document.body.appendChild(link);link.click();link.remove();URL.revokeObjectURL(url);
      toast("Reviewed agent package ZIP downloaded.");
    }catch(error){toast(error.message||"Package export failed.");}
  }
  async function downloadRun(id){
    try{
      const response=await fetch(API_BASE+"/api/agent-factory/runs/"+encodeURIComponent(id)+"/markdown",{headers:token?{authorization:"Bearer "+token}:{}});
      if(!response.ok){let message="Could not export this run.";try{message=(await response.json()).error||message;}catch{}throw new Error(message);}
      const blob=await response.blob(),url=URL.createObjectURL(blob),link=document.createElement("a");
      const disposition=response.headers.get("content-disposition")||"",match=disposition.match(/filename="([^"]+)"/i);
      link.href=url;link.download=match?match[1]:"agent-deliverable.md";document.body.appendChild(link);link.click();link.remove();URL.revokeObjectURL(url);
      toast("Deliverable downloaded.");
    }catch(error){toast(error.message||"Export failed.");}
  }
  async function previewAgent(id){const input=window.prompt("Describe a task to test this agent prototype:");if(!input)return;try{const result=await api("/api/agent-factory/agents/"+encodeURIComponent(id)+"/preview",{method:"POST",body:JSON.stringify({input})});alert(result.output+"\\n\\n"+result.note);await refresh();}catch(error){toast(error.message);}}
  function showAgent(id){const a=db.agents.find(x=>x.id===id);if(!a)return;let spec={};try{spec=JSON.parse(a.workflow_json||"{}");}catch{};alert("AGENT SPECIFICATION\n\n"+a.name+"\nCategory: "+a.category+"\nStatus: "+a.status+"\nTarget: "+a.target_customer+"\n\n"+(spec.product_summary||a.description)+"\n\nWorkflow steps: "+(spec.workflow_steps||[]).map(x=>x.step).join(" → ")+"\n\nAcceptance tests: "+((spec.acceptance_tests||[]).length)+"\n\nThis is a generated product specification, not runnable software. Executable build and runtime tests are still pending.");}
  async function copyPromotionAttributionLink(id){
    const item=db.promotionQueue.find(q=>q.id===id);
    if(!item||item.status!=="approved"||!item.agent_slug){toast("Approve the campaign before creating its tracked link.");return;}
    const channels={
      "Quora answer outline":["quora","community"],
      "Reddit discussion contribution":["reddit","community"],
      "LinkedIn post":["linkedin","social"],
      "YouTube demo script":["youtube","video"]
    };
    const dimensions=channels[item.channel];
    if(!dimensions){toast("This promotion channel does not support tracked links.");return;}
    const target=new URL("../agent-marketplace/product.html",window.location.href);
    target.searchParams.set("slug",item.agent_slug);
    target.searchParams.set("utm_source",dimensions[0]);
    target.searchParams.set("utm_medium",dimensions[1]);
    target.searchParams.set("utm_campaign",item.agent_slug);
    target.searchParams.set("utm_content",dimensions[0]+"-draft");
    target.searchParams.set("utm_id",item.id);
    try{await navigator.clipboard.writeText(target.href);toast("Campaign-specific product link copied.");}
    catch{toast("Clipboard unavailable. Allow clipboard access and retry.");}
  }
  async function copyPromotion(id){const p=db.promotions.find(x=>x.id===id);if(!p)return;try{await navigator.clipboard.writeText(p.content);toast("Promotion draft copied.");}catch{toast("Clipboard unavailable. Open the draft details from the list.");}}
  $("#interest-filter")?.addEventListener("change",()=>render());
  verifySession();
})();