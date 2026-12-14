const KEY="freelancepilot.workspace.v1";
const TOKEN_KEY="freelancepilot.session";
const API_BASE=location.hostname.endsWith(".workers.dev")?location.origin:"https://businessfix-ai-api.sanjivsinha06.workers.dev";
let sessionToken=sessionStorage.getItem(TOKEN_KEY)||null, cloudMode=false, projectStatusFilter="";
const $=id=>document.getElementById(id);
const blank=()=>({opportunities:[],proposals:[],clients:[],projects:[],payments:[]});
const authGate=$("auth-gate");
let db=load(),toastTimer;
const resourceKeys={opportunity:"opportunities",client:"clients",project:"projects",payment:"payments"};
const apiNames={opportunities:"opportunities",proposals:"proposals",clients:"clients",projects:"projects",payments:"payments"};
function load(){try{return {...blank(),...JSON.parse(localStorage.getItem(KEY)||"{}")}}catch{return blank()}}
function save(){if(!cloudMode)localStorage.setItem(KEY,JSON.stringify(db));render()}
function esc(v=""){return String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function formatReplyClassification(value){
 const labels={positive:"Potential client",question:"Client question",negative:"Not interested",service_provider:"Service provider",employment:"Employment role",automated:"Automated reply",needs_review:"Needs review"};
 return labels[value]||"Needs review";
}
function money(v){return "₹"+Number(v||0).toLocaleString("en-IN")}
function date(v){return v?new Date(v).toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric"}):"Not set"}
function dateTime(v){return v?new Date(v).toLocaleString("en-IN",{day:"numeric",month:"short",year:"numeric",hour:"numeric",minute:"2-digit"}):"Time not set"}
function id(){return crypto.randomUUID?crypto.randomUUID():String(Date.now()+Math.random())}
function toast(msg){$("toast").textContent=msg;$("toast").classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>$("toast").classList.remove("show"),2300)}
async function api(path,options={}){const response=await fetch(API_BASE+path,{...options,headers:{"content-type":"application/json",...(sessionToken?{authorization:"Bearer "+sessionToken}:{}),...(options.headers||{})}});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||"Cloud request failed ("+response.status+")");return data}
function fromCloud(kind,r){if(kind==="opportunities")return{id:r.id,title:r.title,client:r.client_name||"",url:r.source_url||"",budget:r.budget??"",status:r.status||"New",description:r.description||"",notes:r.notes||"",createdAt:r.created_at};
 if(kind==="proposals")return{id:r.id,opportunityId:r.opportunity_id||"",clientEmail:r.client_email||"",applicationUrl:r.application_url||"",contactMethod:r.contact_method||"",title:r.subject||"Proposal",body:String(r.body||"").replace(/\[(?:Your name|your name)\]/g,"Sanjiv Sinha"),status:r.status||"Draft",sentAt:r.sent_at||"",scheduledAt:r.scheduled_at||"",replyReceivedAt:r.reply_received_at||"",replyFrom:r.reply_from||"",replySubject:r.reply_subject||"",replySnippet:r.reply_snippet||"",replyClassification:r.reply_classification||"needs_review",replyDraftSubject:r.reply_draft_subject||"",replyDraftBody:r.reply_draft_body||"",replyDraftMessageId:r.reply_draft_message_id||"",deliveryStatus:r.delivery_status||"unknown",deliveryError:r.delivery_error||"",createdAt:r.created_at};
 if(kind==="clients")return{id:r.id,name:r.name,email:r.email||"",website:r.website||"",notes:r.notes||"",createdAt:r.created_at};
 if(kind==="projects")return{id:r.id,name:r.name,client:r.client_name||"",amount:r.agreed_amount??"",due:r.due_date||"",status:r.status||"Not started",scope:r.scope||"",deliverable_url:r.deliverable_url||"",progress_notes:r.progress_notes||"",createdAt:r.created_at};
 return{id:r.id,name:r.invoice_number||r.project_id||r.client_name||"Payment",client:r.client_name||"",amount:r.amount??"",due:r.due_date||"",status:r.status||"Pending",paymentLinkId:r.razorpay_payment_link_id||"",paymentLinkUrl:r.payment_link_url||"",invoiceNumber:r.invoice_number||"",invoiceUrl:r.invoice_url||"",createdAt:r.created_at};
}
function toCloud(kind,r){if(kind==="opportunities")return{title:r.title,client_name:r.client||"",source_url:r.url||"",budget:r.budget===""?null:Number(r.budget)||null,status:r.status||"New",description:r.description||"",notes:r.notes||""};
 if(kind==="proposals")return{opportunity_id:r.opportunityId||null,client_email:r.clientEmail||"",application_url:r.applicationUrl||"",contact_method:r.contactMethod||"",subject:r.title,body:r.body,status:r.status||"Draft"};
 if(kind==="clients")return{name:r.name,email:r.email||"",website:r.website||"",notes:r.notes||""};
 if(kind==="projects")return{name:r.name,client_name:r.client||"",agreed_amount:r.amount===""?null:Number(r.amount)||null,due_date:r.due||null,status:r.status||"Not started",scope:r.scope||"",deliverable_url:r.deliverable_url||"",progress_notes:r.progress_notes||""};
 return{project_id:r.projectId||null,client_name:r.client||"",amount:Number(r.amount)||0,due_date:r.due||null,status:r.status||"Pending",invoice_number:r.invoiceNumber||r.name||"",invoice_url:r.invoiceUrl||"",razorpay_payment_link_id:r.paymentLinkId||"",payment_link_url:r.paymentLinkUrl||""};
}

function isUsableApplicationRoute(value){
 try{
  const u=new URL(String(value||""));
  if(!/^https?:$/.test(u.protocol)||u.username||u.password)return false;
  const host=u.hostname.toLowerCase().replace(/^www\./,""),path=u.pathname.toLowerCase();
  if(/\/(blog|articles?|guides?|learn|courses?|academy|job-search|job-searches|search|promo|resume|categories|tags)(\/|$)/i.test(path))return false;
  if(host==="upwork.com")return /^\/freelance-jobs\/apply\/[^/]+~\d+\/?$/i.test(path);
  if(host==="jobs.wordpress.net")return /^\/job\/[^/]+\/?$/i.test(path);
  if(host==="weworkremotely.com")return /^\/remote-jobs\/[^/]+\/?$/i.test(path);
  if(host==="workingnomads.com")return /^\/job\/(go\/)?\d+\/?$/i.test(path);
  if(host==="twine.net")return /^\/projects\/[^/]+\/?$/i.test(path);
  if(host==="indeed.com")return /^\/(viewjob|job)\/?$/i.test(path)&&!!(u.searchParams.get("jk")||u.searchParams.get("vjk"));
  if(host==="freelancer.com"||host==="freelancer.in")return /^\/projects\/[^/]+\/[^/]+\/?$/i.test(path);
  if(/\/(apply|application|submit|forms?)(\/|$)/i.test(path))return true;
  if(host==="docs.google.com"&&/^\/forms\//i.test(path))return true;
  return false;
 }catch{return false;}
}
function getOpportunityApplicationRoute(opp,inferred){
 const sourceRoute=String(opp?.url||"");
 if(isUsableApplicationRoute(sourceRoute))return sourceRoute;
 const extracted=String(inferred?.applicationUrl||"");
 return isUsableApplicationRoute(extracted)?extracted:"";
}
function inferContactDetails(source, existingMethod="", existingEmail="", existingApplicationUrl=""){
 const text=String(source||"");
 const sourceEmail=text.match(/Contact email \(found on source page\):\s*([^\s]+)/i)?.[1]||"";
 const explicitlyInvited=/Email outreach permitted \(public contact on source page\): yes/i.test(text);
 const email=explicitlyInvited && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sourceEmail) ? sourceEmail : "";
 const appLine=text.match(/Application link \(found on source page\):\s*(https?:\/\/[^\s]+)/i);
 const candidateApplication=appLine?.[1]||existingApplicationUrl||"";
 const applicationUrl=isUsableApplicationRoute(candidateApplication)?candidateApplication:"";
 const commentRequest=/\b(portfolio|sample work|work samples|samples)\b[\s\S]{0,240}\b(comment|comments)\b|\b(comment|comments)\b[\s\S]{0,240}\b(portfolio|sample work|work samples|samples)\b|\b(drop|post|share|leave)\b[\s\S]{0,120}\b(in|under|below)\s+(the\s+)?comments?\b/i.test(text);
 const privateMessageRequest=/\b(send|message|dm|pm|contact)\b[\s\S]{0,120}\b(private message|inbox|pm|dm)\b|\b(shortlisted|selected|successful)\b[\s\S]{0,120}\b(private message|message|dm|pm|inbox)\b/i.test(text);
 const contactMethod=commentRequest?"Share portfolio or samples in the original post comments":privateMessageRequest?"Client will contact shortlisted applicants by private message":email?"Email address found on source page":applicationUrl?"Application link found on source page":(existingMethod&&!/no contact method detected/i.test(existingMethod)?existingMethod:"");
 const eligibilityNote=/\bPhilippines\s+only\b/i.test(text)?"Group or listing appears restricted to Philippines-based applicants — confirm eligibility":/\b(preferably based in|preferred location|ideally based in)\b/i.test(text)?"Client states a preferred location — confirm whether remote applicants are accepted":"";
 return {email,applicationUrl,contactMethod,eligibilityNote};
}
function hydrateProposalContacts(){
 for(const p of db.proposals){
  const opp=db.opportunities.find(o=>o.id===p.opportunityId);
  const inferred=inferContactDetails([opp?.description,opp?.notes].filter(Boolean).join("\n"),p.contactMethod,p.clientEmail,p.applicationUrl);
  p.clientEmail=inferred.email;
  const route=getOpportunityApplicationRoute(opp,inferred);
  p.applicationUrl=route;
  p.contactMethod=p.clientEmail?"Email address found on source page":route?"Apply through the verified original project listing; no public client email was found":"No verified contact route — not eligible";
 }
}

async function refreshGmailStatus(){
 if(!cloudMode)return;
 try{
  const status=await api("/api/gmail/status");
  $("gmail-status").textContent=status.connected?"Connected as "+status.email+". Proposal and reply emails are sent only when you choose to send them.":"Gmail is not connected yet.";
  $("gmail-connect").hidden=!!status.connected;
  $("gmail-disconnect").hidden=!status.connected;
 }catch(error){$("gmail-status").textContent=error.message;}
}
$("gmail-connect")?.addEventListener("click",async()=>{
 const button=$("gmail-connect");button.disabled=true;button.textContent="Opening Google…";
 try{const result=await api("/api/gmail/connect",{method:"POST",body:"{}"});window.location.href=result.authorizationUrl;}
 catch(error){toast(error.message);button.disabled=false;button.textContent="Connect Gmail";}
});
$("gmail-disconnect")?.addEventListener("click",async()=>{
 if(!confirm("Disconnect Gmail from FreelancePilot?"))return;
 try{await api("/api/gmail/disconnect",{method:"POST",body:"{}"});await refreshGmailStatus();toast("Gmail disconnected.");}catch(error){toast(error.message);}
});
async function syncEmailDeliveryOnLoad(){if(!cloudMode)return;try{await api("/api/gmail/check-replies",{method:"POST",body:"{}"});const latest=await api("/api/proposals");db.proposals=latest.map(row=>fromCloud("proposals",row));render();}catch(error){console.warn("Automatic Gmail delivery sync skipped:",error?.message||error);}}
async function refreshActivity(){
 if(!cloudMode)return;
 try{
  const rows=await api("/api/activity");
  const target=$("overview-activity");if(!target)return;
  target.innerHTML=rows.length?rows.map(item=>card(item.summary,item.entity_type+" · "+(item.details||""),date(item.created_at),"",item.event_type)).join(""):'<div class="empty">No activity has been recorded yet.</div>';
 }catch(error){console.warn("Activity refresh failed:",error.message);}
}

