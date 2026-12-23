(() => {
  const API="https://businessfix-ai-api.sanjivsinha06.workers.dev";
  const $=id=>document.getElementById(id);
  const esc=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  let product=null;
  function money(value){return "₹"+(Number(value||0)/100).toLocaleString("en-IN",{maximumFractionDigits:2});}
  function list(id,items,emptyText){
    const node=$(id),values=Array.isArray(items)?items:[];
    node.innerHTML=values.length?values.map(item=>"<li>"+esc(item)+"</li>").join(""):"<li>"+esc(emptyText)+"</li>";
  }
  function render(data){
    product=data;
    $("product-loading").hidden=true;
    $("product-content").hidden=false;
    document.title=(data.title||"AI Agent")+" · Agent Factory";
    $("crumb-title").textContent=data.title;
    $("product-category").textContent=data.category||"AI Agent";
    $("product-title").textContent=data.title||"AI Agent";
    $("product-summary").textContent=data.summary||"";
    $("product-version").textContent="Published version "+data.version;
    $("product-published").textContent=data.published_at?"Published "+new Date(data.published_at).toLocaleDateString("en-IN"):"Published release";
    $("product-version-id").textContent="Release ID: "+String(data.version_id||"").slice(0,12);
    $("product-price").textContent=[data.one_time_price_minor?money(data.one_time_price_minor)+" one-time":"",data.monthly_price_minor?money(data.monthly_price_minor)+"/month":""].filter(Boolean).join(" · ")||"Price not set";
    $("product-price-note").textContent=data.currency==="INR"?"Prices shown in Indian rupees.":"Currency: "+(data.currency||"INR");
    $("product-description").textContent=data.description||"A focused AI workflow.";
    $("product-purpose").textContent=data.product_summary||"";
    $("product-customer").textContent=data.target_customer?"Designed for: "+data.target_customer:"";
    list("workflow-steps",(data.workflow_steps||[]).map(step=>step.step+(step.purpose?" — "+step.purpose:"")),"Workflow details are not available.");
    list("required-inputs",data.required_inputs,"No required inputs were specified.");
    list("allowed-tools",(data.allowed_tools||[]).map(tool=>tool.name+" — "+tool.purpose+" ("+tool.permission+")"),"No external tools are declared.");
    list("limitations",data.limitations,"No additional limitations were listed. The demo remains informational only.");
    list("safety-boundaries",[...(data.forbidden_actions||[]),...(data.human_approval_points||[]).map(x=>"Approval required: "+x),...(data.data_handling||[]).map(x=>"Data handling: "+x)],"No additional safety notes were provided.");
  }
  async function load(){
    const slug=new URLSearchParams(location.search).get("slug")||"";
    if(!/^[a-z0-9-]{1,100}$/i.test(slug)){showError("A valid product link is required.");return;}
    try{
      const response=await fetch(API+"/api/agent-marketplace/"+encodeURIComponent(slug));
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||"Product not found.");
      render(data);
    }catch(error){showError(error.message||"Product details could not be loaded.");}
  }
  function showError(message){
    $("product-loading").hidden=true;$("product-error").hidden=false;$("error-message").textContent=message;
  }
  $("demo-run").addEventListener("click",async()=>{
    const task=$("demo-input").value.trim(),output=$("demo-output"),button=$("demo-run");
    if(task.length<3){output.textContent="Enter a task of at least 3 characters.";return;}
    if(!product?.demo_endpoint){output.textContent="This published version does not have a demo endpoint.";return;}
    button.disabled=true;button.textContent="Running…";output.textContent="Preparing the exact published version…";
    try{
      const response=await fetch(API+product.demo_endpoint,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({input:task})});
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
      const response=await fetch(API+"/api/agent-marketplace/"+encodeURIComponent(new URLSearchParams(location.search).get("slug")||"")+"/interest",{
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