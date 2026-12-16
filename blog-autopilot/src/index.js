const json=(x,s=200)=>new Response(JSON.stringify(x),{status:s,headers:{'content-type':'application/json','cache-control':'no-store'}});
const uid=()=>crypto.randomUUID(); const now=()=>new Date().toISOString();
const clean=(v,n=500)=>String(v||'').trim().slice(0,n);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
async function admin(req,env){const h=req.headers.get('authorization')||'',t=h.startsWith('Bearer ')?h.slice(7):'',e=env.ADMIN_TOKEN||'';if(!e||t.length!==e.length)return false;const a=new TextEncoder().encode(t),b=new TextEncoder().encode(e);let d=0;for(let i=0;i<a.length;i++)d|=a[i]^b[i];return d===0;}
function words(h){return h.replace(/<[^>]+>/g,' ').trim().split(/\s+/).filter(Boolean).length;}
function check(a){if(!a||typeof a!=='object')return ['AI response was not an object'];const e=[],html=String(a.html||'');if(!clean(a.title,150))e.push('title missing');if(clean(a.description,300).length<60)e.push('description too short');if(!/<h1\b/i.test(html)||!/<h2\b/i.test(html))e.push('H1 and H2 required');if((html.match(/<h2\b/gi)||[]).length<3)e.push('at least three useful H2 sections required');if(/<\s*(script|iframe|object|embed|form)\b|\son[a-z]+\s*=|javascript:/i.test(html))e.push('unsafe active HTML is not allowed');if(!Array.isArray(a.sources)||a.sources.length<2)e.push('two sources required');if(Array.isArray(a.sources)&&a.sources.length>5)e.push('no more than five sources are allowed');if(Array.isArray(a.sources)&&new Set(a.sources).size!==a.sources.length)e.push('source URLs must be unique');const citationIndexes=[...html.matchAll(/\[\[(\d+)\]\]/g)].map(m=>Number(m[1]));if(new Set(citationIndexes).size<2)e.push('at least two distinct inline source citations required');if(citationIndexes.some(i=>i<1||i>(a.sources||[]).length))e.push('inline citation index does not match source list');for(const source of a.sources||[]){try{if(new URL(source).protocol!=='https:')e.push('sources must use HTTPS')}catch{e.push('invalid source URL')}}return [...new Set(e)];}
async function sanitizeArticleHtml(input){
 const allowed=new Set(['p','h1','h2','h3','h4','ul','ol','li','strong','b','em','i','u','s','del','blockquote','code','pre','a','img','br','hr','section','article','aside','div','span','table','thead','tbody','tr','th','td','sup','sub']);
 const blocked=new Set(['script','style','iframe','object','embed','form','input','button','textarea','select','option','svg','math','link','meta','base','video','audio','source','template','noscript']);
 const response=new Response(String(input),{headers:{'content-type':'text/html; charset=utf-8'}});
 return await new HTMLRewriter().on('*',{element(el){
  const tag=el.tagName.toLowerCase();
  if(blocked.has(tag)){el.remove();return;}
  if(!allowed.has(tag)){el.removeAndKeepContent();return;}
  const permitted=tag==='a'?new Set(['href','title']):tag==='img'?new Set(['src','alt','title','width','height']):tag==='td'||tag==='th'?new Set(['colspan','rowspan']):new Set(['title']);
  for(const [name,value] of el.attributes){
   const key=name.toLowerCase();
   if(!permitted.has(key)){el.removeAttribute(name);continue;}
   if(key==='href'||key==='src'){
    if(key==='href'&&value.startsWith('#')&&/^#[A-Za-z0-9_-]{1,80}$/.test(value))continue;
    try{const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password){el.removeAttribute(name);continue;}}
    catch{el.removeAttribute(name);continue;}
   }
   if((key==='width'||key==='height')&&!/^[1-9][0-9]{0,3}$/.test(value))el.removeAttribute(name);
   if((key==='colspan'||key==='rowspan')&&!/^[1-9][0-9]?$/.test(value))el.removeAttribute(name);
  }
  if(tag==='a'){if(!el.hasAttribute('href'))el.removeAndKeepContent();else{el.setAttribute('target','_blank');el.setAttribute('rel','noopener noreferrer');}}
  if(tag==='img'&&!el.hasAttribute('src'))el.remove();
 }}).transform(response).text();
}

function monetize(html,p,env,articleId){if((html.match(/<!--AFFILIATE_PRODUCT-->/g)||[]).length!==1)throw Error('Exactly one affiliate marker required');const codes=[env.ADSTERRA_AD_CODE_1,env.ADSTERRA_AD_CODE_2,env.ADSTERRA_AD_CODE_3];if(String(env.AUTO_PUBLISH).toLowerCase()==='true'&&codes.filter(Boolean).length<2)throw Error('At least two approved Adsterra placements must be configured before auto-publishing');if(String(env.AUTO_PUBLISH).toLowerCase()==='true'&&codes.some((code,i)=>code&&!html.includes('<!--AD_SLOT_'+(i+1)+'-->')))throw Error('Missing Adsterra placement marker');if(String(env.AUTO_PUBLISH).toLowerCase()==='true'){const positions=codes.map((code,i)=>code?{slot:i+1,pos:html.indexOf('<!--AD_SLOT_'+(i+1)+'-->')/Math.max(1,html.length)}:null).filter(Boolean);for(const p of positions){if(p.slot===1&&(p.pos<0.05||p.pos>0.45))throw Error('First ad slot must follow the opening answer, not dominate the introduction');if(p.slot===2&&(p.pos<0.35||p.pos>0.8))throw Error('Second ad slot must be placed in the middle of the article');if(p.slot===3&&(p.pos<0.65||p.pos>0.96))throw Error('Third ad slot must be near the final section');}for(let i=1;i<positions.length;i++){const minGap=positions[i-1].slot===1&&positions[i].slot===2?0.18:0.12;if(positions[i].pos-positions[i-1].pos<minGap)throw Error('Ad placements must be spaced apart');}}const base=env.PUBLIC_BASE_URL?new URL(env.PUBLIC_BASE_URL):null;if(base&&base.protocol!=='https:')throw Error('PUBLIC_BASE_URL must use HTTPS');const affiliateHref=base?base.toString().replace(/\/$/,'')+'/go/'+encodeURIComponent(p.id)+'?article='+encodeURIComponent(articleId):p.url;const card='<aside class="affiliate-recommendation"><p><strong>Affiliate disclosure:</strong> '+esc(p.disclosure)+'</p><b>Recommended resource: '+esc(p.name)+'</b><p>'+esc(p.description)+'</p><a rel="sponsored nofollow noopener" target="_blank" href="'+esc(affiliateHref)+'">View product</a></aside>';let out=html.replace('<!--AFFILIATE_PRODUCT-->',card);codes.forEach((code,i)=>{const marker='<!--AD_SLOT_'+(i+1)+'-->';if(code&&out.includes(marker))out=out.replace(marker,'<aside class="adsterra-ad" aria-label="Advertisement"><small>Advertisement</small>'+code+'</aside>')});const editorialNote='<aside class="editorial-method"><strong>Editorial note:</strong> This guide was prepared with AI assistance. We link source material for readers to check; details can change, and we do not claim hands-on testing unless the article explicitly describes it.</aside>';out+=editorialNote;const subscribeLink=base?esc(base.toString().replace(/\/$/,'')+'/subscribe'):null;const privacyLink=base?esc(base.toString().replace(/\/$/,'')+'/privacy'):null;return out.replace(/<!--AD_SLOT_[123]-->/g,'')+(subscribeLink?'<section><h2>Get the next practical guide</h2><p>Receive one useful tutorial a day. Confirm your email or WhatsApp subscription.</p><a href="'+subscribeLink+'">Subscribe for free updates</a> · <a href="'+privacyLink+'">Privacy notice</a></section>':'');}

