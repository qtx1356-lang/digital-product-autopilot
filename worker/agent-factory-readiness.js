const MIGRATIONS = Object.freeze([
  { id:"0020",name:"0020_agent_customer_access.sql",label:"Customer API credentials" },
  { id:"0021",name:"0021_agent_customer_execution_runs.sql",label:"Customer execution history" },
  { id:"0022",name:"0022_agent_customer_execution_idempotency.sql",label:"Customer execution idempotency" },
  { id:"0023",name:"0023_agent_marketplace_interest.sql",label:"Marketplace launch-interest requests" },
  { id:"0024",name:"0024_agent_factory_artifacts.sql",label:"Immutable release artifact registry" },
  { id:"0025",name:"0025_agent_factory_promotion_queue.sql",label:"Promotion planning queue" },
  { id:"0026",name:"0026_agent_factory_promotion_metrics.sql",label:"Promotion performance metrics" },
  { id:"0027",name:"0027_agent_factory_platform_connections.sql",label:"Platform connection registry" },
  { id:"0028",name:"0028_agent_factory_oauth_vault.sql",label:"Encrypted OAuth token vault" },
  { id:"0029",name:"0029_agent_factory_marketplace_attribution.sql",label:"Marketplace campaign attribution" },
  { id:"0030",name:"0030_agent_factory_youtube_refresh_lock.sql",label:"YouTube refresh concurrency lock" },
  { id:"0031",name:"0031_agent_customer_version_upgrades.sql",label:"Customer-controlled agent version upgrades" },
  { id:"0032",name:"0032_agent_factory_promotion_publication.sql",label:"Promotion publication tracking" },
  { id:"0033",name:"0033_agent_factory_linkedin_publish_lock.sql",label:"LinkedIn duplicate-publication protection" },
  { id:"0034",name:"0034_agent_factory_promotion_attribution.sql",label:"Promotion-to-marketplace attribution" },
  { id:"0035",name:"0035_agent_factory_order_drafts.sql",label:"Immutable marketplace order drafts" },
  { id:"0036",name:"0036_agent_factory_order_audit_history.sql",label:"Append-only order lifecycle audit history" },
  { id:"0037",name:"0037_agent_factory_buyer_access.sql",label:"Buyer order-access challenges and sessions" },
  { id:"0038",name:"0038_agent_factory_order_entitlements.sql",label:"Verified-payment buyer entitlements" },
  { id:"0039",name:"0039_agent_factory_order_campaign_attribution.sql",label:"Order campaign attribution" },
  { id:"0040",name:"0040_preserve_promotion_order_attribution.sql",label:"Promotion attribution immutability" },
  { id:"0041",name:"0041_preserve_paid_order_attribution.sql",label:"Paid-order and campaign provenance protection" },
  { id:"0042",name:"0042_agent_factory_inference_budget.sql",label:"Daily Agent Factory inference budget reservations" }
]);

function configured(value,min=1) {
  return typeof value === "string" && value.trim().length >= min;
}

function connectionState(connections,provider,nowMs) {
  const connection = connections.find(item => item.provider === provider);
  if (!connection) return "not_connected";
  if (connection.status !== "connected") return connection.status || "action_required";
  if (connection.expires_at) {
    const expiry = Date.parse(connection.expires_at);
    if (!Number.isFinite(expiry) || expiry <= nowMs) return "expired";
  }
  return "connected";
}

function connectionScopes(connections,provider) {
  const record=connections.find(item=>item.provider===provider);
  try {
    const parsed=JSON.parse(record?.granted_scopes_json || "[]");
    return Array.isArray(parsed)?parsed.filter(scope=>typeof scope==="string"):[];
  } catch { return []; }
}

