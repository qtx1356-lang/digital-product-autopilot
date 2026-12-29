(() => {
  "use strict";
  const API="https://businessfix-ai-api.sanjivsinha06.workers.dev";
  const $=id=>document.getElementById(id);
  const validOrderId=value=>/^[A-Za-z0-9_-]{8,80}$/.test(String(value||""));
  const sessionKey=id=>"agent-factory-order-session:"+id;
  let currentOrderId="";
  let currentSessionToken="";
  function status(node,message,error=false){node.textContent=message||"";node.classList.toggle("error",!!error);}
  function formatDate(value){
    if(!value)return "Not available";
    const date=new Date(value);
    return Number.isNaN(date.getTime())?"Not available":date.toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short"});
  }
  function formatMoney(order){
    const amount=Number(order.amount_minor||0)/100;
    try{return new Intl.NumberFormat("en-IN",{style:"currency",currency:order.currency||"INR"}).format(amount);}
    catch{return amount.toFixed(2)+" "+String(order.currency||"");}
  }
  function addMeta(container,label,value){
    const card=document.createElement("div");card.className="meta";
    const small=document.createElement("small");small.textContent=label;
    const strong=document.createElement("strong");strong.textContent=value||"Not available";
    card.append(small,strong);container.append(card);
  }
  function renderOrder(data,orderId,sessionToken){
    const order=data.order||{};
    currentOrderId=orderId;currentSessionToken=sessionToken;
    $("request-panel").classList.add("hidden");
    $("order-panel").classList.remove("hidden");
    $("order-title").textContent=order.product_title||"Your order";
    $("order-subtitle").textContent="Order ID: "+String(order.id||"");
    const meta=$("order-meta");meta.replaceChildren();
    addMeta(meta,"Order status",String(order.status||"unknown").replace(/_/g," "));
    addMeta(meta,"Order total",formatMoney(order));
    addMeta(meta,"Billing type",order.billing_type==="subscription"?"Subscription":"One-time");
    addMeta(meta,"Created",formatDate(order.created_at));
    addMeta(meta,"Last updated",formatDate(order.updated_at));
    addMeta(meta,"Expires",formatDate(order.expires_at));
    if(order.product_snapshot?.version)addMeta(meta,"Agent release","v"+order.product_snapshot.version);
    const entitlementStatus=data.entitlement?.status||"not_granted";
    addMeta(meta,"Agent access",entitlementStatus.replace(/_/g," "));
    $("download-button").classList.toggle("hidden",entitlementStatus!=="active");
    const note=$("order-note");
    if(entitlementStatus==="active") note.textContent="Your verified paid entitlement is active for this pinned release. Use the download button to retrieve the package.";
    else if(entitlementStatus==="revoked") note.textContent="This order entitlement has been revoked. Agent downloads are no longer available.";
    else if(order.status==="paid") note.textContent="Payment is recorded, but no active agent entitlement is available. Please contact support.";
    else note.textContent="No paid entitlement exists for this order. Agent downloads become available only after verified payment.";
    status($("download-status"),entitlementStatus==="active"?"Your paid agent access is active.": "A download becomes available only after verified payment grants an active entitlement.");
    const terms=$("order-terms");terms.replaceChildren();
    const labels={license:"License",support:"Support",updates:"Updates",cancellation:"Cancellation",data:"Data handling"};
    const saved=order.commercial_terms&&typeof order.commercial_terms==="object"?order.commercial_terms:{};
    for(const [key,label] of Object.entries(labels)){
      const li=document.createElement("li");
      li.textContent=label+": "+(String(saved[key]||"").trim()||"Not disclosed");
      terms.append(li);
    }
    const events=$("order-events");events.replaceChildren();
    for(const event of (Array.isArray(data.events)?data.events:[])){
      const item=document.createElement("div");item.className="event";
      const title=document.createElement("strong");title.textContent=String(event.to_status||event.event_type||"Order update").replace(/_/g," ");
      const date=document.createElement("p");date.textContent=formatDate(event.created_at);
      item.append(title,date);events.append(item);
    }
    if(!events.children.length){const empty=document.createElement("p");empty.textContent="No order activity has been recorded yet.";events.append(empty);}
    status($("order-status"),"You are signed in to this order on this browser tab.");
  }
  async function loadOrder(orderId,token){
    if(!validOrderId(orderId)||!token)throw new Error("Your access link is invalid or expired. Request a new link.");
    const response=await fetch(API+"/api/agent-marketplace/orders/"+encodeURIComponent(orderId),{
      headers:{Authorization:"Bearer "+token},cache:"no-store"
    });
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(data.error||"Order access is unavailable or expired.");
    renderOrder(data,orderId,token);
  }
  async function requestAccess(event){
    event.preventDefault();
    const orderId=$("order-id").value.trim();
    const email=$("buyer-email").value.trim();
    if(!validOrderId(orderId)){status($("request-status"),"Enter a valid order ID.",true);return;}
    if(!email||email.length>254||!$("buyer-email").checkValidity()){status($("request-status"),"Enter a valid email address.",true);return;}
    const button=$("request-button");button.disabled=true;button.textContent="Sending…";
    status($("request-status"),"Checking the order details…");
    try{
      const response=await fetch(API+"/api/agent-marketplace/orders/"+encodeURIComponent(orderId)+"/access/request",{
        method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email}),cache:"no-store"
      });
      const data=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(data.error||"The request could not be completed.");
      status($("request-status"),data.message||"If the details match, a secure access link will be sent.");
    }catch(error){status($("request-status"),error.message||"The request could not be completed.",true);}
    finally{button.disabled=false;button.textContent="Send secure access link";}
  }
  async function verifyFragment(){
    const orderId=new URLSearchParams(location.search).get("orderId")||"";
    const token=new URLSearchParams(location.hash.slice(1)).get("token")||"";
    if(token){
      history.replaceState(null,"",location.pathname+location.search);
      $("request-panel").classList.add("hidden");
      status($("order-status"),"Verifying your secure access link…");
      $("order-panel").classList.remove("hidden");
      if(!validOrderId(orderId)){status($("order-status"),"The order link is invalid.",true);return;}
      try{
        const response=await fetch(API+"/api/agent-marketplace/orders/"+encodeURIComponent(orderId)+"/access/verify",{
          method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({token}),cache:"no-store"
        });
        const data=await response.json().catch(()=>({}));
        if(!response.ok||!data.sessionToken)throw new Error(data.error||"The verification link is invalid or expired.");
        sessionStorage.setItem(sessionKey(orderId),data.sessionToken);
        await loadOrder(orderId,data.sessionToken);
      }catch(error){
        $("order-panel").classList.add("hidden");$("request-panel").classList.remove("hidden");
        $("order-id").value=orderId;
        status($("request-status"),error.message||"The verification link is invalid or expired.",true);
      }
      return;
    }
    if(validOrderId(orderId)){
      $("order-id").value=orderId;
      const saved=sessionStorage.getItem(sessionKey(orderId));
      if(saved){
        $("request-panel").classList.add("hidden");$("order-panel").classList.remove("hidden");
        status($("order-status"),"Loading your order…");
        try{await loadOrder(orderId,saved);}
        catch(error){sessionStorage.removeItem(sessionKey(orderId));$("order-panel").classList.add("hidden");$("request-panel").classList.remove("hidden");status($("request-status"),error.message,true);}
      }
    }
  }
  async function fetchDownloadWithRetry(orderId,token){
    const endpoint=API+"/api/agent-marketplace/orders/"+encodeURIComponent(orderId)+"/download";
    const retryableStatus=new Set([502,503,504]);
    let lastError;
    for(let attempt=0;attempt<3;attempt++){
      try{
        const response=await fetch(endpoint,{headers:{Authorization:"Bearer "+token},cache:"no-store"});
        if(!response.ok){
          if(retryableStatus.has(response.status)&&attempt<2){
            status($("download-status"),"Temporary server issue. Retrying download ("+(attempt+1)+"/2)…");
            await new Promise(resolve=>setTimeout(resolve,500*(attempt+1)));
            continue;
          }
          const data=await response.json().catch(()=>({}));
          throw new Error(data.error||"The agent download is not available.");
        }
        return {blob:await response.blob(),disposition:response.headers.get("content-disposition")||""};
      }catch(error){
        lastError=error;
        if(error?.name!=="TypeError"||attempt>=2)throw error;
        status($("download-status"),"Network interrupted. Retrying download ("+(attempt+1)+"/2)…");
        await new Promise(resolve=>setTimeout(resolve,500*(attempt+1)));
      }
    }
    throw lastError||new Error("The download could not be completed.");
  }
  async function downloadAgent(){
    if(!validOrderId(currentOrderId)||!currentSessionToken)return;
    const button=$("download-button");button.disabled=true;button.textContent="Preparing download…";
    status($("download-status"),"Checking your paid entitlement and preparing the pinned release…");
    try{
      const result=await fetchDownloadWithRetry(currentOrderId,currentSessionToken);
      const match=result.disposition.match(/filename="([^"]+)"/i);
      const filename=match?.[1]||"agent-package.zip";
      const url=URL.createObjectURL(result.blob);
      const link=document.createElement("a");link.href=url;link.download=filename;
      document.body.append(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
      status($("download-status"),"Your agent package download has started.");
    }catch(error){status($("download-status"),error.message||"The download could not be completed.",true);}
    finally{button.disabled=false;button.textContent="Download agent package";}
  }
  async function signOut(){
    const orderId=new URLSearchParams(location.search).get("orderId")||"";
    const token=validOrderId(orderId)?sessionStorage.getItem(sessionKey(orderId)):"";
    if(token){
      await fetch(API+"/api/agent-marketplace/orders/"+encodeURIComponent(orderId)+"/access/revoke",{
        method:"POST",headers:{Authorization:"Bearer "+token},cache:"no-store"
      }).catch(()=>{});
      sessionStorage.removeItem(sessionKey(orderId));
    }
    currentOrderId="";currentSessionToken="";
    $("order-panel").classList.add("hidden");$("request-panel").classList.remove("hidden");
    status($("request-status"),"You have signed out of this order.");
  }
  $("access-form").addEventListener("submit",requestAccess);
  $("signout-button").addEventListener("click",signOut);
  $("download-button").addEventListener("click",downloadAgent);
  verifyFragment().catch(error=>status($("request-status"),error.message||"Order access could not be loaded.",true));
})();