async function verifySourceUrls(urls,env){
 const supplied=Array.isArray(urls)?urls:[];if(supplied.length>5)throw Error("No more than five sources are allowed");const unique=[...new Set(supplied)];if(unique.length!==supplied.length)throw Error("Source URLs must be unique");
 if(unique.length<2)throw Error("At least two distinct sources are required");
 const allowed=(env.SOURCE_DOMAIN_ALLOWLIST||"").split(",").map(x=>x.trim().toLowerCase()).filter(Boolean);
 if(!allowed.length)throw Error("SOURCE_DOMAIN_ALLOWLIST must contain approved source domains");
 for(const raw of unique){
  let u;try{u=new URL(raw)}catch{throw Error("Invalid source URL")}
  const host=u.hostname.toLowerCase();
  if(u.protocol!=="https:"||!host||host.includes(":")||/^[0-9.]+$/.test(host)||! /^[a-z0-9.-]+$/.test(host)||host.startsWith(".")||host.endsWith(".")||host.includes("..")||u.port)throw Error("Source URL is not a permitted public HTTPS address");
  if(!allowed.some(domain=>host===domain||host.endsWith("."+domain)))throw Error("Source domain is not approved: "+host);
  let r;
  try{r=await fetch(u.toString(),{method:"HEAD",redirect:"error",signal:AbortSignal.timeout(7000)})}catch{throw Error("Source could not be reached without following redirects: "+host)}
  if(r.status===405||r.status===403||r.status===501){
   try{r=await fetch(u.toString(),{method:"GET",headers:{range:"bytes=0-0"},redirect:"error",signal:AbortSignal.timeout(7000)});await r.body?.cancel()}catch{throw Error("Source could not be verified without following redirects: "+host)}
  }
  if(!r.ok)throw Error("Source returned HTTP "+r.status+": "+host);
 }
 return unique;
}


function addSourceReferences(html,sources){
 let out=String(html);
 for(let i=0;i<sources.length;i++){
  const marker='[['+(i+1)+']]';
  const link='<sup><a href="'+esc(sources[i])+'" target="_blank" rel="noopener noreferrer">['+(i+1)+']</a></sup>';
  out=out.split(marker).join(link);
 }
 const list=sources.map((url,i)=>'<li><a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">['+(i+1)+'] '+esc(new URL(url).hostname)+'</a></li>').join('');
 return out+'<section><h2>Sources and further reading</h2><ol>'+list+'</ol></section>';
}



async function bloggerEncryptionKey(env){
 if(!env.BLOGGER_OAUTH_ENCRYPTION_KEY)throw Error("BLOGGER_OAUTH_ENCRYPTION_KEY is not configured");
 const raw=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(env.BLOGGER_OAUTH_ENCRYPTION_KEY));
 return crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,["encrypt","decrypt"]);
}
async function bloggerAccessToken(env){
 const row=await env.DB.prepare("SELECT token_ciphertext,token_iv,blog_id,blog_url FROM blogger_oauth_credentials WHERE id='primary'").first();
 if(!row)throw Error("Blogger account is not connected yet");
 const key=await bloggerEncryptionKey(env);
 const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
 const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:decode(row.token_iv)},key,decode(row.token_ciphertext));
 const refreshToken=new TextDecoder().decode(plain);
 const tr=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},redirect:"error",body:new URLSearchParams({client_id:env.BLOGGER_CLIENT_ID,client_secret:env.BLOGGER_CLIENT_SECRET,refresh_token:refreshToken,grant_type:"refresh_token"})});
 const d=await tr.json();if(!tr.ok||!d.access_token)throw Error("Blogger token refresh failed: "+(d.error_description||d.error||tr.status));
 return {accessToken:d.access_token,blogId:row.blog_id,blogUrl:row.blog_url};
}
async function bloggerOAuthCallback(req,env){
 const u=new URL(req.url),state=u.searchParams.get("state")||"",code=u.searchParams.get("code")||"",error=u.searchParams.get("error");
 const page=(title,message,status=200)=>new Response("<!doctype html><meta name=viewport content='width=device-width,initial-scale=1'><title>"+esc(title)+"</title><main style='font:16px system-ui;max-width:620px;margin:12vh auto;padding:24px'><h1>"+esc(title)+"</h1><p>"+esc(message)+"</p><p>You can close this page and return to your control panel.</p></main>",{status,headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-store","referrer-policy":"no-referrer"}});
 if(error)return page("Blogger connection not completed","Google returned: "+clean(error,160),400);
 if(!/^[A-Za-z0-9_-]{32,160}$/.test(state)||!code)return page("Invalid connection response","The authorization response was incomplete. Start the connection again from your control panel.",400);
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(state));
 const stateHash=[...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,"0")).join("");
 const saved=await env.DB.prepare("SELECT expires_at FROM blogger_oauth_states WHERE state_hash=?").bind(stateHash).first();
 await env.DB.prepare("DELETE FROM blogger_oauth_states WHERE state_hash=?").bind(stateHash).run();
 if(!saved||saved.expires_at<now())return page("Connection expired","Please start the Blogger connection again.",400);
 const redirectUri=new URL("/oauth/blogger/callback",u.origin).toString();
 const tr=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},redirect:"error",body:new URLSearchParams({code,client_id:env.BLOGGER_CLIENT_ID,client_secret:env.BLOGGER_CLIENT_SECRET,redirect_uri:redirectUri,grant_type:"authorization_code"})});
 const td=await tr.json();
 if(!tr.ok||!td.refresh_token||!td.access_token)return page("Blogger authorization failed","Google did not return offline authorization. Reconnect and approve access again. Details: "+clean(td.error_description||td.error||tr.status,180),400);
 let blogUrl;try{blogUrl=new URL(env.BLOGGER_BLOG_URL)}catch{return page("Blogger setup incomplete","Set BLOGGER_BLOG_URL to your exact HTTPS Blogspot address in Worker variables.",500)}
 if(blogUrl.protocol!=="https:"||(blogUrl.hostname!=="blogspot.com"&&!blogUrl.hostname.endsWith(".blogspot.com"))||blogUrl.username||blogUrl.password||blogUrl.port||blogUrl.search||blogUrl.hash||blogUrl.pathname!=="/")return page("Blogger setup incomplete","BLOGGER_BLOG_URL must be the exact HTTPS Blogspot home address without a path, query or fragment.",500);
 const blogResponse=await fetch("https://www.googleapis.com/blogger/v3/blogs/byurl?url="+encodeURIComponent(blogUrl.toString()),{headers:{authorization:"Bearer "+td.access_token},redirect:"error"});const blog=await blogResponse.json();
 if(!blogResponse.ok||!blog.id||new URL(blog.url).hostname!==blogUrl.hostname)return page("Blogger blog not found","Google authorized the account, but could not find this blog. Check BLOGGER_BLOG_URL and that you used the Google account that owns the blog.",400);
 const key=await bloggerEncryptionKey(env),iv=crypto.getRandomValues(new Uint8Array(12));
 const encrypted=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode(td.refresh_token));
 const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b)));
 await env.DB.prepare("INSERT INTO blogger_oauth_credentials(id,token_ciphertext,token_iv,blog_id,blog_url,connected_at) VALUES('primary',?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET token_ciphertext=excluded.token_ciphertext,token_iv=excluded.token_iv,blog_id=excluded.blog_id,blog_url=excluded.blog_url,connected_at=excluded.connected_at").bind(b64(encrypted),b64(iv),String(blog.id),blog.url,now()).run();
 return page("Blogger connected","Your Blogger authorization was saved securely. Automatic publishing remains disabled until the draft test and review are complete.");
}