let autopilotEnabled = true;
async function refreshAutopilotStatus(){
 if(!cloudMode)return;
 try{
  const status=await api("/api/automation/status");
  autopilotEnabled=!!status.enabled;
  const field=$("autopilot-skills");
  if(field && document.activeElement!==field)field.value=(status.skills||[]).join(", ");
  const button=$("toggle-autopilot");
  if(button){button.dataset.enabled=String(autopilotEnabled);button.textContent=autopilotEnabled?"Pause automation":"Resume automation";}
  const target=$("autopilot-run-status");
  if(target){
   const run=status.latestRun;
   if(!run)target.textContent=(autopilotEnabled?"Enabled":"Paused")+" · Scheduled search and outreach runs every 2 hours. No background run has completed yet.";
   else{
    const d=run.summary?.discovery||{};
    const contacts=run.summary?.contactRefresh||{};target.textContent=(autopilotEnabled?"Enabled":"Paused")+" · Last run: "+run.status+" · "+(d.saved||0)+" new projects saved · "+(contacts.checked||0)+" saved projects contact-checked · "+(contacts.invitationsVerified||0)+" email invitations verified · "+(run.summary?.proposalsCreated||0)+" proposals prepared · "+(run.summary?.sendAttempts||0)+" send attempts · "+(run.summary?.emailsSent||0)+" emails sent"+(run.summary?.projectWork?.generated||0)+" project work drafts generated"+(run.summary?.projectWork?.error?" · Project work issue: "+run.summary.projectWork.error:"")+(run.finishedAt?" · "+date(run.finishedAt):"")+(run.summary?.error?" · Issue: "+run.summary.error:"")+(contacts.errors?.length?" · Contact refresh issue: "+contacts.errors[0]:"");
    const sourceTarget=$("autopilot-source-status");
    const sources=Array.isArray(d.sources)?d.sources:[];
    if(sourceTarget)sourceTarget.textContent=sources.length?sources.map(s=>s.source+": "+(s.ok?(s.items+" items, "+s.matched+" matched, "+s.saved+" saved"):"FAILED — "+(s.error||"feed unavailable"))).join(" · "):"Source diagnostics will appear after the next discovery run.";
   }
  }
 }catch(error){const target=$("autopilot-run-status");if(target)target.textContent="Automation status unavailable: "+error.message;}
}
async function saveAutopilotSettings(){
 if(!cloudMode){toast("Sign in to save background automation settings.");return;}
 const skills=[...new Set(($("autopilot-skills")?.value||"").split(",").map(x=>x.trim()).filter(Boolean))].slice(0,8);
 if(!skills.length){toast("Enter at least one skill keyword.");return;}
 const button=$("save-autopilot-settings");button.disabled=true;button.textContent="Saving…";
 try{
  await api("/api/automation/settings",{method:"POST",body:JSON.stringify({skills,enabled:autopilotEnabled})});
  toast("Background automation settings saved.");await refreshAutopilotStatus();
 }catch(error){toast("Could not save automation settings: "+error.message);}
 finally{button.disabled=false;button.textContent="Save automation settings";}
}
$("save-autopilot-settings")?.addEventListener("click",saveAutopilotSettings);
$("toggle-autopilot")?.addEventListener("click",async()=>{
 if(!cloudMode){toast("Sign in to control background automation.");return;}
 const skills=[...new Set(($("autopilot-skills")?.value||"").split(",").map(x=>x.trim()).filter(Boolean))].slice(0,8);
 if(!skills.length){toast("Enter at least one skill keyword.");return;}
 const button=$("toggle-autopilot");button.disabled=true;
 try{autopilotEnabled=!autopilotEnabled;await api("/api/automation/settings",{method:"POST",body:JSON.stringify({skills,enabled:autopilotEnabled})});await refreshAutopilotStatus();toast(autopilotEnabled?"Background automation resumed.":"Background automation paused.");}
 catch(error){autopilotEnabled=!autopilotEnabled;toast("Could not update automation: "+error.message);}
 finally{button.disabled=false;}
});
async function refreshExecutionQueue(){
 if(!cloudMode)return;
 const summary=$("execution-queue-summary"),list=$("execution-queue-list");
 try{
  const prepared=await api("/api/execution/prepare",{method:"POST",body:"{}"});
  const data=await api("/api/execution/queue");
  summary.textContent=data.activeProjects+" approved/active projects · "+(data.overdueProjects||0)+" overdue · "+(data.dueSoonProjects||0)+" due within 2 days · "+data.totalTasks+" tasks · "+data.blockedTasks+" blocked. "+(prepared.tasksCreated?prepared.tasksCreated+" new tasks prepared.":"Task plans are up to date.");
  list.innerHTML=data.projects.length?data.projects.map(p=>'<article class="discovery-card"><div class="tag">'+esc(p.status)+' · '+(p.blocked_tasks?'BLOCKED: '+p.blocked_tasks:'NO BLOCKERS RECORDED')+'</div><h3>'+esc(p.name)+'</h3><p>'+esc(p.client_name||"Client not recorded")+' · Due '+esc(p.due_date||"Not set")+'</p><p class="helper">'+p.completed_tasks+'/'+p.total_tasks+' tasks completed · '+p.active_tasks+' in progress</p><button class="secondary-btn" data-open-project-plan="'+esc(p.id)+'" type="button">Open project workspace</button></article>').join(""):'<div class="empty">No approved or active projects yet. A workspace is prepared automatically after a project is approved.</div>';
  list.querySelectorAll("[data-open-project-plan]").forEach(b=>b.addEventListener("click",()=>{const p=db.projects.find(x=>x.id===b.dataset.openProjectPlan);if(p)openProjectPlan(p);}));
 }catch(error){summary.textContent="Could not load execution queue: "+error.message;}
}
$("refresh-execution-queue")?.addEventListener("click",()=>refreshExecutionQueue());
async function loadCloudWorkspace(){
 const names=Object.keys(apiNames);
 const results=await Promise.all(names.map(async name=>{
  try{return {name,rows:await api("/api/"+name)};}
  catch(error){throw new Error("Could not load "+name+": "+(error?.message||"server request failed"));}
 }));
 const next=blank();
 for(const result of results)next[result.name]=result.rows.map(row=>fromCloud(result.name,row));
 db=next;hydrateProposalContacts();cloudMode=true;render();
 $("mode-pill").innerHTML="<i></i> Cloud workspace";
 $("auth-gate").classList.add("hidden");
 const connectButton=$("connect-cloud-workspace");if(connectButton)connectButton.textContent="Disconnect";
 document.querySelector(".sidebar-bottom strong").textContent="Cloud workspace";
 document.querySelector(".sidebar-bottom small").textContent="Synced with secure database";
 const notice=document.querySelector(".notice");
 if(notice)notice.innerHTML="<strong>Cloud sync active:</strong> Your records are being stored in the secured BusinessFix workspace. Local preview data in this browser has been preserved separately and has not been imported.";
 toast("Cloud workspace loaded.");
 // Secondary panels must never undo a successful login or hide its status.
 const tasks=[
  ["Gmail status",refreshGmailStatus],
  ["Gmail sync",syncEmailDeliveryOnLoad],
  ["Activity",refreshActivity],
  ["Automation status",refreshAutopilotStatus],
  ["Project queue",refreshExecutionQueue],
  ["Business discovery",refreshBusinessLeads],
  ["Integration status",refreshIntegrationStatus]
 ];
 const outcomes=await Promise.allSettled(tasks.map(([,run])=>run()));
 const failed=outcomes.map((result,index)=>result.status==="rejected"?tasks[index][0]:null).filter(Boolean);
 if(failed.length)console.warn("Some optional workspace panels could not refresh:",failed.join(", "));
 const gmailResult=new URLSearchParams(location.search).get("gmail");
 if(gmailResult){toast(gmailResult==="connected"?"Gmail connected successfully.":"Gmail connection result: "+gmailResult);history.replaceState({},document.title,location.pathname);}
}
// Public preview: no password or login session is required. Data remains local to this browser.
const titles={overview:"Overview","business-discovery":"Business Discovery",opportunities:"Legacy Opportunities",discovery:"Legacy Job Discovery",proposals:"Proposals",clients:"Clients",projects:"Projects",payments:"Payments"};
function go(v){document.querySelectorAll(".view").forEach(x=>x.classList.toggle("active",x.id==="view-"+v));document.querySelectorAll(".nav-link").forEach(x=>x.classList.toggle("active",x.dataset.view===v));$("crumb").textContent=titles[v];window.scrollTo({top:0,behavior:"smooth"})}
document.querySelectorAll("[data-view]").forEach(b=>b.addEventListener("click",()=>{if(b.dataset.view==="projects"){projectStatusFilter="";render();}go(b.dataset.view);}));
document.querySelectorAll("[data-go]").forEach(b=>b.addEventListener("click",()=>go(b.dataset.go)));
document.querySelectorAll("[data-jump]").forEach(b=>b.addEventListener("click",()=>{projectStatusFilter=b.dataset.projectStatus||"";const view=b.dataset.jumpView||"overview";go(view);if(view==="projects")render();requestAnimationFrame(()=>$(b.dataset.jump)?.scrollIntoView({behavior:"smooth",block:"start"}));}));
document.querySelectorAll("[data-add]").forEach(b=>b.addEventListener("click",()=>openForm(b.dataset.add)));
const discoverySources=[
 {name:"Upwork",domain:"upwork.com/jobs",detail:"Website, SEO, design, writing and virtual-assistant projects"},
 {name:"Freelancer",domain:"freelancer.com/projects",detail:"Fixed-price and hourly projects across many categories"},
 {name:"PeoplePerHour",domain:"peopleperhour.com/freelance-jobs",detail:"Client projects for creative, marketing and development work"},
 {name:"Guru",domain:"guru.com/d/jobs",detail:"Freelance jobs across business and technical services"},
 {name:"Workana",domain:"workana.com/jobs",detail:"Remote projects in development, design and marketing"}
];
function renderDiscovery(){
 const field=$("discovery-keywords");
 if(!field||!$("discovery-results"))return;
 const skills=(field.value||"").split(",").map(x=>x.trim()).filter(Boolean);
 const searches=skills.length?skills:["freelance projects"];
 $("discovery-results").innerHTML=discoverySources.map(source=>{
   const links=searches.map(skill=>{
     const query=source.name+" "+skill+" freelance jobs";
     const url="https://www.google.com/search?q="+encodeURIComponent(query)+"&tbs=qdr:w";
     return '<a class="secondary-btn discovery-skill-link" href="'+url+'" target="_blank" rel="noopener noreferrer"> '+esc(skill)+' ↗</a>';
   }).join("");
   return '<article class="discovery-card"><div class="tag">Individual skill searches · Last week</div><h3>'+esc(source.name)+'</h3><p>'+esc(source.detail)+'</p><div class="discovery-skill-links">'+links+'</div></article>';
 }).join("");
}

