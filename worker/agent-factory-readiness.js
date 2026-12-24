const MIGRATIONS = Object.freeze([
  { id:"0024",name:"0024_agent_factory_artifacts.sql",label:"Immutable release artifact registry" },
  { id:"0025",name:"0025_agent_factory_promotion_queue.sql",label:"Promotion planning queue" },
  { id:"0026",name:"0026_agent_factory_promotion_metrics.sql",label:"Promotion performance metrics" },
  { id:"0027",name:"0027_agent_factory_platform_connections.sql",label:"Platform connection registry" },
  { id:"0028",name:"0028_agent_factory_oauth_vault.sql",label:"Encrypted OAuth token vault" },
  { id:"0029",name:"0029_agent_factory_marketplace_attribution.sql",label:"Marketplace campaign attribution" },
  { id:"0030",name:"0030_agent_factory_youtube_refresh_lock.sql",label:"YouTube refresh concurrency lock" }
]);

function configured(value,min=1) {
  return typeof value === "string" && value.trim().length >= min;
}

export function buildAgentFactoryReadiness({
  appliedMigrationNames = [],
  migrationTrackingAvailable = false,
  env = {},
  hasR2Bucket = false,
  hasSandboxService = false
} = {}) {
  const applied = new Set(appliedMigrationNames.filter(x => typeof x === "string"));
  const migrations = MIGRATIONS.map(item => ({
    ...item,
    applied:migrationTrackingAvailable ? applied.has(item.name) : null,
    status:!migrationTrackingAvailable ? "unknown" : applied.has(item.name) ? "applied" : "pending"
  }));
  const has = id => migrationTrackingAvailable && migrations.some(item => item.id === id && item.applied);
  const oauthKey = configured(env.AGENT_FACTORY_OAUTH_ENCRYPTION_KEY,32);
  const youtubeCredentials = configured(env.YOUTUBE_CLIENT_ID) && configured(env.YOUTUBE_CLIENT_SECRET) && oauthKey;
  const linkedinCredentials = configured(env.LINKEDIN_CLIENT_ID) && configured(env.LINKEDIN_CLIENT_SECRET) && oauthKey;
  const sandboxToken = configured(env.AGENT_SANDBOX_TOKEN,32);

  const capabilities = [
    { id:"promotion_queue",label:"Promotion queue",ready:has("0025"),status:!migrationTrackingAvailable?"unknown":has("0025")?"ready":"pending_migration",requires:["0025"] },
    { id:"promotion_analytics",label:"Promotion analytics",ready:has("0026"),status:!migrationTrackingAvailable?"unknown":has("0026")?"ready":"pending_migration",requires:["0026"] },
    { id:"marketplace_attribution",label:"Marketplace attribution",ready:has("0029"),status:!migrationTrackingAvailable?"unknown":has("0029")?"ready":"pending_migration",requires:["0029"] },
    { id:"artifact_storage",label:"R2 release artifacts",ready:has("0024") && hasR2Bucket,status:!migrationTrackingAvailable?"unknown":!has("0024")?"pending_migration":hasR2Bucket?"ready":"missing_r2_binding",requires:["0024","R2 bucket binding"] },
    { id:"isolated_sandbox",label:"Isolated code execution",ready:has("0024") && hasR2Bucket && hasSandboxService && sandboxToken,status:!migrationTrackingAvailable?"unknown":!has("0024")?"pending_migration":!hasR2Bucket?"missing_r2_binding":!hasSandboxService?"missing_sandbox_binding":!sandboxToken?"missing_runner_secret":"ready",requires:["0024","R2 bucket","AGENT_SANDBOX service binding","AGENT_SANDBOX_TOKEN"] },
    { id:"customer_credentials",label:"Customer API credentials",ready:configured(env.AGENT_FACTORY_CREDENTIAL_PEPPER,32),status:configured(env.AGENT_FACTORY_CREDENTIAL_PEPPER,32)?"ready":"missing_worker_secret",requires:["AGENT_FACTORY_CREDENTIAL_PEPPER"] },
    { id:"linkedin_oauth",label:"LinkedIn OAuth",ready:has("0027") && has("0028") && linkedinCredentials,status:!migrationTrackingAvailable?"unknown":!has("0027") || !has("0028")?"pending_migration":linkedinCredentials?"ready":"missing_oauth_secrets",requires:["0027","0028","LinkedIn client ID/secret","OAuth encryption key"] },
    { id:"youtube_auto_refresh",label:"YouTube automatic token refresh",ready:has("0027") && has("0028") && has("0030") && youtubeCredentials,status:!migrationTrackingAvailable?"unknown":!has("0027") || !has("0028") || !has("0030")?"pending_migration":youtubeCredentials?"ready":"missing_oauth_secrets",requires:["0027","0028","0030","YouTube client ID/secret","OAuth encryption key"] }
  ];
  const pendingMigrations = migrations.filter(item => item.applied === false).map(item => item.name);
  const readyCount = capabilities.filter(item => item.ready).length;
  return {
    migrationTrackingAvailable,
    migrations,
    pendingMigrations,
    capabilities,
    summary:{ready:readyCount,total:capabilities.length,pendingMigrations:pendingMigrations.length},
    note:"Read-only preflight. This endpoint never applies migrations, provisions services or changes secrets."
  };
}