async function makeArticle(env){const prior=await env.DB.prepare("SELECT id FROM articles WHERE date(created_at,'+5 hours','+30 minutes')=date('now','+5 hours','+30 minutes') LIMIT 1").first();if(prior)return {skipped:true};const manualTopic=await env.DB.prepare("SELECT value FROM settings WHERE key='next_topic'").first();const topicRow=manualTopic?.value?null:await env.DB.prepare("SELECT id,topic FROM topic_queue WHERE status='queued' ORDER BY priority DESC,created_at,id LIMIT 1").first();const topicText=manualTopic?.value||topicRow?.topic;if(!topicText)throw Error('No queued topic available');const productRows=await env.DB.prepare("SELECT * FROM affiliate_products WHERE active=1 ORDER BY created_at DESC").all();const terms=new Set(topicText.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));const p=(productRows.results||[]).find(x=>x.topic!=='general'&&x.topic.toLowerCase().split(/[^a-z0-9]+/).some(term=>terms.has(term)))||(productRows.results||[]).find(x=>x.topic==='general');if(!p)throw Error('Configure a relevant affiliate product first');if(!env.CONTENT_AI_URL||!env.CONTENT_AI_KEY)throw Error('AI provider is not configured');
const prompt='Write one original, useful SEO/AEO tutorial on '+topicText+'. Return JSON only: title,description,labels,html,sources. Include one H1, H2 sections, direct answer, practical steps, troubleshooting, two or more real authoritative HTTPS sources. Cite relevant factual claims with [[1]], [[2]] markers that correspond to the sources array in order; include at least two distinct source markers. Exactly one <!--AFFILIATE_PRODUCT--> marker and three ad markers: <!--AD_SLOT_1--> after the opening answer, <!--AD_SLOT_2--> in the middle sections, and <!--AD_SLOT_3--> near the final section. Space the placements naturally; do not cluster ads. Do not fabricate prices, product testing or citations.';
const response=await fetch(env.CONTENT_AI_URL,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+env.CONTENT_AI_KEY},redirect:'error',body:JSON.stringify({model:env.CONTENT_AI_MODEL||'default',temperature:0.25,messages:[{role:'system',content:'Research editor. Return valid JSON only; never invent sources.'},{role:'user',content:prompt}]})});if(!response.ok)throw Error('AI HTTP '+response.status);const payload=await response.json();const raw=payload.choices?.[0]?.message?.content||payload.output_text;const a=JSON.parse(String(raw).replace(/^```json\s*/i,'').replace(/\s*```$/,''));const errors=check(a);if(errors.length)throw Error('Quality gate: '+errors.join('; '));a.sources=await verifySourceUrls(a.sources,env);a.html=await sanitizeArticleHtml(a.html);a.html=addSourceReferences(a.html,a.sources);
const articleId=uid();if(String(env.AUTO_PUBLISH).toLowerCase()==='true'&&!env.PUBLIC_BASE_URL)throw Error('PUBLIC_BASE_URL is required for affiliate click tracking');const html=monetize(a.html,p,env,articleId);let post=null,status='draft';if(String(env.AUTO_PUBLISH).toLowerCase()==='true'){if(!env.BLOGGER_CLIENT_ID||!env.BLOGGER_CLIENT_SECRET)throw Error('Blogger OAuth settings incomplete');const blogger=await bloggerAccessToken(env);const token=blogger.accessToken;const pr=await fetch('https://www.googleapis.com/blogger/v3/blogs/'+encodeURIComponent(blogger.blogId)+'/posts/?isDraft=false',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},redirect:'error',body:JSON.stringify({kind:'blogger#post',title:a.title,content:html,labels:(a.labels||[]).slice(0,8),customMetaData:a.description})});post=await pr.json();if(!pr.ok)throw Error('Blogger API publish failed');status='published';}
await env.DB.prepare('INSERT INTO articles(id,topic,title,description,html,source_urls_json,affiliate_product_id,status,blogger_post_id,blogger_url,quality_report_json,published_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').bind(articleId,topicText,a.title,a.description,html,JSON.stringify(a.sources),p.id,status,post?.id||null,post?.url||null,JSON.stringify({words:words(a.html),sources:a.sources.length,affiliateLinks:1,adSlots:[env.ADSTERRA_AD_CODE_1,env.ADSTERRA_AD_CODE_2,env.ADSTERRA_AD_CODE_3].filter(Boolean).length}),post?now():null).run();if(topicRow)await env.DB.prepare("UPDATE topic_queue SET status='used',used_at=? WHERE id=?").bind(now(),topicRow.id).run();if(manualTopic?.value)await env.DB.prepare("DELETE FROM settings WHERE key='next_topic'").run();if(post)await queueCampaigns(env,articleId);return {articleId,title:a.title,status,url:post?.url||null};}

async function queueCampaigns(env,articleId){
 const ss=await env.DB.prepare("SELECT id,channel FROM subscribers WHERE verified_at IS NOT NULL AND opted_out_at IS NULL").all();
 for(const s of ss.results||[])await env.DB.prepare("INSERT OR IGNORE INTO campaign_queue(id,article_id,subscriber_id,channel) VALUES(?,?,?,?)").bind(uid(),articleId,s.id,s.channel).run();
}
async function deliverCampaign(env,item){
 const s=await env.DB.prepare("SELECT * FROM subscribers WHERE id=?").bind(item.subscriber_id).first();
 if(!s||!s.verified_at||s.opted_out_at)return {status:"suppressed"};
 const a=await env.DB.prepare("SELECT title,blogger_url FROM articles WHERE id=? AND status='published'").bind(item.article_id).first();
 if(!a||!a.blogger_url)throw Error("Published article URL unavailable");
 if(item.channel==="email"){
  if(!env.RESEND_API_KEY||!env.MARKETING_FROM_EMAIL||!env.PUBLIC_BASE_URL)throw Error("Email provider configuration missing");
  const body={from:env.MARKETING_FROM_EMAIL,to:[s.destination],subject:a.title,html:'<p>A new practical guide is available:</p><p><a href="'+esc(a.blogger_url)+'">'+esc(a.title)+'</a></p><p><a href="'+env.PUBLIC_BASE_URL+'/unsubscribe?subscriber='+encodeURIComponent(s.id)+'">Unsubscribe</a></p>'};
  const r=await fetch("https://api.resend.com/emails",{method:"POST",headers:{authorization:"Bearer "+env.RESEND_API_KEY,"content-type":"application/json"},redirect:"error",body:JSON.stringify(body)});
  const d=await r.json();if(!r.ok)throw Error("Email delivery HTTP "+r.status);return {status:"sent",providerId:d.id||null};
 }
 if(item.channel==="whatsapp"){
  if(!env.WHATSAPP_TOKEN||!env.WHATSAPP_PHONE_NUMBER_ID||!env.WHATSAPP_TEMPLATE_NAME)throw Error("WhatsApp Cloud API template configuration missing");
  const r=await fetch("https://graph.facebook.com/v23.0/"+env.WHATSAPP_PHONE_NUMBER_ID+"/messages",{method:"POST",headers:{authorization:"Bearer "+env.WHATSAPP_TOKEN,"content-type":"application/json"},redirect:"error",body:JSON.stringify({messaging_product:"whatsapp",to:s.destination.replace(/^\\+/,""),type:"template",template:{name:env.WHATSAPP_TEMPLATE_NAME,language:{code:env.WHATSAPP_TEMPLATE_LANGUAGE||"en"},components:[{type:"body",parameters:[{type:"text",text:a.title},{type:"text",text:a.blogger_url}]}]}})});
  const d=await r.json();if(!r.ok)throw Error("WhatsApp delivery HTTP "+r.status);return {status:"sent",providerId:d.messages?.[0]?.id||null};
 }
 throw Error("Unsupported marketing channel");
}
async function drainCampaigns(env){
 const q=await env.DB.prepare("SELECT * FROM campaign_queue WHERE status IN ('queued','failed') AND attempts<5 AND next_attempt_at<=? ORDER BY created_at LIMIT 20").bind(now()).all();
 let sent=0,failed=0,suppressed=0;
 for(const item of q.results||[]){
  try{
   const result=await deliverCampaign(env,item);
   await env.DB.prepare("UPDATE campaign_queue SET status=?,sent_at=?,last_error=NULL WHERE id=?").bind(result.status,result.status==="sent"?now():null,item.id).run();
   await env.DB.prepare("INSERT INTO delivery_logs(id,campaign_id,channel,status,provider_message_id) VALUES(?,?,?,?,?)").bind(uid(),item.id,item.channel,result.status,result.providerId||null).run();
   if(result.status==="sent")sent++;else suppressed++;
  }catch(e){
   const attempts=item.attempts+1;
   await env.DB.prepare("UPDATE campaign_queue SET status='failed',attempts=?,next_attempt_at=?,last_error=? WHERE id=?").bind(attempts,new Date(Date.now()+Math.min(24,2**attempts)*3600000).toISOString(),clean(e.message,500),item.id).run();
   await env.DB.prepare("INSERT INTO delivery_logs(id,campaign_id,channel,status,detail) VALUES(?,?,?,?,?)").bind(uid(),item.id,item.channel,"failed",clean(e.message,500)).run();failed++;
  }
 }
 return {sent,failed,suppressed};
}
async function metaSignatureValid(req,env,raw){
 if(!env.META_APP_SECRET)return false;
 const signature=req.headers.get("x-hub-signature-256")||"";
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(env.META_APP_SECRET),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const digest=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(raw));
 const hex=[...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,"0")).join("");
 return signature==="sha256="+hex;
}