function renderRejectedDiscovery(samples){
  const panel=$("discovery-rejections");
  if(!panel)return;
  const items=Array.isArray(samples)?samples.slice(0,12):[];
  if(!items.length){panel.hidden=true;panel.innerHTML="";return;}
  panel.hidden=false;
  panel.innerHTML='<div class="rejection-heading"><div><strong>Why these results were skipped</strong><p>Review these examples to help us improve project matching.</p></div><span>'+items.length+' examples</span></div><div class="rejection-list">'+items.map(item=>{
    const title=String(item.title||"Untitled result");
    let safeUrl="";
    try{const parsed=new URL(String(item.url||""));if(parsed.protocol==="https:"||parsed.protocol==="http:")safeUrl=parsed.href;}catch{}
    return '<article class="rejection-item"><div><strong>'+esc(title)+'</strong><small>'+esc(item.reason||"Did not pass project-detail quality filter")+'</small></div>'+(safeUrl?'<a href="'+esc(safeUrl)+'" target="_blank" rel="noopener noreferrer">Review source ↗</a>':'<span class="helper">No valid source link</span>')+'</article>';
  }).join("")+'</div>';
}
async function autoCreateInvitedProposals(opportunities){
  const existing=new Set(db.proposals.map(p=>p.opportunityId).filter(Boolean));
  // Discovery already applies freelance, skill, recency and eligibility filters.
  // Prepare reviewable drafts even when the public listing does not expose contact details.
  const eligible=(opportunities||[]).filter(o=>{
    const text=[o.title,o.description,o.notes].filter(Boolean).join("\n");
    const contact=inferContactDetails([o.description,o.notes].filter(Boolean).join("\n"),"");
    const validEmail=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(contact.email||"").trim());
    const relevant=/\b(wordpress|developer|designer|seo|video|editor|social media|thumbnail|graphic|excel|data entry|writer|content|freelance|contract|project)\b/i.test(text);
    const excluded=/\b(Not Eligible|Closed|Won)\b/i.test(String(o.status||""));
    return !existing.has(o.id) && !!o.url && validEmail && relevant && !excluded;
  }).slice(0,5);
  let created=0,sent=0;
  for(const opportunity of eligible){
    try{
      const before=db.proposals.length;
      await draftProposal(opportunity,{allowMissingContact:true});
      if(db.proposals.length>before){created++;existing.add(opportunity.id);}
    }catch(error){console.warn("Automatic proposal preparation failed for "+opportunity.id,error);}
  }
  return {created,sent};
}
async function scanWebForProjects(){
  const status=$("discovery-status");
  const setStatus=(message)=>{if(status)status.textContent="Discovery status: "+message;};
  if(!cloudMode || !sessionToken){setStatus("Please sign in to the cloud workspace before scanning.");toast("Sign in to the cloud workspace before running automatic discovery.");return;}
  const skills=[...new Set(($("discovery-keywords")?.value||"").split(",").map(x=>x.trim()).filter(Boolean))].slice(0,5);
  if(!skills.length){setStatus("Enter at least one skill keyword.");toast("Enter at least one skill keyword.");return;}
  const button=$("scan-discovery");
  button.disabled=true;button.textContent="Scanning the web…";setStatus("Scanning the public web. Please wait…");
  try{
    const result=await api("/api/discovery/run",{method:"POST",body:JSON.stringify({skills})});
    const records=await api("/api/opportunities");
    db.opportunities=records.map(record=>fromCloud("opportunities",record));
    render();
    const outreach=await autoCreateInvitedProposals(db.opportunities);
    const sourceSummary=(result.sources||[]).map(s=>s.source+": "+(s.ok?(s.items+" feed items, "+s.matched+" matched, "+s.saved+" saved"):"FAILED — "+(s.error||"feed unavailable"))).join(" | ");
    const message="Found "+result.resultsFound+" matching feed records; saved "+result.saved+" projects; duplicates "+result.duplicates+". "+(sourceSummary?"Sources: "+sourceSummary+". ":"")+"Automatic proposals created: "+outreach.created+"; sent: "+outreach.sent+".";
    setStatus(message);
    renderRejectedDiscovery(result.rejectedSamples||[]);
    toast(message);
    if(result.errors?.length){setStatus(message+" Warnings: "+result.errors.join("; "));console.warn("FreelancePilot discovery warnings:",result.errors);}
  }catch(error){setStatus("Scan failed: "+error.message);toast(error.message);}
  finally{button.disabled=false;button.textContent="Scan web & save projects";}
}
$("scan-discovery")?.addEventListener("click",scanWebForProjects);
$("run-discovery")?.addEventListener("click",renderDiscovery);
$("discovery-keywords")?.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();renderDiscovery();}});
$("discovery-keywords")?.addEventListener("input",()=>{if($("discovery-results")?.children.length)renderDiscovery();});
renderDiscovery();
function formFields(type){
 const common=(label,name,placeholder="",kind="text",required=false)=>`<label>${label}${required?" *":""}<input name="${name}" type="${kind}" placeholder="${placeholder}" ${required?"required":""}></label>`;
 const area=(label,name,placeholder="")=>`<label>${label}<textarea name="${name}" rows="3" placeholder="${placeholder}"></textarea></label>`;
 const select=(label,name,opts)=>`<label>${label}<select name="${name}">${opts.map(o=>`<option>${o}</option>`).join("")}</select></label>`;
 if(type==="opportunity")return common("Project / job title","title","e.g. WordPress website redesign","text",true)+common("Client / company","client","Client name")+common("Source URL","url","https://…","url")+common("Budget (₹)","budget","e.g. 15000","number")+select("Status","status",["New","Shortlisted","Proposal drafted","Won","Closed"])+area("Project description","description","What does the client need?")+area("Notes","notes","Why is this a good fit?");
 if(type==="client")return common("Client / business name","name","Client name","text",true)+common("Contact email","email","name@example.com","email")+common("Website","website","https://…","url")+area("Notes","notes","Contact details or preferences");
 if(type==="project")return common("Project name","name","Website redesign","text",true)+common("Client","client","Client / company")+common("Agreed amount (₹)","amount","e.g. 25000","number")+common("Due date","due","","date")+select("Status","status",["Not started","Client approved","In progress","Review","Delivered","Completed"])+area("Scope / deliverables","scope","Agreed work and milestones")+common("Delivery URL","deliverable_url","https://...","url")+area("Progress notes","progress_notes","Work completed, next steps and blockers");
 return common("Invoice / milestone number","invoiceNumber","e.g. FP-2026-001","text",true)+common("Client","client","Client name")+common("Amount (₹)","amount","e.g. 10000","number")+common("Due date","due","","date")+select("Status","status",["Pending","Paid","Overdue"])+common("Invoice URL","invoiceUrl","https://...","url");
}
function openForm(type){const labels={opportunity:"Add opportunity",client:"Add client",project:"Add project",payment:"Add payment"};$("modal-body").innerHTML=`<div class="eyebrow">WORKSPACE ENTRY</div><h2 id="modal-title">${labels[type]}</h2><form id="entry-form" class="entry-form">${formFields(type)}<div class="form-actions"><button type="button" class="secondary-btn" id="cancel-form">Cancel</button><button class="primary-btn" type="submit">Save entry</button></div></form>`;$("modal").classList.add("open");$("modal").setAttribute("aria-hidden","false");$("cancel-form").onclick=closeModal;$("entry-form").onsubmit=async e=>{e.preventDefault();const button=e.currentTarget.querySelector('[type="submit"]');button.disabled=true;try{const d=Object.fromEntries(new FormData(e.currentTarget).entries());const kind=resourceKeys[type],record={id:id(),...d,createdAt:new Date().toISOString()};if(cloudMode){const saved=await api("/api/"+kind,{method:"POST",body:JSON.stringify(toCloud(kind,record))});db[kind].unshift(fromCloud(kind,saved));}else db[kind].unshift(record);save();closeModal();toast(cloudMode?"Saved to cloud database.":"Saved to this browser.");}catch(error){toast(error.message);button.disabled=false;}}}
function closeModal(){$("modal").classList.remove("open");$("modal").setAttribute("aria-hidden","true")}
$("modal-close").onclick=closeModal;$("modal").addEventListener("click",e=>{if(e.target===$("modal"))closeModal()});document.addEventListener("keydown",e=>{if(e.key==="Escape")closeModal()});
function card(title,sub,meta,actions="",tag=""){return `<article class="item-card"><div class="item-top"><span class="tag">${esc(tag||"Record")}</span><small>${esc(meta||"")}</small></div><h3>${esc(title||"Untitled")}</h3><p>${esc(sub||"")}</p><div class="item-actions">${actions}</div></article>`}
function action(label,act,key,cls=""){return `<button class="small-btn ${cls}" data-action="${act}" data-id="${key}">${label}</button>`}
function opportunityFitScore(opp){
 const text=[opp.title,opp.client,opp.description,opp.notes].join(" ").toLowerCase();
 const groups=[
  {terms:["wordpress","website development","web developer","elementor","woocommerce"],weight:24},
  {terms:["seo","keyword research","backlink","search engine optimization"],weight:22},
  {terms:["canva","graphic design","graphic designer","thumbnail","photoshop","image editing"],weight:20},
  {terms:["video editing","video editor","youtube video","reels","short-form video"],weight:20},
  {terms:["social media","instagram","facebook","content creator","community manager"],weight:18},
  {terms:["article writing","content writing","blog writing","copywriting"],weight:18},
  {terms:["excel","data entry","spreadsheet","virtual assistant"],weight:16},
  {terms:["freelance","freelancer","contract","remote","paid project","hiring","apply now"],weight:8}
 ];
 let score=0;
 for(const group of groups) if(group.terms.some(term=>text.includes(term))) score+=group.weight;
 if(/\b(unpaid|volunteer|internship|commission only|buy now|add to cart|product details)\b/i.test(text)) score-=25;
 return Math.max(0,Math.min(100,score));
}
function opportunityFitLabel(score){return score>=55?"Strong match":score>=30?"Possible match":"Low match"}
function isDemoRecord(record){
 const label=[record.name,record.title,record.client,record.scope,record.description].filter(Boolean).join(" ");
 return /\b(?:demo|test)\b/i.test(label);
}
function render(){
 db.proposals.forEach(p=>{p.body=String(p.body||"").replace(/\[(?:Your name|your name)\]/g,"Sanjiv Sinha")});
 const visibleProposalCount=db.proposals.filter(p=>String(p.status||"")!=="Not Interested").length;$("count-opportunities").textContent=db.opportunities.length;$("count-proposals").textContent=visibleProposalCount;
 $("stat-opportunities").textContent=db.opportunities.length;$("stat-proposals").textContent=visibleProposalCount;$("stat-sent-proposals").textContent=db.proposals.filter(p=>p.status==="Sent"||!!p.sentAt).length;$("stat-scheduled-emails").textContent=db.proposals.filter(p=>p.status==="Scheduled").length;$("stat-projects").textContent=db.projects.filter(p=>String(p.status||"").trim()==="In progress"&&!isDemoRecord(p)).length;$("stat-projects-won").textContent=db.projects.filter(p=>["Client approved","Won"].includes(String(p.status||"").trim())&&!isDemoRecord(p)).length;$("stat-projects-delivered").textContent=db.projects.filter(p=>String(p.status||"").trim()==="Completed"&&!isDemoRecord(p)).length;$("stat-client-replies").textContent=db.proposals.filter(p=>!!p.replyReceivedAt).length;
 $("stat-due").textContent=money(db.payments.filter(p=>["Pending","Overdue"].includes(String(p.status||"").trim())&&!/\b(?:demo|test)\b/i.test(String(p.client||"")+" "+String(p.name||""))).reduce((sum,p)=>sum+Math.max(0,Number(p.amount)||0),0));
 const recent=db.opportunities.slice(0,4);$("overview-list").innerHTML=recent.length?recent.map(o=>card(o.title,o.client||o.description,date(o.createdAt),action("Draft proposal","draft",o.id)+action("View source","source",o.id),o.status)).join(""):'<div class="empty">Your pipeline is empty. Add your first opportunity.</div>';
 const overviewSentProposals=db.proposals.filter(p=>p.sentAt||p.status==="Sent"||p.deliveryStatus==="bounced").sort((a,b)=>new Date(b.sentAt||b.createdAt||0)-new Date(a.sentAt||a.createdAt||0)).slice(0,8);$("overview-sent-proposals").innerHTML=overviewSentProposals.length?overviewSentProposals.map(p=>{const bounced=p.deliveryStatus==="bounced";const label=bounced?"BOUNCED — NOT DELIVERED":p.deliveryStatus==="delivered"?"DELIVERED":"SENT — DELIVERY NOT CONFIRMED";const detail=bounced?(p.deliveryError||"Gmail reported that this address could not receive the email."):(p.clientEmail||"Recipient not recorded");return card(p.title,detail,date(p.sentAt||p.createdAt),action("View proposal","view-proposal",p.id),label);}).join(''):'<div class="empty">No proposal emails have been sent yet.</div>';
 const emailAttempts=db.proposals.filter(p=>!!p.sentAt||p.deliveryStatus==="bounced");
 const emailBounces=emailAttempts.filter(p=>p.deliveryStatus==="bounced");
 const emailReplies=emailAttempts.filter(p=>!!p.replyReceivedAt);
 const emailUnconfirmed=emailAttempts.filter(p=>p.deliveryStatus!=="bounced"&&p.deliveryStatus!=="delivered");
 $("overview-email-delivery").innerHTML='<article class="stat-card"><div class="stat-label">Emails sent</div><div class="stat-number">'+emailAttempts.length+'</div><div class="stat-note">Accepted by Gmail</div></article><article class="stat-card"><div class="stat-label">Bounced</div><div class="stat-number">'+emailBounces.length+'</div><div class="stat-note">Delivery failure detected</div></article><article class="stat-card"><div class="stat-label">Replies received</div><div class="stat-number">'+emailReplies.length+'</div><div class="stat-note">Client replies detected</div></article><article class="stat-card"><div class="stat-label">Delivery unconfirmed</div><div class="stat-number">'+emailUnconfirmed.length+'</div><div class="stat-note">No bounce or delivery confirmation yet</div></article>';
 $("overview-email-failures").innerHTML=emailBounces.length?emailBounces.map(p=>card(p.title,p.clientEmail+" · "+(p.deliveryError||"Delivery failed"),date(p.sentAt||p.createdAt),action("View details","view-proposal",p.id),"BOUNCED")).join(''):'<div class="empty">No email delivery failures have been detected.</div>';
 const clientReplies=db.proposals.filter(p=>p.replyReceivedAt).sort((a,b)=>new Date(b.replyReceivedAt)-new Date(a.replyReceivedAt)).slice(0,8);$("overview-client-replies").innerHTML=clientReplies.length?clientReplies.map(p=>card(p.replySubject||p.title,p.replySnippet||"Client replied. Open Gmail to read the full message.",date(p.replyReceivedAt),action("View proposal","view-proposal",p.id)+(p.replyDraftBody?action("Copy reply draft","copy-reply-draft",p.id):"")+(p.replyClassification==="positive"?action("Review & approve project","approve-project",p.id):""),"REPLIED · "+formatReplyClassification(p.replyClassification)+" · "+(p.replyFrom||p.clientEmail))).join(""):'<div class="empty">No client replies detected yet. Select “Check client replies” to scan Gmail threads.</div>';
 const q=($("opportunity-search")?.value||"").toLowerCase(),f=$("opportunity-filter")?.value||"";
 const ops=db.opportunities.filter(o=>(!f||o.status===f)&&[o.title,o.client,o.description].join(" ").toLowerCase().includes(q)).map(o=>({...o,fitScore:opportunityFitScore(o)})).sort((a,b)=>b.fitScore-a.fitScore);
 $("opportunities-list").innerHTML=ops.map(o=>{const related=db.proposals.filter(p=>p.opportunityId===o.id);const delivery=related.some(p=>p.status==="Sent")?" · Proposal: SENT":related.length?" · Proposal: DRAFT — NOT SENT":" · No proposal yet";return card(o.title,(o.description||o.client||"").slice(0,420),date(o.createdAt),(o.url?action("Open original project","source",o.id)+action("Refresh contact details","refresh-contact",o.id):"")+action("Draft proposal","draft",o.id)+action("Change status","status",o.id)+action("Delete","delete-opportunity",o.id),opportunityFitLabel(o.fitScore)+" · "+o.fitScore+"/100 · "+o.status+delivery);}).join("");$("opportunities-empty").style.display=ops.length?"none":"block";
 const isSchedulableEmail=value=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value||"").trim());
 const isSchedulableRoute=value=>{try{const u=new URL(String(value||""));return (u.protocol==="https:"||u.protocol==="http:")&&!!u.hostname;}catch{return false;}};
 const activeDrafts=db.proposals.filter(p=>p.status!=="Sent"&&p.status!=="Scheduled"&&p.status!=="Not Interested"&&!p.sentAt&&!/^Not Eligible/i.test(String(p.status||"")));
 const sentProposals=db.proposals.filter(p=>p.status==="Sent"||!!p.sentAt);
 const scheduledProposals=db.proposals.filter(p=>p.status==="Scheduled");
 $("proposals-list").innerHTML=activeDrafts.map(p=>{const canSchedule=isSchedulableEmail(p.clientEmail)||isSchedulableRoute(p.applicationUrl);const detail=canSchedule?(p.clientEmail||"Apply through the original project listing"):"CONTACT DETAILS NEEDED — saved draft; not sendable yet";const controls=action("View draft","view-proposal",p.id)+(canSchedule?action("Schedule now","schedule-proposal",p.id):action("Refresh contact details","refresh-contact",p.opportunityId||""))+action("Not interested","not-interested",p.id,"danger");return card(p.title,detail,date(p.createdAt),controls,canSchedule?p.status:"CONTACT PENDING");}).join("");$("proposals-empty").style.display=activeDrafts.length?"none":"block";
 $("proposals-scheduled-list").innerHTML=scheduledProposals.map(p=>card(p.title,(p.clientEmail||"")+" · Send time: "+dateTime(p.scheduledAt),date(p.createdAt),action("View proposal","view-proposal",p.id),"SCHEDULED")).join("");$("proposals-scheduled-empty").style.display=scheduledProposals.length?"none":"block";
 $("proposals-sent-list").innerHTML=sentProposals.map(p=>card(p.title,p.clientEmail||"",date(p.sentAt||p.createdAt),action("View proposal","view-proposal",p.id),p.deliveryStatus==="bounced"?"BOUNCED":p.deliveryStatus==="delivered"?"DELIVERED":"SENT")).join("");$("proposals-sent-empty").style.display=sentProposals.length?"none":"block";
 $("clients-list").innerHTML=db.clients.map(c=>card(c.name,c.email||c.website,date(c.createdAt),action("Delete","delete-client",c.id),"Client")).join("");$("clients-empty").style.display=db.clients.length?"none":"block";
 const allVisibleProjects=db.projects.filter(p=>!isDemoRecord(p));const visibleProjects=allVisibleProjects.filter(p=>!projectStatusFilter||(projectStatusFilter==="approved"?["Client approved","Won"].includes(String(p.status||"").trim()):projectStatusFilter==="progress"?String(p.status||"").trim()==="In progress":String(p.status||"").trim()==="Completed"));$("projects-list").innerHTML=visibleProjects.map(p=>card(p.name,p.scope||p.client,date(p.due),action("Create / view work plan","project-plan",p.id)+action("Update status","project-status",p.id),p.status)).join("");$("projects-empty").textContent=projectStatusFilter?"No projects in this status.":"No projects added yet.";$("projects-empty").style.display=visibleProjects.length?"none":"block";
 const visiblePayments=db.payments.filter(p=>!isDemoRecord(p));$("payments-list").innerHTML=visiblePayments.map(p=>card(p.name,(p.client||"")+" · "+money(p.amount),(p.invoiceUrl?"Invoice attached · ":"")+date(p.due),(p.paymentLinkUrl?'<a class="small-btn" href="'+esc(p.paymentLinkUrl)+'" target="_blank" rel="noopener noreferrer">Open payment link</a>':action("Create Razorpay link","razorpay-link",p.id))+"",p.status)).join("");$("payments-empty").style.display=visiblePayments.length?"none":"block";
}

