(() => {
  const KEY = "ai-agent-factory.v1";
  const blank = {opportunities:[],agents:[],promotions:[]};
  let db;
  try { db = {...blank,...JSON.parse(localStorage.getItem(KEY)||"{}")}; } catch { db={...blank}; }
  const $ = (s,root=document) => root.querySelector(s);
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const save = () => { try { localStorage.setItem(KEY,JSON.stringify(db)); } catch { toast("Browser storage is full. Export or remove old drafts."); } render(); };
  let toastTimer;
  function toast(message){const el=$("#toast");el.textContent=message;el.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove("show"),2600);}
  const id = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now()+"-"+Math.random().toString(36).slice(2));
  const date = value => new Date(value).toLocaleDateString(undefined,{month:"short",day:"numeric"});
  function navigate(view){document.querySelectorAll(".view").forEach(x=>x.classList.toggle("active",x.id==="view-"+view));document.querySelectorAll(".nav-link").forEach(x=>x.classList.toggle("active",x.dataset.view===view));$("#crumb").textContent=({overview:"Overview",research:"Opportunity research",factory:"Agent factory",catalog:"Agent marketplace",marketing:"Marketing studio",settings:"Automation settings"})[view]||"Overview";window.scrollTo({top:0,behavior:"smooth"});}
  document.querySelectorAll("[data-view]").forEach(b=>b.addEventListener("click",()=>navigate(b.dataset.view)));
  document.querySelectorAll("[data-go]").forEach(b=>b.addEventListener("click",()=>navigate(b.dataset.go)));
  function row(title,description,status,actions=""){return '<div class="record"><div><b>'+esc(title)+'</b><p>'+esc(description||"")+'</p><span class="pill">'+esc(status)+'</span></div><div class="record-actions">'+actions+'</div></div>';}
  function render(){
    $("#stat-opps").textContent=db.opportunities.length;
    $("#stat-agents").textContent=db.agents.length;
    $("#stat-published").textContent=db.agents.filter(a=>a.status==="Published").length;
    $("#stat-promos").textContent=db.promotions.length;
    const recent=db.agents.slice().reverse().slice(0,4);
    $("#recent-agents").innerHTML=recent.length?recent.map(a=>row(a.name,a.category+" · "+a.audience,a.status,'<button class="small-btn" data-agent="'+a.id+'">Open</button>')).join(""):'<div class="empty">No agent briefs yet. Start with a customer problem.</div>';
    $("#factory-list").innerHTML=db.agents.length?db.agents.slice().reverse().map(a=>row(a.name,a.problem,a.status,'<button class="small-btn" data-agent="'+a.id+'">Details</button>')).join(""):'<div class="empty">No agent specifications yet.</div>';
    $("#catalog-list").innerHTML=db.agents.length?db.agents.slice().reverse().map(a=>row(a.name,a.category+" · "+a.billing+" · ₹"+a.price,a.status,'<button class="small-btn" data-listing="'+a.id+'">Prepare listing</button>')).join(""):'<div class="empty">Your agent catalog is empty.</div>';
    $("#opportunity-list").innerHTML=db.opportunities.length?db.opportunities.slice().reverse().map(o=>row(o.problem,o.audience+" · "+(o.source||"No source URL") ,"Confidence "+["","Low","Medium","High"][o.confidence])).join(""):'<div class="empty">No opportunities saved yet.</div>';
    $("#promo-list").innerHTML=db.promotions.length?db.promotions.slice().reverse().map(p=>row(p.channel,p.agentName+" · "+p.angle,"Draft",' <button class="small-btn" data-copy="'+p.id+'">Copy</button>')).join(""):'<div class="empty">No promotion drafts yet.</div>';
    const select=$("#promo-agent"), current=select.value;
    select.innerHTML='<option value="">Select an agent</option>'+db.agents.map(a=>'<option value="'+a.id+'">'+esc(a.name)+'</option>').join("");
    if(db.agents.some(a=>a.id===current))select.value=current;
    document.querySelectorAll("[data-agent]").forEach(b=>b.addEventListener("click",()=>showAgent(b.dataset.agent)));
    document.querySelectorAll("[data-listing]").forEach(b=>b.addEventListener("click",()=>prepareListing(b.dataset.listing)));
    document.querySelectorAll("[data-copy]").forEach(b=>b.addEventListener("click",()=>copyPromotion(b.dataset.copy)));
  }
  $("#opp-form").addEventListener("submit",e=>{e.preventDefault();const f=new FormData(e.currentTarget);db.opportunities.push({id:id(),problem:f.get("problem"),audience:f.get("audience"),source:f.get("source"),value:f.get("value"),confidence:Number(f.get("confidence")),createdAt:new Date().toISOString()});e.currentTarget.reset();save();toast("Opportunity saved in this browser.");});
  $("#agent-form").addEventListener("submit",e=>{e.preventDefault();const f=new FormData(e.currentTarget);db.agents.push({id:id(),name:f.get("name"),category:f.get("category"),problem:f.get("problem"),audience:f.get("audience"),price:Number(f.get("price")||0),billing:f.get("billing"),workflow:f.get("workflow"),safety:f.get("safety"),status:"Specification",createdAt:new Date().toISOString()});e.currentTarget.reset();save();toast("Agent specification created.");navigate("factory");});
  $("#promo-form").addEventListener("submit",e=>{e.preventDefault();const f=new FormData(e.currentTarget),agent=db.agents.find(a=>a.id===f.get("agent"));if(!agent){toast("Create an agent specification first.");return;}const channel=f.get("channel"),angle=f.get("angle")||"Explain a genuine use case and its limitations.";const draft=makeDraft(agent,channel,angle);db.promotions.push({id:id(),agentId:agent.id,agentName:agent.name,channel,angle,draft,createdAt:new Date().toISOString()});e.currentTarget.reset();save();toast("Promotion draft prepared. Review before publishing.");});
  function makeDraft(a,channel,angle){return channel+"\n\nTopic: "+angle+"\n\nA practical way to approach this problem is to define the repetitive task, identify the information required, and measure the time or errors saved. "+a.name+" is designed for "+a.audience+".\n\nWhat it is intended to do: "+a.problem+"\n\nWorkflow: "+(a.workflow||"Workflow details to be validated.")+"\n\nLimitations: This product is in development; capabilities, integrations, security and results must be verified before purchase. This is a draft for a genuinely relevant discussion, not a mass-posting template.";}
  function showAgent(agentId){const a=db.agents.find(x=>x.id===agentId);if(!a)return;alert("AGENT SPECIFICATION\n\n"+a.name+"\nCategory: "+a.category+"\nStatus: "+a.status+"\nAudience: "+a.audience+"\nProblem: "+a.problem+"\nWorkflow: "+(a.workflow||"Not defined") +"\nSafety: "+(a.safety||"Not defined")+"\nPricing: "+a.billing+" · ₹"+a.price+"\n\nNext: connect model generation, sandbox execution and automated test suite.");}
  function prepareListing(agentId){const a=db.agents.find(x=>x.id===agentId);if(!a)return;const text=a.name+"\n"+a.problem+"\nFor: "+a.audience+"\nPricing plan: "+a.billing+" · ₹"+a.price+"\n\nStatus: Specification only. Do not sell until working software, tests, security review, delivery and payment integration are complete.";navigator.clipboard?.writeText(text).then(()=>toast("Draft listing copied.")).catch(()=>toast("Listing details: "+text));}
  function copyPromotion(promoId){const p=db.promotions.find(x=>x.id===promoId);if(!p)return;navigator.clipboard?.writeText(p.draft).then(()=>toast("Draft copied to clipboard.")).catch(()=>toast("Clipboard unavailable on this browser."));}
  render();
})();