function isoDay(d){return d.toISOString().slice(0,10);}
async function searchConsoleToken(env){
 if(!env.GSC_CLIENT_ID||!env.GSC_CLIENT_SECRET||!env.GSC_REFRESH_TOKEN)throw Error("Google Search Console OAuth secrets are not configured");
 const r=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},redirect:"error",body:new URLSearchParams({client_id:env.GSC_CLIENT_ID,client_secret:env.GSC_CLIENT_SECRET,refresh_token:env.GSC_REFRESH_TOKEN,grant_type:"refresh_token"})});
 const d=await r.json();if(!r.ok||!d.access_token)throw Error("Google OAuth refresh failed: "+(d.error_description||d.error||r.status));return d.access_token;
}
async function syncSearchConsole(env){
 if(!env.GSC_SITE_URL)throw Error("GSC_SITE_URL is not configured (use exact Search Console property URL)");
 const token=await searchConsoleToken(env);
 const end=new Date();end.setUTCDate(end.getUTCDate()-3);
 const start=new Date(end);start.setUTCDate(start.getUTCDate()-6);
 const snapshot=isoDay(new Date()),periodStart=isoDay(start),periodEnd=isoDay(end);
 const site=encodeURIComponent(env.GSC_SITE_URL);
 let startRow=0,total=0;
 let statements=[env.DB.prepare("DELETE FROM search_console_snapshots WHERE snapshot_date=?").bind(snapshot)];
 for(let page=0;page<5;page++){
  const r=await fetch("https://www.googleapis.com/webmasters/v3/sites/"+site+"/searchAnalytics/query",{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},redirect:"error",body:JSON.stringify({startDate:periodStart,endDate:periodEnd,dimensions:["query","page"],type:"web",aggregationType:"auto",rowLimit:1000,startRow})});
  const d=await r.json();if(!r.ok)throw Error("Search Console API HTTP "+r.status+": "+clean(d.error?.message||"",300));
  const rows=d.rows||[];
  for(const row of rows){
   const query=clean(row.keys?.[0],500),url=clean(row.keys?.[1],1500);
   if(!query)continue;
   statements.push(env.DB.prepare("INSERT INTO search_console_snapshots(snapshot_date,period_start,period_end,query_text,page_url,clicks,impressions,ctr,position) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(snapshot_date,query_text,page_url) DO UPDATE SET period_start=excluded.period_start,period_end=excluded.period_end,clicks=excluded.clicks,impressions=excluded.impressions,ctr=excluded.ctr,position=excluded.position").bind(snapshot,periodStart,periodEnd,query,url,Number(row.clicks)||0,Number(row.impressions)||0,Number(row.ctr)||0,Number(row.position)||0));
   if(statements.length>=100){await env.DB.batch(statements);statements=[];}
  }
  total+=rows.length;startRow+=rows.length;if(rows.length<1000)break;
 }
 if(statements.length)await env.DB.batch(statements);
 await env.DB.prepare("INSERT INTO audit_log(id,action,detail_json) VALUES(?,?,?)").bind(uid(),"search_console_sync",JSON.stringify({snapshot,periodStart,periodEnd,rows:total})).run();
 return {snapshot,periodStart,periodEnd,rows:total};
}
async function searchConsoleInsights(env){
 const snap=await env.DB.prepare("SELECT MAX(snapshot_date) snapshot FROM search_console_snapshots").first();
 if(!snap?.snapshot)return {snapshot:null,queries:[],opportunities:[],refreshCandidates:[],topicCandidates:[]};
 const rows=(await env.DB.prepare("SELECT query_text,page_url,clicks,impressions,ctr,position FROM search_console_snapshots WHERE snapshot_date=? ORDER BY impressions DESC LIMIT 5000").bind(snap.snapshot).all()).results||[];
 const opportunities=rows.filter(r=>r.impressions>=50&&r.ctr<0.025&&r.position>=3&&r.position<=20).slice(0,20).map(r=>({...r,reason:"High impressions with relatively low CTR; review title, snippet and intent match."}));
 const pageMap=new Map();
 for(const r of rows){if(!r.page_url)continue;const p=pageMap.get(r.page_url)||{page_url:r.page_url,clicks:0,impressions:0,weightedPosition:0};p.clicks+=Number(r.clicks)||0;p.impressions+=Number(r.impressions)||0;p.weightedPosition+=(Number(r.position)||0)*(Number(r.impressions)||0);pageMap.set(r.page_url,p);}
 const refreshCandidates=[...pageMap.values()].map(p=>({...p,position:p.impressions?p.weightedPosition/p.impressions:0,reason:"Page has meaningful impressions but average position leaves room for a substantive update."})).filter(p=>p.impressions>=100&&p.position>=5&&p.position<=30).sort((a,b)=>b.impressions-a.impressions).slice(0,15);
 const queryMap=new Map();
 for(const r of rows){const q=String(r.query_text||"").trim().toLowerCase();if(!q)continue;const v=queryMap.get(q)||{query_text:q,clicks:0,impressions:0,weightedPosition:0};v.clicks+=Number(r.clicks)||0;v.impressions+=Number(r.impressions)||0;v.weightedPosition+=(Number(r.position)||0)*(Number(r.impressions)||0);queryMap.set(q,v);}
 const existing=(await env.DB.prepare("SELECT title,topic FROM articles ORDER BY created_at DESC LIMIT 200").all()).results||[];
 const tokenSet=s=>new Set(String(s||"").toLowerCase().split(/[^a-z0-9]+/).filter(x=>x.length>2));
 const known=existing.map(a=>new Set([...tokenSet(a.title),...tokenSet(a.topic)]));
 const topicCandidates=[...queryMap.values()].map(q=>({...q,position:q.impressions?q.weightedPosition/q.impressions:0})).filter(q=>q.impressions>=20&&q.position>=3&&q.position<=30&&q.query_text.length>=8).map(q=>{const tokens=tokenSet(q.query_text);const duplicate=known.some(k=>{let overlap=0;for(const t of tokens)if(k.has(t))overlap++;return tokens.size>0&&overlap/Math.max(tokens.size,k.size)>=0.6});return {...q,duplicate};}).filter(q=>!q.duplicate).sort((a,b)=>b.impressions-a.impressions).slice(0,15);
 return {snapshot:snap.snapshot,queries:rows.slice(0,100),opportunities,refreshCandidates,topicCandidates};
}