async function openProjectPlan(project){
 if(!cloudMode){toast("Sign in to the cloud workspace to manage project plans.");return;}
 const show=async()=>{
  const [result,artifactResult]=await Promise.all([api("/api/projects/"+encodeURIComponent(project.id)+"/tasks"),api("/api/projects/"+encodeURIComponent(project.id)+"/artifacts")]);
  const tasks=result.tasks||[], artifacts=artifactResult.artifacts||[];
  const counts={planned:tasks.filter(t=>t.status==="Planned").length,active:tasks.filter(t=>t.status==="In progress").length,blocked:tasks.filter(t=>t.status==="Blocked").length,done:tasks.filter(t=>t.status==="Completed").length};
  $("modal-body").innerHTML='<div class="eyebrow">ISOLATED PROJECT WORKSPACE</div><h2 id="modal-title">'+esc(project.name)+'</h2><p class="helper">A separate task plan and quality checklist for this approved client project. Tasks are tracked independently; creating a plan does not claim that work has been executed.</p><div class="notice"><strong>Progress:</strong> '+counts.done+'/'+tasks.length+' completed · '+counts.active+' in progress · '+counts.blocked+' blocked · '+counts.planned+' planned</div>'+(tasks.length?'<div class="stack">'+tasks.map(t=>'<article class="discovery-card"><div class="tag">'+esc(String(t.task_type||"work").toUpperCase())+' · '+esc(t.status)+'</div><h3>'+esc(t.title)+'</h3><p>'+esc(t.description||"")+'</p><p class="helper"><strong>Acceptance check:</strong> '+esc(t.acceptance_criteria||"Review against agreed scope.")+'</p><button class="secondary-btn" type="button" data-generate-task="'+esc(t.id)+'" '+(t.status==="Completed"?"disabled":"")+'>Generate work output</button><label class="helper">Task status <select data-task-status="'+esc(t.id)+'"><option'+(t.status==="Planned"?" selected":"")+'>Planned</option><option'+(t.status==="In progress"?" selected":"")+'>In progress</option><option'+(t.status==="Blocked"?" selected":"")+'>Blocked</option><option'+(t.status==="Review"?" selected":"")+'>Review</option><option'+(t.status==="Completed"?" selected":"")+'>Completed</option></select></label></article>').join("")+'</div>':'<div class="empty">No tasks yet. Create the initial plan for this project.</div>')+(artifacts.length?'<h3>Generated work outputs</h3><div class="stack">'+artifacts.map(a=>'<details class="discovery-card"><summary><strong>'+esc(a.title)+'</strong> · '+esc(a.status)+'</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(a.content||"")+'</pre>'+(a.status==="Approved for delivery"?'':'<div class="form-actions"><button class="primary-btn" type="button" data-approve-artifact="'+esc(a.id)+'">Approve deliverable</button><button class="secondary-btn" type="button" data-revise-artifact="'+esc(a.id)+'">Request revision</button></div>')+'</details>').join("")+'</div>':'')+'<div class="form-actions">'+(tasks.length&&counts.done===tasks.length?'<button class="primary-btn" id="mark-project-delivered">Confirm client delivery completed</button>':'')+'<button class="secondary-btn" id="export-project-package">Export review package</button><button class="secondary-btn" id="refresh-project-plan">Refresh</button><button class="primary-btn" id="close-project-plan">Close</button></div>';
  $("close-project-plan").onclick=closeModal;
  const deliveredButton=$("mark-project-delivered");
  if(deliveredButton)deliveredButton.onclick=async()=>{
   if(!confirm("Confirm that the final deliverables have already been sent or handed to the client outside FreelancePilot? This records the project as completed; it does not send anything."))return;
   deliveredButton.disabled=true;
   try{await api("/api/projects/"+encodeURIComponent(project.id)+"/mark-delivered",{method:"POST",body:"{}"});closeModal();await refreshActivity();toast("Client delivery recorded. Check the payment due section separately.");}
   catch(error){toast(error.message);deliveredButton.disabled=false;}
  };

  $("refresh-project-plan").onclick=()=>show().catch(e=>toast(e.message));
   $("export-project-package").onclick=()=>{
    const packageText="# "+project.name+" — Project review package\\n\\n"+
     "Client: "+(project.client||"Not recorded")+"\\n"+
     "Deadline: "+(project.due||"Not set")+"\\n"+
     "Status: "+(project.status||"Not recorded")+"\\n\\n"+
     "## Approved scope\\n\\n"+(project.scope||"No scope recorded.")+"\\n\\n"+
     "## Task checklist\\n\\n"+tasks.map(t=>"- ["+(t.status==="Completed"?"x":" ")+"] "+t.title+" — "+t.status+"\\n  - "+(t.description||"")+"\\n  - Acceptance: "+(t.acceptance_criteria||"Review against approved scope.")).join("\\n\\n")+"\\n\\n"+
     "## Generated work outputs\\n\\n"+(artifacts.length?artifacts.map(a=>"### "+a.title+" ("+a.status+")\\n\\n"+(a.content||"")).join("\\n\\n---\\n\\n"):"No AI work outputs have been generated yet.")+"\\n\\n---\\nPrepared in FreelancePilot. Owner review is required before client delivery.\\n";
    const blob=new Blob([packageText],{type:"text/markdown;charset=utf-8"});
    const url=URL.createObjectURL(blob),link=document.createElement("a");
    link.href=url;link.download=(String(project.name||"project").replace(/[^a-z0-9-_]+/gi,"-").slice(0,60)||"project")+"-review-package.md";
    document.body.appendChild(link);link.click();link.remove();URL.revokeObjectURL(url);
    toast("Project review package exported. It has not been sent to the client.");
   };
  $("modal-body").querySelectorAll("[data-approve-artifact]").forEach(button=>button.addEventListener("click",async()=>{
   if(!confirm("Approve this deliverable and mark its task complete?"))return;
   button.disabled=true;
   try{const result=await api("/api/project-artifacts/"+encodeURIComponent(button.dataset.approveArtifact)+"/review",{method:"POST",body:JSON.stringify({action:"approve"})});await show();toast(result.projectReadyForOwnerReview?"All tasks approved. Project is ready for your final delivery review.":"Deliverable approved; task marked complete.");}
   catch(error){toast(error.message);button.disabled=false;}
  }));
  $("modal-body").querySelectorAll("[data-revise-artifact]").forEach(button=>button.addEventListener("click",async()=>{
   const notes=prompt("What needs to change in this deliverable? Be specific.");
   if(!notes||notes.trim().length<8)return;
   button.disabled=true;
   try{await api("/api/project-artifacts/"+encodeURIComponent(button.dataset.reviseArtifact)+"/review",{method:"POST",body:JSON.stringify({action:"revise",notes})});await show();toast("Revision request saved. A revised draft will be generated in a scheduled run or when you select Generate work output.");}
   catch(error){toast(error.message);button.disabled=false;}
  }));
  $("modal-body").querySelectorAll("[data-generate-task]").forEach(button=>button.addEventListener("click",async()=>{button.disabled=true;button.textContent="Generating…";try{await api("/api/project-tasks/"+encodeURIComponent(button.dataset.generateTask)+"/generate",{method:"POST",body:"{}"});await show();toast("Draft work output generated for owner review.");}catch(error){toast(error.message);button.disabled=false;button.textContent="Generate work output";}}));
  $("modal-body").querySelectorAll("[data-task-status]").forEach(select=>select.addEventListener("change",async()=>{select.disabled=true;try{await api("/api/project-tasks/"+encodeURIComponent(select.dataset.taskStatus),{method:"PATCH",body:JSON.stringify({status:select.value})});await show();toast("Task status updated.");}catch(error){toast(error.message);select.disabled=false;}}));
 };
 $("modal-body").innerHTML='<div class="eyebrow">PROJECT WORKSPACE</div><h2 id="modal-title">'+esc(project.name)+'</h2><p class="helper">Preparing an isolated task plan and quality checklist…</p>';
 $("modal").classList.add("open");$("modal").setAttribute("aria-hidden","false");
 try{const planned=await api("/api/projects/"+encodeURIComponent(project.id)+"/plan",{method:"POST",body:"{}"});await show();if(planned.created)toast(planned.created+" project tasks created.");}
 catch(error){$("modal-body").innerHTML='<h2>Could not prepare project plan</h2><p class="helper">'+esc(error.message)+'</p><button class="primary-btn" id="close-project-plan-error">Close</button>';$("close-project-plan-error").onclick=closeModal;}
}

function openProjectApproval(proposal){
 const opportunity=db.opportunities.find(o=>o.id===proposal.opportunityId);
 const defaultName=opportunity?.title||proposal.title||"Client project";
 const defaultClient=opportunity?.client||proposal.replyFrom||proposal.clientEmail||"";
 const defaultScope=opportunity?.description||"";
 $("modal-body").innerHTML='<div class="eyebrow">OWNER APPROVAL REQUIRED</div><h2 id="modal-title">Approve and start client project</h2><p class="helper">The reply looks positive, but this is only an AI hint. Review the client message and confirm the agreed price, deadline and scope. No project is created until you approve below.</p><div class="notice"><strong>Client reply:</strong> '+esc(proposal.replySnippet||"Open Gmail to read the full reply.")+'</div><form id="approve-project-form" class="entry-form"><label>Project name *<input name="name" required value="'+esc(defaultName)+'"></label><label>Client name *<input name="client" required value="'+esc(defaultClient)+'"></label><label>Agreed amount (₹) *<input name="amount" type="number" min="1" step="1" required value="'+esc(opportunity?.budget||"")+'"></label><label>Delivery deadline *<input name="due" type="date" required></label><label>Agreed scope and deliverables *<textarea name="scope" rows="4" required>'+esc(defaultScope)+'</textarea></label><div class="form-actions"><button type="button" class="secondary-btn" id="cancel-project-approval">Cancel</button><button type="submit" class="primary-btn">Approve & create project</button></div></form>';
 $("modal").classList.add("open");$("modal").setAttribute("aria-hidden","false");$("cancel-project-approval").onclick=closeModal;
 $("approve-project-form").onsubmit=async e=>{
  e.preventDefault();const button=e.currentTarget.querySelector('[type="submit"]');button.disabled=true;
  try{
   const d=Object.fromEntries(new FormData(e.currentTarget).entries());
   const clientEmail=proposal.clientEmail||((String(proposal.replyFrom||"").match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)||[])[0]||"");
   let client=db.clients.find(c=>clientEmail&&c.email.toLowerCase()===clientEmail.toLowerCase());
   if(!client){const clientData={name:d.client,email:clientEmail,website:"",notes:"Created from approved FreelancePilot proposal "+proposal.id};const savedClient=await api("/api/clients",{method:"POST",body:JSON.stringify(toCloud("clients",clientData))});client=fromCloud("clients",savedClient);db.clients.unshift(client);}
   const projectData={name:d.name,client:d.client,amount:d.amount,due:d.due,status:"Client approved",scope:d.scope};
   const savedProject=await api("/api/projects",{method:"POST",body:JSON.stringify(toCloud("projects",projectData))});
   const projectRecord=fromCloud("projects",savedProject);db.projects.unshift(projectRecord);
   await api("/api/projects/"+encodeURIComponent(projectRecord.id)+"/plan",{method:"POST",body:"{}"});
   if(opportunity)await patchRecord("opportunities",opportunity,{status:"Won"});
   render();closeModal();await refreshActivity();toast("Project created and its separate task plan is ready. Work execution has not started automatically.");
  }catch(error){toast("Could not create project: "+error.message);button.disabled=false;}
 };
}

async function patchRecord(kind,record,changes){if(cloudMode){const saved=await api("/api/"+kind+"/"+record.id,{method:"PATCH",body:JSON.stringify(toCloud(kind,{...record,...changes}))});Object.assign(record,fromCloud(kind,saved));}else Object.assign(record,changes);save()}
async function deleteRecord(kind,record){if(cloudMode)await api("/api/"+kind+"/"+record.id,{method:"DELETE"});db[kind]=db[kind].filter(x=>x.id!==record.id);save()}
function cleanProposalBrief(value){
 return String(value||"")
  .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi," ")
  .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi," ")
  .replace(/<[^>]*>/g," ")
  .replace(/!\[([^\]]*)\]\([^)]*\)/g," ")
  .replace(/\[([^\]]+)\]\s*\([^)]*\)/g,"$1")
  .replace(/\b(?:log\s*in|sign\s*up|login|signup|skip to navigation|skip to content)\b/gi," ")
  .replace(/https?:\/\/[^\s)]+/gi," ")
  .replace(/&nbsp;|&#160;/gi," ").replace(/&amp;/gi,"&").replace(/&lt;/gi,"<").replace(/&gt;/gi,">")
  .replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'")
  .replace(/&#(\d+);/g,(_,n)=>String.fromCharCode(Number(n)))
  .replace(/&[a-z][a-z0-9]+;/gi," ")
  .replace(/(^|\s)[#*_>]+/g," ").replace(/\s+/g," ").trim().slice(0,420);
}
async function draftProposal(opp,options={}){
  const existingProposal=db.proposals.find(p=>p.opportunityId===opp.id);
  if(existingProposal){
    go("proposals");
    toast("A proposal already exists for this project ("+String(existingProposal.status||"existing").toLowerCase()+"). Open it instead of creating a duplicate.");
    return;
  }
 const brief=cleanProposalBrief(opp.description);
 const sourceLine=brief?"I reviewed the project details, including: "+brief:"I reviewed your project listing and would like to clarify the exact scope before confirming the deliverables.";
 const text=(String(opp.title||"")+" "+brief).toLowerCase();
 const focus=text.includes("wordpress")?"I can help with the WordPress work, checking the current setup, confirming the required pages or fixes, and testing the result.":text.includes("seo")?"I can help review the target pages and keywords, identify practical SEO improvements, and provide a prioritized implementation report.":text.includes("video")||text.includes("editor")?"I can help plan the edit around your brief, prepare polished video and social-media assets, and revise the result against your feedback.":text.includes("canva")||text.includes("graphic")||text.includes("thumbnail")?"I can create clean, on-brand visual assets and provide review-ready designs in the agreed formats.":text.includes("excel")||text.includes("data")?"I can organize and validate the data, apply the requested spreadsheet structure, and check the finished file for consistency.":text.includes("article")||text.includes("writing")?"I can prepare clear, audience-focused written content following your topic, tone and formatting requirements.":"I can review the requirements, propose a practical workflow, and deliver the agreed work in reviewable stages.";
 const contactText=[opp.description,opp.notes].filter(Boolean).join("\n");
 const inferred=inferContactDetails(contactText,"");
 const contactEmail=String(inferred.email||"").trim();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)){
   toast("No verified public client email was found. No proposal was created. The listing remains in Opportunities for contact research.");
   return;
 }
 const applicationUrl=getOpportunityApplicationRoute(opp,inferred), contactMethod="Verified public email found on source page", eligibilityNote=inferred.eligibilityNote;
 
 const record={id:id(),opportunityId:opp.id,clientEmail:contactEmail,applicationUrl,contactMethod,title:"Proposal: "+opp.title,body:`Hello ${opp.client||"there"},

${sourceLine}

${focus}

My proposed approach:
1. Confirm the scope, deliverables, format and acceptance criteria.
2. Agree on the price, milestones and deadline before work starts.
3. Complete the work and share a review version for your feedback.
4. Make the agreed revisions and deliver the final files.

I can share relevant samples if helpful. I would be happy to confirm a fair quote and delivery schedule after reviewing the full requirements.

Could you share the expected deliverables, deadline and any reference examples?

Best regards
Sanjiv Sinha`,status:"Draft — not sent",createdAt:new Date().toISOString()};
 if(cloudMode){
   const saved=await api("/api/proposals",{method:"POST",body:JSON.stringify(toCloud("proposals",record))});
   db.proposals.unshift({...record,...fromCloud("proposals",saved),applicationUrl:record.applicationUrl,contactMethod:record.contactMethod});
   save();
   go("proposals");
   toast("Proposal draft saved. Nothing was sent.");
   try{await patchRecord("opportunities",opp,{status:"Proposal drafted"});}
   catch(error){console.warn("Proposal saved, but opportunity status could not be updated:",error);toast("Draft saved. Opportunity status update failed; you can still view the proposal.");}
    const savedProposal=db.proposals.find(p=>p.id===record.id);
    // Sending is always manual. Draft creation never triggers Gmail sending.
 }else{
   db.proposals.unshift(record);opp.status="Proposal drafted";save();go("proposals");toast("Proposal draft created. Nothing was sent.");
 }
}
async function generateEligibleDrafts(){
 if(!cloudMode){toast("Sign in to the cloud workspace first.");return;}
 const button=$("generate-drafts");if(button){button.disabled=true;button.textContent="Checking project contacts…";}
 let checked=0,contactErrors=0;
 try{
  const existing=new Set(db.proposals.map(p=>p.opportunityId).filter(Boolean));
  const candidates=db.opportunities.filter(o=>{
   if(existing.has(o.id)||!o.url)return false;
   const text=[o.title,o.description,o.notes].filter(Boolean).join("\n");
   return /\b(hiring|looking for|seeking|freelance|freelancer|project|need(?:s|ing)?|wanted|job|contract|apply|editor|developer|designer|wordpress|seo|video|social media|thumbnail|graphic|excel|data entry|writer|content)\b/i.test(text)
    && !/\b(Not Eligible|Closed|Won)\b/i.test(String(o.status||""));
  }).slice(0,10);
  for(const opportunity of candidates){
   try{
    const result=await api("/api/opportunities/"+encodeURIComponent(opportunity.id)+"/contact-review",{method:"POST",body:"{}"});
    opportunity.description=result.description||opportunity.description;
    opportunity.notes=result.notes||opportunity.notes;
    checked++;
   }catch(error){contactErrors++;console.warn("Contact review failed for "+opportunity.id,error);}
   if(button)button.textContent="Checked "+checked+" project contacts…";
  }
  save();
  const eligible=db.opportunities.filter(o=>{
   const sourceText=[o.title,o.description,o.notes].filter(Boolean).join("\n");
   const contact=inferContactDetails([o.description,o.notes].filter(Boolean).join("\n"),"");
   const validEmail=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(contact.email||"").trim());
   const relevant=/\b(hiring|looking for|seeking|freelance|freelancer|project|need(?:s|ing)?|wanted|job|contract|apply|editor|developer|designer|wordpress|seo|video|social media|thumbnail|graphic|excel|data entry|writer|content)\b/i.test(sourceText);
   const excluded=/\b(Not Eligible|Closed|Won)\b/i.test(String(o.status||"")) ||
    /full[- ]time\b/i.test(sourceText) && !/freelance|project[- ]based|independent contractor|contract\b/i.test(sourceText);
   return !existing.has(o.id)&&validEmail&&relevant&&!excluded;
  }).slice(0,20);
  if(!eligible.length){
   render();
   toast("Checked "+checked+" listings. No explicit client email invitations were verified, so no proposals were created."+(contactErrors?" "+contactErrors+" contact checks failed.":""));
   return;
  }
  if(button)button.textContent="Generating drafts…";
  let created=0,failed=0;
  for(const opportunity of eligible){
   try{const before=db.proposals.length;await draftProposal(opportunity,{draftOnly:true});if(db.proposals.length>before){created++;existing.add(opportunity.id);}else failed++;}
   catch(error){failed++;console.warn("Draft generation failed for "+opportunity.id,error);}
  }
  render();
  toast("Checked "+checked+" listings; "+created+" verified proposals created; "+failed+" skipped or failed. No emails were sent.");
 }catch(error){toast("Draft generation stopped: "+error.message);}
 finally{if(button){button.disabled=false;button.textContent="Generate eligible drafts";}}
}
$("generate-drafts")?.addEventListener("click",generateEligibleDrafts);
async function openScheduleProposal(p){
 if(!cloudMode){toast("Sign in to the cloud workspace first.");return;}
 let slot;
 try{slot=await api("/api/proposals/next-slot");}
 catch(error){toast("Could not calculate the next available sending time: "+error.message);return;}
 const nextAvailable=new Date(slot.nextAvailableAt);
 const localValue=new Date(nextAvailable.getTime()-nextAvailable.getTimezoneOffset()*60000).toISOString().slice(0,16);
 $("modal-body").innerHTML='<div class="eyebrow">SCHEDULE PROPOSAL EMAIL</div><h2 id="modal-title">'+esc(p.title)+'</h2><p class="helper">The next available sending time is filled in automatically. You can move it later, but not earlier. Emails remain at least one hour apart. Maximum 10 emails in a rolling 24 hours.</p><label>Recipient email<input id="schedule-to" type="email" value="'+esc(p.clientEmail||"")+'" required></label><label>Subject<input id="schedule-subject" maxlength="240" value="'+esc(p.title||"Proposal")+'" required></label><label>Message<textarea id="schedule-body" rows="8" required>'+esc(p.body||"")+'</textarea></label><label>Send at (auto-set; you may move it later)<input id="schedule-at" type="datetime-local" min="'+localValue+'" value="'+localValue+'" required></label><div class="form-actions"><button class="secondary-btn" id="cancel-schedule" type="button">Cancel</button><button class="primary-btn" id="confirm-schedule" type="button">Schedule email</button></div>';
 $("modal").classList.add("open");$("modal").setAttribute("aria-hidden","false");$("cancel-schedule").onclick=closeModal;
 $("confirm-schedule").onclick=async()=>{
  const button=$("confirm-schedule");button.disabled=true;button.textContent="Scheduling…";
  try{
   const chosen=new Date($("schedule-at").value);
   if(!Number.isFinite(chosen.getTime()))throw new Error("Choose a valid send time.");
   const scheduledAt=new Date(Math.max(chosen.getTime(),nextAvailable.getTime())).toISOString();
   const result=await api("/api/proposals/"+encodeURIComponent(p.id)+"/schedule",{method:"POST",body:JSON.stringify({to:$("schedule-to").value,subject:$("schedule-subject").value,body:$("schedule-body").value,scheduledAt})});
   p.status="Scheduled";p.clientEmail=$("schedule-to").value.trim();p.scheduledAt=result.scheduledAt||scheduledAt;p.body=$("schedule-body").value;
   closeModal();
   try{const latest=await api("/api/proposals");db.proposals=latest.map(row=>fromCloud("proposals",row));}
   catch(syncError){console.warn("Scheduled proposal refresh skipped; showing confirmed local schedule:",syncError?.message||syncError);}
   render();toast("Email scheduled for "+dateTime(p.scheduledAt)+". It moved to Scheduled emails.");await refreshActivity();
  }catch(error){toast(error.message);button.disabled=false;button.textContent="Schedule email";}
 };
}
document.addEventListener("click",async e=>{const b=e.target.closest("[data-action]");if(!b)return;const {action:a,id:key}=b.dataset;b.disabled=true;try{
 if(a==="refresh-activity"){await refreshActivity();toast("Activity refreshed.");}
  if(a==="check-client-replies"){
  if(!cloudMode){toast("Sign in to the cloud workspace first.");return;}
  const original=b.textContent;b.textContent="Checking Gmail…";
  try{
   const result=await api("/api/gmail/check-replies",{method:"POST",body:"{}"});
   const latest=await api("/api/proposals");
   db.proposals=latest.map(row=>fromCloud("proposals",row));
   render();
   toast("Gmail checked: "+result.checked+" sent proposals scanned; "+result.repliesFound+" client replies; "+(result.bouncesFound||0)+" bounced emails.");
  }catch(error){toast("Could not check replies: "+error.message);}
  finally{b.textContent=original;b.disabled=false;}
 }
 if(a==="bulk-refresh-contacts"){
  if(!cloudMode){toast("Sign in to the cloud workspace first.");return;}
  if(!confirm("Recheck every saved opportunity that has an original source URL? This may take several minutes and use your web-extraction quota."))return;
  const original=b.textContent;b.disabled=true;b.textContent="Refreshing…";
  let offset=0,checked=0,found=0,sentNow=0,sendBlocked=0,done=false;
  try{
   while(!done){
    const batch=await api("/api/opportunities/contact-refresh-batch",{method:"POST",body:JSON.stringify({offset})});
    checked+=Number(batch.checked||0);found+=Number(batch.found||0);offset=Number(batch.nextOffset||offset);done=Boolean(batch.done);
    for(const item of batch.results||[]){const opp=db.opportunities.find(o=>o.id===item.id);if(opp){if(item.description)opp.description=item.description;if(item.notes)opp.notes=item.notes;}}
    b.textContent="Checked "+checked+"…";
    if(!batch.checked&&!done)throw new Error("Refresh stopped before all opportunities were checked.");
   }
   save();
    hydrateProposalContacts();
    // Existing opportunities may gain a verified invitation email during refresh.
    // Create their proposal automatically before attempting any sends.
    const outreach=await autoCreateInvitedProposals(db.opportunities);
        render();
    toast("Refresh complete: "+checked+" checked; "+found+" contacts found; "+outreach.created+" invited proposal drafts created. No emails were sent.");
  }catch(error){save();toast("Stopped after "+checked+" checks: "+error.message);}
  finally{b.textContent=original;b.disabled=false;}
 }
 if(a==="copy-reply-draft"){const p=db.proposals.find(x=>x.id===key);if(p?.replyDraftBody){try{await navigator.clipboard.writeText(p.replyDraftBody);toast("Reply draft copied. Nothing was sent.");}catch{toast("Could not copy reply draft in this browser.");}}}
  if(a==="draft"){const o=db.opportunities.find(x=>x.id===key);if(o)await draftProposal(o)}
 if(a==="source"){const o=db.opportunities.find(x=>x.id===key);if(o?.url)window.open(o.url,"_blank","noopener");else toast("No source URL was saved.")}
 if(a==="application-route"){const p=db.proposals.find(x=>x.id===key);if(p?.applicationUrl&&isUsableApplicationRoute(p.applicationUrl))window.open(p.applicationUrl,"_blank","noopener");else toast("No verified application page is available for this draft.");}
  if(a==="refresh-contact"){const o=db.opportunities.find(x=>x.id===key);if(o){
    let status=b.parentElement.querySelector("[data-contact-status]");
    if(!status){status=document.createElement("span");status.dataset.contactStatus="";status.className="helper";b.insertAdjacentElement("afterend",status);}
    b.textContent="Checking…";status.textContent="Reading the original project page…";
    try{
     const result=await api("/api/opportunities/"+encodeURIComponent(o.id)+"/contact-review",{method:"POST",body:"{}"});
     o.description=result.description||o.description;o.notes=result.notes||o.notes;
     for(const p of db.proposals.filter(item=>item.opportunityId===o.id)){
      const details=inferContactDetails([o.description,o.notes].join("\n"),p.contactMethod,p.clientEmail,p.applicationUrl);
      p.clientEmail=details.email;p.applicationUrl=details.applicationUrl;p.contactMethod=details.contactMethod;
      if(cloudMode)await patchRecord("proposals",p,{clientEmail:p.clientEmail,applicationUrl:p.applicationUrl,contactMethod:p.contactMethod});
     }
     save();
     // Contact refresh updates records only; it never sends email.
      const refreshedButton=[...document.querySelectorAll('[data-action="refresh-contact"]')].find(el=>el.dataset.id===o.id);
     if(refreshedButton){status=refreshedButton.parentElement.querySelector("[data-contact-status]");if(!status){status=document.createElement("span");status.dataset.contactStatus="";status.className="helper";refreshedButton.insertAdjacentElement("afterend",status);}}
     status.textContent=result.email?"Email found: "+result.email:result.applicationUrl?"Application link found. Open the original listing to apply.":"Page checked, but no public email or application link was available. The listing may require an on-platform application.";
     toast(result.email?"Client email found and saved.":result.applicationUrl?"Application link found and saved.":"Page checked; no public email/application link was found.");
    }catch(error){status.textContent="Contact check failed: "+error.message;toast("Contact check failed: "+error.message);}
    finally{b.textContent="Refresh contact details";}
   }}if(a==="delete-opportunity"||a==="delete-client"){const kind=a==="delete-opportunity"?"opportunities":"clients",x=db[kind].find(v=>v.id===key);if(x&&confirm("Delete this record?"))await deleteRecord(kind,x)}
 if(a==="status"){const o=db.opportunities.find(x=>x.id===key);if(o){const opts=["New","Shortlisted","Proposal drafted","Won","Closed"];await patchRecord("opportunities",o,{status:opts[(opts.indexOf(o.status)+1)%opts.length]})}}
 if(a==="send-proposal"){const p=db.proposals.find(x=>x.id===key);if(p)openSendProposal(p)}
 if(a==="schedule-proposal"){const p=db.proposals.find(x=>x.id===key);if(p)openScheduleProposal(p)}
 if(a==="not-interested"){
  const p=db.proposals.find(x=>x.id===key);
  if(p&&!p.sentAt&&p.status!=="Sent"&&p.status!=="Scheduled"&&confirm("Hide this proposal? It will be marked Not Interested and removed from the active proposal list. It will not be emailed.")){
   await api("/api/proposals/"+encodeURIComponent(p.id)+"/not-interested",{method:"POST",body:"{}"});
   p.status="Not Interested";render();toast("Proposal hidden and marked Not Interested.");await refreshActivity();
  }
 }

 if(a==="view-proposal"){const p=db.proposals.find(x=>x.id===key);if(p){const relatedOpp=db.opportunities.find(o=>o.id===p.opportunityId);const contactText=[relatedOpp?.description,relatedOpp?.notes].filter(Boolean).join("\n");const methodLine=contactText.match(/Contact method \(from source page\):\s*([^\n]+)/i);const eligibilityLine=contactText.match(/Eligibility review:\s*([^\n]+)/i);const plainCommentRequest=/\b(portfolio|sample work|work samples|samples)\b.{0,180}\b(comment|comments)\b|\b(comment|comments)\b.{0,180}\b(portfolio|sample work|work samples|samples)\b|\b(drop|post|share|leave)\b.{0,100}\b(in|under|below)\s+(the\s+)?comments?\b/i.test(contactText);const plainPrivateRequest=/\b(send|message|dm|pm|contact)\b.{0,100}\b(private message|inbox|pm|dm)\b|\b(private message|inbox)\b.{0,100}\b(send|message|contact)\b/i.test(contactText);const inferred=inferContactDetails(contactText,p.contactMethod,p.clientEmail,p.applicationUrl);const eligibilityNote=eligibilityLine?.[1]||inferred.eligibilityNote;const contactMethod=methodLine?.[1]||inferred.contactMethod;const outreachDraft=/comments?/.test(contactMethod.toLowerCase())?`Hello! I'm interested in helping with your project. I can share my portfolio and relevant sample work for your review: [Insert portfolio link]. I'd be happy to discuss the project scope, timeline and a budget-friendly rate. Thank you!`:/private message|\bpm\b|\bdm\b/i.test(contactMethod.toLowerCase())?`Hello! I saw your project listing and would be interested in discussing how I can help. I can share my portfolio and relevant sample work here: [Insert portfolio link]. Could you please share the project scope, expected timeline and budget range? Thank you!`:"";const applyLink=isUsableApplicationRoute(p.applicationUrl)?p.applicationUrl:"";$("modal-body").innerHTML=`<div class="eyebrow">PROPOSAL DRAFT</div><h2 id="modal-title">${esc(p.title)}</h2><p class="helper">Status: ${esc(p.status)}. This draft has not been emailed.</p><div class="notice"><strong>Contact method:</strong> ${esc(contactMethod||"Not found in saved listing — open the original source and check its instructions")}<br><strong>Email:</strong> ${p.clientEmail?esc(p.clientEmail):"Not found in saved project details"}<br>${eligibilityNote?`<strong>Eligibility review:</strong> ${esc(eligibilityNote)}<br>`:""}<strong>Contact destination:</strong> ${p.clientEmail?esc(p.clientEmail):"No email address was found in the extracted project details."}<br><strong>Application page:</strong> ${applyLink?`<a href="${esc(applyLink)}" target="_blank" rel="noopener noreferrer">Open application page</a>`:relatedOpp?.url?`<a href="${esc(relatedOpp.url)}" target="_blank" rel="noopener noreferrer">Open original listing and check application instructions</a>`:"No application link was extracted; review the source listing."}</div>${outreachDraft?`<h3>Contact message draft</h3><p class="helper">Use this message only if it matches the client's instructions. Add your real portfolio link before posting or messaging.</p><pre class="proposal-text" id="outreach-draft">${esc(outreachDraft)}</pre>`:""}<h3>Project proposal</h3><pre class="proposal-text">${esc(p.body)}</pre><div class="form-actions">${outreachDraft?`<button class="secondary-btn" id="copy-outreach">Copy contact message</button>`:""}<button class="secondary-btn" id="copy-proposal">Copy proposal</button><button class="primary-btn" id="close-proposal">Close</button></div>`;$("modal").classList.add("open");$("modal").setAttribute("aria-hidden","false");$("close-proposal").onclick=closeModal;if(outreachDraft)$("copy-outreach").onclick=()=>navigator.clipboard?.writeText(outreachDraft).then(()=>toast("Copied contact message. Nothing was sent."),()=>toast("Copy unavailable in this browser."));$("copy-proposal").onclick=()=>navigator.clipboard?.writeText(p.body).then(()=>toast("Copied proposal text."),()=>toast("Copy unavailable in this browser."))}}
 if(a==="project-plan"){const p=db.projects.find(x=>x.id===key);if(p)await openProjectPlan(p)}
 if(a==="project-status"){const p=db.projects.find(x=>x.id===key);if(p){const s=["Not started","Client approved","In progress","Review","Delivered","Completed"];await patchRecord("projects",p,{status:s[(s.indexOf(p.status)+1)%s.length]})}}
 if(a==="approve-project"){const p=db.proposals.find(x=>x.id===key);if(p&&p.replyReceivedAt&&p.replyClassification==="positive"&&cloudMode)openProjectApproval(p);else toast("This reply is not classified as positive. Review the message manually first.");}
  if(a==="razorpay-link"){
   const p=db.payments.find(x=>x.id===key);if(!p||!cloudMode){toast("Sign in to the cloud workspace first.");return;}
   const original=b.textContent;b.textContent="Creating link…";
   try{const result=await api("/api/payments/"+encodeURIComponent(p.id)+"/razorpay-link",{method:"POST",body:"{}"});p.paymentLinkId=result.id;p.paymentLinkUrl=result.short_url;save();await refreshActivity();toast("Razorpay payment link is ready. Use Open payment link in the payment record.");}
   catch(error){toast(error.message);}finally{b.textContent=original;}
  }
  if(a==="payment-toggle"){const p=db.payments.find(x=>x.id===key);if(p)await patchRecord("payments",p,{status:p.status==="Paid"?"Pending":"Paid"})}
 }catch(error){toast(error.message)}finally{b.disabled=false}});
$("opportunity-search").addEventListener("input",render);$("opportunity-filter").addEventListener("change",render);
async function refreshBusinessLeads(){
 if(!cloudMode)return;
 const status=$("business-discovery-status");
 try{
  const data=await api("/api/businesses");
  const rows=Array.isArray(data.businesses)?data.businesses:[];
  const s=data.summary||{};
  const put=(id,value)=>{const el=$(id);if(el)el.textContent=String(value||0)};
  put("count-business-leads",rows.length);
  put("business-stat-discovered",s.discovered);put("business-stat-qualified",s.qualified);put("business-stat-drafts",s.outreachDrafts);put("business-stat-interested",s.interested);put("business-stat-aeo",s.aeoNeedsWork);
  put("overview-business-discovered",s.discovered);put("overview-business-qualified",s.qualified);put("overview-business-drafts",s.outreachDrafts);put("overview-business-interested",s.interested);put("overview-business-aeo",s.aeoNeedsWork);put("overview-business-email-sent",s.emailSent);put("overview-business-email-failed",s.emailFailed);put("overview-business-email-pending",s.emailPending);put("overview-business-form-approved",s.contactFormsApproved);put("overview-business-form-submitted",s.contactFormsSubmitted);put("overview-business-form-uncertain",s.contactFormsUncertain);
  const list=$("business-leads-list");if(!list)return;
  list.innerHTML=rows.length?rows.map(row=>{
   let findings=[];try{findings=JSON.parse(row.findings_json||"[]")}catch{}
   let aeoFindings=[];try{aeoFindings=JSON.parse(row.aeo_findings_json||"[]")}catch{} let contactForms=[];try{contactForms=JSON.parse(row.contact_forms_json||"[]")}catch{} let latestReply={};try{latestReply=JSON.parse(row.latest_reply_details||"{}")}catch{} const replySummary=row.latest_reply_status?" · Client reply ("+String(row.latest_reply_status)+")"+(latestReply.snippet?": "+String(latestReply.snippet):""):row.latest_bounce_status?" · Email bounced":""; let whatsappDetails={};try{whatsappDetails=JSON.parse(row.latest_whatsapp_details||"{}")}catch{} const whatsappSummary=row.latest_whatsapp_status?" · WhatsApp "+String(whatsappDetails.delivery?.status||row.latest_whatsapp_status):""; const facts=[findings.slice(0,3).map(f=>f.label).join(" · "),aeoFindings.slice(0,3).map(f=>"AEO: "+f.label).join(" · ")].filter(Boolean).join(" · ")||"No confirmed homepage issue; manual review needed.";
   const score=Number(row.audit_score||0);
   const leadStatus=String(row.status||"").toLowerCase();
   const actions=`<a class="small-btn" href="${esc(row.website_url)}" target="_blank" rel="noopener noreferrer">Open website</a>`+(!["interested","won","not_a_fit"].includes(leadStatus)?action("Mark interested","business-mark-interested",row.id):"")+((["interested","won"].includes(leadStatus)&&!row.converted_project_id)?action("Start project","business-convert-project",row.id,"primary"):"")+(row.converted_project_id?`<span class="tag">Project created</span>`:"")+(row.phone_number?action("WhatsApp draft","business-whatsapp-draft",row.id):"")+(row.contact_url?`<a class="small-btn" href="${esc(row.contact_url)}" target="_blank" rel="noopener noreferrer">${contactForms.length?"Review contact form":"Contact page"}</a>`:"")+(contactForms.some(f=>f.readyForOwnerReview&&f.method==="post")?action("Prepare form","business-form-queue",row.id):"")+(row.email_send_state==="uncertain"?action("Reconcile email","business-email-reconcile",row.id):"")+action("Re-audit","business-audit",row.id)+action("Prepare outreach draft","business-draft",row.id,"primary");
   return card(row.business_name,row.problem_summary||facts,row.market+" · "+row.segment.replace("_"," ")+" · Website issue score "+score+ " · SEO readiness "+Number(row.seo_score||0)+"/100 · AEO readiness "+Number(row.aeo_score||0)+"/100"+(row.public_email?" · "+row.public_email:"")+(row.phone_number?" · WhatsApp/phone "+row.phone_number:"")+(contactForms.length?" · "+contactForms.length+" contact form(s) detected":"")+(Number(row.whatsapp_opt_in)===1?" · WhatsApp opt-in verified":"")+(row.email_send_state==="uncertain"?" · Email send needs reconciliation":row.email_send_state==="pending"?" · Email send in progress":row.email_send_state==="accepted"?" · Email sent":"")+replySummary+whatsappSummary,actions,row.status||"Discovered");
  }).join(""):'<div class="empty">No businesses found yet. Run discovery to build the first qualified list.</div>';
  await refreshContactFormSubmissions();
  if(status)status.textContent=rows.length+" business records loaded. Review each audit finding before outreach.";
 }catch(error){if(status)status.textContent="Could not load business leads: "+error.message;}
}
async function refreshIntegrationStatus(){
 if(!cloudMode)return;
 const set=(id,value)=>{const el=$(id);if(el)el.textContent=value;};
 try{
  const data=await api("/api/integrations/status");
  set("integration-search-status",data.discovery?.ready?"Ready · "+data.discovery.provider:"Unavailable");
  const gmail=data.gmail||{};
  set("integration-gmail-status",gmail.connected?"Connected · "+(gmail.account||"owner account"):gmail.oauthConfigured?"OAuth ready · Gmail not connected":"Needs Google OAuth setup");
  const whatsapp=data.whatsapp||{};
  set("integration-whatsapp-status",whatsapp.sendConfigured?(whatsapp.webhookConfigured?"Sending and receipts configured":"Sending configured · webhook setup needed"):"Needs Meta token, phone ID and approved template");
  const razorpay=data.razorpay||{};
  set("integration-razorpay-status",razorpay.apiConfigured?(razorpay.webhookConfigured?"API and webhook configured":"API ready · webhook secret needed"):"Needs Razorpay API credentials");
 }catch(error){
  set("integration-search-status","Could not check status");
  set("integration-gmail-status",error.message);
  set("integration-whatsapp-status","Unavailable");
  set("integration-razorpay-status","Unavailable");
 }
}
$("refresh-integration-status")?.addEventListener("click",refreshIntegrationStatus);
async function refreshContactFormSubmissions(){
 if(!cloudMode)return;
 const list=$("contact-form-submissions-list");if(!list)return;
 try{
  const data=await api("/api/contact-form-submissions");
  const rows=Array.isArray(data.submissions)?data.submissions:[];
  const labels={owner_approved:"Queued · not sent",submitting:"Processing",submitted:"Confirmed submitted",rejected:"Rejected",uncertain:"Needs review · outcome uncertain",owner_confirmed_not_submitted:"Owner confirmed not submitted"};
  list.innerHTML=rows.length?rows.map(row=>{
   const state=labels[row.status]||"Status needs review";
   const action=row.status==="uncertain"?'<button class="small-btn" type="button" data-form-reconcile="'+esc(row.business_id)+'" data-submission-id="'+esc(row.id)+'">Reconcile: confirm not submitted</button>':"";
   return '<article class="item-card"><div class="item-top"><strong>'+esc(row.business_name||"Business")+'</strong><span class="tag">'+esc(state)+'</span></div><p>Created: '+esc(dateTime(row.created_at))+'</p><p>Form page: '+esc(row.form_page_url||"Not recorded")+'</p><p>Destination: '+esc(row.action_url||"Not recorded")+'</p><div class="item-actions">'+action+'</div></article>';
  }).join("") :'<div class="item-card"><p>No contact-form plans have been queued.</p></div>';
 }catch(error){list.innerHTML='<div class="item-card"><p>Could not load contact-form activity: '+esc(error.message)+'</p></div>';}
}
$("refresh-contact-form-submissions")?.addEventListener("click",refreshContactFormSubmissions);
$("contact-form-submissions-list")?.addEventListener("click",async event=>{
 const button=event.target.closest("[data-form-reconcile]");if(!button)return;
 const businessId=button.dataset.formReconcile,submissionId=button.dataset.submissionId;
 if(!confirm("Only continue after checking the business website and confirming this form was NOT submitted. This releases its duplicate-protection lock. Continue?"))return;
 button.disabled=true;
 try{
  await api("/api/businesses/"+encodeURIComponent(businessId)+"/contact-form-reconcile",{method:"POST",body:JSON.stringify({submissionId,confirmedNotSubmitted:true})});
  toast("Contact-form attempt marked not submitted after your confirmation.");
  await refreshContactFormSubmissions();await refreshBusinessLeads();
 }catch(error){toast(error.message);button.disabled=false;}
});
async function runBusinessDiscovery(){
 const button=$("run-business-discovery"),status=$("business-discovery-status");
 if(!cloudMode){
  if(status)status.textContent="Secure cloud connection required. Enter your owner password to continue.";
  await connectCloudWorkspace();
  if(!cloudMode || !sessionToken){
   if(status)status.textContent="Not connected. Tap Find and audit businesses again after signing in.";
   return;
  }
 }
 const market=$("business-market")?.value||"both",segment=$("business-segments")?.value||"both";
 const segments=segment==="both"?["home_services","coaching"]:[segment];
 button.disabled=true;button.textContent="Searching and auditing…";
 if(status)status.textContent="Searching public business websites and checking candidate homepages. This may take a minute.";
 try{
  const result=await api("/api/business-discovery/run",{method:"POST",body:JSON.stringify({market,segments})});
  if(status)status.textContent="Discovery finished: "+result.businessesFound+" candidates found, "+result.websitesAudited+" websites audited, "+result.leadsSaved+" leads saved.";
  await refreshBusinessLeads();await refreshActivity();
 }catch(error){if(status)status.textContent="Discovery failed: "+error.message;toast(error.message);}
 finally{button.disabled=false;button.textContent="Find and audit businesses";}
}
$("run-business-discovery")?.addEventListener("click",runBusinessDiscovery);
$("refresh-business-leads")?.addEventListener("click",refreshBusinessLeads);
document.querySelector('[data-view="business-discovery"]')?.addEventListener("click",()=>refreshBusinessLeads());
$("business-leads-list")?.addEventListener("click",async event=>{
 const button=event.target.closest("[data-action]");if(!button)return;
 const id=button.dataset.id,actionName=button.dataset.action;
 button.disabled=true;
 try{
  if(actionName==="business-mark-interested"){
    if(!confirm("Confirm that this business has replied positively or explicitly expressed interest? Do not mark cold prospects as interested."))return;
    await api("/api/businesses/"+encodeURIComponent(id)+"/status",{method:"PATCH",body:JSON.stringify({status:"interested"})});
    toast("Lead marked interested. You can create a project only after the client agrees to price, deadline and scope.");
    await refreshBusinessLeads();
  }else if(actionName==="business-convert-project"){
    const data=await api("/api/businesses");
    const lead=(data.businesses||[]).find(x=>x.id===id);
    if(!lead)throw new Error("Business lead not found. Refresh the list.");
    if(!["interested","won"].includes(String(lead.status||"").toLowerCase()))throw new Error("Mark this lead as interested only after the client responds positively.");
    if(lead.converted_project_id)throw new Error("A project has already been created for this business.");
    const defaultName=String(lead.business_name||"Client project")+" — "+String(lead.recommended_offer||"Website improvement").slice(0,90);
    const suggestedScope=["Service discussed: "+String(lead.recommended_offer||"Confirm the agreed service with the client."),"Observed website issue: "+String(lead.problem_summary||"Confirm the specific website issues and requested outcomes."),"Confirm exact deliverables, exclusions, access requirements and acceptance criteria with the client before approval."].join("\n\n");
    $("modal-body").innerHTML='<div class="eyebrow">CLIENT ONBOARDING · OWNER APPROVAL</div><h2 id="modal-title">Start an approved client project</h2><p class="helper">Only continue after the client has accepted the work and agreed the exact price, deadline and scope. This creates a project workspace, task plan and pending payment record. It does not send an invoice or payment link.</p><form id="business-convert-project-form" class="entry-form"><label>Project name *<input name="name" required maxlength="160" value="'+esc(defaultName)+'"></label><label>Client name *<input name="clientName" required maxlength="160" value="'+esc(lead.business_name||"")+'"></label><label>Client email (optional)<input name="clientEmail" type="email" value="'+esc(lead.public_email||"")+'"></label><label>Agreed project price (₹) *<input name="amount" type="number" min="1" max="100000000" step="0.01" required placeholder="Enter the amount agreed with the client"></label><label>Agreed delivery deadline *<input name="dueDate" type="date" required></label><label>Agreed scope and deliverables *<textarea name="scope" rows="6" maxlength="10000" required>'+esc(suggestedScope)+'</textarea></label><label class="checkbox-row"><input type="checkbox" name="approved" required> I confirm the client accepted this project and the price, deadline and scope above are agreed.</label><div class="form-actions"><button type="button" class="secondary-btn" id="cancel-business-project">Cancel</button><button type="submit" class="primary-btn">Create project and task plan</button></div><p class="helper" id="business-project-status"></p></form>';
    $("modal").classList.add("open");$("modal").setAttribute("aria-hidden","false");
    $("cancel-business-project").onclick=closeModal;
    $("business-convert-project-form").onsubmit=async event=>{
      event.preventDefault();
      const form=event.currentTarget,submit=form.querySelector('button[type="submit"]'),status=$("business-project-status");
      const values=Object.fromEntries(new FormData(form).entries());
      values.approved=form.elements.approved.checked===true;
      submit.disabled=true;submit.textContent="Creating project…";
      try{
        const result=await api("/api/businesses/"+encodeURIComponent(id)+"/convert-to-project",{method:"POST",body:JSON.stringify(values)});
        status.textContent=result.duplicate?"This business already has a project linked.":"Project created with "+result.taskCount+" planned tasks. A pending payment record was added; no payment link was sent.";
        submit.textContent="Project created";toast(result.duplicate?"Existing project found.":"Client project and task plan created.");
        await refreshBusinessLeads();await refreshActivity();
      }catch(error){status.textContent=error.message;submit.disabled=false;submit.textContent="Create project and task plan";toast(error.message);}
    };
  }else if(actionName==="business-email-reconcile"){
    if(!confirm("Open Gmail Sent and verify that this BusinessFix message was NOT sent. Only confirm if you have checked. Release the duplicate-send lock?"))return;
    await api("/api/businesses/"+encodeURIComponent(id)+"/email-reconcile",{method:"POST",body:JSON.stringify({confirmedNotSent:true})});
    toast("Email attempt reconciled. You can prepare a fresh draft and retry.");await refreshBusinessLeads();
   }else if(actionName==="business-form-queue"){
    const data=await api("/api/businesses");
    const lead=(data.businesses||[]).find(x=>x.id===id);
    if(!lead)throw new Error("Business lead not found. Refresh the list.");
    let forms=[];try{forms=JSON.parse(lead.contact_forms_json||"[]")}catch{}
    const formIndex=forms.findIndex(f=>f.readyForOwnerReview&&f.method==="post");
    if(formIndex<0)throw new Error("No safe same-origin POST contact form is ready. CAPTCHA, unsupported or blocked forms must be handled manually.");
    const form=forms[formIndex];
    const supported=new Set(["text","email","tel","textarea"]);
    if(!Array.isArray(form.fields)||!form.fields.length||form.fields.some(f=>!supported.has(f.type)))throw new Error("This form contains unsupported fields and must be completed manually.");
    const suggestedMessage="Hello, I reviewed your public website and noticed some possible improvements: "+String(lead.problem_summary||"website visibility and enquiry flow").slice(0,500)+". I can share a short, practical improvement plan covering SEO foundations and AEO (Answer Engine Optimization), which helps make business information clearer for AI answer engines alongside SEO. Would you be open to reviewing a brief proposal? Best regards, Sanjiv Sinha";
    const fieldMarkup=form.fields.map((field,i)=>{
      const name=String(field.name||"");
      const hint=String(field.labelHint||name);
      let value="";
      if(/^(name|your[-_ ]?name|full[-_ ]?name)$/i.test(name))value="Sanjiv Sinha";
      else if(/^(email|your[-_ ]?email|email[-_ ]?address)$/i.test(name))value="sanjivsinha06@gmail.com";
      else if(/message|enquiry|inquiry|comment|details/i.test(name))value=suggestedMessage;
      const idAttr="contact-form-field-"+i;
      const control=field.type==="textarea"?`<textarea id="${idAttr}" data-field-name="${esc(name)}" ${field.required?"required":""} rows="4">${esc(value)}</textarea>`:`<input id="${idAttr}" data-field-name="${esc(name)}" type="${field.type}" value="${esc(value)}" ${field.required?"required":""}>`;
      return `<label>${esc(hint)}${control}</label>`;
    }).join("");
    $("modal-body").innerHTML='<div class="eyebrow">CONTACT FORM · OWNER REVIEW</div><h2>Review proposal before queueing</h2><p class="helper">Business: '+esc(lead.business_name)+' · Form page: <a href="'+esc(form.pageUrl)+'" target="_blank" rel="noopener noreferrer">open form page</a></p><p class="helper">Destination: '+esc(form.actionUrl)+' · Method: POST. This step saves an approved submission plan only; it does not submit the website form.</p><div class="form-grid">'+fieldMarkup+'</div><label>Lawful basis<select id="contact-form-lawful-basis"><option value="legitimate_interest">Legitimate interests (confirm your assessment)</option><option value="consent">Consent</option><option value="existing_relationship">Existing relationship</option><option value="other">Other documented lawful basis</option></select></label><label class="checkbox-row"><input type="checkbox" id="contact-form-lawful-confirm"> I have reviewed the applicable rules and confirm a lawful basis to contact this business.</label><label class="checkbox-row"><input type="checkbox" id="contact-form-owner-approve"> I reviewed the destination and every field and approve queueing this proposal.</label><p class="helper" id="contact-form-queue-status">CAPTCHA and unsupported fields are blocked. No automatic CAPTCHA solving or bypass is used.</p><div class="form-actions"><button class="primary-btn" id="queue-contact-form">Approve and queue (not send)</button><button class="secondary-btn" id="close-contact-form">Close</button></div>';
    $("modal").classList.add("open");$("modal").setAttribute("aria-hidden","false");
    $("close-contact-form").onclick=closeModal;
    $("queue-contact-form").onclick=async()=>{
      const status=$("contact-form-queue-status"),queueButton=$("queue-contact-form");
      if(!$("contact-form-owner-approve").checked||!$("contact-form-lawful-confirm").checked){status.textContent="Both owner approval and lawful-basis confirmation are required.";return;}
      const values={};$("modal-body").querySelectorAll("[data-field-name]").forEach(el=>{values[el.dataset.fieldName]=el.value;});
      queueButton.disabled=true;queueButton.textContent="Saving approved plan…";
      try{
        const queued=await api("/api/businesses/"+encodeURIComponent(id)+"/contact-form-queue",{method:"POST",body:JSON.stringify({formIndex,values,approved:true,lawfulBasisConfirmed:true,lawfulBasis:$("contact-form-lawful-basis").value,idempotencyKey:crypto.randomUUID()})});
        status.textContent="Queued successfully. No website form was submitted. Reference: "+queued.submissionId;
        queueButton.textContent="Queued (not sent)";toast("Approved contact-form plan saved. Nothing was submitted.");await refreshBusinessLeads();await refreshActivity();
      }catch(error){status.textContent=error.message;queueButton.disabled=false;queueButton.textContent="Approve and queue (not send)";toast(error.message);}
    };
   }else if(actionName==="business-audit"){
   const result=await api("/api/businesses/"+encodeURIComponent(id)+"/audit",{method:"POST",body:"{}"});
   toast("Website re-audited. Score: "+result.score);await refreshBusinessLeads();
  }else if(actionName==="business-whatsapp-draft"){
   const draft=await api("/api/businesses/"+encodeURIComponent(id)+"/whatsapp-draft",{method:"POST",body:"{}"});
   const digits=String(draft.phone||"").replace(/\D/g,"");
   const waUrl="https://wa.me/"+digits+"?text="+encodeURIComponent(draft.body);
   $("modal-body").innerHTML='<div class="eyebrow">WHATSAPP PROPOSAL · NOT SENT</div><h2>AI search and website improvement</h2><p class="helper">Recipient: '+esc(draft.phone||"No verified number")+'</p><pre class="proposal-text">'+esc(draft.body)+'</pre><div class="notice"><strong>Permission required.</strong> A publicly listed phone number is not WhatsApp marketing consent. Do not send unsolicited proposals. Use the chat link only where contact is lawful and appropriate.</div><div class="form-actions"><button class="primary-btn" id="open-business-wa" type="button" '+(draft.whatsappOptIn?'':'disabled')+'>Open WhatsApp</button><button class="secondary-btn" id="close-business-wa">Close</button></div><div class="form-grid"><label>Consent evidence (where/how permission was given)<input id="business-wa-consent-source" placeholder="e.g. Website opt-in form, date and wording"></label><label class="checkbox-row"><input id="business-wa-consent-confirm" type="checkbox"> I verified explicit WhatsApp opt-in for this number.</label></div><div class="form-actions"><button class="secondary-btn" id="save-business-wa-consent">Record verified opt-in</button>' + '<button class="secondary-btn" id="revoke-business-wa-consent" '+(draft.whatsappOptIn?'':'hidden')+'>Revoke WhatsApp opt-in</button>' + '<button class="primary-btn" id="send-business-wa-api" '+(draft.whatsappOptIn?'':'disabled')+'>Send approved WhatsApp template</button>' +'</div><p class="helper" id="business-wa-status">'+(draft.whatsappOptIn?"Opt-in already recorded. Sending still requires an approved Meta template and configured API credentials.":"API sending disabled until explicit opt-in is recorded.")+'</p>';
   $("modal").classList.add("open");$("modal").setAttribute("aria-hidden","false");
   $("close-business-wa").onclick=closeModal;$("open-business-wa").onclick=()=>{if(!$("open-business-wa").disabled)window.open(waUrl,"_blank","noopener,noreferrer");};
   $("save-business-wa-consent").onclick=async()=>{try{if(!$("business-wa-consent-confirm").checked)throw new Error("Confirm that explicit opt-in was verified.");await api("/api/businesses/"+encodeURIComponent(id)+"/whatsapp-consent",{method:"PATCH",body:JSON.stringify({optedIn:true,confirmed:true,consentSource:$("business-wa-consent-source").value})});$("business-wa-status").textContent="WhatsApp opt-in recorded. You may now use the approved-template API send option.";$("send-business-wa-api").disabled=false;$("open-business-wa").disabled=false;toast("WhatsApp opt-in recorded.");await refreshBusinessLeads();}catch(e){$("business-wa-status").textContent=e.message;toast(e.message);}};
   $("revoke-business-wa-consent").onclick=async()=>{if(!confirm("Record that this business has withdrawn WhatsApp permission?"))return;try{await api("/api/businesses/"+encodeURIComponent(id)+"/whatsapp-consent",{method:"PATCH",body:JSON.stringify({optedIn:false,confirmed:true,consentSource:"Owner revoked consent in dashboard"})});$("business-wa-status").textContent="WhatsApp permission withdrawn. API sending and chat launch are disabled.";$("send-business-wa-api").disabled=true;$("open-business-wa").disabled=true;$("revoke-business-wa-consent").hidden=true;toast("WhatsApp opt-in revoked.");await refreshBusinessLeads();}catch(e){$("business-wa-status").textContent=e.message;toast(e.message);}};
   $("send-business-wa-api").onclick=async()=>{if(!confirm("Send the approved WhatsApp marketing template to this opted-in business now?"))return;try{$("send-business-wa-api").disabled=true;const sent=await api("/api/businesses/"+encodeURIComponent(id)+"/whatsapp-send",{method:"POST",body:"{}"});$("business-wa-status").textContent="Meta accepted the message request. Message ID: "+(sent.messageId||"not returned");toast("WhatsApp message accepted by Meta.");await refreshBusinessLeads();}catch(e){$("business-wa-status").textContent=e.message;toast(e.message);}finally{$("send-business-wa-api").disabled=false;}};
   await refreshBusinessLeads();
  }else if(actionName==="business-draft"){
   const draft=await api("/api/businesses/"+encodeURIComponent(id)+"/outreach-draft",{method:"POST",body:"{}"});
   $("modal-body").innerHTML='<div class="eyebrow">BUSINESSFIX EMAIL · OWNER REVIEW</div><h2>'+esc(draft.subject)+'</h2><p class="helper">Recipient: '+esc(draft.recipient||"No public email found — email sending unavailable")+'</p><pre class="proposal-text">'+esc(draft.body)+'</pre><div class="notice"><strong>Not sent yet.</strong> A public email address is not automatically permission to send marketing. Verify the recipient, findings and applicable local marketing/privacy rules before sending.</div><div class="form-grid"><label class="checkbox-row"><input type="checkbox" id="business-email-lawful-basis"> I reviewed this recipient and confirm I have a lawful basis/required consent to contact this business.</label></div><p class="helper" id="business-email-status">Sending uses the connected sanjivsinha06@gmail.com account, with a one-email-per-hour and ten-per-day workspace limit.</p><div class="form-actions"><button class="secondary-btn" id="copy-business-draft">Copy draft</button><button class="primary-btn" id="send-business-email" '+(draft.recipient?'':'disabled')+'>Approve and send email</button><button class="secondary-btn" id="close-business-draft">Close</button></div>';
   $("modal").classList.add("open");$("modal").setAttribute("aria-hidden","false");
   $("close-business-draft").onclick=closeModal;
   $("copy-business-draft").onclick=()=>navigator.clipboard?.writeText(draft.body).then(()=>toast("Draft copied. Nothing was sent."),()=>toast("Copy unavailable in this browser."));
   $("send-business-email").onclick=async()=>{if(!$("business-email-lawful-basis").checked){$("business-email-status").textContent="Confirm the lawful basis/required consent before sending.";return;}if(!confirm("Send this reviewed proposal to "+draft.recipient+" from sanjivsinha06@gmail.com?"))return;const sendButton=$("send-business-email");sendButton.disabled=true;sendButton.textContent="Sending…";try{const sent=await api("/api/businesses/"+encodeURIComponent(id)+"/email-send",{method:"POST",body:JSON.stringify({draftId:draft.id,approved:true,lawfulBasisConfirmed:true})});$("business-email-status").textContent="Gmail accepted the email to "+sent.to+". Message ID: "+sent.messageId;sendButton.textContent="Email sent";toast("BusinessFix proposal accepted by Gmail.");await refreshBusinessLeads();await refreshActivity();}catch(error){$("business-email-status").textContent=error.message;sendButton.disabled=false;sendButton.textContent="Approve and send email";toast(error.message);}};
   await refreshBusinessLeads();
  }
 }catch(error){toast(error.message);}
 finally{button.disabled=false;}
});

async function initializeWorkspace(){
 authGate.classList.add("hidden");
 $("mode-pill").innerHTML="<i></i> Public preview · local browser data";
 render();
 const button=$("connect-cloud-workspace");
 if(button)button.textContent="Connect";
 if(!sessionToken)return;
 try{
  const status=await api("/auth/session");
  if(status.authenticated){await loadCloudWorkspace();return;}
 }catch(error){console.warn("Saved cloud session is no longer valid:",error.message);}
 sessionToken=null;sessionStorage.removeItem(TOKEN_KEY);
}
async function connectCloudWorkspace(){
 const button=$("connect-cloud-workspace");
 if(cloudMode){
  sessionToken=null;sessionStorage.removeItem(TOKEN_KEY);cloudMode=false;db=load();render();
  $("mode-pill").innerHTML="<i></i> Public preview · local browser data";
  document.querySelector(".sidebar-bottom strong").textContent="Local preview";
  document.querySelector(".sidebar-bottom small").textContent="Data saved in this browser";
  if(button)button.textContent="Connect";
  toast("Disconnected from cloud workspace.");
  return;
 }
 const password=window.prompt("Enter your BusinessFix owner password to connect the secure cloud workspace:");
 if(!password)return;
 if(button){button.disabled=true;button.textContent="Connecting…";}
 try{
  const response=await fetch(API_BASE+"/auth/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({password})});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.token)throw new Error(data.error||"Could not authenticate with the BusinessFix workspace.");
  sessionToken=data.token;sessionStorage.setItem(TOKEN_KEY,sessionToken);
  await loadCloudWorkspace();
 }catch(error){
  sessionToken=null;sessionStorage.removeItem(TOKEN_KEY);
  toast(error.message);
 }finally{if(button){button.disabled=false;if(!cloudMode)button.textContent="Connect";}}
}
$("connect-cloud-workspace")?.addEventListener("click",connectCloudWorkspace);
void initializeWorkspace();
