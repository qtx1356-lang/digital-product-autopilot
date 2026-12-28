import { buildAgentSeoMetadata } from "./seo.js";
import { buildBuyerReadinessViewModel } from "./buyer-readiness.js";

(() => {
  const API="https://businessfix-ai-api.sanjivsinha06.workers.dev";
  const $=id=>document.getElementById(id);
  const esc=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  let product=null;
  function money(value){return "₹"+(Number(value||0)/100).toLocaleString("en-IN",{maximumFractionDigits:2});}
  function trackedUrl(path){
    const target=new URL(path,API);
    const current=new URLSearchParams(location.search);
    ["utm_source","utm_medium","utm_campaign","utm_content","utm_id"].forEach(key=>{
      const value=current.get(key);
      if(value)target.searchParams.set(key,value);
    });
    return target.href;
  }
  function setMeta(name,content,attribute="name"){
    let node=document.head.querySelector("meta["+attribute+"='"+name+"']");
    if(!node){node=document.createElement("meta");node.setAttribute(attribute,name);document.head.appendChild(node);}
    node.setAttribute("content",String(content||""));
  }
  function applySeo(data){
    const metadata=buildAgentSeoMetadata(data);
    document.title=metadata.title;
    setMeta("description",metadata.description);
    setMeta("og:title",metadata.title,"property");
    setMeta("og:description",metadata.description,"property");
    setMeta("og:type","website","property");
    setMeta("og:url",metadata.canonicalUrl,"property");
    setMeta("twitter:card","summary");
    setMeta("twitter:title",metadata.title);
    setMeta("twitter:description",metadata.description);
    let canonical=document.head.querySelector("link[rel='canonical']");
    if(!canonical){canonical=document.createElement("link");canonical.rel="canonical";document.head.appendChild(canonical);}
    canonical.href=metadata.canonicalUrl;
    let jsonLd=document.getElementById("agent-product-jsonld");
    if(!jsonLd){jsonLd=document.createElement("script");jsonLd.id="agent-product-jsonld";jsonLd.type="application/ld+json";document.head.appendChild(jsonLd);}
    jsonLd.textContent=metadata.jsonLd;
  }
  function list(id,items,emptyText){
    const node=$(id),values=Array.isArray(items)?items:[];
    node.innerHTML=values.length?values.map(item=>"<li>"+esc(item)+"</li>").join(""):"<li>"+esc(emptyText)+"</li>";
  }
  function renderBuyerReadiness(readiness){
    const view=buildBuyerReadinessViewModel(readiness);
    const section=$("buyer-readiness");
    if(!view){section.hidden=true;return;}
    section.hidden=false;
    $("buyer-readiness-score").textContent=view.scoreLabel;
    $("buyer-readiness-score").dataset.status=view.status;
    const listNode=$("buyer-readiness-checks");
    listNode.replaceChildren();
    view.items.forEach(item=>{
      const row=document.createElement("li");
      row.className="readiness-check";
      const mark=document.createElement("span");
      mark.className="readiness-mark";
      mark.setAttribute("aria-hidden","true");
      mark.textContent=item.complete?"✓":"—";
      const label=document.createElement("span");
      label.textContent=item.label;
      const state=document.createElement("span");
      state.className="readiness-state";
      state.textContent=item.complete?"Disclosed":"Not disclosed";
      row.append(mark,label,state);
      listNode.append(row);
    });
  }
  function render(data){
    product=data;
    applySeo(data);
    $("product-loading").hidden=true;
    $("product-content").hidden=false;
    $("crumb-title").textContent=data.title;
    $("product-category").textContent=data.category||"AI Agent";
    $("product-title").textContent=data.title||"AI Agent";
    $("product-summary").textContent=data.summary||"";
    $("product-version").textContent="Published version "+data.version;
    $("product-published").textContent=data.published_at?"Published "+new Date(data.published_at).toLocaleDateString("en-IN"):"Published release";
    $("product-version-id").textContent="Release ID: "+String(data.version_id||"").slice(0,12);
    $("product-price").textContent=[data.one_time_price_minor?money(data.one_time_price_minor)+" one-time":"",data.monthly_price_minor?money(data.monthly_price_minor)+"/month":""].filter(Boolean).join(" · ")||"Price not set";
    $("product-price-note").textContent=(data.currency==="INR"?"Prices shown in Indian rupees.":"Currency: "+(data.currency||"INR"))+" Prices are informational only; checkout is not available.";
    $("product-description").textContent=data.description||"A focused AI workflow.";
    $("product-purpose").textContent=data.product_summary||"";
    $("product-customer").textContent=data.target_customer?"Designed for: "+data.target_customer:"";
    list("workflow-steps",(data.workflow_steps||[]).map(step=>step.step+(step.purpose?" — "+step.purpose:"")),"Workflow details are not available.");
    list("required-inputs",data.required_inputs,"No required inputs were specified.");
    list("allowed-tools",(data.allowed_tools||[]).map(tool=>tool.name+" — "+tool.purpose+" ("+tool.permission+")"),"No external tools are declared.");
    list("limitations",data.limitations,"No additional limitations were listed. The demo remains informational only.");
    list("safety-boundaries",[...(data.forbidden_actions||[]),...(data.human_approval_points||[]).map(x=>"Approval required: "+x),...(data.data_handling||[]).map(x=>"Data handling: "+x)],"No additional safety notes were provided.");
    const termLabels={license:"License and permitted use",support:"Customer support",updates:"Updates and maintenance",refunds:"Refund policy",cancellation:"Subscription cancellation",data:"Customer data, retention and deletion"};
    const terms=data.commercial_terms&&typeof data.commercial_terms==="object"?data.commercial_terms:{};
    const termsList=$("commercial-terms-list");
    termsList.replaceChildren();
    Object.entries(termLabels).forEach(([key,label])=>{
      const item=document.createElement("li");
      const heading=document.createElement("strong");heading.textContent=label+": ";
      const value=document.createElement("span");
      value.textContent=String(terms[key]||"").trim() || (key==="cancellation" && !Number(data.monthly_price_minor||0) ? "Not applicable — no monthly subscription is listed." : "Not disclosed by the publisher.");
      item.append(heading,value);termsList.append(item);
    });
    renderBuyerReadiness(data.buyer_readiness);
  }
  async function load(){
    const slug=new URLSearchParams(location.search).get("slug")||"";
    if(!/^[a-z0-9-]{1,100}$/i.test(slug)){showError("A valid product link is required.");return;}
    try{
      const response=await fetch(trackedUrl("/api/agent-marketplace/"+encodeURIComponent(slug)));
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||"Product not found.");
      render(data);
    }catch(error){showError(error.message||"Product details could not be loaded.");}
  }
  function showError(message){
    $("product-loading").hidden=true;$("product-error").hidden=false;$("error-message").textContent=message;
    setMeta("robots","noindex,nofollow");
  }
  $("demo-run").addEventListener("click",async()=>{
    const task=$("demo-input").value.trim(),output=$("demo-output"),button=$("demo-run");
    if(task.length<3){output.textContent="Enter a task of at least 3 characters.";return;}
    if(!product?.demo_endpoint){output.textContent="This published version does not have a demo endpoint.";return;}
    button.disabled=true;button.textContent="Running…";output.textContent="Preparing the exact published version…";
    try{
      const response=await fetch(trackedUrl(product.demo_endpoint),{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({input:task})});
      const data=await response.json();if(!response.ok)throw new Error(data.error||"Demo request failed.");
      output.textContent=data.output+"\n\n"+(data.note||"");
    }catch(error){output.textContent=error.message||"The demo could not be completed.";}
    finally{button.disabled=false;button.textContent="Run version-specific demo";}
  });
  $("interest-form")?.addEventListener("submit",async event=>{
    event.preventDefault();
    const form=event.currentTarget,button=$("interest-submit"),status=$("interest-status");
    const email=$("interest-email").value.trim(),consent=$("interest-consent").checked;
    if(!email||!consent){status.textContent="Enter your email and confirm the one-time launch notice.";return;}
    button.disabled=true;button.textContent="Submitting…";status.textContent="Recording your request…";
    try{
      const response=await fetch(trackedUrl("/api/agent-marketplace/"+encodeURIComponent(new URLSearchParams(location.search).get("slug")||"")+"/interest"),{
        method:"POST",headers:{"content-type":"application/json"},
        body:JSON.stringify({email,consent,website:form.elements.website.value})
      });
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||"Could not record your request.");
      status.textContent=data.message||"Your request has been recorded.";
      form.reset();
    }catch(error){status.textContent=error.message||"Could not record your request. Please retry.";}
    finally{button.disabled=false;button.textContent="Notify me at launch";}
  });
  load();
})();