async function ga4Token(env){
 if(!env.GA4_CLIENT_ID||!env.GA4_CLIENT_SECRET||!env.GA4_REFRESH_TOKEN)throw Error("Google Analytics OAuth secrets are not configured");
 const r=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},redirect:"error",body:new URLSearchParams({client_id:env.GA4_CLIENT_ID,client_secret:env.GA4_CLIENT_SECRET,refresh_token:env.GA4_REFRESH_TOKEN,grant_type:"refresh_token"})});
 const d=await r.json();if(!r.ok||!d.access_token)throw Error("Google Analytics OAuth refresh failed: "+(d.error_description||d.error||r.status));return d.access_token;
}
async function syncGa4(env){
 const property=clean(env.GA4_PROPERTY_ID,30);if(!/^\d+$/.test(property))throw Error("GA4_PROPERTY_ID must be the numeric Analytics property ID");
 const token=await ga4Token(env);
 const r=await fetch("https://analyticsdata.googleapis.com/v1beta/properties/"+property+":runReport",{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},redirect:"error",body:JSON.stringify({dateRanges:[{startDate:"30daysAgo",endDate:"yesterday"}],dimensions:[{name:"date"}],metrics:[{name:"screenPageViews"},{name:"sessions"},{name:"totalUsers"}],limit:"1000"})});
 const d=await r.json();if(!r.ok)throw Error("Google Analytics Data API HTTP "+r.status+": "+clean(d.error?.message||"",300));
 const snapshot=isoDay(new Date()),rows=d.rows||[],statements=[env.DB.prepare("DELETE FROM ga4_daily_traffic WHERE snapshot_date=?").bind(snapshot)];
 for(const row of rows){const raw=row.dimensionValues?.[0]?.value||"";if(!/^\d{8}$/.test(raw))continue;const day=raw.slice(0,4)+"-"+raw.slice(4,6)+"-"+raw.slice(6,8),m=row.metricValues||[];statements.push(env.DB.prepare("INSERT INTO ga4_daily_traffic(snapshot_date,report_date,page_views,sessions,users) VALUES(?,?,?,?,?) ON CONFLICT(snapshot_date,report_date) DO UPDATE SET page_views=excluded.page_views,sessions=excluded.sessions,users=excluded.users").bind(snapshot,day,Number(m[0]?.value)||0,Number(m[1]?.value)||0,Number(m[2]?.value)||0));}
 if(statements.length>1)await env.DB.batch(statements);
 await env.DB.prepare("INSERT INTO audit_log(id,action,detail_json) VALUES(?,?,?)").bind(uid(),"ga4_traffic_sync",JSON.stringify({snapshot,days:rows.length,pageViews:rows.reduce((n,x)=>n+(Number(x.metricValues?.[0]?.value)||0),0)})).run();
 return {snapshot,days:rows.length,pageViews:rows.reduce((n,x)=>n+(Number(x.metricValues?.[0]?.value)||0),0)};
}
async function ga4Insights(env){
 const snap=await env.DB.prepare("SELECT MAX(snapshot_date) snapshot FROM ga4_daily_traffic").first();
 if(!snap?.snapshot)return {snapshot:null,last30DaysPageViews:0,target:500000,progressPercent:0,daily:[]};
 const totals=await env.DB.prepare("SELECT COALESCE(SUM(page_views),0) pageViews,COALESCE(SUM(sessions),0) sessions,COALESCE(SUM(users),0) users FROM ga4_daily_traffic WHERE snapshot_date=? AND report_date>=date('now','-30 days')").bind(snap.snapshot).first();
 const daily=(await env.DB.prepare("SELECT report_date,page_views,sessions,users FROM ga4_daily_traffic WHERE snapshot_date=? ORDER BY report_date").bind(snap.snapshot).all()).results||[];
 const views=Number(totals.pageViews)||0;
 return {snapshot:snap.snapshot,last30DaysPageViews:views,sessions:Number(totals.sessions)||0,users:Number(totals.users)||0,target:500000,progressPercent:Math.min(100,Math.round(views/500000*10000)/100),daily};
}


function adsterraNumber(v){if(typeof v==="string"&&v.trim().endsWith("%"))return (Number(v.replace("%",""))||0)/100;return Number(v)||0;}
async function syncAdsterra(env){
 if(!env.ADSTERRA_API_TOKEN)throw Error("ADSTERRA_API_TOKEN is not configured");
 const end=new Date();end.setUTCDate(end.getUTCDate()-1);
 const start=new Date(end);start.setUTCDate(start.getUTCDate()-29);
 const startDate=isoDay(start),finishDate=isoDay(end),snapshot=isoDay(new Date());
 const url=new URL("https://api3.adsterratools.com/publisher/stats.json");
 url.searchParams.set("start_date",startDate);url.searchParams.set("finish_date",finishDate);url.searchParams.set("group_by","date");
 if(env.ADSTERRA_DOMAIN_ID)url.searchParams.set("domain",clean(env.ADSTERRA_DOMAIN_ID,40));
 const r=await fetch(url.toString(),{headers:{accept:"application/json","X-API-Key":env.ADSTERRA_API_TOKEN},redirect:"error"});
 const d=await r.json();if(!r.ok)throw Error("Adsterra Publisher API HTTP "+r.status+": "+clean(d.message||d.error||"",300));
 const rows=Array.isArray(d)?d:(Array.isArray(d.data)?d.data:Array.isArray(d.stats)?d.stats:null);
 if(!rows)throw Error("Adsterra API response format was not recognized");
 const statements=[env.DB.prepare("DELETE FROM adsterra_daily_stats WHERE snapshot_date=?").bind(snapshot)];
 let valid=0;
 for(const row of rows){
  const day=clean(row.date||row.day||row.report_date,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(day))continue;
  const impressions=Math.round(adsterraNumber(row.impressions??row.views??row.imps)),clicks=Math.round(adsterraNumber(row.clicks));
  const ctr=adsterraNumber(row.ctr),cpm=adsterraNumber(row.cpm),revenue=adsterraNumber(row.revenue??row.earnings??row.income);
  statements.push(env.DB.prepare("INSERT INTO adsterra_daily_stats(snapshot_date,report_date,impressions,clicks,ctr,cpm,revenue) VALUES(?,?,?,?,?,?,?) ON CONFLICT(snapshot_date,report_date) DO UPDATE SET impressions=excluded.impressions,clicks=excluded.clicks,ctr=excluded.ctr,cpm=excluded.cpm,revenue=excluded.revenue").bind(snapshot,day,impressions,clicks,ctr,cpm,revenue));
  valid++;
 }
 if(rows.length&&valid===0)throw Error("Adsterra returned rows but no valid daily dates");
 await env.DB.batch(statements);
 await env.DB.prepare("INSERT INTO audit_log(id,action,detail_json) VALUES(?,?,?)").bind(uid(),"adsterra_stats_sync",JSON.stringify({snapshot,startDate,finishDate,days:valid})).run();
 return {snapshot,startDate,finishDate,days:valid};
}
async function adsterraInsights(env){
 const snap=await env.DB.prepare("SELECT MAX(snapshot_date) snapshot FROM adsterra_daily_stats").first();
 if(!snap?.snapshot)return {snapshot:null,impressions:0,clicks:0,revenue:0,ctr:0,cpm:0,daily:[]};
 const total=await env.DB.prepare("SELECT SUM(impressions) impressions,SUM(clicks) clicks,SUM(revenue) revenue FROM adsterra_daily_stats WHERE snapshot_date=?").bind(snap.snapshot).first();
 const impressions=Number(total.impressions)||0,clicks=Number(total.clicks)||0,revenue=Number(total.revenue)||0;
 const daily=(await env.DB.prepare("SELECT report_date,impressions,clicks,ctr,cpm,revenue FROM adsterra_daily_stats WHERE snapshot_date=? ORDER BY report_date").bind(snap.snapshot).all()).results||[];
 return {snapshot:snap.snapshot,impressions,clicks,revenue,ctr:impressions?clicks/impressions:0,cpm:impressions?revenue/impressions*1000:0,daily};
}


