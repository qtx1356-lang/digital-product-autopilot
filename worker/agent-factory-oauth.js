const PROVIDER_CONFIG = Object.freeze({
  linkedin: {
    clientIdEnv:"LINKEDIN_CLIENT_ID",
    clientSecretEnv:"LINKEDIN_CLIENT_SECRET",
    authorizeUrl:"https://www.linkedin.com/oauth/v2/authorization",
    tokenUrl:"https://www.linkedin.com/oauth/v2/accessToken",
    scopes:["openid","profile","w_member_social"],
    scopeParam:"scope",
    redirectPath:"/api/agent-factory/oauth/linkedin/callback"
  },
  youtube: {
    clientIdEnv:"YOUTUBE_CLIENT_ID",
    clientSecretEnv:"YOUTUBE_CLIENT_SECRET",
    authorizeUrl:"https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl:"https://oauth2.googleapis.com/token",
    scopes:["https://www.googleapis.com/auth/youtube.upload"],
    scopeParam:"scope",
    redirectPath:"/api/agent-factory/oauth/youtube/callback"
  }
});

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const base64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const base64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const fromBase64 = value => Uint8Array.from(atob(value),c=>c.charCodeAt(0));

export function getOAuthProviderConfig(provider) {
  const config=PROVIDER_CONFIG[provider];
  if(!config) throw new Error("OAuth is not available for this provider.");
  return config;
}

export function buildAgentFactoryOAuthUrl(provider,{clientId,redirectUri,state}) {
  const config=getOAuthProviderConfig(provider);
  if(!clientId || !redirectUri || !state) throw new Error("OAuth configuration is incomplete.");
  const url=new URL(config.authorizeUrl);
  url.searchParams.set("response_type","code");
  url.searchParams.set("client_id",clientId);
  url.searchParams.set("redirect_uri",redirectUri);
  url.searchParams.set("state",state);
  url.searchParams.set(config.scopeParam,config.scopes.join(" "));
  if(provider==="youtube"){
    url.searchParams.set("access_type","offline");
    url.searchParams.set("include_granted_scopes","true");
  }
  return url.toString();
}

export function normalizeOAuthTokenResponse(provider,body) {
  getOAuthProviderConfig(provider);
  if(!body || typeof body!=="object" || typeof body.access_token!=="string" || body.access_token.length<8 || body.access_token.length>8192) {
    throw new Error("The platform returned an invalid access token response.");
  }
  const expiresIn=Number(body.expires_in);
  if(!Number.isSafeInteger(expiresIn) || expiresIn<60 || expiresIn>31536000) throw new Error("The platform returned an invalid token lifetime.");
  const rawScopes=Array.isArray(body.scope)?body.scope:typeof body.scope==="string"?body.scope.split(/\s+/):[];
  const scopes=[...new Set(rawScopes.filter(x=>typeof x==="string" && x.length<=200))].slice(0,30);
  const required=getOAuthProviderConfig(provider).scopes;
  if(required.some(scope=>!scopes.includes(scope))) throw new Error("The platform did not grant every required publishing scope.");
  return {
    access_token:body.access_token,
    refresh_token:typeof body.refresh_token==="string" && body.refresh_token.length<=8192?body.refresh_token:null,
    token_type:typeof body.token_type==="string"?body.token_type:"Bearer",
    expires_in:expiresIn,
    scope:scopes
  };
}

async function encryptionKey(secret) {
  if(typeof secret!=="string" || secret.length<32) throw new Error("OAuth encryption key is not configured.");
  const digest=await crypto.subtle.digest("SHA-256",encoder.encode("agent-factory-oauth-v1:"+secret));
  return crypto.subtle.importKey("raw",digest,{name:"AES-GCM"},false,["encrypt","decrypt"]);
}

export function normalizeOAuthRefreshResponse(body,previousBundle) {
  if(!body || typeof body!=="object" || typeof body.access_token!=="string" || body.access_token.length<8 || body.access_token.length>8192) {
    throw new Error("The provider returned an invalid refreshed access token.");
  }
  const expiresIn=Number(body.expires_in);
  if(!Number.isSafeInteger(expiresIn) || expiresIn<60 || expiresIn>31536000) throw new Error("The provider returned an invalid refreshed token lifetime.");
  const scopes=typeof body.scope==="string"?body.scope.split(/\s+/):Array.isArray(body.scope)?body.scope:previousBundle?.scope||[];
  const normalized=[...new Set(scopes.filter(x=>typeof x==="string" && x.length<=200))].slice(0,30);
  if(!normalized.includes("https://www.googleapis.com/auth/youtube.upload")) throw new Error("The refreshed token no longer has the YouTube upload scope.");
  return {
    access_token:body.access_token,
    refresh_token:typeof body.refresh_token==="string" && body.refresh_token.length<=8192?body.refresh_token:previousBundle?.refresh_token||null,
    token_type:typeof body.token_type==="string"?body.token_type:"Bearer",
    expires_in:expiresIn,
    scope:normalized
  };
}

export async function encryptOAuthTokenBundle(bundle,secret) {
  const key=await encryptionKey(secret);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const plaintext=encoder.encode(JSON.stringify(bundle));
  const ciphertext=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,plaintext);
  return {ciphertext:base64(ciphertext),iv:base64(iv),key_version:1};
}

export async function decryptOAuthTokenBundle(record,secret) {
  if(!record?.token_bundle_ciphertext || !record?.token_iv || Number(record.key_version)!==1) throw new Error("No supported encrypted OAuth token bundle is available.");
  const key=await encryptionKey(secret);
  const plaintext=await crypto.subtle.decrypt({name:"AES-GCM",iv:fromBase64(record.token_iv)},key,fromBase64(record.token_bundle_ciphertext));
  const bundle=JSON.parse(decoder.decode(plaintext));
  if(!bundle || typeof bundle.access_token!=="string") throw new Error("Encrypted OAuth token bundle is invalid.");
  return bundle;
}

export async function hashOAuthState(state) {
  const digest=await crypto.subtle.digest("SHA-256",encoder.encode(String(state||"")));
  return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,"0")).join("");
}

export function createOAuthState() {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

export function oauthRedirectUri(provider) {
  return "https://businessfix-ai-api.sanjivsinha06.workers.dev"+getOAuthProviderConfig(provider).redirectPath;
}
