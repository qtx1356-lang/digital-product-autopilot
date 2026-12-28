(() => {
  const API="https://businessfix-ai-api.sanjivsinha06.workers.dev";
  const $=s=>document.querySelector(s);
  let products=[];
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  function price(p){const a=[];if(p.one_time_price_minor)a.push("₹"+(p.one_time_price_minor/100).toLocaleString("en-IN")+" one-time");if(p.monthly_price_minor)a.push("₹"+(p.monthly_price_minor/100).toLocaleString("en-IN")+"/month");return a.join(" · ")||"Pricing to be announced";}
  function render(){
    const query=$("#search").value.trim().toLowerCase(),category=$("#category").value;
    const list=products.filter(p=>(!category||p.category===category)&&(!query||(p.title+" "+p.summary+" "+p.category).toLowerCase().includes(query)));
    $("#catalog-count").textContent=products.length+" published product"+(products.length===1?"":"s");
    if(!list.length){$("#products").innerHTML='<div class="empty"><div class="empty-icon">✳</div><h3>'+(products.length?"No matching agents":"The first agents are being built")+'</h3><p>'+(products.length?"Try another search or category.":"We're validating product ideas and building the first agents. Only reviewed, tested and approved products will be listed here. Please check back soon.")+'</p></div>';return;}
    $("#products").innerHTML=list.map(p=>'<article class="product"><span class="category">'+esc(p.category)+'</span><h3><a class="product-title-link" href="product.html?slug='+encodeURIComponent(p.slug)+'">'+esc(p.title)+'</a></h3><p>'+esc(p.summary)+'</p><div class="bottom"><span class="price">'+esc(price(p))+'</span><span class="version">v'+esc(p.version||"1.0")+'</span></div><p class="purchase-note" role="note">Catalogue preview only · Checkout is not available. Displayed prices are informational.</p><button class="demo-toggle" type="button" data-slug="'+esc(p.slug)+'" data-version="'+esc(p.version||"")+'" aria-expanded="false">Try free demo</button><div class="demo-panel" hidden><label>Give this agent a sample task<textarea class="demo-input" maxlength="2000" rows="3" placeholder="Describe what you want the agent to help with…"></textarea></label><button class="demo-run" type="button" data-slug="'+esc(p.slug)+'">Run demo</button><p class="demo-note">Limited AI preview · No external actions or private account access · Up to 5 demos per hour</p><pre class="demo-output" aria-live="polite"></pre></div></article>').join("");
  }
  async function load(){
    try{const response=await fetch(API+"/api/agent-marketplace/listings");const data=await response.json();if(!response.ok)throw new Error(data.error||"Marketplace unavailable");products=Array.isArray(data)?data:[];const categories=[...new Set(products.map(p=>p.category).filter(Boolean))].sort();$("#category").innerHTML='<option value="">All categories</option>'+categories.map(c=>'<option value="'+esc(c)+'">'+esc(c)+'</option>').join("");render();}
    catch(error){$("#catalog-count").textContent="Catalogue temporarily unavailable";$("#products").innerHTML='<div class="empty"><h3>Marketplace is loading</h3><p>Published products could not be fetched right now. Please refresh in a moment.</p></div>';}
  }
  $("#products").addEventListener("click",async event=>{
    const toggle=event.target.closest(".demo-toggle");
    if(toggle){
      const card=toggle.closest(".product"),panel=card?.querySelector(".demo-panel");
      if(!panel)return;
      panel.hidden=!panel.hidden;
      toggle.setAttribute("aria-expanded",String(!panel.hidden));
      if(!panel.hidden)card.querySelector(".demo-input")?.focus();
      return;
    }
    const run=event.target.closest(".demo-run");
    if(!run)return;
    const card=run.closest(".product"),input=card?.querySelector(".demo-input"),output=card?.querySelector(".demo-output");
    const task=String(input?.value||"").trim();
    if(task.length<3){output.textContent="Please enter a task of at least 3 characters.";return;}
    run.disabled=true;run.textContent="Running…";output.textContent="Preparing your limited AI demo…";
    try{
      const response=await fetch(API+"/api/agent-marketplace/"+encodeURIComponent(run.dataset.slug)+"/versions/"+encodeURIComponent(run.dataset.version)+"/demo",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({input:task})});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||"Demo request failed.");
      output.textContent=data.output+"\n\n"+(data.note||"");
    }catch(error){output.textContent=error.message||"The demo could not be completed. Please try again.";}
    finally{run.disabled=false;run.textContent="Run demo";}
  });
  $("#search").addEventListener("input",render);$("#category").addEventListener("change",render);load();
})();