function newVerificationToken(){return [...crypto.getRandomValues(new Uint8Array(32))].map(b=>b.toString(16).padStart(2,"0")).join("");}
async function hashVerificationToken(token){const d=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token));return [...new Uint8Array(d)].map(b=>b.toString(16).padStart(2,"0")).join("");}
async function issueSubscriberVerification(env,subscriberId,channel,destination){
 const token=newVerificationToken(),hash=await hashVerificationToken(token),expires=new Date(Date.now()+24*3600000).toISOString();
 await env.DB.prepare("INSERT INTO subscriber_verification_tokens(id,subscriber_id,token_hash,expires_at) VALUES(?,?,?,?)").bind(uid(),subscriberId,hash,expires).run();
 if(channel==="email"){
  if(!env.RESEND_API_KEY||!env.MARKETING_FROM_EMAIL||!env.PUBLIC_BASE_URL)throw Error("Email verification sender is not configured");
  const base=new URL(env.PUBLIC_BASE_URL);if(base.protocol!=="https:")throw Error("PUBLIC_BASE_URL must use HTTPS");
  const link=base.toString().replace(/\/$/,"")+"/verify?token="+encodeURIComponent(token);
  const r=await fetch("https://api.resend.com/emails",{method:"POST",headers:{authorization:"Bearer "+env.RESEND_API_KEY,"content-type":"application/json"},redirect:"error",body:JSON.stringify({from:env.MARKETING_FROM_EMAIL,to:[destination],subject:"Confirm your blog updates subscription",html:'<p>Please confirm that you want to receive new article updates.</p><p><a href="'+esc(link)+'">Confirm subscription</a></p><p>This link expires in 24 hours. If you did not request this, ignore this email.</p>'})});
  const d=await r.json();if(!r.ok){await env.DB.prepare("DELETE FROM subscriber_verification_tokens WHERE token_hash=?").bind(hash).run();throw Error("Email verification delivery failed: "+clean(d.message||r.status,200));}
  return {method:"email",message:"Check your inbox and confirm within 24 hours."};
 }
 const business=String(env.WHATSAPP_BUSINESS_NUMBER||"").replace(/\D/g,"");
 if(!/^[1-9]\d{7,14}$/.test(business)){await env.DB.prepare("DELETE FROM subscriber_verification_tokens WHERE token_hash=?").bind(hash).run();throw Error("WHATSAPP_BUSINESS_NUMBER must be configured in international digits");}
 return {method:"whatsapp",verification_url:"https://wa.me/"+business+"?text="+encodeURIComponent("SUBSCRIBE "+token),message:"Tap the WhatsApp link and send the prefilled confirmation message from your own number."};
}
async function verifySubscriberToken(env,raw,channel,destination){
 if(!raw||raw.length<32||raw.length>128)return false;
 const hash=await hashVerificationToken(raw),row=await env.DB.prepare("SELECT t.id,t.subscriber_id FROM subscriber_verification_tokens t JOIN subscribers s ON s.id=t.subscriber_id WHERE t.token_hash=? AND t.used_at IS NULL AND t.expires_at>? AND s.channel=? AND s.opted_out_at IS NULL AND (? IS NULL OR s.destination=?)").bind(hash,now(),channel,destination||null,destination||null).first();
 if(!row)return false;
 const usedAt=now();
 const results=await env.DB.batch([
  env.DB.prepare("UPDATE subscriber_verification_tokens SET used_at=? WHERE id=? AND used_at IS NULL AND expires_at>?").bind(usedAt,row.id,usedAt),
  env.DB.prepare("UPDATE subscribers SET verified_at=?,verification_evidence=? WHERE id=? AND opted_out_at IS NULL AND EXISTS(SELECT 1 FROM subscriber_verification_tokens WHERE id=? AND used_at=?)").bind(usedAt,channel==="email"?"email_double_optin":"inbound_whatsapp_confirmation",row.subscriber_id,row.id,usedAt)
 ]);
 return Number(results?.[0]?.meta?.changes||0)===1&&Number(results?.[1]?.meta?.changes||0)===1;
}

async function allowSignup(req,env){
 const ip=req.headers.get("cf-connecting-ip")||"unknown";
 const hour=new Date();hour.setUTCMinutes(0,0,0);
 const window=hour.toISOString();
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode((env.ADMIN_TOKEN||"signup-rate-limit")+":"+ip+":"+window));
 const key=[...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,"0")).join("");
 const result=await env.DB.prepare("INSERT INTO signup_rate_limits(bucket_key,window_start,hits) VALUES(?,?,1) ON CONFLICT(bucket_key) DO UPDATE SET hits=hits+1 WHERE signup_rate_limits.hits<5 RETURNING hits").bind(key,window).first();
 await env.DB.prepare("DELETE FROM signup_rate_limits WHERE julianday(window_start)<julianday('now','-48 hours')").run();
 return !!result;
}
async function subscribe(req,env){
 const declared=Number(req.headers.get("content-length")||0);
 if(declared>8192)return json({error:"Request too large"},413);
 if(!await allowSignup(req,env))return json({error:"Too many signup attempts. Please try again later."},429);
 let b;try{const raw=await req.text();if(raw.length>8192)return json({error:"Request too large"},413);b=JSON.parse(raw)}catch{return json({error:"Invalid JSON request"},400)}
 const channel=b.channel,d=clean(b.destination,254);if(!b.consent||!clean(b.consent_text,500)||!['email','whatsapp'].includes(channel))return json({error:'Explicit channel-specific consent required'},400);if(channel==='email'&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d))return json({error:'Invalid email'},400);if(channel==='whatsapp'&&!/^\+[1-9]\d{7,14}$/.test(d))return json({error:'WhatsApp number must be E.164'},400);await env.DB.prepare('INSERT INTO subscribers(id,channel,destination,consent_text,consent_at,consent_source) VALUES(?,?,?,?,?,?) ON CONFLICT(channel,destination) DO UPDATE SET consent_text=excluded.consent_text,consent_at=excluded.consent_at,consent_source=excluded.consent_source,verified_at=NULL,verification_evidence=NULL,opted_out_at=NULL').bind(uid(),channel,d,clean(b.consent_text,500),now(),clean(b.source||'website',100)).run();const subscriber=await env.DB.prepare('SELECT id FROM subscribers WHERE channel=? AND destination=?').bind(channel,d).first();try{const verification=await issueSubscriberVerification(env,subscriber.id,channel,d);return json({ok:true,verificationRequired:true,...verification},202)}catch(e){await env.DB.prepare('DELETE FROM subscriber_verification_tokens WHERE subscriber_id=? AND used_at IS NULL').bind(subscriber.id).run();return json({error:clean(e.message,500),savedPendingVerification:true},503)}}
