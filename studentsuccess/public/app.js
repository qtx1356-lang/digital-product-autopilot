const $ = function(id){return document.getElementById(id);};
let authMode="register", activeTab="overview", leads=[], learners=[], tasks=[], risks=[];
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
 $("add-record").textContent=tab==="overview"||tab==="leads"?"＋ Add lead":tab==="learners"?"＋ Add learner":"＋ Add task";
}
function renderList(target,items,kind){
 const node=$(target);
 if(!items.length){node.innerHTML='<div class="empty-list">No records yet. Use the button above to add your first record.</div>';return;}
 node.innerHTML=items.map(function(item){
  const name=kind==="task"?item.title:item.full_name;
  const detail=kind==="lead"?(item.course_interest||"Course interest not set")+" · "+item.stage:kind==="learner"?(item.cohort_name||"No cohort assigned")+" · "+item.status:(item.reason||"Follow-up action");
  const action=kind==="task"&&item.status==="open"?'<button class="row-action" data-complete="'+item.id+'">Mark done</button>':"";
  return '<div class="data-row"><div class="row-main"><b>'+escapeHtml(name)+'</b><small>'+escapeHtml(detail)+'</small></div><span class="row-badge">'+escapeHtml(kind==="task"?item.status:kind)+'</span>'+action+'</div>';
 }).join("");
}
function escapeHtml(value){return String(value==null?"":value).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});}
async function loadWorkspace(){
 try{
  const [me,dash,l,lrs,t,r]=await Promise.all([api("/api/me"),api("/api/dashboard"),api("/api/leads"),api("/api/learners"),api("/api/tasks"),api("/api/risks")]);
  $("workspace-name").textContent=me.workspace.name;$("user-email").textContent=me.user.email;
  leads=l.items||[];learners=lrs.items||[];tasks=t.items||[];risks=r.items||[];
  $("metric-leads").textContent=dash.leads;$("metric-learners").textContent=dash.activeLearners;$("metric-tasks").textContent=dash.openTasks;$("metric-inactive").textContent=dash.inactiveLearners;$("metric-renewals").textContent=dash.renewalsDue;$("metric-risks").textContent=dash.openRiskFlags;
  $("overview-risks").innerHTML=risks.length?risks.slice(0,8).map(function(x){return '<div class="data-row"><div class="row-main"><b>'+escapeHtml(x.learner_name)+' · '+escapeHtml(x.flag_type.replaceAll("_"," ")) +'</b><small>'+escapeHtml(x.reason)+'</small></div><span class="row-badge">'+escapeHtml(x.severity)+'</span><button class="row-action" data-resolve-risk="'+x.id+'">Resolve</button></div>';}).join(""):'<div class="empty-state">No open risk signals. Log a learner event to test the workflow.</div>';
  const open=tasks.filter(function(x){return x.status==="open";}).slice(0,6);
  $("overview-tasks").innerHTML=open.length?open.map(function(x){return '<div class="data-row"><div class="row-main"><b>'+escapeHtml(x.title)+'</b><small>'+escapeHtml(x.learner_name||x.lead_name||"Linked record")+' · '+escapeHtml(x.reason)+'</small></div><button class="row-action" data-complete="'+x.id+'">Mark done</button></div>';}).join(""):'<div class="empty-state">No open tasks. Your workspace is clear.</div>';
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
 try{await api("/api/tasks/"+id+"/complete",{method:"POST",body:"{}"});toast("Task completed.");await loadWorkspace();}
 catch(error){notice(error.message);}
}
document.querySelectorAll("[data-tab]").forEach(function(b){b.addEventListener("click",function(){setTab(b.dataset.tab);});});
document.addEventListener("click",function(e){
 const complete=e.target.closest("[data-complete]");if(complete){completeTask(complete.dataset.complete);return;}
 const resolve=e.target.closest("[data-resolve-risk]");if(resolve){resolveRisk(resolve.dataset.resolveRisk);return;}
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
$("add-record").addEventListener("click",function(){recordForm(activeTab==="learners"?"learner":activeTab==="tasks"?"task":"lead");});
$("logout").addEventListener("click",async function(){try{await api("/api/auth/logout",{method:"POST",body:"{}"});}catch{}showMarketing();toast("Signed out.");});
(async function(){try{await api("/api/me");showApp();}catch{showMarketing();}})();