export function buildAgentFactoryReadiness({
  appliedMigrationNames = [],
  migrationTrackingAvailable = false,
  env = {},
  hasR2Bucket = false,
  hasSandboxService = false,
  platformConnections = [],
  nowMs = Date.now()
} = {}) {
  const applied = new Set(appliedMigrationNames.filter(x => typeof x === "string"));
  const migrations = MIGRATIONS.map(item => ({
    ...item,
    applied:migrationTrackingAvailable ? applied.has(item.name) : null,
    status:!migrationTrackingAvailable ? "unknown" : applied.has(item.name) ? "applied" : "pending"
  }));
  const has = id => migrationTrackingAvailable && applied.has(MIGRATIONS.find(item => item.id === id)?.name);
  const oauthKey = configured(env.AGENT_FACTORY_OAUTH_ENCRYPTION_KEY,32);
  const youtubeCredentials = configured(env.YOUTUBE_CLIENT_ID) && configured(env.YOUTUBE_CLIENT_SECRET) && oauthKey;
  const linkedinCredentials = configured(env.LINKEDIN_CLIENT_ID) && configured(env.LINKEDIN_CLIENT_SECRET) && oauthKey;
  const sandboxToken = configured(env.AGENT_SANDBOX_TOKEN,32);
  const hasAiBinding = !!(env.AI && typeof env.AI.run === "function");
  const linkedinConnection = connectionState(platformConnections,"linkedin",nowMs);
  const linkedinScopes = connectionScopes(platformConnections,"linkedin");
  const linkedinPublishingScopesReady = ["openid","profile","w_member_social"].every(scope=>linkedinScopes.includes(scope));
  const youtubeConnection = connectionState(platformConnections,"youtube",nowMs);
  const trackingUnknown = !migrationTrackingAvailable;

  const capabilities = [
    { id:"promotion_queue",label:"Promotion queue",ready:has("0025"),status:trackingUnknown?"unknown":has("0025")?"ready":"pending_migration",requires:["0025"] },
    { id:"promotion_analytics",label:"Promotion analytics",ready:has("0025") && has("0026"),status:trackingUnknown?"unknown":!has("0025") || !has("0026")?"pending_migration":"ready",requires:["0025","0026"] },
    { id:"marketplace_attribution",label:"Marketplace attribution",ready:has("0029"),status:trackingUnknown?"unknown":has("0029")?"ready":"pending_migration",requires:["0029"] },
    { id:"marketplace_interest",label:"Marketplace launch-interest",ready:has("0023"),status:trackingUnknown?"unknown":has("0023")?"ready":"pending_migration",requires:["0023"] },
    { id:"artifact_storage",label:"R2 release artifacts",ready:has("0024") && hasR2Bucket,status:trackingUnknown?"unknown":!has("0024")?"pending_migration":hasR2Bucket?"ready":"missing_r2_binding",requires:["0024","R2 bucket binding"] },
    { id:"isolated_sandbox",label:"Isolated code execution",ready:has("0024") && hasR2Bucket && hasSandboxService && sandboxToken,status:trackingUnknown?"unknown":!has("0024")?"pending_migration":!hasR2Bucket?"missing_r2_binding":!hasSandboxService?"missing_sandbox_binding":!sandboxToken?"missing_runner_secret":"ready",requires:["0024","R2 bucket","AGENT_SANDBOX service binding","AGENT_SANDBOX_TOKEN"] },
    { id:"customer_credentials",label:"Customer API credentials",ready:has("0020") && has("0021") && configured(env.AGENT_FACTORY_CREDENTIAL_PEPPER,32),status:trackingUnknown?"unknown":!has("0020") || !has("0021")?"pending_migration":configured(env.AGENT_FACTORY_CREDENTIAL_PEPPER,32)?"ready":"missing_worker_secret",requires:["0020","0021","AGENT_FACTORY_CREDENTIAL_PEPPER"] },
    { id:"customer_version_upgrades",label:"Customer agent version upgrades",ready:has("0031"),status:trackingUnknown?"unknown":has("0031")?"ready":"pending_migration",requires:["0031"] },
    { id:"promotion_publication_tracking",label:"Promotion publication tracking",ready:has("0032"),status:trackingUnknown?"unknown":has("0032")?"ready":"pending_migration",requires:["0032"] },
    { id:"promotion_campaign_attribution",label:"Promotion campaign attribution",ready:has("0034") && has("0029") && has("0032"),status:trackingUnknown?"unknown":!has("0034") || !has("0029") || !has("0032")?"pending_migration":"ready",requires:["0029","0032","0034"] },
    { id:"customer_execution_idempotency",label:"Customer execution idempotency",ready:has("0022"),status:trackingUnknown?"unknown":has("0022")?"ready":"pending_migration",requires:["0022"] },
    { id:"customer_agent_execution",label:"Customer agent execution",ready:has("0020") && has("0021") && has("0022") && configured(env.AGENT_FACTORY_CREDENTIAL_PEPPER,32) && hasAiBinding,status:trackingUnknown?"unknown":!has("0020") || !has("0021") || !has("0022")?"pending_migration":!configured(env.AGENT_FACTORY_CREDENTIAL_PEPPER,32)?"missing_worker_secret":!hasAiBinding?"missing_ai_binding":"ready",requires:["0020","0021","0022","AGENT_FACTORY_CREDENTIAL_PEPPER","Workers AI binding"] },
    { id:"sandbox_customer_execution",label:"Sandbox customer agent execution",ready:has("0020") && has("0021") && has("0022") && has("0024") && configured(env.AGENT_FACTORY_CREDENTIAL_PEPPER,32) && hasR2Bucket && hasSandboxService && sandboxToken,status:trackingUnknown?"unknown":!has("0020") || !has("0021") || !has("0022") || !has("0024")?"pending_migration":!configured(env.AGENT_FACTORY_CREDENTIAL_PEPPER,32)?"missing_worker_secret":!hasR2Bucket?"missing_r2_binding":!hasSandboxService?"missing_sandbox_binding":!sandboxToken?"missing_runner_secret":"ready",requires:["0020","0021","0022","0024","AGENT_FACTORY_CREDENTIAL_PEPPER","R2 bucket binding","AGENT_SANDBOX service binding","AGENT_SANDBOX_TOKEN"] },
    { id:"linkedin_oauth_config",label:"LinkedIn OAuth configuration",ready:has("0027") && has("0028") && linkedinCredentials,status:trackingUnknown?"unknown":!has("0027") || !has("0028")?"pending_migration":linkedinCredentials?"configured":"missing_oauth_secrets",requires:["0027","0028","LinkedIn client ID/secret","OAuth encryption key"] },
    { id:"linkedin_connection",label:"LinkedIn member account connection",ready:has("0027") && has("0028") && linkedinCredentials && linkedinConnection==="connected",status:trackingUnknown?"unknown":!has("0027") || !has("0028")?"pending_migration":!linkedinCredentials?"missing_oauth_secrets":linkedinConnection,requires:["LinkedIn OAuth configuration","Owner-authorized LinkedIn member connection","openid + profile + w_member_social"] },
    { id:"linkedin_member_publishing",label:"LinkedIn member publishing",ready:has("0033") && has("0027") && has("0028") && linkedinCredentials && linkedinConnection==="connected" && linkedinPublishingScopesReady,status:trackingUnknown?"unknown":!has("0033")?"pending_migration":!linkedinCredentials?"missing_oauth_secrets":linkedinConnection!=="connected"?linkedinConnection:!linkedinPublishingScopesReady?"missing_linkedin_scopes":"ready",requires:["0033","Connected LinkedIn member profile","openid + profile + w_member_social","Explicit approval per post"] },
    { id:"youtube_auto_refresh",label:"YouTube automatic token refresh",ready:has("0027") && has("0028") && has("0030") && youtubeCredentials && youtubeConnection==="connected",status:trackingUnknown?"unknown":!has("0027") || !has("0028") || !has("0030")?"pending_migration":!youtubeCredentials?"missing_oauth_secrets":youtubeConnection,requires:["0027","0028","0030","YouTube client ID/secret","OAuth encryption key","Owner-authorized YouTube connection"] },
    { id:"marketplace_order_drafts",label:"Marketplace order drafts",ready:has("0035"),status:trackingUnknown?"unknown":has("0035")?"ready":"pending_migration",requires:["0035"] },
    { id:"order_lifecycle_audit",label:"Order lifecycle audit history",ready:has("0035") && has("0036"),status:trackingUnknown?"unknown":!has("0035") || !has("0036")?"pending_migration":"ready",requires:["0035","0036"] },
    { id:"buyer_order_access",label:"Buyer order access",ready:has("0035") && has("0037"),status:trackingUnknown?"unknown":!has("0035") || !has("0037")?"pending_migration":"ready",requires:["0035","0037"] },
    { id:"verified_payment_entitlements",label:"Verified-payment entitlements",ready:has("0035") && has("0038"),status:trackingUnknown?"unknown":!has("0035") || !has("0038")?"pending_migration":"ready",requires:["0035","0038"] },
    { id:"order_campaign_attribution_integrity",label:"Order campaign attribution integrity",ready:has("0025") && has("0035") && has("0039") && has("0040") && has("0041"),status:trackingUnknown?"unknown":!has("0025") || !has("0035") || !has("0039") || !has("0040") || !has("0041")?"pending_migration":"ready",requires:["0025","0035","0039","0040","0041"] },
    { id:"inference_budget",label:"Daily Agent Factory inference budget",ready:has("0042"),status:trackingUnknown?"unknown":has("0042")?"ready":"pending_migration",requires:["0042"] }
  ];
  const pendingMigrations = migrations.filter(item => item.applied === false).map(item => item.name);
  const readyCount = capabilities.filter(item => item.ready).length;
  return {
    migrationTrackingAvailable,
    migrations,
    pendingMigrations,
    capabilities,
    summary:{ready:readyCount,total:capabilities.length,pendingMigrations:pendingMigrations.length},
    note:"Read-only preflight. OAuth configuration is distinct from an active account connection. This endpoint never applies migrations, provisions services or changes secrets."
  };
}
