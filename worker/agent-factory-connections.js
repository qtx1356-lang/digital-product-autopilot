const PROVIDERS = Object.freeze({
  linkedin: {
    label:"LinkedIn",
    authMode:"OAuth 2.0 authorization code",
    requirements:["LinkedIn developer app","Share on LinkedIn (w_member_social)","OpenID Connect (openid + profile)","Member-profile posting only; company pages require separate approval and role"],
    secretNames:["LINKEDIN_CLIENT_ID","LINKEDIN_CLIENT_SECRET","AGENT_FACTORY_OAUTH_ENCRYPTION_KEY"],
    missingCapabilities:["linkedin_oauth","linkedin_posts_permission","linkedin_member_identity","linkedin_member_destination"],
    docs:"https://learn.microsoft.com/en-us/linkedin/shared/authentication/authorization-code-flow"
  },
  youtube: {
    label:"YouTube",
    authMode:"Google OAuth 2.0",
    requirements:["Google Cloud project with YouTube Data API v3 enabled","youtube.upload scope","Eligible channel and approved video asset"],
    secretNames:["YOUTUBE_CLIENT_ID","YOUTUBE_CLIENT_SECRET","AGENT_FACTORY_OAUTH_ENCRYPTION_KEY"],
    missingCapabilities:["youtube_oauth","youtube_upload_scope","youtube_channel_access"],
    docs:"https://developers.google.com/youtube/data/guides/authentication"
  },
  reddit: {
    label:"Reddit",
    authMode:"OAuth 2.0 · gated",
    requirements:["Reddit OAuth/API access","Reddit data-access approval","Explicit commercial-use approval","Subreddit rules review"],
    secretNames:["REDDIT_CLIENT_ID","REDDIT_CLIENT_SECRET"],
    missingCapabilities:["reddit_oauth","reddit_api_access","reddit_data_access_approval","reddit_commercial_use_approval","subreddit_rules_review"],
    docs:"https://support.reddithelp.com/hc/en-us/articles/42728983564564-Responsible-Builder-Policy"
  },
  quora: {
    label:"Quora",
    authMode:"Manual operator workflow",
    requirements:["Manual review of each answer and community rules","No automated posting integration configured"],
    secretNames:[],
    missingCapabilities:["quora_manual_review"],
    docs:"https://www.quora.com/about"
  },
  email: {
    label:"Email",
    authMode:"Provider-specific connection",
    requirements:["Verified sending provider","Product-specific recipient opt-in","Suppression and unsubscribe handling"],
    secretNames:["AGENT_FACTORY_EMAIL_PROVIDER"],
    missingCapabilities:["email_provider_connected","product_specific_opt_in"],
    docs:""
  },
  seo: {
    label:"SEO / CMS",
    authMode:"CMS adapter",
    requirements:["Authorized CMS adapter","Site ownership verification","Draft-only review workflow"],
    secretNames:["AGENT_FACTORY_CMS_ADAPTER"],
    missingCapabilities:["cms_adapter_connected","site_ownership_verified"],
    docs:""
  }
});

export function listAgentFactoryConnectionProviders(env = {}, records = [], oauthStorageReady = false) {
  const byProvider = new Map(records.map(row => [row.provider,row]));
  return Object.entries(PROVIDERS).map(([provider, config]) => {
    const record = byProvider.get(provider);
    const missing = config.secretNames.filter(name => !String(env[name] || "").trim());
    const storedStatus = record?.status || "not_connected";
    const expiry = record?.expires_at ? Date.parse(record.expires_at) : NaN;
    const status = storedStatus === "connected" && Number.isFinite(expiry) && expiry <= Date.now() ? "expired" : storedStatus;
    return {
      provider,
      label:config.label,
      auth_mode:config.authMode,
      requirements:config.requirements,
      missing_configuration:missing,
      status,
      account_label:record?.account_label || null,
      granted_scopes:record?.granted_scopes_json ? safeScopes(record.granted_scopes_json) : [],
      connected_at:record?.connected_at || null,
      expires_at:record?.expires_at || null,
      last_verified_at:record?.last_verified_at || null,
      documentation_url:config.docs || null,
      credentials_configured:config.secretNames.length > 0 && missing.length === 0,
      oauth_flow_enabled:["linkedin","youtube"].includes(provider) && missing.length === 0 && oauthStorageReady,
      publishing_enabled:provider === "linkedin" && status === "connected" && ["openid","profile","w_member_social"].every(scope => (record?.granted_scopes_json ? safeScopes(record.granted_scopes_json) : []).includes(scope)),
      note:provider === "reddit"
        ? "Connection remains blocked until Reddit API/data access and commercial-use approvals are confirmed."
        : provider === "quora"
          ? "Use manual, individually reviewed drafts; no Quora publishing API is enabled."
          : provider === "email"
            ? "Email sending remains disabled until provider connection and recipient-specific opt-in are verified."
            : provider === "seo"
              ? "CMS publishing is not connected; SEO output remains draft-only."
              : provider === "linkedin"\n          ? "Member-profile publishing requires OpenID Connect identity plus w_member_social. Every post requires a separate owner action; company-page publishing is not enabled."\n          : "OAuth requires registered redirect URI, credentials and encrypted token storage. Connection status alone never enables automatic publishing."
    };
  });
}

function safeScopes(value) {
  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(x => typeof x === "string" && x.length <= 200).slice(0,30);
  } catch { return []; }
}

export function validateConnectionRevocation(provider) {
  if (!Object.hasOwn(PROVIDERS, provider)) throw new Error("Unsupported connection provider.");
  return provider;
}
