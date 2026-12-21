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
    $("#products").innerHTML=list.map(p=>'<article class="product"><span class="category">'+esc(p.category)+'</span><h3>'+esc(p.title)+'</h3><p>'+esc(p.summary)+'</p><div class="bottom"><span class="price">'+esc(price(p))+'</span><span class="version">v'+esc(p.version||"1.0")+'</span></div></article>').join("");
  }
  async function load(){
    try{const response=await fetch(API+"/api/agent-marketplace/listings");const data=await response.json();if(!response.ok)throw new Error(data.error||"Marketplace unavailable");products=Array.isArray(data)?data:[];const categories=[...new Set(products.map(p=>p.category).filter(Boolean))].sort();$("#category").innerHTML='<option value="">All categories</option>'+categories.map(c=>'<option value="'+esc(c)+'">'+esc(c)+'</option>').join("");render();}
    catch(error){$("#catalog-count").textContent="Catalogue temporarily unavailable";$("#products").innerHTML='<div class="empty"><h3>Marketplace is loading</h3><p>Published products could not be fetched right now. Please refresh in a moment.</p></div>';}
  }
  $("#search").addEventListener("input",render);$("#category").addEventListener("change",render);load();
})();