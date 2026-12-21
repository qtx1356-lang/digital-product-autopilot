const KEY="freelancepilot.workspace.v1";
const TOKEN_KEY="freelancepilot.session";
const API_BASE=location.hostname.endsWith(".workers.dev")?location.origin:"https://businessfix-ai-api.sanjivsinha06.workers.dev";
let sessionToken=null, cloudMode=false, projectStatusFilter="";
const $=id=>document.getElementById(id);
function setText(id,value){const element=$(id);if(element)element.textContent=value;}
function setHTML(id,value){const element=$(id);if(element)element.innerHTML=value;}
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
function toast(msg){const target=$("toast");if(!target){console.warn("Toast region is missing:",msg);return;}target.textContent=msg;target.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>target.classList.remove("show"),2300)}
async function api(path,options={}){const response=await fetch(API_BASE+path,{...options,headers:{"content-type":"application/json",...(sessionToken?{authorization:"Bearer "+sessionToken}:{}),...(options.headers||{})}});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||"Cloud request failed ("+response.status+")");return data}
function fromCloud(kind,r){if(kind==="opportunities")return{id:r.id,title:r.title,client:r.client_name||"",url:r.source_url||"",budget:r.budget??"",status:r.status||"New",description:r.description||"",notes:r.notes||"",createdAt:r.created_at};
 if(kind==="proposals")return{id:r.id,opportunityId:r.opportunity_id||"",clientEmail:r.client_email||"",applicationUrl:r.application_url||"",contactMethod:r.contact_method||"",title:r.subject||"Proposal",body:String(r.body||"").replace(/\[(?:Your name|your name)\]/g,"Sanjiv Sinha"),status:r.status||"Draft",sentAt:r.sent_at||"",scheduledAt:r.scheduled_at||"",replyReceivedAt:r.reply_received_at||"",replyFrom:r.reply_from||"",replySubject:r.reply_subject||"",replySnippet:r.reply_snippet||"",replyClassification:r.reply_classification||"needs_review",replyDraftSubject:r.reply_draft_subject||"",replyDraftBody:r.reply_draft_body||"",replyDraftMessageId:r.reply_draft_message_id||"",deliveryStatus:r.delivery_status||"unknown",deliveryError:r.delivery_error||"",createdAt:r.created_at};
 if(kind==="clients")return{id:r.id,name:r.name,email:r.email||"",website:r.website||"",notes:r.notes||"",createdAt:r.created_at};
 if(kind==="projects")return{id:r.id,name:r.name,client:r.client_name||"",amount:r.agreed_amount??"",due:r.due_date||"",status:r.status||"Not started",scope:r.scope||"",deliverable_url:r.deliverable_url||"",progress_notes:r.progress_notes||"",createdAt:r.created_at};
 return{id:r.id,projectId:r.project_id||"",name:r.invoice_number||r.project_id||r.client_name||"Payment",client:r.client_name||"",amount:r.amount??"",due:r.due_date||"",status:r.status||"Pending",paymentLinkId:r.razorpay_payment_link_id||"",paymentLinkUrl:r.payment_link_url||"",invoiceNumber:r.invoice_number||"",invoiceUrl:r.invoice_url||"",createdAt:r.created_at};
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
async function refreshAgentOverview(){
 if(!cloudMode)return;
 try{
  const data=await api("/api/agents/overview");
  const counts=data.counts||{};
  const map={queued:"queued",running:"running",waiting_approval:"waiting",completed:"completed",failed:"failed"};
  for(const [status,id] of Object.entries(map)){const target=$("agent-count-"+id);if(target)target.textContent=Number(counts[status]||0).toLocaleString();}
  const rows=Array.isArray(data.recent)?data.recent:[];
  const target=$("agent-task-rows");
  if(target)target.innerHTML=rows.length?rows.map(task=>{
   let summary="";
   try{
    const result=JSON.parse(task.result_json||"null");
    if(result&&Number.isFinite(Number(result.score)))summary='<div class="helper">Score '+Number(result.score)+'/100 · '+esc(result.fit||"")+' · '+esc(result.recommendedOffer||"")+' · '+esc(result.reasoningMode||"")+'</div>';
    else if(result?.businessesFound!==undefined)summary='<div class="helper">'+Number(result.businessesFound)+' businesses found · '+Number(result.leadsSaved||0)+' saved</div>';
    else if(result?.qualified!==undefined)summary='<div class="helper">'+(result.qualified?"Homepage verified":"Not qualified")+'</div>';
    else if(result?.recipient!==undefined)summary='<div class="helper">'+(result.recipient?"Draft recipient: "+esc(result.recipient):"Draft created without a verified recipient")+'</div>';
   }catch{}
   return '<tr><td>'+esc(task.agent_role)+'</td><td>'+esc(task.task_type)+summary+'</td><td><span class="status-pill">'+esc(task.status)+'</span></td><td>'+Number(task.attempt_count||0)+' / '+Number(task.max_attempts||3)+'</td><td>'+esc(task.updated_at?date(task.updated_at):"—")+(task.error_message?'<div class="helper">'+esc(task.error_message)+'</div>':"")+'</td></tr>';
  }).join(""):'<tr><td colspan="5" class="empty">No agent tasks yet. Run an agent cycle to start the pipeline.</td></tr>';
  const pending=Array.isArray(data.pendingApprovals)?data.pendingApprovals:[];
  const approvedActions=Array.isArray(data.approvedActions)?data.approvedActions:[];
  const executionAttention=Array.isArray(data.executionAttention)?data.executionAttention:[];
  const approvalTarget=$("agent-pending-approvals");
  if(approvalTarget){
   const pendingHtml=pending.map(item=>{
    let payload={};try{payload=JSON.parse(item.payload_json||"{}");}catch{payload={invalidPayload:true};}
    const detail=JSON.stringify(payload,null,2).slice(0,6000);
    const approveLabel=item.action_type==="send_email"?"Approve & send email":item.action_type==="send_whatsapp"?"Approve & send WhatsApp":"Approve request";
    const approvalNote=(item.action_type==="send_email"||item.action_type==="send_whatsapp")?"Approving this request immediately runs the guarded send for this exact payload. Other action types are recorded only.":"Approval records authorization only; no external executor is enabled for this action.";
    return '<article class="discovery-panel"><div class="eyebrow">OWNER APPROVAL REQUIRED</div><h3>'+esc(item.action_type.replaceAll("_"," ")) + '</h3><p class="helper">Task '+esc(item.task_id)+' · Expires '+esc(item.expires_at?dateTime(item.expires_at):"unknown")+' · Workflow '+esc(item.workflow_status||"not started")+'</p><pre class="approval-payload">'+esc(detail)+'</pre><div class="form-actions"><button class="primary-btn" type="button" data-agent-approval="'+esc(item.id)+'" data-agent-decision="approved">'+esc(approveLabel)+'</button><button class="secondary-btn" type="button" data-agent-approval="'+esc(item.id)+'" data-agent-decision="rejected">Reject request</button></div><p class="helper">'+esc(approvalNote)+'</p></article>';
   }).join("");
   const approvedHtml=approvedActions.map(item=>{
    let payload={};try{payload=JSON.parse(item.payload_json||"{}");}catch{payload={};}
    if(item.action_type==="send_whatsapp"&&payload.channel==="whatsapp")return '<article class="discovery-panel"><div class="eyebrow">APPROVED WHATSAPP · READY TO EXECUTE</div><h3>'+esc(payload.businessName||"Business outreach")+'</h3><p class="helper">To: '+esc(payload.recipient||"") +' · Template: '+esc(payload.templateName||"") +' · Language: '+esc(payload.templateLanguage||"") +'</p><p>Template values: '+esc(payload.summary||"") +' · '+esc(payload.recommendedOffer||"") +'</p><p class="helper">Consent evidence: '+esc(payload.consentSource||"") +' · Recorded: '+esc(payload.consentAt||"") +'</p><button class="primary-btn" type="button" data-agent-execute-whatsapp="'+esc(item.id)+'" data-business-id="'+esc(payload.businessId||"") +'" data-draft-id="'+esc(payload.draftId||"") +'">Execute approved WhatsApp template</button><p class="helper">The recipient opt-in and exact template parameters are rechecked immediately before sending.</p></article>';
    if(item.action_type!=="send_email"||payload.channel!=="email")return '<article class="discovery-panel"><div class="eyebrow">APPROVED ACTION · EXECUTOR NOT ENABLED</div><h3>'+esc(item.action_type.replaceAll("_"," ")) + '</h3><p class="helper">This action is approved but has no enabled executor in this release.</p></article>';
    return '<article class="discovery-panel"><div class="eyebrow">APPROVED EMAIL · READY TO EXECUTE</div><h3>'+esc(payload.businessName||"Business outreach")+'</h3><p class="helper">To: '+esc(payload.recipient||"") +' · From: '+esc(payload.sender||"") +'</p><p>'+esc(payload.subject||"") +'</p><button class="primary-btn" type="button" data-agent-execute-email="'+esc(item.id)+'" data-business-id="'+esc(payload.businessId||"") +'" data-draft-id="'+esc(payload.draftId||"") +'">Execute approved email</button><p class="helper">This sends the exact approved draft once. A changed recipient or message will be rejected.</p></article>';
   }).join("");
   const attentionHtml=executionAttention.map(item=>{
    let payload={};try{payload=JSON.parse(item.payload_json||"{}");}catch{payload={};}
    const detail=item.execution_status==="uncertain"||item.execution_status==="started"?"Check Gmail Sent and provider history before any retry. Duplicate sending is intentionally locked.":item.execution_status==="failed"?"The provider definitively rejected this attempt. Correct the issue and request a fresh approval.":"A previous send lock exists; verify the existing message before taking action."; 
    const reconcileButton=item.execution_status==="uncertain"?(payload.channel==="whatsapp"?'<div class="form-actions"><button class="primary-btn" type="button" data-agent-reconcile-whatsapp-sent="'+esc(payload.businessId||"") +'">Meta confirms accepted</button><button class="secondary-btn" type="button" data-agent-reconcile-whatsapp="'+esc(payload.businessId||"") +'">Meta confirms not accepted</button></div>':'<div class="form-actions"><button class="primary-btn" type="button" data-agent-reconcile-email-sent="'+esc(payload.businessId||"") +'">Gmail Sent confirms sent</button><button class="secondary-btn" type="button" data-agent-reconcile-email="'+esc(payload.businessId||"") +'">Gmail Sent confirms not sent</button></div>'):"";
    return '<article class="discovery-panel"><div class="eyebrow">EXECUTION NEEDS REVIEW · '+esc(item.execution_status)+'</div><h3>'+esc(payload.businessName||item.action_type.replaceAll("_"," ")) + '</h3><p class="helper">Recipient: '+esc(payload.recipient||"not recorded")+'</p><p>'+esc(detail)+'</p>'+reconcileButton+'</article>';
   }).join("");
   approvalTarget.innerHTML=(pendingHtml+approvedHtml+attentionHtml)||'<div class="empty">No pending owner approvals or approved actions awaiting execution.</div>';
   approvalTarget.querySelectorAll("[data-agent-approval]").forEach(button=>button.addEventListener("click",async()=>{
    const approvalId=button.dataset.agentApproval,decision=button.dataset.agentDecision;
    const pendingItem=pending.find(item=>item.id===approvalId);
    let payload={};try{payload=JSON.parse(pendingItem?.payload_json||"{}");}catch{}
    const actionLabel=pendingItem?.action_type==="send_email"?"Approve and send this exact email to "+(payload.recipient||"the reviewed recipient")+" now?":pendingItem?.action_type==="send_whatsapp"?"Approve and send this exact Meta template to the opted-in number "+(payload.recipient||"")+" now?":(decision==="approved"?"Approve":"Reject")+" this exact action request?";
    if(!confirm(decision==="approved"?actionLabel:"Reject this exact action request?"))return;
    button.disabled=true;
    try{
     await api("/api/agents/approvals/"+encodeURIComponent(approvalId)+"/decision",{method:"POST",body:JSON.stringify({decision})});
     if(decision==="approved"&&pendingItem?.action_type==="send_email"&&payload.businessId&&payload.draftId){
      const sent=await api("/api/businesses/"+encodeURIComponent(payload.businessId)+"/email-send",{method:"POST",body:JSON.stringify({approvalId,draftId:payload.draftId})});
      toast("Gmail accepted the approved email to "+sent.to+".");
     }else if(decision==="approved"&&pendingItem?.action_type==="send_whatsapp"&&payload.businessId&&payload.draftId){
      const sent=await api("/api/businesses/"+encodeURIComponent(payload.businessId)+"/whatsapp-send",{method:"POST",body:JSON.stringify({approvalId,draftId:payload.draftId})});
      toast("Meta accepted the approved WhatsApp template for "+sent.phone+".");
     }else{toast(decision==="approved"?"Approval recorded. No executor is enabled for this action yet.":"Request rejected.");}
     await refreshAgentOverview();await refreshBusinessLeads();await refreshActivity();
    }catch(error){toast("Approval recorded or action stopped: "+error.message);button.disabled=false;await refreshAgentOverview();}
   }));
   approvalTarget.querySelectorAll("[data-agent-execute-email]").forEach(button=>button.addEventListener("click",async()=>{
    const approvalId=button.dataset.agentExecuteEmail,businessId=button.dataset.businessId,draftId=button.dataset.draftId;
    if(!businessId||!draftId){toast("Approved email payload is incomplete. Do not execute.");return;}
    if(!confirm("Send this exact approved email to the reviewed recipient now?"))return;
    button.disabled=true;button.textContent="Sending…";
    try{const result=await api("/api/businesses/"+encodeURIComponent(businessId)+"/email-send",{method:"POST",body:JSON.stringify({approvalId,draftId})});toast("Gmail accepted the approved email to "+result.to+".");await refreshAgentOverview();await refreshBusinessLeads();await refreshActivity();}
    catch(error){toast("Email execution stopped: "+error.message);button.disabled=false;button.textContent="Execute approved email";await refreshAgentOverview();}
   }));   approvalTarget.querySelectorAll("[data-agent-execute-whatsapp]").forEach(button=>button.addEventListener("click",async()=>{
    const approvalId=button.dataset.agentExecuteWhatsapp,businessId=button.dataset.businessId,draftId=button.dataset.draftId;
    if(!businessId||!draftId){toast("Approved WhatsApp payload is incomplete. Do not execute.");return;}
    if(!confirm("Send this exact approved WhatsApp template to the opted-in recipient now?"))return;
    button.disabled=true;button.textContent="Sending…";
    try{const result=await api("/api/businesses/"+encodeURIComponent(businessId)+"/whatsapp-send",{method:"POST",body:JSON.stringify({approvalId,draftId})});toast("Meta accepted the approved WhatsApp template for "+result.phone+".");await refreshAgentOverview();await refreshBusinessLeads();await refreshActivity();}
    catch(error){toast("WhatsApp execution stopped: "+error.message);button.disabled=false;button.textContent="Execute approved WhatsApp template";await refreshAgentOverview();}
   }));

   approvalTarget.querySelectorAll("[data-agent-reconcile-whatsapp]").forEach(button=>button.addEventListener("click",async()=>{
    const businessId=button.dataset.agentReconcileWhatsapp;
    if(!businessId)return;
    if(!confirm("Only continue after checking Meta WhatsApp message history and confirming this message was not accepted. Release the duplicate-send lock?"))return;
    button.disabled=true;
    try{await api("/api/businesses/"+encodeURIComponent(businessId)+"/whatsapp-reconcile",{method:"POST",body:JSON.stringify({confirmedNotSent:true})});toast("WhatsApp attempt reconciled. A fresh owner approval can now be requested.");await refreshAgentOverview();}
    catch(error){toast("WhatsApp reconciliation failed: "+error.message);button.disabled=false;}
   }));

   approvalTarget.querySelectorAll("[data-agent-reconcile-email-sent]").forEach(button=>button.addEventListener("click",async()=>{
    const businessId=button.dataset.agentReconcileEmailSent;if(!businessId)return;
    if(!confirm("Only continue after personally checking Gmail Sent and confirming this exact email was sent. Mark the approval executed?"))return;
    button.disabled=true;
    try{await api("/api/businesses/"+encodeURIComponent(businessId)+"/email-reconcile",{method:"POST",body:JSON.stringify({confirmedSent:true})});toast("Gmail send reconciled as sent.");await refreshAgentOverview();await refreshBusinessLeads();await refreshActivity();}
    catch(error){toast("Gmail reconciliation failed: "+error.message);button.disabled=false;}
   }));
   approvalTarget.querySelectorAll("[data-agent-reconcile-whatsapp-sent]").forEach(button=>button.addEventListener("click",async()=>{
    const businessId=button.dataset.agentReconcileWhatsappSent;if(!businessId)return;
    if(!confirm("Only continue after checking Meta WhatsApp message history and confirming this template was accepted. Mark the approval executed?"))return;
    button.disabled=true;
    try{await api("/api/businesses/"+encodeURIComponent(businessId)+"/whatsapp-reconcile",{method:"POST",body:JSON.stringify({confirmedSent:true})});toast("Meta WhatsApp send reconciled as accepted.");await refreshAgentOverview();await refreshBusinessLeads();await refreshActivity();}
    catch(error){toast("Meta reconciliation failed: "+error.message);button.disabled=false;}
   }));

   approvalTarget.querySelectorAll("[data-agent-reconcile-email]").forEach(button=>button.addEventListener("click",async()=>{
    const businessId=button.dataset.agentReconcileEmail;
    if(!businessId)return;
    if(!confirm("Only continue after personally checking the connected Gmail Sent folder and confirming this email was not sent. Unlock this draft for a fresh approval?"))return;
    button.disabled=true;
    try{await api("/api/businesses/"+encodeURIComponent(businessId)+"/email-reconcile",{method:"POST",body:JSON.stringify({confirmedNotSent:true})});toast("Unsent email reconciled. You may request a fresh approval.");await refreshAgentOverview();}
    catch(error){toast("Reconciliation failed: "+error.message);button.disabled=false;}
   }));


  }
  const supervisor=data.supervisor||{};
  const supervisorLabel=supervisor.lastCycleAt?" · Durable supervisor heartbeat: "+new Date(supervisor.lastCycleAt).toLocaleString():" · Durable supervisor has not recorded a cycle yet";
  const status=$("agent-monitor-status");
  if(status)status.textContent="Last refreshed "+new Date().toLocaleString()+" · "+rows.length+" recent task(s) shown."+supervisorLabel;
 }catch(error){
  const status=$("agent-monitor-status");if(status)status.textContent="Agent monitor unavailable: "+error.message+" (confirm the agent database migration has been applied).";
 }
}
$("refresh-agent-monitor")?.addEventListener("click",refreshAgentOverview);
$("run-agent-cycle")?.addEventListener("click",async()=>{
 const button=$("run-agent-cycle");if(!cloudMode){toast("Sign in to run AI agents.");return;}
 button.disabled=true;button.textContent="Running…";
 try{const result=await api("/api/agents/run",{method:"POST",body:"{}"});toast("Agent cycle finished · "+(result.processed||0)+" task(s) processed.");await refreshAgentOverview();await refreshActivity();}
 catch(error){toast("Agent cycle failed: "+error.message);}
 finally{button.disabled=false;button.textContent="Run agent cycle";}
});
async function refreshActivity(){
 if(!cloudMode)return;
 try{
  const rows=await api("/api/activity");
  const target=$("overview-activity");if(!target)return;
  target.innerHTML=rows.length?rows.map(item=>card(item.summary,item.entity_type+" · "+(item.details||""),date(item.created_at),"",item.event_type)).join(""):'<div class="empty">No activity has been recorded yet.</div>';
  await refreshAgentOverview();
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
  const healthTarget=$("automation-health-status");
  if(healthTarget){
   try{
    const health=await api("/api/automation/health");
    const tasks=health.projectTasks||{};
    const warnings=Array.isArray(health.warnings)?health.warnings:[];
    const sync=health.gmailSync;
    const syncLabel=sync?.lastSyncAt?(" · Gmail sync: "+(sync.mode||"completed")+" at "+new Date(sync.lastSyncAt).toLocaleString()):" · Gmail sync not yet completed";
    healthTarget.textContent=(health.status==="healthy"?"System checks healthy":"Attention needed")+" · Gmail "+(health.gmailConnected?"connected":"not connected")+syncLabel+" · Failed runs (24h): "+(health.failedRuns24h||0)+" · Project tasks: "+(tasks.planned||0)+" planned, "+(tasks.blocked||0)+" blocked, "+(tasks.stale||0)+" stale"+(warnings.length?" · "+warnings.join(" "):"");
   }catch(error){healthTarget.textContent="Health check unavailable: "+error.message;}
  }
  const target=$("autopilot-run-status");
  if(target){
   const run=status.latestRun;
   if(!run)target.textContent=(autopilotEnabled?"Enabled":"Paused")+" · Scheduled search and outreach runs every 2 hours. No background run has completed yet.";
   else{
    const d=run.summary?.discovery||{};
    const contacts=run.summary?.contactRefresh||{};const replies=run.summary?.replyCheck||{};target.textContent=(autopilotEnabled?"Enabled":"Paused")+" · Last run: "+run.status+" · "+(d.saved||0)+" new projects saved · "+(contacts.checked||0)+" saved projects contact-checked · "+(contacts.invitationsVerified||0)+" email invitations verified · "+(run.summary?.proposalsCreated||0)+" freelance proposals prepared · "+(run.summary?.businessOutreach?.created||0)+" business outreach drafts prepared · "+(replies.repliesFound||0)+" replies found · "+(replies.bouncesFound||0)+" bounces found · "+(run.summary?.sendAttempts||0)+" send attempts · "+(run.summary?.emailsSent||0)+" emails sent · "+(run.summary?.projectWork?.generated||0)+" project work drafts generated"+(run.summary?.projectWork?.error?" · Project work issue: "+run.summary.projectWork.error:"")+(run.summary?.businessOutreach?.error?" · Business outreach issue: "+run.summary.businessOutreach.error:"")+(replies.error?" · Gmail reply check: "+replies.error:"")+(run.finishedAt?" · "+date(run.finishedAt):"")+(run.summary?.error?" · Issue: "+run.summary.error:"")+(contacts.errors?.length?" · Contact refresh issue: "+contacts.errors[0]:"");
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
$("run-autopilot-now")?.addEventListener("click",async()=>{
 if(!cloudMode){toast("Sign in to run background automation.");return;}
 const button=$("run-autopilot-now");button.disabled=true;button.textContent="Starting…";
 try{
  const result=await api("/api/automation/run",{method:"POST",body:"{}"});
  toast(result.started?"Automation run started. Refresh status in a moment.":(result.message||"Automation is already running."));
  await refreshAutopilotStatus();
 }catch(error){toast("Could not start automation: "+error.message);}
 finally{button.disabled=false;button.textContent="Run automation now";}
});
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
  if(summary)summary.textContent=data.activeProjects+" approved/active projects · "+(data.overdueProjects||0)+" overdue · "+(data.dueSoonProjects||0)+" due within 2 days · "+data.totalTasks+" tasks · "+data.blockedTasks+" blocked. "+(prepared.tasksCreated?prepared.tasksCreated+" new tasks prepared.":"Task plans are up to date.");
  list.innerHTML=data.projects.length?data.projects.map(p=>'<article class="discovery-card"><div class="tag">'+esc(p.status)+' · '+(p.blocked_tasks?'BLOCKED: '+p.blocked_tasks:'NO BLOCKERS RECORDED')+'</div><h3>'+esc(p.name)+'</h3><p>'+esc(p.client_name||"Client not recorded")+' · Due '+esc(p.due_date||"Not set")+'</p><p class="helper">'+p.completed_tasks+'/'+p.total_tasks+' tasks completed · '+p.active_tasks+' in progress</p><button class="secondary-btn" data-open-project-plan="'+esc(p.id)+'" type="button">Open project workspace</button></article>').join(""):'<div class="empty">No approved or active projects yet. A workspace is prepared automatically after a project is approved.</div>';
  list.querySelectorAll("[data-open-project-plan]").forEach(b=>b.addEventListener("click",()=>{const p=db.projects.find(x=>x.id===b.dataset.openProjectPlan);if(p)openProjectPlan(p);}));
 }catch(error){if(summary)summary.textContent="Could not load execution queue: "+error.message;}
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
 db=next;hydrateProposalContacts();cloudMode=true;
 // Remove unsent legacy drafts that have no recipient email. Sent, scheduled and replied records are preserved.
 let removedRecipientless=0;
 for(const proposal of [...db.proposals]){
  const hasEmail=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(proposal.clientEmail||"").trim());
  const protectedRecord=!!proposal.sentAt||!!proposal.scheduledAt||!!proposal.replyReceivedAt||["Sent","Scheduled"].includes(String(proposal.status||""));
  if(!hasEmail&&!protectedRecord){
   try{await api("/api/proposals/"+encodeURIComponent(proposal.id),{method:"DELETE"});db.proposals=db.proposals.filter(item=>item.id!==proposal.id);removedRecipientless++;}
   catch(error){console.warn("Could not remove recipient-less proposal "+proposal.id,error);}
  }
 }
 render();
 $("mode-pill").innerHTML="<i></i> Cloud database";
  $("workspace-logout").hidden=false;
 $("auth-gate").classList.add("hidden");
 const sidebarTitle=document.querySelector(".sidebar-bottom strong");
 const sidebarSubtitle=document.querySelector(".sidebar-bottom small");
 if(sidebarTitle)sidebarTitle.textContent="Cloud workspace";
 if(sidebarSubtitle)sidebarSubtitle.textContent="Synced with secure database";
 const notice=document.querySelector(".notice");
 if(notice)notice.innerHTML="<strong>Cloud sync active:</strong> Your records are being stored in the secured FreelancePilot database. Local demo data in this browser has been preserved separately and has not been imported.";
 toast("Cloud workspace loaded.");
 // Secondary panels must never undo a successful login or hide its status.
 const tasks=[
  ["Gmail status",refreshGmailStatus],
  ["Gmail sync",syncEmailDeliveryOnLoad],
  ["Activity",refreshActivity],
  ["Automation status",refreshAutopilotStatus],
  ["Project queue",refreshExecutionQueue],
  ["Business discovery",refreshBusinessLeads]
 ];
 const outcomes=await Promise.allSettled(tasks.map(([,run])=>run()));
 const failed=outcomes.map((result,index)=>result.status==="rejected"?tasks[index][0]:null).filter(Boolean);
 if(failed.length)console.warn("Some optional workspace panels could not refresh:",failed.join(", "));
 const gmailResult=new URLSearchParams(location.search).get("gmail");
 if(gmailResult){toast(gmailResult==="connected"?"Gmail connected successfully.":"Gmail connection result: "+gmailResult);history.replaceState({},document.title,location.pathname);}
}
$("local-mode").addEventListener("click",()=>{sessionToken=null;cloudMode=false;authGate.classList.add("hidden");$("mode-pill").innerHTML="<i></i> Local demo mode";toast("Local demo mode. Data stays in this browser.");});
 $("workspace-logout")?.addEventListener("click",()=>{sessionToken=null;cloudMode=false;sessionStorage.removeItem(TOKEN_KEY);$("workspace-logout").hidden=true;$("login-password").value="";$("auth-help").dataset.state="";$("auth-help").textContent="You have signed out. Sign in to your secure cloud workspace.";authGate.classList.remove("hidden");$("mode-pill").innerHTML="<i></i> Signed out";toast("Signed out of the cloud workspace.");});
$("login-form").addEventListener("submit",async e=>{
 e.preventDefault();
 const button=$("login-submit"),help=$("auth-help");
 button.disabled=true;button.textContent="Signing in…";
 help.dataset.state="working";help.textContent="Checking password…";
 try{
  const response=await fetch(API_BASE+"/auth/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({password:$("login-password").value})});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.token)throw new Error(data.error||"Login service returned HTTP "+response.status+".");
  sessionToken=data.token;sessionStorage.setItem(TOKEN_KEY,sessionToken);
  help.textContent="Password accepted. Loading your saved workspace…";
  try{await loadCloudWorkspace();}
  catch(error){
   sessionToken=null;sessionStorage.removeItem(TOKEN_KEY);
   $("auth-gate").classList.remove("hidden");
   help.dataset.state="error";
   help.textContent="Password accepted, but workspace data could not load: "+(error?.message||"Unknown error")+". Your records have not been changed. Please retry.";
   throw error;
  }
 }catch(error){
  help.dataset.state="error";
  if(!help.textContent.startsWith("Password accepted, but workspace data could not load:"))help.textContent="Sign-in failed: "+(error?.message||"Connection error")+". Check your connection and retry.";
  $("auth-gate").classList.remove("hidden");
  toast("FreelancePilot could not finish signing in.");
 }finally{
  button.disabled=false;button.textContent="Sign in securely";
 }
});
const changePasswordForm=$("change-password-form");
changePasswordForm?.addEventListener("submit",async event=>{
 event.preventDefault();
 if(!cloudMode||!sessionToken){toast("Sign in to your cloud workspace before changing its password.");return;}
 const currentPassword=$("current-workspace-password").value;
 const newPassword=$("new-workspace-password").value;
 const confirmPassword=$("confirm-workspace-password").value;
 const help=$("change-password-help"),button=$("change-password-submit");
 if(newPassword.length<12){help.textContent="Use at least 12 characters for the new password.";return;}
 if(newPassword!==confirmPassword){help.textContent="The new passwords do not match.";return;}
 button.disabled=true;button.textContent="Updating…";help.textContent="Verifying your current password…";
 try{
  const result=await api("/auth/change-password",{method:"POST",body:JSON.stringify({currentPassword,newPassword})});
  help.textContent=result.message||"Password updated successfully.";
  changePasswordForm.reset();
  toast("Workspace password updated.");
 }catch(error){help.textContent=error.message||"Could not update password. Please retry.";}
 finally{button.disabled=false;button.textContent="Update password";}
});
async function restoreSession(){const saved=sessionStorage.getItem(TOKEN_KEY);if(!saved)return;sessionToken=saved;try{const status=await api("/auth/session");if(status.authenticated)await loadCloudWorkspace();else{sessionToken=null;sessionStorage.removeItem(TOKEN_KEY)}}catch{sessionToken=null;sessionStorage.removeItem(TOKEN_KEY)}}
const titles={services:"Service Playbook",attention:"Needs Your Attention",overview:"Overview","business-discovery":"Business Discovery",opportunities:"Legacy Opportunities",discovery:"Legacy Job Discovery",proposals:"Proposals",clients:"Clients",projects:"Projects",payments:"Payments"};
function go(v){document.querySelectorAll(".view").forEach(x=>x.classList.toggle("active",x.id==="view-"+v));document.querySelectorAll(".nav-link").forEach(x=>x.classList.toggle("active",x.dataset.view===v));$("crumb").textContent=titles[v];if(v==="projects"&&cloudMode)refreshProjectExecutionQueue();window.scrollTo({top:0,behavior:"smooth"})}
document.querySelectorAll("[data-view]").forEach(b=>b.addEventListener("click",()=>{if(b.dataset.view==="projects"){projectStatusFilter="";render();}go(b.dataset.view);}));
document.querySelectorAll("[data-attention-refresh]").forEach(b=>b.addEventListener("click",()=>{render();toast("Attention list refreshed.");}));
async function refreshProjectExecutionQueue(){
 const summary=$("project-queue-summary"),list=$("project-queue-list");
 if(!summary||!list)return;
 if(!cloudMode){summary.innerHTML='<div class="empty">Sign in to view live project task health.</div>';list.innerHTML="";return;}
 summary.innerHTML='<div class="empty">Loading project queue…</div>';
 try{
  const q=await api("/api/execution/queue");
  summary.innerHTML='<article class="stat-card"><div class="stat-label">Active projects</div><div class="stat-number">'+Number(q.activeProjects||0)+'</div></article><article class="stat-card"><div class="stat-label">Total tasks</div><div class="stat-number">'+Number(q.totalTasks||0)+'</div></article><article class="stat-card"><div class="stat-label">Blocked tasks</div><div class="stat-number">'+Number(q.blockedTasks||0)+'</div></article><article class="stat-card"><div class="stat-label">Stale tasks</div><div class="stat-number">'+Number(q.staleTasks||0)+'</div><div class="stat-note">In progress over 30 minutes without an artifact</div></article><article class="stat-card"><div class="stat-label">Overdue projects</div><div class="stat-number">'+Number(q.overdueProjects||0)+'</div></article>';
  list.innerHTML=(q.projects||[]).length?q.projects.map(p=>{const status=p.deadline_state==="overdue"?"OVERDUE":p.deadline_state==="due_soon"?"DUE SOON":p.deadline_state==="not_set"?"NO DEADLINE":"ON TRACK";const progress=p.total_tasks?Math.round(100*p.completed_tasks/p.total_tasks):0;const warnings=[];if(p.blocked_tasks)warnings.push(p.blocked_tasks+" blocked");if(p.stale_tasks)warnings.push(p.stale_tasks+" stale task(s) — inspect before retrying");return '<article class="list-card"><div class="card-main"><strong>'+esc(p.name||"Untitled project")+'</strong><p>'+esc(p.client_name||"Client not set")+' · '+esc(status)+' · '+progress+'% tasks complete</p><small>'+p.completed_tasks+'/'+p.total_tasks+' completed · '+p.active_tasks+' active · '+p.blocked_tasks+' blocked</small>'+(warnings.length?'<p class="muted">'+esc(warnings.join(" · "))+'</p>':"")+'</div></article>';}).join(""):'<div class="empty">No client-approved projects have execution plans yet. Add a project, set its status to Client approved, then prepare its plan.</div>';
 }catch(error){summary.innerHTML='<div class="empty">Could not load project queue: '+esc(error.message)+'</div>';list.innerHTML="";}
}
$("refresh-project-queue")?.addEventListener("click",refreshProjectExecutionQueue);
$("prepare-project-plans")?.addEventListener("click",async()=>{
 if(!cloudMode){toast("Sign in to the cloud workspace first.");return;}
 const b=$("prepare-project-plans"),original=b.textContent;b.disabled=true;b.textContent="Preparing…";
 try{const result=await api("/api/execution/prepare",{method:"POST",body:"{}"});toast("Checked "+result.projectsChecked+" approved projects; created "+result.tasksCreated+" new tasks.");await refreshProjectExecutionQueue();}
 catch(error){toast("Could not prepare project plans: "+error.message);}
 finally{b.disabled=false;b.textContent=original;}
});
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
const servicePackages=[
 {id:"quick-fix",name:"Website Quick-Fix Starter",range:[2999,4999],unit:"one-time",effort:"1–3 working days",hours:[4,8],problem:"A small business has a few visible website issues that are blocking trust or enquiries.",deliverables:["Fix up to 2 clearly agreed homepage or contact-flow issues","Mobile layout and contact-link checks","Basic title and meta-description corrections where appropriate","Before/after QA notes and a short handover"],excludes:"No redesign, paid licences, hosting changes or guaranteed traffic gains; work is limited to the agreed two fixes."},
 {id:"growth-care",name:"Website + SEO + AI Search Care",range:[3999,6999],unit:"per month",effort:"Monthly retainer",hours:[8,14],problem:"A business wants steady website improvements and useful search-ready information without hiring a full-time marketer.",deliverables:["Monthly technical website health and indexability check","Up to 2 priority page or content improvements per month","Answer-focused FAQs and clear business/service information","Structured data review only where valid and useful","Monthly Search Console or analytics summary where access is provided"],excludes:"No guaranteed rankings, AI citations, leads or revenue; no ad spend, backlink schemes or unlimited content."},
 {id:"aeo-seo",name:"SEO + AI Search Readiness Sprint",range:[7500,15000],unit:"one-time",effort:"3–5 working days",hours:[12,20],problem:"Important pages are hard to discover, understand or trust.",deliverables:["Technical and on-page SEO review for up to 5 priority pages","Search intent and content-gap recommendations","Clear answer-led sections for real customer questions","Structured data review only where it is valid and useful","Prioritised implementation checklist and measurement plan"],excludes:"No ranking, AI citation or traffic guarantees; no paid links or mass-generated pages."},
 {id:"wordpress-fix",name:"WordPress Website Repair",range:[5000,12000],unit:"one-time",effort:"2–5 working days",hours:[8,16],problem:"A site has usability, layout, broken-page or basic performance issues.",deliverables:["Review of up to 5 agreed pages","Fix up to 5 clearly scoped issues","Mobile layout and form checks","Basic image and asset optimisation","Before/after QA notes"],excludes:"New custom features, premium licences, hosting and major redesigns are quoted separately."},
 {id:"business-site",name:"Small Business Website",range:[15000,35000],unit:"one-time",effort:"2–4 weeks",hours:[30,55],problem:"A business needs a credible mobile-friendly site that generates enquiries.",deliverables:["Up to 5 core pages using an agreed theme or starter design","Responsive layout and contact/enquiry form","Basic technical SEO and metadata","Analytics/Search Console setup where access is provided","Launch checklist and handover"],excludes:"E-commerce, custom integrations, copywriting beyond agreed pages, hosting and paid themes are separate."},
 {id:"local-presence",name:"Local Search & Business Profile Care",range:[5000,10000],unit:"per month",effort:"Monthly retainer",hours:[8,12],problem:"A local business has incomplete business information and weak local discovery signals.",deliverables:["Google Business Profile completeness review","Business details and service-area consistency checks","Local landing-page recommendations","Review-response templates and Q&A content plan","Monthly activity and visibility review"],excludes:"No fake reviews, guaranteed map-pack positions or review gating."},
 {id:"content-pack",name:"Helpful Website Content Pack",range:[4000,8000],unit:"4-article pack",effort:"5–8 working days",hours:[12,20],problem:"A site lacks useful, original answers to customer questions.",deliverables:["Four researched articles or service-page drafts","Search intent and audience outline","Clear headings, summaries and internal-link suggestions","Source list and factual review checklist","One revision round per article"],excludes:"Publishing, specialist legal/medical review and guaranteed search rankings are not included."}
];
function formatINR(value){return "₹"+Math.round(value).toLocaleString("en-IN")}
function renderServiceCatalogue(){
 const host=$("service-catalogue"),select=$("service-quote-select");
 if(!host||!select)return;
 select.innerHTML=servicePackages.map((p,i)=>'<option value="'+i+'">'+esc(p.name)+'</option>').join("");
 host.innerHTML=servicePackages.map((p,i)=>'<article class="service-card"><div class="service-card-top"><span class="tag">'+esc(p.unit)+'</span><strong>'+formatINR(p.range[0])+'–'+formatINR(p.range[1])+'</strong></div><h3>'+esc(p.name)+'</h3><p class="service-problem">'+esc(p.problem)+'</p><div class="service-meta">Typical planning effort: '+esc(p.effort)+' · Estimated hands-on time: '+p.hours[0]+'–'+p.hours[1]+' hours</div><strong class="service-deliverable-title">Included deliverables</strong><ul>'+p.deliverables.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul><p class="service-excludes"><strong>Scope boundary:</strong> '+esc(p.excludes)+'</p><button class="small-btn" type="button" data-service-copy="'+i+'">Copy package brief</button></article>').join("");
 const updateQuote=()=>{
  const p=servicePackages[Number(select.value)||0],factor=Number($("service-scope-level").value||1);
  $("service-quote-range").textContent=formatINR(p.range[0]*factor)+" – "+formatINR(p.range[1]*factor);
  const rateLow=Math.round((p.range[0]*factor)/(p.hours[1]*factor)),rateHigh=Math.round((p.range[1]*factor)/(p.hours[0]*factor));$("service-quote-note").textContent=p.unit+" · "+p.effort+" · Estimated effort: "+Math.round(p.hours[0]*factor)+"–"+Math.round(p.hours[1]*factor)+" hours · Gross revenue per working hour: "+formatINR(rateLow)+"–"+formatINR(rateHigh)+" (before costs/tax). Planning estimate only.";
 };
 select.onchange=updateQuote;$("service-scope-level").onchange=updateQuote;updateQuote();
 host.querySelectorAll("[data-service-copy]").forEach(button=>button.addEventListener("click",()=>copyServiceBrief(Number(button.dataset.serviceCopy))));
 $("copy-service-scope").onclick=()=>copyServiceBrief(Number(select.value)||0);
}
function copyServiceBrief(index){
 const p=servicePackages[index];if(!p)return;
 const textBody=p.name+"\nProblem solved: "+p.problem+"\nDeliverables:\n- "+p.deliverables.join("\n- ")+"\nScope exclusions: "+p.excludes+"\nIndicative India planning range: "+formatINR(p.range[0])+"–"+formatINR(p.range[1])+" ("+p.unit+"). Final quote subject to agreed scope, effort, revisions, taxes and third-party costs.";
 if(navigator.clipboard?.writeText){navigator.clipboard.writeText(textBody).then(()=>toast("Service brief copied. Review and customise before sending."),()=>toast("Clipboard unavailable in this browser."));}
 else toast("Clipboard unavailable in this browser.");
}
function renderRevenueGoal(){
 const target=30000,now=new Date(),monthStart=new Date(now.getFullYear(),now.getMonth(),1);
 const paid=(db.payments||[]).filter(p=>{
  if(String(p.status||"").trim().toLowerCase()!=="paid")return false;
  const raw=p.createdAt||p.created_at||p.updatedAt||p.updated_at;
  if(!raw)return false;
  const stamp=new Date(raw).getTime();
  return Number.isFinite(stamp)&&stamp>=monthStart.getTime()&&stamp<=now.getTime();
 });
 const collected=paid.reduce((sum,p)=>sum+Math.max(0,Number(p.amount)||0),0);
 const days=Math.max(1,now.getDate()),remaining=Math.max(0,target-collected),progress=Math.min(100,Math.round(collected/target*100));
 const put=(id,value)=>{const el=$(id);if(el)el.textContent=value;};
 put("growth-monthly-collected",formatINR(collected));
 put("growth-monthly-remaining",formatINR(remaining));
 put("growth-daily-average",formatINR(collected/days));
 put("growth-monthly-progress",progress+"%");
 const bar=$("growth-monthly-progress-bar");if(bar)bar.style.width=progress+"%";
 const track=bar?.parentElement;if(track)track.setAttribute("aria-valuenow",String(progress));
}
function recommendServicePackage(opportunity){
 const text=[opportunity?.title,opportunity?.description,opportunity?.notes].filter(Boolean).join(" ").toLowerCase();
 const rules=[
  ["aeo-seo",/\b(aeo|geo|seo|search visibility|ai search|search engine|organic traffic|schema)\b/],
  ["wordpress-fix",/\b(wordpress|broken page|website repair|site fix|bug fix|website issue|plugin conflict|page speed)\b/],
  ["business-site",/\b(new website|build (?:a )?website|website development|web design|business website|landing page)\b/],
  ["local-presence",/\b(local seo|google business profile|google maps|map pack|local search)\b/],
  ["social-content",/\b(social media|instagram|facebook|content calendar|social posts)\b/],
  ["reels-pack",/\b(video editing|reels|short[- ]form video|youtube shorts|video editor)\b/],
  ["content-pack",/\b(article|blog writing|website content|copywriting|content writer)\b/]
 ];
 const match=rules.find(([,pattern])=>pattern.test(text));
 return match?servicePackages.find(p=>p.id===match[0])||null:null;
}
function serviceProposalSection(pkg){
 if(!pkg)return "";
 return "Recommended service package (confirm fit before accepting): "+pkg.name+"\\n"+
  "Indicative planning range: "+formatINR(pkg.range[0])+"–"+formatINR(pkg.range[1])+" ("+pkg.unit+"); this is not a binding quote.\\n"+
  "Typical effort: "+pkg.effort+".\\n"+
  "Included deliverables:\\n- "+pkg.deliverables.join("\\n- ")+"\\n"+
  "Exclusions / boundaries: "+pkg.excludes+"\\n"+
  "Final scope, fee, timeline, revisions and third-party costs must be agreed in writing before work begins.\\n\\n";
}
function renderAttentionCenter(){
 const items=[];
 const add=(type,title,detail,view,label)=>items.push({type,title,detail,view,label});
 const replies=db.proposals.filter(p=>!!p.replyReceivedAt);
 replies.forEach(p=>add("reply","Client reply: "+(p.replySubject||p.title||"Proposal"),p.replySnippet||"A client reply was detected. Review the conversation and decide the next step.","overview","Review client reply"));
 db.proposals.filter(p=>p.deliveryStatus==="bounced").forEach(p=>add("email","Email bounced: "+(p.title||"Proposal"),(p.clientEmail||"Recipient not recorded")+" · "+(p.deliveryError||"Gmail reported a delivery failure."),"proposals","Open proposal"));
 db.proposals.filter(p=>p.deliveryStatus==="uncertain"||p.sendState==="uncertain").forEach(p=>add("email","Email send needs reconciliation: "+(p.title||"Proposal"),"Check Gmail Sent before retrying to avoid duplicate outreach.","proposals","Reconcile send"));
 db.proposals.filter(p=>!p.sentAt&&!p.replyReceivedAt&&["Draft","Drafted","Proposal drafted","Ready for review"].includes(String(p.status||""))).forEach(p=>add("proposal","Proposal awaiting your review: "+(p.title||"Untitled proposal"),"Review recipient, scope and message before deciding whether to send.","proposals","Review proposal"));
 const now=new Date();
 db.projects.filter(p=>!isDemoRecord(p)&&p.status!=="Completed").forEach(p=>{
  const due=p.dueDate||p.due_date;
  if(due&&new Date(due+"T23:59:59")<now)add("project","Project deadline overdue: "+(p.name||p.title||"Client project"),"Check the delivery plan, blockers and client communication.","projects","Open projects");
  if(/blocked|on hold|needs input/i.test(String(p.status||"")))add("project","Project blocked: "+(p.name||p.title||"Client project"),"Review the project status and remove the blocker.","projects","Open projects");
 });
 db.payments.filter(p=>["Pending","Overdue"].includes(String(p.status||"").trim())&&!/demo|test/i.test(String(p.client||"")+" "+String(p.name||""))).forEach(p=>add("payment",(p.status==="Overdue"?"Overdue payment: ":"Payment awaiting collection: ")+(p.name||p.client||"Client payment"),"Amount "+money(Number(p.amount)||0)+". Verify the invoice and payment status.","payments","Open payments"));
 setText("attention-total",items.length);
 setText("attention-replies",replies.length);
 setText("attention-email",items.filter(x=>x.type==="email").length);
 setText("attention-payments",items.filter(x=>x.type==="payment").length);
 setText("count-attention",items.length);
 const list=$("attention-list");
 if(!list)return;
 list.innerHTML=items.length?items.map(item=>'<article class="attention-item"><div><h3>'+esc(item.title)+'</h3><p>'+esc(item.detail)+'</p></div><button class="small-btn" type="button" data-attention-go="'+esc(item.view)+'">'+esc(item.label)+'</button></article>').join(""):'<div class="attention-empty">✓ You’re all caught up. No owner action is currently required based on the records loaded.</div>';
 list.querySelectorAll("[data-attention-go]").forEach(button=>button.addEventListener("click",()=>go(button.dataset.attentionGo)));
}
function render(){
 db.proposals.forEach(p=>{p.body=String(p.body||"").replace(/\[(?:Your name|your name)\]/g,"Sanjiv Sinha")});
 const visibleProposalCount=db.proposals.filter(p=>String(p.status||"")!=="Not Interested").length;const opportunityCount=$("count-opportunities");if(opportunityCount)opportunityCount.textContent=db.opportunities.length;const proposalCount=$("count-proposals");if(proposalCount)proposalCount.textContent=visibleProposalCount;
 setText("stat-opportunities",db.opportunities.length);setText("stat-proposals",visibleProposalCount);setText("stat-sent-proposals",db.proposals.filter(p=>p.status==="Sent"||!!p.sentAt).length);setText("stat-scheduled-emails",db.proposals.filter(p=>p.status==="Scheduled").length);setText("stat-projects",db.projects.filter(p=>String(p.status||"").trim()==="In progress"&&!isDemoRecord(p)).length);setText("stat-projects-won",db.projects.filter(p=>["Client approved","Won"].includes(String(p.status||"").trim())&&!isDemoRecord(p)).length);setText("stat-projects-delivered",db.projects.filter(p=>String(p.status||"").trim()==="Completed"&&!isDemoRecord(p)).length);setText("stat-client-replies",db.proposals.filter(p=>!!p.replyReceivedAt).length);
 setText("stat-due",money(db.payments.filter(p=>["Pending","Overdue"].includes(String(p.status||"").trim())&&!/\b(?:demo|test)\b/i.test(String(p.client||"")+" "+String(p.name||""))).reduce((sum,p)=>sum+Math.max(0,Number(p.amount)||0),0)));
 renderAttentionCenter();
  renderRevenueGoal();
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
 const allVisibleProjects=db.projects.filter(p=>!isDemoRecord(p));const visibleProjects=allVisibleProjects.filter(p=>!projectStatusFilter||(projectStatusFilter==="approved"?["Client approved","Won"].includes(String(p.status||"").trim()):projectStatusFilter==="progress"?String(p.status||"").trim()==="In progress":String(p.status||"").trim()==="Completed"));$("projects-list").innerHTML=visibleProjects.map(p=>card(p.name,p.scope||p.client,date(p.due),action("Create / view work plan","project-plan",p.id)+action("Create invoice / milestone","project-payment",p.id)+action("Update status","project-status",p.id),p.status)).join("");setText("projects-empty",projectStatusFilter?"No projects in this status.":"No projects added yet.");$("projects-empty").style.display=visibleProjects.length?"none":"block";
 const visiblePayments=db.payments.filter(p=>!isDemoRecord(p));$("payments-list").innerHTML=visiblePayments.map(p=>card(p.name,(p.client||"")+" · "+money(p.amount),(p.invoiceUrl?"Invoice attached · ":"")+date(p.due),action("Print / save PDF","print-invoice",p.id)+(p.paymentLinkUrl?'<a class="small-btn" href="'+esc(p.paymentLinkUrl)+'" target="_blank" rel="noopener noreferrer">Open payment link</a>':action("Create Razorpay link","razorpay-link",p.id)),p.status)).join("");$("payments-empty").style.display=visiblePayments.length?"none":"block";
}

async function openProjectPlan(project){
 if(!cloudMode){toast("Sign in to the cloud workspace to manage project plans.");return;}
 const show=async()=>{
  const [result,artifactResult]=await Promise.all([api("/api/projects/"+encodeURIComponent(project.id)+"/tasks"),api("/api/projects/"+encodeURIComponent(project.id)+"/artifacts")]);
  const tasks=result.tasks||[], artifacts=artifactResult.artifacts||[];
  const counts={planned:tasks.filter(t=>t.status==="Planned").length,active:tasks.filter(t=>t.status==="In progress").length,blocked:tasks.filter(t=>t.status==="Blocked").length,done:tasks.filter(t=>t.status==="Completed").length};
  $("modal-body").innerHTML='<div class="eyebrow">ISOLATED PROJECT WORKSPACE</div><h2 id="modal-title">'+esc(project.name)+'</h2><p class="helper">A separate task plan and quality checklist for this approved client project. Tasks are tracked independently; creating a plan does not claim that work has been executed.</p><div class="notice"><strong>Progress:</strong> '+counts.done+'/'+tasks.length+' completed · '+counts.active+' in progress · '+counts.blocked+' blocked · '+counts.planned+' planned</div>'+(tasks.length?'<div class="stack">'+tasks.map(t=>'<article class="discovery-card"><div class="tag">'+esc(String(t.task_type||"work").toUpperCase())+' · '+esc(t.status)+'</div><h3>'+esc(t.title)+'</h3><p>'+esc(t.description||"")+'</p><p class="helper"><strong>Acceptance check:</strong> '+esc(t.acceptance_criteria||"Review against agreed scope.")+'</p><button class="secondary-btn" type="button" data-generate-task="'+esc(t.id)+'" '+(t.status==="Completed"?"disabled":"")+'>Generate work output</button><label class="helper">Task status <select data-task-status="'+esc(t.id)+'"><option'+(t.status==="Planned"?" selected":"")+'>Planned</option><option'+(t.status==="In progress"?" selected":"")+'>In progress</option><option'+(t.status==="Blocked"?" selected":"")+'>Blocked</option><option'+(t.status==="Review"?" selected":"")+'>Review</option><option'+(t.status==="Completed"?" selected":"")+'>Completed</option></select></label></article>').join("")+'</div>':'<div class="empty">No tasks yet. Create the initial plan for this project.</div>')+(artifacts.length?'<h3>Generated work outputs</h3><div class="stack">'+artifacts.map(a=>'<details class="discovery-card"><summary><strong>'+esc(a.title)+'</strong> · '+esc(a.status)+' · QA '+(a.qa_score===null||a.qa_score===undefined?'not scored':Number(a.qa_score)+'/100')+' · '+esc(a.qa_status||'pending')+'</summary>'+(a.qa_report_json?'<div class="notice"><strong>Automated structural QA:</strong> '+esc(a.qa_status||'pending')+' ('+Number(a.qa_score||0)+'/100)<ul>'+((()=>{try{return JSON.parse(a.qa_report_json).checks||[]}catch{return []}})()).map(c=>'<li>'+(c.passed?'✓ ':'! ')+esc(c.label)+'</li>').join("")+'</ul><small>Structural checks only; owner must verify factual accuracy, scope fit, links and calculations.</small></div>':'')+'<pre style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(a.content||"")+'</pre>'+(a.status==="Approved for delivery"?'':'<div class="form-actions"><button class="primary-btn" type="button" data-approve-artifact="'+esc(a.id)+'">Approve deliverable</button><button class="secondary-btn" type="button" data-revise-artifact="'+esc(a.id)+'">Request revision</button></div>')+'</details>').join("")+'</div>':'')+'<div class="form-actions">'+(tasks.length&&counts.done===tasks.length?'<button class="primary-btn" id="mark-project-delivered">Confirm client delivery completed</button>':'')+'<button class="secondary-btn" id="export-project-package">Export review package</button><button class="secondary-btn" id="refresh-project-plan">Refresh</button><button class="primary-btn" id="close-project-plan">Close</button></div>';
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
    const qaAndOutputs=artifacts.length?artifacts.map(a=>{
     let checks=[];try{checks=JSON.parse(a.qa_report_json||"{}").checks||[]}catch{}
     return "### "+a.title+" ("+a.status+")\\n\\n"+
      "- Structural QA: "+(a.qa_score===null||a.qa_score===undefined?"Not recorded":a.qa_score+"/100")+" ("+(a.qa_status||"not run")+")\\n"+
      (checks.length?checks.map(check=>"- ["+(check.passed?"x":" ")+"] "+check.label).join("\\n")+"\\n\\n":"")+
      "#### Work output\\n\\n"+(a.content||"No content recorded.");
    }).join("\\n\\n---\\n\\n"):"No AI work outputs have been generated yet.";
    const packageText="# "+project.name+" — Project review and handover package\\n\\n"+
     "Exported: "+new Date().toISOString()+"\\n"+
     "Client: "+(project.client||"Not recorded")+"\\n"+
     "Deadline: "+(project.due||"Not set")+"\\n"+
     "Status: "+(project.status||"Not recorded")+"\\n\\n"+
     "## Approved scope\\n\\n"+(project.scope||"No scope recorded.")+"\\n\\n"+
     "## Task checklist\\n\\n"+tasks.map(t=>"- ["+(t.status==="Completed"?"x":" ")+"] "+t.title+" — "+t.status+"\\n  - "+(t.description||"")+"\\n  - Acceptance: "+(t.acceptance_criteria||"Review against approved scope.")).join("\\n\\n")+"\\n\\n"+
     "## QA results and generated work outputs\\n\\n"+qaAndOutputs+"\\n\\n"+
     "## Final handover checklist\\n\\n"+
     "- [ ] Confirm every deliverable matches the agreed scope and acceptance criteria.\\n"+
     "- [ ] Verify factual details, client names, links, calculations and attachments.\\n"+
     "- [ ] Open and test every final file, link and access instruction.\\n"+
     "- [ ] Resolve all revision notes and outstanding client inputs.\\n"+
     "- [ ] Confirm the agreed delivery channel and record the delivery date.\\n"+
     "- [ ] Confirm client receipt and separately reconcile any payment due.\\n\\n"+
     "---\\nThis package is an internal review artifact. Structural QA is not proof of factual correctness. Exporting it does not send files, publish changes or confirm client delivery. Owner approval and delivery confirmation remain required.\\n";
    const blob=new Blob([packageText],{type:"text/markdown;charset=utf-8"});
    const url=URL.createObjectURL(blob),link=document.createElement("a");
    link.href=url;link.download=(String(project.name||"project").replace(/[^a-z0-9-_]+/gi,"-").slice(0,60)||"project")+"-review-package.md";
    document.body.appendChild(link);link.click();link.remove();URL.revokeObjectURL(url);
    toast("Project review and handover package exported. It has not been sent to the client.");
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
  toast("No verified recipient email found. Proposal not created.");
  return;
 }
 const applicationUrl=getOpportunityApplicationRoute(opp,inferred);
 const contactMethod=contactEmail?"Verified public email found on source page":(inferred.contactMethod||"Contact details pending — review the original listing");
 const eligibilityNote=inferred.eligibilityNote;
 
 const record={id:id(),opportunityId:opp.id,clientEmail:contactEmail,applicationUrl,contactMethod,title:"Proposal: "+opp.title,body:`Hello ${opp.client||"there"},

${sourceLine}

${focus}

${serviceProposalSection(recommendServicePackage(opp))}My proposed approach:
1. Confirm the scope, deliverables, format and acceptance criteria.
2. Agree on the price, milestones and deadline before work starts.
3. Complete the work and share a review version for your feedback.
4. Make the agreed revisions and deliver the final files.

I can share relevant samples if helpful. I would be happy to confirm a fair quote and delivery schedule after reviewing the full requirements.

Could you share the expected deliverables, deadline and any reference examples?

Best regards
Sanjiv Sinha`,status:contactEmail?"Draft — not sent":"Draft — contact pending",contactMethod,createdAt:new Date().toISOString()};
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
   const relevant=/\b(hiring|looking for|seeking|freelance|freelancer|project|need(?:s|ing)?|wanted|job|contract|apply|editor|developer|designer|wordpress|seo|video|social media|thumbnail|graphic|excel|data entry|writer|content)\b/i.test(sourceText);
   const excluded=/\b(Not Eligible|Closed|Won)\b/i.test(String(o.status||"")) ||
    /full[- ]time\b/i.test(sourceText) && !/freelance|project[- ]based|independent contractor|contract\b/i.test(sourceText);
   const contact=inferContactDetails([o.description,o.notes].filter(Boolean).join("\n"),"");
   const hasVerifiedRecipient=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(contact.email||"").trim());
   return !existing.has(o.id)&&relevant&&!excluded&&hasVerifiedRecipient;
  }).slice(0,20);
  if(!eligible.length){
   render();
   toast("Checked "+checked+" listings. No new listings with verified recipient emails were found."+(contactErrors?" "+contactErrors+" contact checks failed.":""));
   return;
  }
  if(button)button.textContent="Generating drafts…";
  let created=0,failed=0;
  for(const opportunity of eligible){
   try{const before=db.proposals.length;await draftProposal(opportunity,{draftOnly:true});if(db.proposals.length>before){created++;existing.add(opportunity.id);}else failed++;}
   catch(error){failed++;console.warn("Draft generation failed for "+opportunity.id,error);}
  }
  render();
  toast("Checked "+checked+" listings; "+created+" proposals with verified recipient emails created; "+failed+" skipped or failed. Listings without a verified recipient were excluded. No emails were sent.");
 }catch(error){toast("Draft generation stopped: "+error.message);}
 finally{if(button){button.disabled=false;button.textContent="Generate eligible drafts";}}
}
$("generate-drafts")?.addEventListener("click",generateEligibleDrafts);
$("schedule-approved-batch")?.addEventListener("click",async()=>{
 if(!cloudMode){toast("Sign in to the cloud workspace first.");return;}
 const ready=db.proposals.filter(p=>p.status!=="Sent"&&p.status!=="Scheduled"&&p.status!=="Not Interested"&&!p.sentAt&&isSchedulableEmail(p.clientEmail)&&String(p.subject||"").trim()&&String(p.body||"").trim());
 if(!ready.length){toast("No ready drafts with verified email recipients are available to schedule.");return;}
 if(!confirm("Schedule "+ready.length+" ready proposal drafts into available hourly slots, up to 10 emails per India calendar day? Each selected draft will be queued for sending. No unselected drafts will be included."))return;
 const button=$("schedule-approved-batch");button.disabled=true;button.textContent="Scheduling…";
 try{
  const result=await api("/api/proposals/schedule-approved",{method:"POST",body:JSON.stringify({approved:true,proposalIds:ready.map(p=>p.id)})});
  const latest=await api("/api/proposals");db.proposals=latest.map(row=>fromCloud("proposals",row));render();
  toast("Scheduled "+(result.scheduled||[]).length+" proposals. "+(result.skipped||[]).length+" skipped; available slots are filled for today where possible.");
  await refreshActivity();
 }catch(error){toast("Batch scheduling failed: "+error.message);}
 finally{button.disabled=false;button.textContent="Schedule all ready drafts";}
});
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
 if(a==="business-reply-view"){
  const rows=await api("/api/businesses");
  const lead=(rows.businesses||[]).find(x=>x.id===key);
  if(!lead?.email_reply_draft_body){toast("No business reply draft is available.");return;}
  const body=lead.email_reply_draft_body;
  $("modal-body").innerHTML='<div class="eyebrow">BUSINESSFIX AI · OWNER REVIEW</div><h2 id="modal-title">'+esc(lead.email_reply_draft_subject||"Client reply draft")+'</h2><p class="helper">Prepared from the client’s reply. This is a draft only; nothing has been sent.</p><pre class="proposal-text">'+esc(body)+'</pre><div class="form-actions"><button class="secondary-btn" id="copy-business-reply">Copy reply draft</button><button class="primary-btn" id="close-business-reply">Close</button></div>';
  $("modal").classList.add("open");$("modal").setAttribute("aria-hidden","false");
  $("close-business-reply").onclick=closeModal;
  $("copy-business-reply").onclick=()=>navigator.clipboard?.writeText(body).then(()=>toast("Copied reply draft. Nothing was sent."),()=>toast("Copy unavailable in this browser."));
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
 if(a==="project-payment"){
  const p=db.projects.find(x=>x.id===key);
  if(!p||!cloudMode){toast("Sign in to the cloud workspace first.");return;}
  const nextNo="BFA-"+new Date().getFullYear()+"-"+String(Date.now()).slice(-6);
  $("modal-body").innerHTML='<div class="eyebrow">CLIENT BILLING · OWNER REVIEW</div><h2 id="modal-title">Create invoice / payment milestone</h2><p class="helper">Project: '+esc(p.name)+' · Client: '+esc(p.client||"Not recorded")+'</p><div class="notice"><strong>Creates a payment record only.</strong> No invoice document or payment request is sent. You can create a Razorpay link separately after reviewing the amount and due date.</div><form id="project-payment-form" class="entry-form"><label>Invoice / milestone reference<input id="project-payment-ref" required maxlength="80" value="'+nextNo+'"></label><label>Amount (INR)<input id="project-payment-amount" type="number" min="1" step="0.01" required value="'+esc(p.amount||"")+'"></label><label>Due date<input id="project-payment-due" type="date" required value="'+esc(p.due||"")+'"></label><label>Milestone description<textarea id="project-payment-description" rows="3" maxlength="1000" placeholder="e.g. 40% advance after scope approval"></textarea></label><div class="form-actions"><button class="primary-btn" type="submit">Save payment record</button><button class="secondary-btn" type="button" id="cancel-project-payment">Cancel</button></div><p class="helper" id="project-payment-status">Nothing will be charged or sent by saving this record.</p></form>';
  $("modal").classList.add("open");$("modal").setAttribute("aria-hidden","false");
  $("cancel-project-payment").onclick=closeModal;
  $("project-payment-form").onsubmit=async e=>{
   e.preventDefault();const submit=e.currentTarget.querySelector('[type="submit"]');submit.disabled=true;
   try{
    const payload={project_id:p.id,client_name:p.client||"",amount:Number($("project-payment-amount").value),due_date:$("project-payment-due").value,status:"Pending",invoice_number:$("project-payment-ref").value.trim(),invoice_url:"",razorpay_payment_link_id:"",payment_link_url:""};
    if(!payload.amount||payload.amount<=0)throw new Error("Enter an amount greater than zero.");
    const saved=await api("/api/payments",{method:"POST",body:JSON.stringify(payload)});
    db.payments.unshift(fromCloud("payments",saved));save();closeModal();toast("Payment milestone saved. No invoice or payment request was sent.");await refreshActivity();
   }catch(error){setText("project-payment-status",error.message);toast(error.message);submit.disabled=false;}
  };
 }
 if(a==="project-plan"){const p=db.projects.find(x=>x.id===key);if(p)await openProjectPlan(p)}
 if(a==="project-status"){const p=db.projects.find(x=>x.id===key);if(p){const s=["Not started","Client approved","In progress","Review","Delivered","Completed"];await patchRecord("projects",p,{status:s[(s.indexOf(p.status)+1)%s.length]})}}
 if(a==="approve-project"){const p=db.proposals.find(x=>x.id===key);if(p&&p.replyReceivedAt&&p.replyClassification==="positive"&&cloudMode)openProjectApproval(p);else toast("This reply is not classified as positive. Review the message manually first.");}
  if(a==="print-invoice"){
   const p=db.payments.find(x=>x.id===key);if(!p){toast("Payment record not found.");return;}
   const project=db.projects.find(x=>x.id===p.projectId);
   const w=window.open("","_blank");
   if(!w){toast("Allow pop-ups for this dashboard to print or save the invoice.");return;}
   const invoiceNo=esc(p.invoiceNumber||p.name||"Payment record");
   const client=esc(p.client||"Client");
   const projectName=esc(project?.name||"Project not specified");
   const due=esc(p.due?date(p.due):"Not specified");
   const amount=Number(p.amount)||0;
   const status=esc(p.status||"Pending");
   const html='<!doctype html><html><head><meta charset="utf-8"><title>Payment request '+invoiceNo+'</title><style>body{font:15px Arial,sans-serif;color:#172033;margin:0;padding:42px}.sheet{max-width:760px;margin:auto}.top{display:flex;justify-content:space-between;gap:24px;border-bottom:2px solid #172033;padding-bottom:22px}.muted{color:#64748b}.label{font-size:12px;text-transform:uppercase;letter-spacing:.08em;color:#64748b}.box{background:#f5f7fb;padding:18px;margin:26px 0;border-radius:8px}.row{display:flex;justify-content:space-between;padding:14px 0;border-bottom:1px solid #e5e7eb}.total{font-size:24px;font-weight:bold}.foot{margin-top:36px;font-size:12px;color:#64748b}.actions{margin:24px 0}@media print{body{padding:0}.actions{display:none}}</style></head><body><main class="sheet"><div class="top"><div><h1>PAYMENT REQUEST</h1><div class="muted">Prepared by Sanjiv Sinha</div></div><div><div class="label">Reference</div><strong>'+invoiceNo+'</strong><p class="muted">Date: '+esc(date(new Date().toISOString()))+'</p></div></div><div class="box"><div class="label">Bill to</div><h2>'+client+'</h2><div class="muted">'+projectName+'</div></div><div class="row"><span>Amount due</span><strong class="total">₹'+amount.toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2})+'</strong></div><div class="row"><span>Due date</span><strong>'+due+'</strong></div><div class="row"><span>Payment status</span><strong>'+status+'</strong></div><p class="foot">This document is generated from your BusinessFix AI payment record. It is a payment request / record, not a GST tax invoice. Add your legal business name, address, GSTIN and applicable tax details separately before issuing a tax invoice.</p><div class="actions"><button onclick="window.print()">Print / Save as PDF</button></div></main></body></html>';
   w.document.open();w.document.write(html);w.document.close();
  }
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
  put("overview-business-discovered",s.discovered);put("overview-business-qualified",s.qualified);put("overview-business-hot",s.hotLeads);put("business-stat-hot",s.hotLeads);put("overview-business-drafts",s.outreachDrafts);put("overview-business-interested",s.interested);put("overview-business-aeo",s.aeoNeedsWork);put("overview-business-email-sent",s.emailSent);put("overview-business-email-failed",s.emailFailed);put("overview-business-email-pending",s.emailPending);put("overview-business-email-replies",s.emailReplies);
  const list=$("business-leads-list");if(!list)return;
  list.innerHTML=rows.length?rows.map(row=>{
   let findings=[];try{findings=JSON.parse(row.findings_json||"[]")}catch{}
   let aeoFindings=[];try{aeoFindings=JSON.parse(row.aeo_findings_json||"[]")}catch{} const facts=[findings.slice(0,3).map(f=>f.label).join(" · "),aeoFindings.slice(0,3).map(f=>"AEO: "+f.label).join(" · ")].filter(Boolean).join(" · ")||"No confirmed homepage issue; manual review needed.";
   let replyDetails={};try{replyDetails=JSON.parse(row.email_reply_details||"{}")}catch{}
   const score=Number(row.audit_score||0);
   const replySummary=row.email_reply_classification?(row.email_reply_classification==="bounced"?" · Email bounced: ":" · Client reply ("+row.email_reply_classification+"): ")+String(replyDetails.snippet||"").slice(0,180):"";
   const qualified=row.qualification_status==="homepage_verified";
   const qualificationLabel=qualified?"Homepage verified":row.qualification_status==="rejected"?"Rejected — not a fit":row.qualification_status==="audit_failed"?"Audit failed — retry manually":"Legacy lead — verification required";
   const actions=`<a class="small-btn" href="${esc(row.website_url)}" target="_blank" rel="noopener noreferrer">Open website</a>`+(qualified&&row.phone_number?action("WhatsApp draft","business-whatsapp-draft",row.id):"")+(qualified&&!["interested","won","not_a_fit"].includes(String(row.status||"").toLowerCase())?action("Mark client interested","business-interested",row.id):"")+(qualified&&["interested","won"].includes(String(row.status||"").toLowerCase())?action("Create approved project","business-convert",row.id,"primary"):"")+(qualified&&row.contact_url?`<a class="small-btn" href="${esc(row.contact_url)}" target="_blank" rel="noopener noreferrer">Contact page</a>`:"")+(qualified&&row.email_send_state==="uncertain"?action("Reconcile email","business-email-reconcile",row.id):"")+(qualified&&row.email_reply_draft_body?action("View reply draft","business-reply-view",row.id):"")+action("Re-audit","business-audit",row.id)+(qualified?action("Mobile PageSpeed test","business-pagespeed",row.id):"")+(qualified&&!Number(row.email_suppressed)?action("Prepare outreach draft","business-draft",row.id,"primary"):"");
   return card(row.business_name,row.problem_summary||facts,qualificationLabel+" · "+(row.priority||"Nurture")+" lead · Priority "+Number(row.priority_score||0)+"/100 · "+String((row.priority_reasons||[]).slice(0,3).join(", "))+" · "+row.market+" · "+row.segment.replace("_"," ")+" · Website issue score "+score+ " · SEO readiness "+Number(row.seo_score||0)+"/100 · AEO readiness "+Number(row.aeo_score||0)+"/100"+(row.public_email?" · "+row.public_email:"")+(row.phone_number?" · WhatsApp/phone "+row.phone_number:"")+(Number(row.email_suppressed)===1?" · EMAIL SUPPRESSED: "+String(row.email_suppression_reason||"recipient preference"):"")+(Number(row.whatsapp_opt_in)===1?" · WhatsApp opt-in verified":"")+(row.email_send_state==="uncertain"?" · Email send needs reconciliation":row.email_send_state==="pending"?" · Email send in progress":row.email_send_state==="accepted"?" · Email sent":"")+replySummary,actions,row.status||"Discovered");
  }).join(""):'<div class="empty">No businesses found yet. Run discovery to build the first qualified list.</div>';
  if(status){const sync=data.replySync;status.textContent=rows.length+" business records loaded. "+(sync?.lastCheckedAt?"Reply monitor last checked "+dateTime(sync.lastCheckedAt)+(sync.lastError?" · Attention: "+sync.lastError:" · Last run succeeded."):"Reply monitor has not completed a scheduled check yet.")+" Review each audit finding before outreach."; }
 }catch(error){if(status)status.textContent="Could not load business leads: "+error.message;}
}
async function runBusinessDiscovery(){
 if(!cloudMode){toast("Sign in to the secure cloud workspace before running discovery.");return;}
 const button=$("run-business-discovery"),status=$("business-discovery-status");
 const market=$("business-market")?.value||"both",segment=$("business-segments")?.value||"both";
 const segmentMap={both:["home_services","coaching","professional_services","hospitality","ecommerce"],home_services:["home_services"],coaching:["coaching"],professional_services:["professional_services"],hospitality:["hospitality"],ecommerce:["ecommerce"]};
 const segments=segmentMap[segment]||segmentMap.both;
 button.disabled=true;button.textContent="Searching and auditing…";
 if(status)status.textContent="Searching public business websites and checking candidate homepages. This may take a minute.";
 try{
  const result=await api("/api/business-discovery/run",{method:"POST",body:JSON.stringify({market,segments})});
  if(status)status.textContent="Discovery finished: "+result.businessesFound+" candidates found, "+result.websitesAudited+" websites audited, "+result.leadsSaved+" qualified leads saved, "+Number(result.rejectedAfterAudit||0)+" rejected after homepage verification.";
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
  if(actionName==="business-email-reconcile"){
    if(!confirm("Open Gmail Sent and verify that this BusinessFix message was NOT sent. Only confirm if you have checked. Release the duplicate-send lock?"))return;
    await api("/api/businesses/"+encodeURIComponent(id)+"/email-reconcile",{method:"POST",body:JSON.stringify({confirmedNotSent:true})});
    toast("Email attempt reconciled. You can prepare a fresh draft and retry.");await refreshBusinessLeads();
   }else if(actionName==="business-pagespeed"){
   const result=await api("/api/businesses/"+encodeURIComponent(id)+"/pagespeed",{method:"POST",body:"{}"});
   const scoreText=value=>value===null||value===undefined?"Not available":String(value)+"/100";
   const metricRows=Object.entries(result.labMetrics||{}).map(([key,value])=>"<li><strong>"+esc(value.title||key)+":</strong> "+esc(value.displayValue||scoreText(value.score))+"</li>").join("");
   const opportunities=(result.opportunities||[]).map(item=>"<li><strong>"+esc(item.title)+"</strong>"+(item.displayValue?" — "+esc(item.displayValue):"")+(item.savingsMs?" (estimated "+esc(item.savingsMs)+" ms potential savings)":"")+"</li>").join("");
   const fieldSummary=result.fieldDataAvailable?"Real-user field data was available from Chrome UX Report. Values below describe the available origin/page dataset.":"No real-user field data was available for this URL/origin; lab results are still shown.";
   $("modal-body").innerHTML='<div class="eyebrow">GOOGLE PAGESPEED INSIGHTS · MOBILE</div><h2>'+esc(result.businessName)+'</h2><p class="helper">'+esc(result.website)+'</p><div class="stats-grid"><article class="stat-card"><div class="stat-label">Performance</div><div class="stat-number">'+scoreText(result.scores.performance)+'</div></article><article class="stat-card"><div class="stat-label">Accessibility</div><div class="stat-number">'+scoreText(result.scores.accessibility)+'</div></article><article class="stat-card"><div class="stat-label">Best practices</div><div class="stat-number">'+scoreText(result.scores.bestPractices)+'</div></article><article class="stat-card"><div class="stat-label">SEO</div><div class="stat-number">'+scoreText(result.scores.seo)+'</div></article></div><h3>Lab diagnostics</h3><ul>'+(metricRows||'<li>No lab metrics returned.</li>')+'</ul><h3>Real-user data</h3><p>'+esc(fieldSummary)+'</p><pre class="proposal-text">'+esc(JSON.stringify(result.fieldMetrics||{},null,2))+'</pre><h3>Priority opportunities</h3><ul>'+(opportunities||'<li>No significant Lighthouse opportunities were returned.</li>')+'</ul><p class="helper">Tested '+esc(new Date(result.testedAt).toLocaleString())+'. Lighthouse lab scores are diagnostic snapshots; field data is based on real Chrome user experiences when available. Neither is a search ranking or guarantee.</p><div class="form-actions"><button class="primary-btn" id="close-pagespeed" type="button">Close report</button></div>';
   $("modal").classList.add("open");$("modal").setAttribute("aria-hidden","false");$("close-pagespeed").onclick=closeModal;
   await refreshBusinessLeads();
  }else if(actionName==="business-audit"){
   const result=await api("/api/businesses/"+encodeURIComponent(id)+"/audit",{method:"POST",body:"{}"});
   toast("Website re-audited. Score: "+result.score);await refreshBusinessLeads();
  }else if(actionName==="business-whatsapp-draft"){
   const draft=await api("/api/businesses/"+encodeURIComponent(id)+"/whatsapp-draft",{method:"POST",body:"{}"});
   const digits=String(draft.phone||"").replace(/\D/g,"");
   const waUrl="https://wa.me/"+digits+"?text="+encodeURIComponent(draft.body);
   $("modal-body").innerHTML='<div class="eyebrow">WHATSAPP PROPOSAL · NOT SENT</div><h2>AI search and website improvement</h2><p class="helper">Recipient: '+esc(draft.phone||"No verified number")+'</p><pre class="proposal-text">'+esc(draft.body)+'</pre><div class="notice"><strong>Template delivery note.</strong> The API sends the configured Meta-approved template with the exact parameters shown in the approval queue. The draft above is a suggested preview, not the actual Meta template text.</div><div class="notice"><strong>Permission required.</strong> A publicly listed phone number is not WhatsApp marketing consent. Do not send unsolicited proposals. Use the chat link only where contact is lawful and appropriate.</div><div class="form-actions"><button class="primary-btn" id="open-business-wa" type="button" '+(draft.whatsappOptIn?'':'disabled')+'>Open WhatsApp</button><button class="secondary-btn" id="close-business-wa">Close</button></div><div class="form-grid"><label>Consent evidence (where/how permission was given)<input id="business-wa-consent-source" placeholder="e.g. Website opt-in form, date and wording"></label><label class="checkbox-row"><input id="business-wa-consent-confirm" type="checkbox"> I verified explicit WhatsApp opt-in for this number.</label></div><div class="form-actions"><button class="secondary-btn" id="save-business-wa-consent">Record verified opt-in</button>' + '<button class="secondary-btn" id="revoke-business-wa-consent" '+(draft.whatsappOptIn?'':'hidden')+'>Revoke WhatsApp opt-in</button>' + '<button class="primary-btn" id="send-business-wa-api" '+(draft.whatsappOptIn?'':'disabled')+'>Request owner approval for WhatsApp</button>' +'</div><p class="helper" id="business-wa-status">'+(draft.whatsappOptIn?"Opt-in already recorded. Sending still requires an approved Meta template and configured API credentials.":"API sending disabled until explicit opt-in is recorded.")+'</p>';
   $("modal").classList.add("open");$("modal").setAttribute("aria-hidden","false");
   $("close-business-wa").onclick=closeModal;$("open-business-wa").onclick=()=>{if(!$("open-business-wa").disabled)window.open(waUrl,"_blank","noopener,noreferrer");};
   $("save-business-wa-consent").onclick=async()=>{try{if(!$("business-wa-consent-confirm").checked)throw new Error("Confirm that explicit opt-in was verified.");await api("/api/businesses/"+encodeURIComponent(id)+"/whatsapp-consent",{method:"PATCH",body:JSON.stringify({optedIn:true,confirmed:true,consentSource:$("business-wa-consent-source").value})});setText("business-wa-status","WhatsApp opt-in recorded. You may now use the approved-template API send option.");$("send-business-wa-api").disabled=false;$("open-business-wa").disabled=false;$("revoke-business-wa-consent").hidden=false;toast("WhatsApp opt-in recorded.");await refreshBusinessLeads();}catch(e){setText("business-wa-status",e.message);toast(e.message);}};
   $("revoke-business-wa-consent").onclick=async()=>{if(!confirm("Record that this business has withdrawn WhatsApp permission?"))return;try{await api("/api/businesses/"+encodeURIComponent(id)+"/whatsapp-consent",{method:"PATCH",body:JSON.stringify({optedIn:false,confirmed:true,consentSource:"Owner revoked consent in dashboard"})});setText("business-wa-status","WhatsApp permission withdrawn. API sending and chat launch are disabled.");$("send-business-wa-api").disabled=true;$("open-business-wa").disabled=true;$("revoke-business-wa-consent").hidden=true;toast("WhatsApp opt-in revoked.");await refreshBusinessLeads();}catch(e){setText("business-wa-status",e.message);toast(e.message);}};
   $("send-business-wa-api").onclick=async()=>{if(!confirm("Submit this consent-verified WhatsApp template request for owner approval? Nothing will be sent until approved and executed."))return;try{$("send-business-wa-api").disabled=true;const approval=await api("/api/businesses/"+encodeURIComponent(id)+"/whatsapp-approval",{method:"POST",body:JSON.stringify({draftId:draft.id})});setText("business-wa-status","WhatsApp approval requested. No message has been sent. Review the exact recipient, consent evidence and approved template in the AI Agent queue.");toast("WhatsApp approval request created. Nothing was sent.");await refreshAgentOverview();}catch(e){setText("business-wa-status",e.message);toast(e.message);}finally{$("send-business-wa-api").disabled=false;}};
   await refreshBusinessLeads();
  }else if(actionName==="business-interested"){
   if(!confirm("Confirm that this business has replied positively or explicitly expressed interest?"))return;
   await api("/api/businesses/"+encodeURIComponent(id)+"/status",{method:"PATCH",body:JSON.stringify({status:"interested"})});
   toast("Business marked as interested. You can now create an approved project after agreeing terms.");await refreshBusinessLeads();await refreshActivity();
  }else if(actionName==="business-convert"){
   const lead=(await api("/api/businesses")).businesses.find(x=>x.id===id);
   if(!lead)throw new Error("Business lead not found. Refresh the list and retry.");
   $("modal-body").innerHTML='<div class="eyebrow">CLIENT AGREEMENT · OWNER CONFIRMATION</div><h2>Create approved project</h2><p class="helper">Business: '+esc(lead.business_name)+' · '+esc(lead.website_url)+'</p><div class="notice"><strong>Only continue after the client has accepted.</strong> Enter the exact agreed scope, fee and deadline. This creates a client and project record; it does not send an invoice or payment link.</div><form id="business-convert-form" class="entry-form"><label>Client / contact name<input id="convert-client-name" required maxlength="160" value="'+esc(lead.business_name)+'"></label><label>Client email<input id="convert-client-email" type="email" maxlength="254" value="'+esc(lead.public_email||"")+'" placeholder="Client email"></label><label>Project name<input id="convert-project-name" required maxlength="160" value="'+esc(lead.business_name+" — agreed project")+'"></label><label>Agreed project amount (INR)<input id="convert-amount" type="number" min="1" step="0.01" required placeholder="Agreed fee"></label><label>Agreed delivery date<input id="convert-due-date" type="date" required></label><label>Agreed scope and deliverables<textarea id="convert-scope" required minlength="20" maxlength="10000" rows="5" placeholder="List the exact deliverables, exclusions and acceptance criteria agreed with the client."></textarea></label><label class="checkbox-row"><input type="checkbox" id="convert-terms-confirmed" required> I confirm the client has accepted this scope, price and delivery date.</label><div class="form-actions"><button class="primary-btn" type="submit">Create client and project</button><button class="secondary-btn" type="button" id="close-business-convert">Cancel</button></div><p class="helper" id="business-convert-status">No email, WhatsApp message, invoice or payment link will be sent by this action.</p></form>';
   $("modal").classList.add("open");$("modal").setAttribute("aria-hidden","false");
   $("close-business-convert").onclick=closeModal;
   $("business-convert-form").onsubmit=async e=>{e.preventDefault();const submit=e.currentTarget.querySelector('button[type="submit"]');submit.disabled=true;submit.textContent="Creating project…";try{const result=await api("/api/businesses/"+encodeURIComponent(id)+"/convert-to-project",{method:"POST",body:JSON.stringify({clientName:$("convert-client-name").value,clientEmail:$("convert-client-email").value,projectName:$("convert-project-name").value,agreedAmount:$("convert-amount").value,dueDate:$("convert-due-date").value,scope:$("convert-scope").value,termsConfirmed:$("convert-terms-confirmed").checked})});setText("business-convert-status","Project created: "+result.projectName+". Client and project records are saved. Payment setup remains a separate owner-approved step.");toast("Approved project created.");await loadCloudWorkspace();await refreshBusinessLeads();await refreshExecutionQueue();closeModal();}catch(error){setText("business-convert-status",error.message);toast(error.message);}finally{submit.disabled=false;submit.textContent="Create client and project";}};
  }else if(actionName==="business-draft"){
   const draft=await api("/api/businesses/"+encodeURIComponent(id)+"/outreach-draft",{method:"POST",body:"{}"});
   $("modal-body").innerHTML='<div class="eyebrow">BUSINESSFIX EMAIL · OWNER REVIEW</div><h2>'+esc(draft.subject)+'</h2><p class="helper">Recipient: '+esc(draft.recipient||"No public email found — email sending unavailable")+'</p><pre class="proposal-text">'+esc(draft.body)+'</pre><div class="notice"><strong>Not sent yet.</strong> A public email address is not automatically permission to send marketing. Verify the recipient, findings and applicable local marketing/privacy rules before sending.</div><div class="form-grid"><label class="checkbox-row"><input type="checkbox" id="business-email-lawful-basis"> I reviewed this recipient and confirm I have a lawful basis/required consent to contact this business.</label></div><p class="helper" id="business-email-status">Sending uses the connected sanjivsinha06@gmail.com account, with a one-email-per-hour and ten-per-day workspace limit.</p><div class="form-actions"><button class="secondary-btn" id="copy-business-draft">Copy draft</button><button class="primary-btn" id="send-business-email" '+(draft.recipient?'':'disabled')+'>Request owner approval</button><button class="secondary-btn" id="close-business-draft">Close</button></div>';
   $("modal").classList.add("open");$("modal").setAttribute("aria-hidden","false");
   $("close-business-draft").onclick=closeModal;
   $("copy-business-draft").onclick=()=>navigator.clipboard?.writeText(draft.body).then(()=>toast("Draft copied. Nothing was sent."),()=>toast("Copy unavailable in this browser."));
   $("send-business-email").onclick=async()=>{if(!$("business-email-lawful-basis").checked){setText("business-email-status","Confirm the lawful basis/required consent before requesting approval.");return;}if(!confirm("Submit this exact email draft to the owner approval queue? It will not be sent until approved and executed."))return;const sendButton=$("send-business-email");sendButton.disabled=true;sendButton.textContent="Requesting approval…";try{const approval=await api("/api/businesses/"+encodeURIComponent(id)+"/email-approval",{method:"POST",body:JSON.stringify({draftId:draft.id,lawfulBasisConfirmed:true})});setText("business-email-status","Approval requested. No email has been sent. Review and approve the exact message in the AI Agent approval queue, then execute it from that queue.");sendButton.textContent="Approval requested";toast("Email approval request created. Nothing was sent.");await refreshAgentOverview();await refreshBusinessLeads();}catch(error){setText("business-email-status",error.message);sendButton.disabled=false;sendButton.textContent="Request owner approval";toast(error.message);}};
   await refreshBusinessLeads();
  }
 }catch(error){toast(error.message);}
 finally{button.disabled=false;}
});

renderServiceCatalogue();
render();restoreSession();
