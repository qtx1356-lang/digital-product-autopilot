const $ = function(id){return document.getElementById(id);};
let authMode="register", activeTab="overview", currentRole="coach", leads=[], learners=[], tasks=[], risks=[], integrations=[];
async function api(path,options){
  const response=await fetch(path,Object.assign({credentials:"same-origin",headers:{"content-type":"application/json"}},options||{}));
  const data=await response.json().catch(function(){return {};});
  if(!response.ok) throw new Error(data.error||"Request failed.");
  return data;
}
function toast(message){$("toast").textContent=message;$("toast").classList.add("show");setTimeout(function(){$("toast").classList.remove("show");},2400);}
function openAuth(mode){authMode=mode; $("auth-title").textContent=mode==="register"?"Create your workspace":"Welcome back";$("auth-subtitle").textContent=mode==="register"?"Start with a secure owner account.":"Sign in to your private workspace."; $("name-label").hidden=mode!=="register";$("workspace-label").hidden=mode!=="register";$("auth-submit").textContent=mode==="register"?"Create secure workspace":"Sign in";$("switch-auth").innerHTML=mode==="register"?'Already have an account? <button type="button">Sign in</button>':'New to StudentSuccess AI? <button type="button">Create a workspace</button>';$("auth-error").textContent="";$("auth-modal").hidden=false;}
function closeAuth(){$("auth-modal").hidden=true;}
function showApp(){ $("marketing").hidden=true;$("app").hidden=false;loadWorkspace();}
function showMarketing(){ $("app").hidden=true;$("marketing").hidden=false;}
function setTab(tab){
 activeTab=tab;document.querySelectorAll(".app-nav button").forEach(function(b){b.classList.toggle("active",b.dataset.tab===tab);});
 document.querySelectorAll(".tab-panel").forEach(function(p){p.classList.toggle("active",p.id==="tab-"+tab);});
 $("current-tab").textContent=tab.toUpperCase().replace("-"," ");$("page-title").textContent=tab==="overview"?"Overview":tab==="tasks"?"Follow-up tasks":tab.charAt(0).toUpperCase()+tab.slice(1);
 $("add-record").hidden=tab==="integrations";$("add-record").textContent=tab==="overview"||tab==="leads"?"＋ Add lead":tab==="learners"?"＋ Add learner":"＋ Add task";
}
function renderList(target,items,kind){
 const node=$(target);
 if(!items.length){node.innerHTML='<div class="empty-list">No records yet. Use the button above to add your first record.</div>';return;}
 node.innerHTML=items.map(function(item){
  const name=kind==="task"?item.title:item.full_name;
  const detail=kind==="lead"?(item.course_interest||"Course interest not set")+" · "+item.stage:kind==="learner"?(item.cohort_name||"No cohort assigned")+" · "+item.status:(item.reason||"Follow-up action")+(item.assignee_name?" · Assigned to "+item.assignee_name:"")+(item.outcome_code?" · Outcome: "+item.outcome_code.replaceAll("_"," "):"");
  let action=kind==="task"&&item.status==="open"?'<button class="row-action" data-complete="'+item.id+'">Mark done</button>':"";
  if(kind==="learner"){
   if(currentRole==="owner"||currentRole==="admin")action+='<button class="row-action" data-export-learner="'+item.id+'">Export</button>';
   if(currentRole!=="analyst"&&Number(item.consent_email)===1)action+='<button class="row-action" data-revoke-consent="email" data-learner-id="'+item.id+'">Revoke email</button>';
   if(currentRole!=="analyst"&&Number(item.consent_whatsapp)===1)action+='<button class="row-action" data-revoke-consent="whatsapp" data-learner-id="'+item.id+'">Revoke WhatsApp</button>';
   if(currentRole==="owner")action+='<button class="row-action danger" data-delete-learner="'+item.id+'">Delete</button>';
  }
  return '<div class="data-row"><div class="row-main"><b>'+escapeHtml(name)+'</b><small>'+escapeHtml(detail)+'</small></div><span class="row-badge">'+escapeHtml(kind==="task"?item.status:kind)+'</span><div class="row-actions">'+action+'</div></div>';
 }).join("");
}
function parseCsv(text){
 const rows=[];let row=[],field="",quoted=false;
 for(let i=0;i<text.length;i++){const ch=text[i],next=text[i+1];
  if(quoted){if(ch==='"'&&next==='"'){field+='"';i++;}else if(ch==='"')quoted=false;else field+=ch;}
  else if(ch==='"'&&field.length===0)quoted=true;
  else if(ch===","){row.push(field);field="";}
  else if(ch==="\n"){row.push(field);rows.push(row);row=[];field="";}
  else if(ch!=="\r")field+=ch;
 }
 if(quoted)throw new Error("CSV contains an unclosed quoted field.");
 if(field.length||row.length){row.push(field);rows.push(row);}
 return rows.filter(function(r){return r.some(function(v){return String(v).trim()!=="";});});
}
function csvDate(value){const v=String(value||"").trim();if(!v)return "";if(/^\d{4}-\d{2}-\d{2}$/.test(v))return v;return "";}
async function importLearnerCsv(file){
 if(!file)return;
 const result=$("import-result");result.hidden=false;result.textContent="Reading CSV…";
 try{
  if(file.size>2*1024*1024)throw new Error("CSV must be smaller than 2 MB.");
  const rows=parseCsv(await file.text());if(rows.length<2)throw new Error("Add a header row and at least one learner.");
  const headers=rows.shift().map(function(x){return String(x).trim().toLowerCase().replace(/[\s-]+/g,"_");});
  const index={};headers.forEach(function(x,i){index[x]=i;});
  if(index.full_name===undefined&&index.name===undefined)throw new Error("CSV needs a full_name or name column.");
  const get=function(row,key){return index[key]===undefined?"":String(row[index[key]]||"").trim();};
  const learners=rows.map(function(row){return {fullName:get(row,"full_name")||get(row,"name"),email:get(row,"email"),phone:get(row,"phone"),enrolledOn:csvDate(get(row,"enrolled_on")),nextRenewalOn:csvDate(get(row,"next_renewal_on")),lastActivityAt:csvDate(get(row,"last_activity_at")),notes:get(row,"notes")};}).filter(function(x){return x.fullName;});
  if(!learners.length)throw new Error("No learner names found in the CSV.");
  if(learners.length>500)throw new Error("This upload has "+learners.length+" learners. Split it into files of 500 or fewer.");
  result.textContent="Importing "+learners.length+" learners…";
  const outcome=await api("/api/learners/import",{method:"POST",body:JSON.stringify({learners:learners})});
  result.textContent="Import complete: "+outcome.imported+" added, "+outcome.skipped+" duplicates skipped, "+outcome.invalid+" invalid rows skipped. No communication consent was created.";
  await loadWorkspace();
 }catch(error){result.textContent="Import not completed: "+error.message;}
}
function escapeHtml(value){return String(value==null?"":value).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});}
async function loadWorkspace(){
 try{
  const [me,dash,l,lrs,t,r,ints]=await Promise.all([api("/api/me"),api("/api/dashboard"),api("/api/leads"),api("/api/learners"),api("/api/tasks"),api("/api/risks"),api("/api/integrations")]);
  $("workspace-name").textContent=me.workspace.name;$("user-email").textContent=me.user.email;currentRole=me.user.role;
  leads=l.items||[];learners=lrs.items||[];tasks=t.items||[];risks=r.items||[];integrations=ints.items||[];renderIntegrations();
  $("metric-leads").textContent=dash.leads;$("metric-learners").textContent=dash.activeLearners;$("metric-tasks").textContent=dash.openTasks;$("metric-inactive").textContent=dash.inactiveLearners;$("metric-renewals").textContent=dash.renewalsDue;$("metric-risks").textContent=dash.openRiskFlags;$("metric-reengaged").textContent=dash.reportedReengagements30d||0;
  $("overview-risks").innerHTML=risks.length?risks.slice(0,8).map(function(x){
    const action={inactive_learner:"Check in and ask what is blocking progress.",missed_attendance:"Confirm the absence and offer a catch-up plan.",onboarding_incomplete:"Help the learner complete the next onboarding step.",renewal_due:"Review renewal timing and learner intent.",payment_overdue:"Ask the billing owner to verify the payment status."}[x.flag_type]||"Review the evidence and decide the next supportive action.";
    const evidence=x.evidence_event_type?"Evidence: "+x.evidence_event_type.replaceAll("_"," ")+" · "+(x.evidence_source||"source not recorded")+" · "+new Date(x.evidence_occurred_at).toLocaleString():"Evidence: no linked source event is available; verify this signal before acting.";
    return '<div class="data-row"><div class="row-main"><b>'+escapeHtml(x.learner_name)+' · '+escapeHtml(x.flag_type.replaceAll("_"," "))+'</b><small>'+escapeHtml(x.reason)+'</small><small>'+escapeHtml(evidence)+'</small><small>Suggested next step: '+escapeHtml(action)+'</small></div><span class="row-badge">'+escapeHtml(x.severity)+'</span><button class="row-action" data-resolve-risk="'+x.id+'">Resolve</button></div>';
   }).join(""):'<div class="empty-state">No open risk signals. Log a learner event to test the workflow.</div>';
  const open=tasks.filter(function(x){return x.status==="open";}).slice(0,6);
  $("overview-tasks").innerHTML=open.length?open.map(function(x){return '<div class="data-row"><div class="row-main"><b>'+escapeHtml(x.title)+'</b><small>'+escapeHtml(x.learner_name||x.lead_name||"Linked record")+' · '+escapeHtml(x.reason)+(x.assignee_name?' · Assigned to '+escapeHtml(x.assignee_name):'')+'</small></div><button class="row-action" data-complete="'+x.id+'">Mark done</button></div>';}).join(""):'<div class="empty-state">No open tasks. Your workspace is clear.</div>';
  renderList("lead-list",leads,"lead");renderList("learner-list",learners,"learner");renderList("task-list",tasks,"task");
 }catch(error){if(error.message==="Authentication required."){showMarketing();openAuth("login");}else notice(error.message);}
}
function notice(message){$("notice").textContent=message;$("notice").hidden=false;}
function recordForm(kind){
 const fields={
 lead:'<label>Full name<input name="fullName" required maxlength="100"></label><label>Email<input name="email" type="email"></label><label>Phone<input name="phone" maxlength="30"></label><label>Course interest<input name="courseInterest" maxlength="120"></label><label>Source<input name="source" value="manual"></label><label><input type="checkbox" name="consentEmail"> Email follow-up consent recorded</label><label><input type="checkbox" name="consentWhatsapp"> WhatsApp follow-up consent recorded</label>',
 learner:'<label>Full name<input name="fullName" required maxlength="100"></label><label>Email<input name="email" type="email"></label><label>Phone<input name="phone" maxlength="30"></label><label>Enrolled on<input name="enrolledOn" type="date"></label><label>Next renewal date<input name="nextRenewalOn" type="date"></label><label>Last activity date<input name="lastActivityAt" type="date"></label><label><input type="checkbox" name="consentEmail"> Email follow-up consent recorded</label><label><input type="checkbox" name="consentWhatsapp"> WhatsApp follow-up consent recorded</label>',
 task:'<label>Task title<input name="title" required maxlength="160"></label><label>Reason<input name="reason" maxlength="500"></label><label>Link to record<select name="link" required><option value="">Choose a lead or learner</option>'+leads.map(function(x){return '<option value="lead:'+x.id+'">Lead: '+escapeHtml(x.full_name)+'</option>';}).join("")+learners.map(function(x){return '<option value="learner:'+x.id+'">Learner: '+escapeHtml(x.full_name)+'</option>';}).join("")+'</select></label><label>Due date<input name="dueAt" type="date"></label>',
 event:'<label>Learner<select name="learnerId" required><option value="">Choose a learner</option>'+learners.map(function(x){return '<option value="'+x.id+'">'+escapeHtml(x.full_name)+'</option>';}).join("")+'</select></label><label>Event type<select name="eventType" required><option value="activity">Learning activity recorded</option><option value="attendance_missed">Missed attendance</option><option value="onboarding_incomplete">Onboarding incomplete</option><option value="renewal_due">Renewal due</option><option value="payment_overdue">Payment overdue</option></select></label><label>Source system<input name="source" value="manual" maxlength="80"></label><label>Event date<input name="occurredAt" type="datetime-local"></label><label>Source event ID<input name="sourceEventId" maxlength="160" placeholder="Optional for manual events"></label>'
 };
 $("record-title").textContent=kind==="lead"?"Add a lead":kind==="learner"?"Add a learner":kind==="event"?"Log learner event":"Create follow-up task";$("record-fields").innerHTML=fields[kind];$("record-error").textContent="";$("record-modal").dataset.kind=kind;$("record-modal").hidden=false;
}
async function saveRecord(event){
 event.preventDefault();const kind=$("record-modal").dataset.kind;const data=Object.fromEntries(new FormData($("record-form")).entries());data.consentEmail=$("record-form").elements.consentEmail?$("record-form").elements.consentEmail.checked:false;data.consentWhatsapp=$("record-form").elements.consentWhatsapp?$("record-form").elements.consentWhatsapp.checked:false;
 if(kind==="task"){const link=data.link.split(":");data[link[0]==="lead"?"leadId":"learnerId"]=link[1];delete data.link;}
 if(kind==="event"){data.sourceEventId=data.sourceEventId||("manual-"+Date.now()+"-"+Math.random().toString(36).slice(2));data.occurredAt=data.occurredAt?new Date(data.occurredAt).toISOString():new Date().toISOString();}
 try{await api(kind==="event"?"/api/events/import":"/api/"+(kind==="lead"?"leads":kind==="learner"?"learners":"tasks"),{method:"POST",body:JSON.stringify(kind==="event"?{events:[data]}:data)});$("record-modal").hidden=true;$("record-form").reset();toast("Record saved.");await loadWorkspace();setTab(kind==="task"?"tasks":kind==="lead"?"leads":kind==="learner"?"learners":"overview");}
 catch(error){$("record-error").textContent=error.message;}
}
async function resolveRisk(id){
 try{await api("/api/risks/"+id+"/resolve",{method:"POST",body:"{}"});toast("Risk flag resolved.");await loadWorkspace();}catch(error){notice(error.message);}
}
async function completeTask(id){
 const outcomeCode=prompt("Record the intervention outcome: reengaged, no_response, needs_support, payment_resolved, renewed, or other","reengaged");
 if(!outcomeCode)return;
 const allowed=["reengaged","no_response","needs_support","payment_resolved","renewed","other"];
 const normalized=outcomeCode.trim().toLowerCase();
 if(allowed.indexOf(normalized)<0){notice("Enter one of the listed outcome codes.");return;}
 const outcomeNotes=prompt("Optional notes (avoid sensitive personal details):","")||"";
 try{await api("/api/tasks/"+id+"/complete",{method:"POST",body:JSON.stringify({outcomeCode:normalized,outcomeNotes:outcomeNotes})});toast("Intervention outcome recorded.");await loadWorkspace();}
 catch(error){notice(error.message);}
}
async function exportLearner(id){
 try{const data=await api("/api/learners/"+id+"/export");const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="learner-export-"+id+".json";a.click();URL.revokeObjectURL(url);toast("Learner export prepared.");}
 catch(error){notice(error.message);}
}
async function revokeLearnerConsent(id,channel){
 if(!confirm("Record withdrawal of "+channel+" follow-up consent for this learner?"))return;
 try{await api("/api/learners/"+id+"/consent/revoke",{method:"POST",body:JSON.stringify({channel:channel})});toast(channel+" consent revoked.");await loadWorkspace();}
 catch(error){notice(error.message);}
}
async function deleteLearner(id){
 if(prompt("Permanently delete this learner and related events/tasks? Type the learner ID to confirm:")!==id)return;
 try{await api("/api/learners/"+id+"/delete",{method:"POST",body:JSON.stringify({confirmLearnerId:id})});toast("Learner data deleted.");await loadWorkspace();}
 catch(error){notice(error.message);}
}
async function revokeIntegration(id){
 if(!confirm("Revoke this integration? Its signing token will stop working immediately."))return;
 try{await api("/api/integrations/"+id+"/revoke",{method:"POST",body:"{}"});toast("Integration revoked.");await loadWorkspace();}
 catch(error){notice(error.message);}
}
function renderIntegrations(){
 const node=$("integration-list");if(!node)return;
 if(!integrations.length){node.innerHTML='<div class="empty-list">No integrations created yet.</div>';return;}
 node.innerHTML=integrations.map(function(x){
  return '<div class="data-row"><div class="row-main"><b>'+escapeHtml(x.name)+'</b><small>Endpoint: /api/webhooks/'+escapeHtml(x.id)+'/events</small></div><span class="row-badge">'+(x.enabled?"Enabled":"Disabled")+'</span>'+(x.enabled?'<button class="row-action" data-revoke-integration="'+escapeHtml(x.id)+'">Revoke</button>':"")+'</div>';
 }).join("");
}
$("integration-form").addEventListener("submit",async function(e){
 e.preventDefault();const name=new FormData(e.currentTarget).get("name");
 try{const created=await api("/api/integrations",{method:"POST",body:JSON.stringify({name:name})});
 const box=$("integration-token");box.hidden=false;box.textContent="Copy this one-time signing token and store it securely: "+created.signingToken+" | "+created.signatureInstructions;
 e.currentTarget.reset();await loadWorkspace();
 }catch(error){notice(error.message);}
});
document.querySelectorAll("[data-tab]").forEach(function(b){b.addEventListener("click",function(){setTab(b.dataset.tab);});});
document.addEventListener("click",function(e){
 const complete=e.target.closest("[data-complete]");if(complete){completeTask(complete.dataset.complete);return;}
 const resolve=e.target.closest("[data-resolve-risk]");if(resolve){resolveRisk(resolve.dataset.resolveRisk);return;}
 const revoke=e.target.closest("[data-revoke-integration]");if(revoke){revokeIntegration(revoke.dataset.revokeIntegration);return;}
 const exp=e.target.closest("[data-export-learner]");if(exp){exportLearner(exp.dataset.exportLearner);return;}
 const consent=e.target.closest("[data-revoke-consent]");if(consent){revokeLearnerConsent(consent.dataset.learnerId,consent.dataset.revokeConsent);return;}
 const del=e.target.closest("[data-delete-learner]");if(del){deleteLearner(del.dataset.deleteLearner);return;}
 const go=e.target.closest("[data-go]");if(go){setTab(go.dataset.go);return;}
 const add=e.target.closest("[data-add]");if(add){recordForm(add.dataset.add);return;}
});
["open-register","hero-start","closing-start"].forEach(function(id){$(id).addEventListener("click",function(){openAuth("register");});});
$("open-login").addEventListener("click",function(){openAuth("login");});
$("close-modal").addEventListener("click",closeAuth);$("close-record").addEventListener("click",function(){$("record-modal").hidden=true;});
$("switch-auth").addEventListener("click",function(e){if(e.target.tagName==="BUTTON")openAuth(authMode==="register"?"login":"register");});
$("auth-form").addEventListener("submit",async function(e){
 e.preventDefault();$("auth-error").textContent="";const data=Object.fromEntries(new FormData(e.currentTarget).entries());
 try{await api(authMode==="register"?"/api/auth/register":"/api/auth/login",{method:"POST",body:JSON.stringify(data)});closeAuth();showApp();toast("Welcome to your workspace.");}
 catch(error){$("auth-error").textContent=error.message;}
});
$("record-form").addEventListener("submit",saveRecord);
$("import-learners").addEventListener("click",function(){$("learner-csv-file").click();});
$("learner-csv-file").addEventListener("change",function(e){importLearnerCsv(e.target.files&&e.target.files[0]);e.target.value="";});
$("download-learner-template").addEventListener("click",function(){
 const csv="full_name,email,phone,enrolled_on,next_renewal_on,last_activity_at,notes\\nSample Learner,sample@example.com,+15551234567,2026-01-15,2026-12-30,2026-12-10,Replace with synthetic test data\\n";
 const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="studentsuccess-learners-template.csv";a.click();URL.revokeObjectURL(url);
});

$("add-record").addEventListener("click",function(){recordForm(activeTab==="learners"?"learner":activeTab==="tasks"?"task":"lead");});
$("logout").addEventListener("click",async function(){try{await api("/api/auth/logout",{method:"POST",body:"{}"});}catch{}showMarketing();toast("Signed out.");});
(async function(){try{await api("/api/me");showApp();}catch{showMarketing();}})();