export default {async fetch(req,env){const u=new URL(req.url);if(u.pathname==='/health')return json({ok:true,service:'blog-autopilot'});if(u.pathname==='/subscribe'&&req.method==='GET')return env.ASSETS?env.ASSETS.fetch(new Request(new URL('/subscribe.html',u.origin),req)):new Response('Subscribe page unavailable',{status:404});if(u.pathname==='/privacy'&&req.method==='GET')return env.ASSETS?env.ASSETS.fetch(new Request(new URL('/privacy.html',u.origin),req)):new Response('Privacy notice unavailable',{status:404});if(u.pathname==='/verify'&&req.method==='GET'){const token=clean(u.searchParams.get('token'),128);if(!/^[a-f0-9]{64}$/.test(token))return new Response('Invalid verification link',{status:400});return new Response('<!doctype html><meta name=viewport content=\"width=device-width,initial-scale=1\"><title>Confirm subscription</title><h1>Confirm your subscription</h1><p>Press the button below to confirm. This extra step prevents email link scanners from activating subscriptions.</p><button id=confirm>Confirm subscription</button><p id=status></p><script>document.getElementById(\"confirm\").onclick=async()=>{const b=document.getElementById(\"confirm\");b.disabled=true;const r=await fetch(\"/verify\",{method:\"POST\",headers:{\"content-type\":\"application/json\"},body:JSON.stringify({token:\"'+token+'\"})});const d=await r.json();document.getElementById(\"status\").textContent=r.ok?\"Subscription confirmed.\":(d.error||\"This link is invalid or expired.\");};</script>',{headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store'}})}if(u.pathname==='/verify'&&req.method==='POST'){const b=await req.json();const ok=await verifySubscriberToken(env,b.token,'email');return json(ok?{ok:true,message:'Subscription confirmed.'}:{error:'Verification link is invalid or expired.'},ok?200:400)}if(u.pathname.startsWith('/go/')&&req.method==='GET'){const pid=u.pathname.slice(4),product=await env.DB.prepare('SELECT url FROM affiliate_products WHERE id=? AND active=1').bind(pid).first();if(!product)return new Response('Affiliate product unavailable',{status:404});let articleId=u.searchParams.get('article')||null;if(articleId){const article=await env.DB.prepare('SELECT id FROM articles WHERE id=? AND affiliate_product_id=? AND status=\'published\'').bind(articleId,pid).first();if(!article)articleId=null;}let referrer='';try{referrer=new URL(req.headers.get('referer')||'').hostname.slice(0,255)}catch{}const ua=(req.headers.get('user-agent')||'').slice(0,300);const automated=/bot|crawler|spider|slurp|preview|facebookexternalhit|whatsapp|telegrambot|discordbot|twitterbot|slackbot|linkedinbot|googlebot|bingbot|yandex|baiduspider|headlesschrome|lighthouse/i.test(ua);if(!automated)await env.DB.prepare('INSERT INTO affiliate_clicks(id,affiliate_product_id,article_id,referrer_host) VALUES(?,?,?,?)').bind(uid(),pid,articleId,referrer).run();return Response.redirect(product.url,302)}if(u.pathname==='/api/subscribers'&&req.method==='POST')return subscribe(req,env);if(u.pathname==='/unsubscribe'&&req.method==='GET'){
 const sid=clean(u.searchParams.get('subscriber'),64);if(!/^[a-f0-9-]{36}$/i.test(sid))return new Response('Invalid unsubscribe link',{status:400});
 return new Response('<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><title>Unsubscribe</title><h1>Unsubscribe from updates?</h1><p>Confirm below to stop future messages. This page does not unsubscribe you until you press the button.</p><button id="stop">Confirm unsubscribe</button><p id="status" aria-live="polite"></p><script>document.getElementById("stop").onclick=async()=>{const b=document.getElementById("stop");b.disabled=true;try{const r=await fetch("/unsubscribe",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({subscriber:"'+sid+'"})});const d=await r.json();document.getElementById("status").textContent=r.ok?d.message:(d.error||"Unable to unsubscribe.");}catch{document.getElementById("status").textContent="Unable to unsubscribe. Please try again."}finally{b.disabled=false}};</script>',{headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-store"}});
}
if(u.pathname==='/unsubscribe'&&req.method==='POST'){
 let b;try{b=await req.json()}catch{return json({error:"Invalid request"},400)}
 const sid=clean(b.subscriber,64);if(!/^[a-f0-9-]{36}$/i.test(sid))return json({error:"Invalid unsubscribe link"},400);
 const result=await env.DB.prepare('UPDATE subscribers SET opted_out_at=? WHERE id=? AND opted_out_at IS NULL').bind(now(),sid).run();
 return json({ok:true,message:Number(result.meta?.changes||0)?"You have been unsubscribed.":"This subscription is already inactive."});
}if(u.pathname==='/webhooks/whatsapp'&&req.method==='GET'){const mode=u.searchParams.get('hub.mode'),token=u.searchParams.get('hub.verify_token'),challenge=u.searchParams.get('hub.challenge');if(mode==='subscribe'&&env.WHATSAPP_VERIFY_TOKEN&&token===env.WHATSAPP_VERIFY_TOKEN)return new Response(challenge||'');return new Response('Forbidden',{status:403});}if(u.pathname==='/webhooks/whatsapp'&&req.method==='POST'){const raw=await req.text();if(!await metaSignatureValid(req,env,raw))return new Response('Invalid signature',{status:401});const payload=JSON.parse(raw);for(const entry of payload.entry||[])for(const change of entry.changes||[])for(const message of change.value?.messages||[]){const body=(message.text?.body||message.button?.text||'').trim(),upper=body.toUpperCase();if(['STOP','STOPALL','UNSUBSCRIBE','CANCEL','END','QUIT'].includes(upper)){await env.DB.prepare("UPDATE subscribers SET opted_out_at=? WHERE channel='whatsapp' AND destination=?").bind(now(),'+'+message.from).run();}else if(upper.startsWith('SUBSCRIBE ')){await verifySubscriberToken(env,body.slice(10).trim().toLowerCase(),'whatsapp','+'+message.from);}}return json({ok:true});}if(u.pathname==='/oauth/blogger/callback'&&req.method==='GET'){try{return await bloggerOAuthCallback(req,env)}catch(e){return new Response('Blogger connection failed: '+esc(clean(e.message,300)),{status:500,headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store'}})}}if(!await admin(req,env))return json({error:'Unauthorized'},401);if(u.pathname==='/api/blogger/status'&&req.method==='GET'){const row=await env.DB.prepare("SELECT blog_id,blog_url,connected_at FROM blogger_oauth_credentials WHERE id='primary'").first();const draft=await env.DB.prepare("SELECT id,title,blogger_draft_status FROM articles WHERE status='draft' ORDER BY created_at DESC LIMIT 1").first();return json({connected:!!row,blog:row?.blog_url||null,connectedAt:row?.connected_at||null,autoPublish:String(env.AUTO_PUBLISH).toLowerCase()==='true',latestDraft:draft||null});}if(u.pathname==='/api/blogger/test-draft'&&req.method==='POST'){const draft=await env.DB.prepare("SELECT id,title,description,html,blogger_draft_status FROM articles WHERE status='draft' AND blogger_post_id IS NULL AND blogger_draft_status IN ('not_submitted','failed') ORDER BY created_at DESC LIMIT 1").first();if(!draft)return json({error:'No eligible unsubmitted article draft. Generate a draft first, or check whether a previous submission is still processing.'},409);const claim=await env.DB.prepare("UPDATE articles SET blogger_draft_status='submitting' WHERE id=? AND status='draft' AND blogger_post_id IS NULL AND blogger_draft_status IN ('not_submitted','failed')").bind(draft.id).run();if(!claim.meta?.changes)return json({error:'This article draft is already being submitted. Refresh the dashboard before trying again.'},409);let blogger;try{blogger=await bloggerAccessToken(env);}catch(e){await env.DB.prepare("UPDATE articles SET blogger_draft_status='failed' WHERE id=? AND blogger_draft_status='submitting'").bind(draft.id).run();return json({error:clean(e.message,700)},422);}let response;try{response=await fetch('https://www.googleapis.com/blogger/v3/blogs/'+encodeURIComponent(blogger.blogId)+'/posts/?isDraft=true',{method:'POST',headers:{authorization:'Bearer '+blogger.accessToken,'content-type':'application/json'},redirect:'error',body:JSON.stringify({kind:'blogger#post',title:draft.title,content:draft.html,customMetaData:draft.description})});}catch(e){return json({error:'The Blogger request outcome is uncertain. The draft is locked against duplicate submission; check Blogger before retrying. '+clean(e.message,250)},502);}const post=await response.json();if(!response.ok){await env.DB.prepare("UPDATE articles SET blogger_draft_status='failed' WHERE id=? AND blogger_draft_status='submitting'").bind(draft.id).run();return json({error:'Blogger rejected the private draft: '+clean(post.error?.message||response.statusText,500)},502);}if(!post.id)return json({error:'Google returned success without a Blogger post ID. The submission is locked to prevent duplicates; check Blogger before retrying.'},502);await env.DB.prepare("UPDATE articles SET blogger_post_id=?,blogger_url=?,blogger_draft_status='submitted',updated_at=? WHERE id=? AND blogger_draft_status='submitting'").bind(String(post.id),post.url||null,now(),draft.id).run();return json({ok:true,articleId:draft.id,title:draft.title,bloggerPostId:String(post.id),bloggerUrl:post.url||null,status:'private_draft'});}if(u.pathname==='/api/blogger/oauth/start'&&req.method==='POST'){if(!env.BLOGGER_CLIENT_ID||!env.BLOGGER_CLIENT_SECRET||!env.BLOGGER_OAUTH_ENCRYPTION_KEY||!env.BLOGGER_BLOG_URL)return json({error:'Configure BLOGGER_CLIENT_ID, BLOGGER_CLIENT_SECRET, BLOGGER_OAUTH_ENCRYPTION_KEY and BLOGGER_BLOG_URL first.'},422);const state=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(state));const stateHash=[...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,'0')).join('');const expires=new Date(Date.now()+10*60*1000).toISOString();await env.DB.prepare('DELETE FROM blogger_oauth_states WHERE expires_at<?').bind(now()).run();await env.DB.prepare('INSERT INTO blogger_oauth_states(state_hash,expires_at) VALUES(?,?)').bind(stateHash,expires).run();const redirectUri=new URL('/oauth/blogger/callback',u.origin).toString();const auth=new URL('https://accounts.google.com/o/oauth2/v2/auth');auth.searchParams.set('client_id',env.BLOGGER_CLIENT_ID);auth.searchParams.set('redirect_uri',redirectUri);auth.searchParams.set('response_type','code');auth.searchParams.set('scope','https://www.googleapis.com/auth/blogger');auth.searchParams.set('access_type','offline');auth.searchParams.set('prompt','consent');auth.searchParams.set('state',state);return json({authorizationUrl:auth.toString(),redirectUri});}if(u.pathname==='/api/articles/generate'&&req.method==='POST'){try{return json(await makeArticle(env))}catch(e){return json({error:clean(e.message,1000)},422)}}if(u.pathname==='/api/settings/topic'&&req.method==='POST'){const b=await req.json();await env.DB.prepare("INSERT INTO settings(key,value) VALUES('next_topic',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(clean(b.topic,250)).run();return json({ok:true})}if(u.pathname==='/api/affiliate-products'&&req.method==='POST'){const b=await req.json();const url=new URL(b.url);if(url.protocol!=='https:')return json({error:'HTTPS URL required'},400);const pid=uid();await env.DB.prepare('INSERT INTO affiliate_products(id,name,merchant,url,description,disclosure,topic) VALUES(?,?,?,?,?,?,?)').bind(pid,clean(b.name,150),clean(b.merchant,100),url.toString(),clean(b.description,500),clean(b.disclosure||'Affiliate link: we may earn a commission at no extra cost to you.',500),clean(b.topic||'general',100)).run();return json({id:pid},201)}if(u.pathname==='/api/monetization/adsterra/sync'&&req.method==='POST'){try{return json(await syncAdsterra(env))}catch(e){return json({error:clean(e.message,800)},422)}}if(u.pathname==='/api/monetization/adsterra/performance'&&req.method==='GET')return json(await adsterraInsights(env));if(u.pathname==='/api/analytics/ga4/sync'&&req.method==='POST'){try{return json(await syncGa4(env))}catch(e){return json({error:clean(e.message,800)},422)}}if(u.pathname==='/api/analytics/ga4/performance'&&req.method==='GET')return json(await ga4Insights(env));if(u.pathname==='/api/search-console/sync'&&req.method==='POST'){try{return json(await syncSearchConsole(env))}catch(e){return json({error:clean(e.message,800)},422)}}if(u.pathname==='/api/search-console/performance'&&req.method==='GET')return json(await searchConsoleInsights(env));if(u.pathname==='/api/affiliate-clicks'){const clicks=await env.DB.prepare('SELECT COUNT(*) clicks,COUNT(DISTINCT article_id) articles FROM affiliate_clicks WHERE created_at>=datetime(\'now\',\'-30 days\')').first();const byArticle=await env.DB.prepare('SELECT a.title,a.topic,COUNT(c.id) clicks FROM affiliate_clicks c LEFT JOIN articles a ON a.id=c.article_id WHERE c.created_at>=datetime(\'now\',\'-30 days\') GROUP BY c.article_id ORDER BY clicks DESC LIMIT 20').all();return json({last30Days:clicks,byArticle:byArticle.results})}if(u.pathname==='/api/dashboard'){const a=await env.DB.prepare('SELECT status,COUNT(*) count FROM articles GROUP BY status').all();const s=await env.DB.prepare('SELECT channel,COUNT(*) count FROM subscribers WHERE verified_at IS NOT NULL AND opted_out_at IS NULL GROUP BY channel').all();const campaigns=await env.DB.prepare('SELECT status,COUNT(*) count FROM campaign_queue GROUP BY status').all();return json({articles:a.results,subscribers:s.results,campaigns:campaigns.results,dailyArticleTarget:1,maxAdSlots:3,affiliateLinksPerArticle:1})}if(u.pathname==='/api/subscribers'&&req.method==='GET')return json((await env.DB.prepare('SELECT id,channel,destination,consent_text,consent_at,consent_source,verified_at,opted_out_at FROM subscribers ORDER BY created_at DESC LIMIT 100').all()).results);if(u.pathname==='/api/articles')return json((await env.DB.prepare('SELECT id,title,topic,status,blogger_url,created_at,published_at,quality_report_json FROM articles ORDER BY created_at DESC LIMIT 50').all()).results);if(u.pathname.startsWith('/api/'))return json({error:'Not found'},404);return env.ASSETS?env.ASSETS.fetch(req):json({error:'Dashboard assets not configured'},404)},async scheduled(event,env,ctx){if(event.cron==='30 6 * * *')ctx.waitUntil(makeArticle(env).catch(e=>env.DB.prepare('INSERT INTO audit_log(id,action,detail_json) VALUES(?,?,?)').bind(uid(),'daily_article_failed',JSON.stringify({error:clean(e.message,800)})).run()));else if(event.cron==='0 7 * * *')ctx.waitUntil(syncSearchConsole(env).catch(e=>env.DB.prepare('INSERT INTO audit_log(id,action,detail_json) VALUES(?,?,?)').bind(uid(),'search_console_sync_failed',JSON.stringify({error:clean(e.message,800)})).run()));else if(event.cron==='15 7 * * *')ctx.waitUntil(syncGa4(env).catch(e=>env.DB.prepare('INSERT INTO audit_log(id,action,detail_json) VALUES(?,?,?)').bind(uid(),'ga4_sync_failed',JSON.stringify({error:clean(e.message,800)})).run()));else if(event.cron==='30 7 * * *')ctx.waitUntil(syncAdsterra(env).catch(e=>env.DB.prepare('INSERT INTO audit_log(id,action,detail_json) VALUES(?,?,?)').bind(uid(),'adsterra_sync_failed',JSON.stringify({error:clean(e.message,800)})).run()));else ctx.waitUntil(drainCampaigns(env))}};