const KEY="freelancepilot.workspace.v1";
const API_BASE="https://freelancepilot-api.qtx1356.workers.dev";
let sessionToken=null;
const $=id=>document.getElementById(id);
const blank=()=>({opportunities:[],proposals:[],clients:[],projects:[],payments:[]});
const authGate=$("auth-gate");
$("local-mode").addEventListener("click",()=>{authGate.classList.add("hidden");$("mode-pill").innerHTML="<i></i> Local demo mode";toast("Local demo mode. Data stays in this browser.");});
$("login-form").addEventListener("submit",async e=>{e.preventDefault();const button=$("login-submit"),help=$("auth-help");button.disabled=true;button.textContent="Signing in…";help.textContent="Connecting securely to FreelancePilot…";try{const response=await fetch(API_BASE+"/auth/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({password:$("login-password").value})});const data=await response.json();if(!response.ok||!data.token)throw new Error(data.error||"Sign-in is not available yet.");sessionToken=data.token;authGate.classList.add("hidden");$("mode-pill").innerHTML="<i></i> Signed in · data local";toast("Signed in. Your workspace records are still stored in this browser.");}catch(error){help.textContent=error.message+" You can use local demo mode meanwhile.";toast("Secure sign-in unavailable.");}finally{button.disabled=false;button.textContent="Sign in securely";$("login-password").value="";}});
let db=load(),toastTimer;
function load(){try{return {...blank(),...JSON.parse(localStorage.getItem(KEY)||"{}")}}catch{return blank()}}
function save(){localStorage.setItem(KEY,JSON.stringify(db));render()}
function esc(v=""){return String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function money(v){return "₹"+Number(v||0).toLocaleString("en-IN")}
function date(v){return v?new Date(v).toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric"}):"Not set"}
function id(){return crypto.randomUUID?crypto.randomUUID():String(Date.now()+Math.random())}
function toast(msg){$("toast").textContent=msg;$("toast").classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>$("toast").classList.remove("show"),2300)}
const titles={overview:"Overview",opportunities:"Opportunities",proposals:"Proposals",clients:"Clients",projects:"Projects",payments:"Payments"};
function go(v){document.querySelectorAll(".view").forEach(x=>x.classList.toggle("active",x.id==="view-"+v));document.querySelectorAll(".nav-link").forEach(x=>x.classList.toggle("active",x.dataset.view===v));$("crumb").textContent=titles[v];window.scrollTo({top:0,behavior:"smooth"})}
document.querySelectorAll("[data-view]").forEach(b=>b.addEventListener("click",()=>go(b.dataset.view)));
document.querySelectorAll("[data-go]").forEach(b=>b.addEventListener("click",()=>go(b.dataset.go)));
document.querySelectorAll("[data-add]").forEach(b=>b.addEventListener("click",()=>openForm(b.dataset.add)));
function formFields(type){
 const common=(label,name,placeholder="",kind="text",required=false)=>`<label>${label}${required?" *":""}<input name="${name}" type="${kind}" placeholder="${placeholder}" ${required?"required":""}></label>`;
 const area=(label,name,placeholder="")=>`<label>${label}<textarea name="${name}" rows="3" placeholder="${placeholder}"></textarea></label>`;
 const select=(label,name,opts)=>`<label>${label}<select name="${name}">${opts.map(o=>`<option>${o}</option>`).join("")}</select></label>`;
 if(type==="opportunity")return common("Project / job title","title","e.g. WordPress website redesign", "text",true)+common("Client / company","client","Client name")+common("Source URL","url","https://…","url")+common("Budget (₹)","budget","e.g. 15000","number")+select("Status","status",["New","Shortlisted","Proposal drafted","Won","Closed"])+area("Project description","description","What does the client need?")+area("Notes","notes","Why is this a good fit?");
 if(type==="client")return common("Client / business name","name","Client name", "text",true)+common("Contact email","email","name@example.com","email")+common("Website","website","https://…","url")+area("Notes","notes","Contact details or preferences");
 if(type==="project")return common("Project name","name","Website redesign", "text",true)+common("Client","client","Client / company")+common("Agreed amount (₹)","amount","e.g. 25000","number")+common("Due date","due","", "date")+select("Status","status",["Not started","In progress","Review","Delivered","Completed"])+area("Scope / deliverables","scope","Agreed work and milestones");
 if(type==="payment")return common("Payment / milestone","name","e.g. Website project advance", "text",true)+common("Client","client","Client name")+common("Amount (₹)","amount","e.g. 10000","number")+common("Due date","due","", "date")+select("Status","status",["Pending","Paid","Overdue"])+area("Reference / notes","notes","Invoice reference or milestone");
 return "";
}
function openForm(type){const labels={opportunity:"Add opportunity",client:"Add client",project:"Add project",payment:"Add payment"};$("modal-body").innerHTML=`<div class="eyebrow">WORKSPACE ENTRY</div><h2 id="modal-title">${labels[type]}</h2><form id="entry-form" class="entry-form">${formFields(type)}<div class="form-actions"><button type="button" class="secondary-btn" id="cancel-form">Cancel</button><button class="primary-btn" type="submit">Save entry</button></div></form>`;$("modal").classList.add("open");$("modal").setAttribute("aria-hidden","false");$("cancel-form").onclick=closeModal;$("entry-form").onsubmit=e=>{e.preventDefault();const d=Object.fromEntries(new FormData(e.currentTarget).entries());db[type==="opportunity"?"opportunities":type==="client"?"clients":type==="project"?"projects":"payments"].unshift({id:id(),...d,createdAt:new Date().toISOString()});save();closeModal();toast("Saved to this browser.")}}
function closeModal(){$("modal").classList.remove("open");$("modal").setAttribute("aria-hidden","true")}
$("modal-close").onclick=closeModal;$("modal").addEventListener("click",e=>{if(e.target===$("modal"))closeModal()});document.addEventListener("keydown",e=>{if(e.key==="Escape")closeModal()});
function card(title,sub,meta,actions="",tag=""){return `<article class="item-card"><div class="item-top"><span class="tag">${esc(tag||"Record")}</span><small>${esc(meta||"")}</small></div><h3>${esc(title||"Untitled")}</h3><p>${esc(sub||"")}</p><div class="item-actions">${actions}</div></article>`}
function action(label,act,key,cls=""){return `<button class="small-btn ${cls}" data-action="${act}" data-id="${key}">${label}</button>`}
function render(){
 $("count-opportunities").textContent=db.opportunities.length;$("count-proposals").textContent=db.proposals.length;
 $("stat-opportunities").textContent=db.opportunities.length;$("stat-proposals").textContent=db.proposals.length;$("stat-projects").textContent=db.projects.filter(p=>!["Completed","Delivered"].includes(p.status)).length;
 $("stat-due").textContent=money(db.payments.filter(p=>p.status!=="Paid").reduce((s,p)=>s+Number(p.amount||0),0));
 const recent=db.opportunities.slice(0,4);$("overview-list").innerHTML=recent.length?recent.map(o=>card(o.title,o.client||o.description,date(o.createdAt),action("Draft proposal","draft",o.id)+action("View source","source",o.id),o.status)).join(""):'<div class="empty">Your pipeline is empty. Add your first opportunity.</div>';
 const q=($("opportunity-search")?.value||"").toLowerCase(),f=$("opportunity-filter")?.value||"";
 const ops=db.opportunities.filter(o=>(!f||o.status===f)&&[o.title,o.client,o.description].join(" ").toLowerCase().includes(q));
 $("opportunities-list").innerHTML=ops.map(o=>card(o.title,o.description||o.client,date(o.createdAt),action("Draft proposal","draft",o.id)+action("Change status","status",o.id)+action("Delete","delete-opportunity",o.id),o.status)).join("");$("opportunities-empty").style.display=ops.length?"none":"block";
 $("proposals-list").innerHTML=db.proposals.map(p=>card(p.title,p.body,date(p.createdAt),action("View draft","view-proposal",p.id)+action("Mark approved","approve",p.id),p.status)).join("");$("proposals-empty").style.display=db.proposals.length?"none":"block";
 $("clients-list").innerHTML=db.clients.map(c=>card(c.name,c.email||c.website,date(c.createdAt),action("Delete","delete-client",c.id),"Client")).join("");$("clients-empty").style.display=db.clients.length?"none":"block";
 $("projects-list").innerHTML=db.projects.map(p=>card(p.name,p.scope||p.client,date(p.due),action("Update status","project-status",p.id),p.status)).join("");$("projects-empty").style.display=db.projects.length?"none":"block";
 $("payments-list").innerHTML=db.payments.map(p=>card(p.name,(p.client||"")+" · "+money(p.amount),date(p.due),action("Toggle paid / pending","payment-toggle",p.id),p.status)).join("");$("payments-empty").style.display=db.payments.length?"none":"block";
}
function draftProposal(opp){const body=`Hello ${opp.client||"there"},\n\nI read your project brief for "${opp.title}" and would be glad to help. Based on the requirements shared, I can provide a clear, reliable solution with agreed milestones and regular updates.\n\nMy proposed approach:\n1. Confirm the scope, priorities and success criteria.\n2. Share a short plan and timeline before work begins.\n3. Build, review and refine the deliverables with your feedback.\n\nCould you share any additional details about the expected timeline and budget? I would be happy to discuss the next steps.\n\nBest regards\n[Your name]`;db.proposals.unshift({id:id(),opportunityId:opp.id,title:"Proposal: "+opp.title,body,status:"Draft — not sent",createdAt:new Date().toISOString()});opp.status="Proposal drafted";save();go("proposals");toast("Proposal draft created. Nothing was sent.")}
document.addEventListener("click",e=>{const b=e.target.closest("[data-action]");if(!b)return;const {action:a,id:key}=b.dataset;
 if(a==="draft"){const o=db.opportunities.find(x=>x.id===key);if(o)draftProposal(o)}
 if(a==="source"){const o=db.opportunities.find(x=>x.id===key);if(o?.url)window.open(o.url,"_blank","noopener");else toast("No source URL was saved.")}
 if(a==="delete-opportunity"||a==="delete-client"){const arr=a==="delete-opportunity"?db.opportunities:db.clients;const x=arr.find(v=>v.id===key);if(x&&confirm("Delete this record?")){const k=a==="delete-opportunity"?"opportunities":"clients";db[k]=arr.filter(v=>v.id!==key);save()}}
 if(a==="status"){const o=db.opportunities.find(x=>x.id===key);if(o){const opts=["New","Shortlisted","Proposal drafted","Won","Closed"];o.status=opts[(opts.indexOf(o.status)+1)%opts.length];save()}}
 if(a==="approve"){const p=db.proposals.find(x=>x.id===key);if(p){p.status="Approved by user — not sent";save();toast("Marked approved. Email sending is not connected.")}}
 if(a==="view-proposal"){const p=db.proposals.find(x=>x.id===key);if(p){$("modal-body").innerHTML=`<div class="eyebrow">PROPOSAL DRAFT</div><h2 id="modal-title">${esc(p.title)}</h2><p class="helper">Status: ${esc(p.status)}. This draft has not been emailed.</p><pre class="proposal-text">${esc(p.body)}</pre><div class="form-actions"><button class="secondary-btn" id="copy-proposal">Copy text</button><button class="primary-btn" id="close-proposal">Close</button></div>`;$("modal").classList.add("open");$("modal").setAttribute("aria-hidden","false");$("close-proposal").onclick=closeModal;$("copy-proposal").onclick=()=>navigator.clipboard?.writeText(p.body).then(()=>toast("Copied proposal text."),()=>toast("Copy unavailable in this browser."))}}
 if(a==="project-status"){const p=db.projects.find(x=>x.id===key);if(p){const s=["Not started","In progress","Review","Delivered","Completed"];p.status=s[(s.indexOf(p.status)+1)%s.length];save()}}
 if(a==="payment-toggle"){const p=db.payments.find(x=>x.id===key);if(p){p.status=p.status==="Paid"?"Pending":"Paid";save()}}
});
$("opportunity-search").addEventListener("input",render);$("opportunity-filter").addEventListener("change",render);
render();