const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
const SESSION_DAYS = 7;
const PBKDF2_ITERATIONS = 210000;

function json(data, status, headers) {
  return new Response(JSON.stringify(data), { status: status || 200, headers: Object.assign({}, JSON_HEADERS, headers || {}) });
}
function randomId() { return crypto.randomUUID(); }
function bytesToHex(bytes) { return Array.from(new Uint8Array(bytes)).map(function (b) { return b.toString(16).padStart(2, "0"); }).join(""); }
function hexToBytes(hex) { return new Uint8Array((hex.match(/.{1,2}/g) || []).map(function (x) { return parseInt(x, 16); })); }
async function digest(value) { return bytesToHex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))); }
function constantTimeHexEqual(left, right) {
  if (typeof left !== "string" || typeof right !== "string" || left.length !== right.length) return false;
  let difference = 0;
  for (let i = 0; i < left.length; i++) difference |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return difference === 0;
}
function validIsoDate(value) {
  const text = String(value || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const parsed = new Date(text + "T00:00:00.000Z");
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0,10) === text ? text : null;
}
async function derivePassword(password, saltHex) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: hexToBytes(saltHex), iterations: PBKDF2_ITERATIONS, hash: "SHA-256" }, key, 256);
  return bytesToHex(bits);
}
function randomHex(size) { const bytes = new Uint8Array(size); crypto.getRandomValues(bytes); return bytesToHex(bytes); }
function cookieValue(request, name) {
  const raw = request.headers.get("cookie") || "";
  const item = raw.split(";").map(function (v) { return v.trim(); }).find(function (v) { return v.indexOf(name + "=") === 0; });
  return item ? decodeURIComponent(item.slice(name.length + 1)) : "";
}
function sessionCookie(token, maxAge) {
  return "ss_session=" + encodeURIComponent(token) + "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" + maxAge;
}
function clearCookie() { return "ss_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0"; }
function safeText(value, max) { return String(value == null ? "" : value).trim().slice(0, max || 300); }
function slugify(value) {
  return safeText(value, 80).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "workspace";
}
async function parseBody(request) {
  try { return await request.json(); } catch { return null; }
}
function validEmail(value) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || "")) && String(value).length <= 254; }
function originAllowed(request, env) {
  const origin = request.headers.get("origin");
  if (!origin) return request.method === "GET" || request.method === "HEAD";
  const allowed = [env.APP_ORIGIN, "https://studentsuccess-ai.pages.dev", "http://localhost:8788"].filter(Boolean);
  return allowed.indexOf(origin) >= 0;
}
async function audit(env, tenantId, userId, action, type, entityId) {
  await env.DB.prepare("INSERT INTO audit_events (id,tenant_id,actor_user_id,action,entity_type,entity_id) VALUES (?,?,?,?,?,?)")
    .bind(randomId(), tenantId, userId, action, type, entityId || null).run();
}
async function refreshInactivityRiskFlags(env, tenantId) {
  await env.DB.prepare("UPDATE risk_flags SET severity=CASE WHEN julianday('now')-julianday((SELECT l.last_activity_at FROM learners l WHERE l.id=risk_flags.learner_id AND l.tenant_id=risk_flags.tenant_id))>=14 THEN 'high' ELSE 'medium' END,reason='No activity recorded for ' || CAST(MAX(0,CAST(julianday('now')-julianday((SELECT l.last_activity_at FROM learners l WHERE l.id=risk_flags.learner_id AND l.tenant_id=risk_flags.tenant_id)) AS INTEGER)) AS TEXT) || ' days (7-day threshold); last activity: ' || (SELECT l.last_activity_at FROM learners l WHERE l.id=risk_flags.learner_id AND l.tenant_id=risk_flags.tenant_id),updated_at=CURRENT_TIMESTAMP WHERE tenant_id=? AND flag_type='inactive_learner' AND status='open' AND EXISTS (SELECT 1 FROM learners l WHERE l.id=risk_flags.learner_id AND l.tenant_id=risk_flags.tenant_id AND l.status='active' AND l.last_activity_at IS NOT NULL AND datetime(l.last_activity_at)<datetime('now','-7 days'))").bind(tenantId).run();
  await env.DB.prepare("INSERT OR IGNORE INTO risk_flags (id,tenant_id,learner_id,flag_type,severity,reason,source_event_id) SELECT lower(hex(randomblob(16))),l.tenant_id,l.id,'inactive_learner',CASE WHEN julianday('now')-julianday(l.last_activity_at)>=14 THEN 'high' ELSE 'medium' END,'No activity recorded for ' || CAST(MAX(0,CAST(julianday('now')-julianday(l.last_activity_at) AS INTEGER)) AS TEXT) || ' days (7-day threshold); last activity: ' || l.last_activity_at,(SELECT e.id FROM learner_events e WHERE e.tenant_id=l.tenant_id AND e.learner_id=l.id AND e.event_type='activity' ORDER BY e.occurred_at DESC LIMIT 1) FROM learners l WHERE l.tenant_id=? AND l.status='active' AND l.last_activity_at IS NOT NULL AND datetime(l.last_activity_at)<datetime('now','-7 days')").bind(tenantId).run();
}
async function recordConsent(env, tenantId, subjectType, subjectId, channel, granted) {
  if (!granted) return;
  await env.DB.prepare("INSERT INTO consent_records (id,tenant_id,subject_type,subject_id,channel,purpose,status,source,policy_version) VALUES (?,?,?,?,?,'requested_followup','granted','owner_recorded','v1')")
    .bind(randomId(),tenantId,subjectType,subjectId,channel).run();
}
async function authenticate(request, env) {
  const token = cookieValue(request, "ss_session");
  if (!token || token.length < 40) return null;
  const tokenHash = await digest(token);
  const row = await env.DB.prepare(
    "SELECT s.user_id,s.expires_at,u.email,u.display_name,m.tenant_id,m.role,t.name AS tenant_name,t.timezone,t.currency,t.locale,t.country_code FROM sessions s JOIN users u ON u.id=s.user_id JOIN memberships m ON m.user_id=u.id JOIN tenants t ON t.id=m.tenant_id WHERE s.token_hash=? AND datetime(s.expires_at)>CURRENT_TIMESTAMP AND u.disabled_at IS NULL LIMIT 1"
  ).bind(tokenHash).first();
  return row || null;
}
async function authRateLimit(request, env, action, maximum) {
  const ip = request.headers.get("cf-connecting-ip") || "unknown";
  const ipHash = await digest("studentsuccess:" + ip);
  await env.DB.prepare("DELETE FROM auth_attempts WHERE attempted_at<datetime('now','-1 day')").run();
  const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM auth_attempts WHERE ip_hash=? AND action=? AND attempted_at>datetime('now','-15 minutes')")
    .bind(ipHash,action).first();
  if (Number(row && row.n || 0) >= maximum) return false;
  await env.DB.prepare("INSERT INTO auth_attempts (id,ip_hash,action) VALUES (?,?,?)").bind(randomId(),ipHash,action).run();
  return true;
}
async function createSession(env, userId) {
  const token = randomHex(32);
  const tokenHash = await digest(token);
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
  await env.DB.prepare("INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,?)").bind(tokenHash, userId, expiresAt).run();
  return token;
}
async function handleAuth(request, env, path) {
  if (path === "/api/auth/register" && request.method === "POST") {
    if (!(await authRateLimit(request,env,"register",3))) return json({error:"Too many signup attempts. Try again in 15 minutes."},429);
    const body = await parseBody(request);
    if (!body || !validEmail(body.email) || typeof body.password !== "string" || body.password.length < 12 || body.password.length > 128) return json({ error: "Enter a valid email and a password of at least 12 characters." }, 400);
    const name = safeText(body.workspaceName, 80);
    if (name.length < 2) return json({ error: "Workspace name must be at least 2 characters." }, 400);
    const email = body.email.trim().toLowerCase();
    const existing = await env.DB.prepare("SELECT id FROM users WHERE email=?").bind(email).first();
    if (existing) return json({ error: "An account with this email already exists. Sign in instead." }, 409);
    const userId = randomId(), tenantId = randomId(), salt = randomHex(16);
    const passwordHash = await derivePassword(body.password, salt);
    const baseSlug = slugify(name);
    const slug = baseSlug + "-" + randomHex(3);
    const statements = [
      env.DB.prepare("INSERT INTO tenants (id,name,slug) VALUES (?,?,?)").bind(tenantId, name, slug),
      env.DB.prepare("INSERT INTO users (id,email,password_hash,password_salt,display_name) VALUES (?,?,?,?,?)").bind(userId, email, passwordHash, salt, safeText(body.name, 80)),
      env.DB.prepare("INSERT INTO memberships (id,tenant_id,user_id,role) VALUES (?,?,?,'owner')").bind(randomId(), tenantId, userId)
    ];
    try { await env.DB.batch(statements); } catch (error) { return json({ error: "Could not create the workspace. Please try again." }, 500); }
    const token = await createSession(env, userId);
    await audit(env, tenantId, userId, "workspace.created", "tenant", tenantId);
    return json({ ok: true, user: { email: email, displayName: safeText(body.name, 80), role: "owner" }, workspace: { name: name, slug: slug } }, 201, { "set-cookie": sessionCookie(token, SESSION_DAYS * 86400) });
  }
  if (path === "/api/auth/login" && request.method === "POST") {
    if (!(await authRateLimit(request,env,"login",10))) return json({error:"Too many sign-in attempts. Try again in 15 minutes."},429);
    const body = await parseBody(request);
    if (!body || !validEmail(body.email) || typeof body.password !== "string") return json({ error: "Enter your email and password." }, 400);
    const row = await env.DB.prepare("SELECT id,email,password_hash,password_salt FROM users WHERE email=? AND disabled_at IS NULL").bind(body.email.trim().toLowerCase()).first();
    if (!row) return json({ error: "Email or password is incorrect." }, 401);
    const candidate = await derivePassword(body.password, row.password_salt);
    if (candidate !== row.password_hash) return json({ error: "Email or password is incorrect." }, 401);
    const token = await createSession(env, row.id);
    return json({ ok: true }, 200, { "set-cookie": sessionCookie(token, SESSION_DAYS * 86400) });
  }
  if (path === "/api/auth/logout" && request.method === "POST") {
    const token = cookieValue(request, "ss_session");
    if (token) await env.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(await digest(token)).run();
    return json({ ok: true }, 200, { "set-cookie": clearCookie() });
  }
  return null;
}
async function handleApi(request, env, path, user) {
  if (path === "/api/integrations" && request.method === "GET") {
    const rows = await env.DB.prepare("SELECT id,name,enabled,created_at FROM integrations WHERE tenant_id=? ORDER BY created_at DESC").bind(user.tenant_id).all();
    return json({ items: rows.results || [] });
  }
  if (path === "/api/integrations" && request.method === "POST") { if (user.role !== "owner" && user.role !== "admin") return json({ error: "Only workspace owners and admins can create integrations." }, 403); return createIntegration(request,env,user); }
  const integrationRevoke = path.match(/^\/api\/integrations\/([a-f0-9-]+)\/revoke$/);
  if (integrationRevoke && request.method === "POST") {
    if (user.role !== "owner" && user.role !== "admin") return json({ error: "Only workspace owners and admins can revoke integrations." }, 403);
    const integrationId = integrationRevoke[1];
    const result = await env.DB.batch([
      env.DB.prepare("UPDATE integrations SET enabled=0 WHERE id=? AND tenant_id=? AND enabled=1").bind(integrationId,user.tenant_id),
      env.DB.prepare("INSERT INTO audit_events (id,tenant_id,actor_user_id,action,entity_type,entity_id) SELECT ?,?,?, 'integration.revoked','integration',? WHERE changes()=1").bind(randomId(),user.tenant_id,user.user_id,integrationId)
    ]);
    if (!result[0] || !result[0].meta || !result[0].meta.changes) return json({ error: "Active integration not found." }, 404);
    return json({ ok: true, revoked: true });
  }
  if (path === "/api/me" && request.method === "GET") return json({ user: { email: user.email, displayName: user.display_name, role: user.role }, workspace: { name: user.tenant_name, timezone: user.timezone, currency: user.currency, locale: user.locale, countryCode: user.country_code } });
  if (path === "/api/dashboard" && request.method === "GET") {
    const id = user.tenant_id;
    await refreshInactivityRiskFlags(env,id);
    const counts = await Promise.all([
      env.DB.prepare("SELECT COUNT(*) AS n FROM leads WHERE tenant_id=?").bind(id).first(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM learners WHERE tenant_id=? AND status='active'").bind(id).first(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM followup_tasks WHERE tenant_id=? AND status='open'").bind(id).first(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM learners WHERE tenant_id=? AND status='active' AND (last_activity_at IS NULL OR last_activity_at<datetime('now','-7 days'))").bind(id).first(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM learners WHERE tenant_id=? AND next_renewal_on IS NOT NULL AND next_renewal_on<=date('now','+14 days') AND status='active'").bind(id).first(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM risk_flags WHERE tenant_id=? AND status='open'").bind(id).first(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM followup_tasks WHERE tenant_id=? AND status='done' AND outcome_code='reengaged' AND completed_at>=datetime('now','-30 days')").bind(id).first()
    ]);
    return json({ leads: counts[0].n, activeLearners: counts[1].n, openTasks: counts[2].n, inactiveLearners: counts[3].n, renewalsDue: counts[4].n, openRiskFlags: counts[5].n, reportedReengagements30d: counts[6].n });
  }
  if (path === "/api/leads" && request.method === "GET") {
    const rows = await env.DB.prepare("SELECT id,full_name,email,phone,course_interest,source,stage,consent_email,consent_whatsapp,created_at FROM leads WHERE tenant_id=? ORDER BY created_at DESC LIMIT 200").bind(user.tenant_id).all();
    return json({ items: rows.results || [] });
  }
  if (path === "/api/leads" && request.method === "POST") {
    const b = await parseBody(request);
    if (!b || safeText(b.fullName,100).length < 2) return json({ error: "Lead name is required." }, 400);
    const id = randomId();
    await env.DB.prepare("INSERT INTO leads (id,tenant_id,full_name,email,phone,course_interest,source,stage,consent_email,consent_whatsapp,notes) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
      .bind(id,user.tenant_id,safeText(b.fullName,100),validEmail(b.email)?b.email.trim().toLowerCase():null,safeText(b.phone,30),safeText(b.courseInterest,120),safeText(b.source,80)||"manual","new",b.consentEmail===true?1:0,b.consentWhatsapp===true?1:0,safeText(b.notes,1000)).run();
    await recordConsent(env,user.tenant_id,"lead",id,"email",b.consentEmail===true);
    await recordConsent(env,user.tenant_id,"lead",id,"whatsapp",b.consentWhatsapp===true);
    await audit(env,user.tenant_id,user.user_id,"lead.created","lead",id);
    return json({ ok:true,id:id },201);
  }
  if (path === "/api/learners/import" && request.method === "POST") {
    const b=await parseBody(request);
    if(!b||!Array.isArray(b.learners)||b.learners.length<1||b.learners.length>500)return json({error:"Import between 1 and 500 learners per CSV upload."},400);
    let imported=0,skipped=0,invalid=0;
    const statements=[];
    for(const item of b.learners){
      const fullName=safeText(item.fullName,100);
      const email=validEmail(item.email)?item.email.trim().toLowerCase():null;
      const phone=safeText(item.phone,30)||null;
      if(fullName.length<2){invalid++;continue;}
      if(!email&&!phone){invalid++;continue;}
      if(email){
        const duplicate=await env.DB.prepare("SELECT id FROM learners WHERE tenant_id=? AND lower(email)=? LIMIT 1").bind(user.tenant_id,email).first();
        if(duplicate){skipped++;continue;}
      }
      if(phone){
        const duplicate=await env.DB.prepare("SELECT id FROM learners WHERE tenant_id=? AND phone=? LIMIT 1").bind(user.tenant_id,phone).first();
        if(duplicate){skipped++;continue;}
      }
      const validDate=value=>validIsoDate(value);
      statements.push(env.DB.prepare("INSERT INTO learners (id,tenant_id,full_name,email,phone,status,enrolled_on,next_renewal_on,last_activity_at,consent_email,consent_whatsapp,notes) VALUES (?,?,?,?,?,?,?,?,?,0,0,?)")
        .bind(randomId(),user.tenant_id,fullName,email,phone,"active",validDate(item.enrolledOn),validDate(item.nextRenewalOn),validDate(item.lastActivityAt),safeText(item.notes,1000)));
      imported++;
    }
    for(let i=0;i<statements.length;i+=50) await env.DB.batch(statements.slice(i,i+50));
    await audit(env,user.tenant_id,user.user_id,"learners.csv_imported","learner",null);
    return json({ok:true,imported,skipped,invalid,consentGranted:0},200);
  }
  const learnerExport = path.match(/^\/api\/learners\/([a-f0-9-]+)\/export$/);
  if (learnerExport && request.method === "GET") {
    if (user.role !== "owner" && user.role !== "admin") return json({ error: "Only workspace owners and admins can export learner data." }, 403);
    const learnerId = learnerExport[1];
    const learner = await env.DB.prepare("SELECT id,full_name,email,phone,status,enrolled_on,next_renewal_on,last_activity_at,consent_email,consent_whatsapp,notes,created_at,updated_at FROM learners WHERE id=? AND tenant_id=?").bind(learnerId,user.tenant_id).first();
    if (!learner) return json({ error: "Learner not found." }, 404);
    const [events,tasks,consent,risks] = await Promise.all([
      env.DB.prepare("SELECT source,source_event_id,event_type,occurred_at,payload_json,created_at FROM learner_events WHERE learner_id=? AND tenant_id=? ORDER BY occurred_at DESC LIMIT 2000").bind(learnerId,user.tenant_id).all(),
      env.DB.prepare("SELECT title,reason,due_at,status,created_at,completed_at FROM followup_tasks WHERE learner_id=? AND tenant_id=? ORDER BY created_at DESC LIMIT 1000").bind(learnerId,user.tenant_id).all(),
      env.DB.prepare("SELECT channel,purpose,status,source,policy_version,recorded_at FROM consent_records WHERE subject_type='learner' AND subject_id=? AND tenant_id=? ORDER BY recorded_at DESC").bind(learnerId,user.tenant_id).all(),
      env.DB.prepare("SELECT flag_type,severity,reason,status,created_at,updated_at FROM risk_flags WHERE learner_id=? AND tenant_id=? ORDER BY created_at DESC LIMIT 1000").bind(learnerId,user.tenant_id).all()
    ]);
    await audit(env,user.tenant_id,user.user_id,"learner.exported","learner",learnerId);
    return json({ exportedAt:new Date().toISOString(), learner, events:events.results||[], followupTasks:tasks.results||[], consentHistory:consent.results||[], riskHistory:risks.results||[] });
  }
  const learnerDelete = path.match(/^\/api\/learners\/([a-f0-9-]+)\/delete$/);
  if (learnerDelete && request.method === "POST") {
    if (user.role !== "owner") return json({ error: "Only the workspace owner can permanently delete learner data." }, 403);
    const learnerId = learnerDelete[1];
    const body = await parseBody(request);
    if (!body || body.confirmLearnerId !== learnerId) return json({ error: "Confirm deletion by sending the exact learner ID." }, 400);
    const result = await env.DB.batch([
      env.DB.prepare("INSERT INTO audit_events (id,tenant_id,actor_user_id,action,entity_type,entity_id) SELECT ?,?,?, 'learner.deleted','learner',? WHERE EXISTS (SELECT 1 FROM learners WHERE id=? AND tenant_id=?)")
        .bind(randomId(),user.tenant_id,user.user_id,learnerId,learnerId,user.tenant_id),
      env.DB.prepare("DELETE FROM consent_records WHERE tenant_id=? AND subject_type='learner' AND subject_id=?").bind(user.tenant_id,learnerId),
      env.DB.prepare("DELETE FROM learners WHERE id=? AND tenant_id=?").bind(learnerId,user.tenant_id)
    ]);
    if (!result[2] || !result[2].meta || !result[2].meta.changes) return json({ error: "Learner not found." }, 404);
    return json({ ok:true, deleted:true });
  }
  const learnerConsentRevoke = path.match(/^\/api\/learners\/([a-f0-9-]+)\/consent\/revoke$/);
  if (learnerConsentRevoke && request.method === "POST") {
    if (user.role === "analyst") return json({ error: "Analyst role cannot change learner consent." }, 403);
    const learnerId = learnerConsentRevoke[1];
    const body = await parseBody(request);
    const channel = body && body.channel;
    if (channel !== "email" && channel !== "whatsapp") return json({ error: "Choose email or whatsapp consent to revoke." }, 400);
    const column = channel === "email" ? "consent_email" : "consent_whatsapp";
    const result = await env.DB.batch([
      env.DB.prepare("UPDATE learners SET "+column+"=0,updated_at=CURRENT_TIMESTAMP WHERE id=? AND tenant_id=?").bind(learnerId,user.tenant_id),
      env.DB.prepare("INSERT INTO consent_records (id,tenant_id,subject_type,subject_id,channel,purpose,status,source,policy_version) SELECT ?,?, 'learner',?,?,'requested_followup','revoked','learner_consent_revocation','v1' WHERE changes()=1")
        .bind(randomId(),user.tenant_id,learnerId,channel),
      env.DB.prepare("INSERT INTO audit_events (id,tenant_id,actor_user_id,action,entity_type,entity_id) SELECT ?,?,?, 'learner.consent_revoked','learner',? WHERE changes()=1")
        .bind(randomId(),user.tenant_id,user.user_id,learnerId)
    ]);
    if (!result[0] || !result[0].meta || !result[0].meta.changes) return json({ error: "Learner not found." }, 404);
    return json({ ok:true, revoked:channel });
  }
  if (path === "/api/learners" && request.method === "GET") {
    const rows = await env.DB.prepare("SELECT l.id,l.full_name,l.email,l.phone,l.status,l.enrolled_on,l.next_renewal_on,l.last_activity_at,l.consent_email,l.consent_whatsapp,c.name AS cohort_name FROM learners l LEFT JOIN cohorts c ON c.id=l.cohort_id AND c.tenant_id=l.tenant_id WHERE l.tenant_id=? ORDER BY l.created_at DESC LIMIT 300").bind(user.tenant_id).all();
    return json({ items: rows.results || [] });
  }
  if (path === "/api/learners" && request.method === "POST") {
    const b = await parseBody(request);
    if (!b || safeText(b.fullName,100).length < 2) return json({ error: "Learner name is required." },400);
    const id=randomId();
    await env.DB.prepare("INSERT INTO learners (id,tenant_id,full_name,email,phone,status,enrolled_on,next_renewal_on,last_activity_at,consent_email,consent_whatsapp,notes) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
      .bind(id,user.tenant_id,safeText(b.fullName,100),validEmail(b.email)?b.email.trim().toLowerCase():null,safeText(b.phone,30),"active",b.enrolledOn||null,b.nextRenewalOn||null,b.lastActivityAt||null,b.consentEmail===true?1:0,b.consentWhatsapp===true?1:0,safeText(b.notes,1000)).run();
    await recordConsent(env,user.tenant_id,"learner",id,"email",b.consentEmail===true);
    await recordConsent(env,user.tenant_id,"learner",id,"whatsapp",b.consentWhatsapp===true);
    await audit(env,user.tenant_id,user.user_id,"learner.created","learner",id);
    return json({ok:true,id:id},201);
  }
  if (path === "/api/risks" && request.method === "GET") {
    await refreshInactivityRiskFlags(env,user.tenant_id);
    const rows=await env.DB.prepare("SELECT r.id,r.flag_type,r.severity,r.reason,r.status,r.created_at,l.full_name AS learner_name,l.email AS learner_email,l.id AS learner_id,COALESCE((SELECT e.event_type FROM learner_events e WHERE e.tenant_id=r.tenant_id AND e.learner_id=r.learner_id AND (e.id=r.source_event_id OR e.source_event_id=r.source_event_id) ORDER BY e.occurred_at DESC LIMIT 1),CASE WHEN r.flag_type='inactive_learner' THEN 'last_activity_at' END) AS evidence_event_type,COALESCE((SELECT e.source FROM learner_events e WHERE e.tenant_id=r.tenant_id AND e.learner_id=r.learner_id AND (e.id=r.source_event_id OR e.source_event_id=r.source_event_id) ORDER BY e.occurred_at DESC LIMIT 1),CASE WHEN r.flag_type='inactive_learner' THEN 'learner_record' END) AS evidence_source,COALESCE((SELECT e.occurred_at FROM learner_events e WHERE e.tenant_id=r.tenant_id AND e.learner_id=r.learner_id AND (e.id=r.source_event_id OR e.source_event_id=r.source_event_id) ORDER BY e.occurred_at DESC LIMIT 1),l.last_activity_at) AS evidence_occurred_at FROM risk_flags r JOIN learners l ON l.id=r.learner_id AND l.tenant_id=r.tenant_id WHERE r.tenant_id=? AND r.status='open' ORDER BY CASE r.severity WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END,r.created_at DESC LIMIT 200").bind(user.tenant_id).all();
    return json({items:rows.results||[]});
  }
  if (path === "/api/events/import" && request.method === "POST") {
    const b=await parseBody(request);
    if (!b || !Array.isArray(b.events) || b.events.length<1 || b.events.length>100) return json({error:"Submit between 1 and 100 learner events per import."},400);
    let imported=0,skipped=0,flagsCreated=0;
    const riskMap={
      attendance_missed:{type:"missed_attendance",severity:"medium",reason:"Missed attendance event imported from "},
      onboarding_incomplete:{type:"onboarding_incomplete",severity:"low",reason:"Onboarding is marked incomplete in "},
      renewal_due:{type:"renewal_due",severity:"medium",reason:"A course renewal is approaching according to "},
      payment_overdue:{type:"payment_overdue",severity:"high",reason:"An overdue payment event was imported from "}
    };
    for(const event of b.events){
      const learnerId=safeText(event.learnerId,80),source=safeText(event.source,80)||"manual_import",sourceEventId=safeText(event.sourceEventId,160);
      const eventType=safeText(event.eventType,40);
      const allowed=["activity","attendance_missed","onboarding_incomplete","renewal_due","payment_overdue"];
      const occurred=event.occurredAt?new Date(event.occurredAt):new Date();
      if(!learnerId||!sourceEventId||allowed.indexOf(eventType)<0||Number.isNaN(occurred.getTime())||occurred.getTime()>Date.now()+300000||occurred.getTime()<Date.now()-365*86400000){skipped++;continue;}
      const learner=await env.DB.prepare("SELECT id FROM learners WHERE id=? AND tenant_id=?").bind(learnerId,user.tenant_id).first();
      if(!learner){skipped++;continue;}
      const occurredAt=occurred.toISOString();
      const payloadJson=JSON.stringify(event.payload&&typeof event.payload==="object"?event.payload:{}).slice(0,4000);
      const eventId=randomId();
      const inserted=await env.DB.prepare("INSERT OR IGNORE INTO learner_events (id,tenant_id,learner_id,source,source_event_id,event_type,occurred_at,payload_json) VALUES (?,?,?,?,?,?,?,?)")
        .bind(eventId,user.tenant_id,learnerId,source,sourceEventId,eventType,occurredAt,payloadJson).run();
      if(!inserted.meta||!inserted.meta.changes){skipped++;continue;}
      imported++;
      if(eventType==="activity"){
        await env.DB.prepare("UPDATE learners SET last_activity_at=CASE WHEN last_activity_at IS NULL OR last_activity_at<? THEN ? ELSE last_activity_at END,updated_at=CURRENT_TIMESTAMP WHERE id=? AND tenant_id=?")
          .bind(occurredAt,occurredAt,learnerId,user.tenant_id).run();
        await env.DB.prepare("UPDATE risk_flags SET status='resolved',updated_at=CURRENT_TIMESTAMP WHERE tenant_id=? AND learner_id=? AND flag_type='inactive_learner' AND status='open'")
          .bind(user.tenant_id,learnerId).run();
      }
      const rule=riskMap[eventType];
      if(rule){
        const existing=await env.DB.prepare("SELECT id FROM risk_flags WHERE tenant_id=? AND learner_id=? AND flag_type=? AND status='open' LIMIT 1")
          .bind(user.tenant_id,learnerId,rule.type).first();
        if(!existing){
          await env.DB.prepare("INSERT OR IGNORE INTO risk_flags (id,tenant_id,learner_id,flag_type,severity,reason,source_event_id) VALUES (?,?,?,?,?,?,?)")
            .bind(randomId(),user.tenant_id,learnerId,rule.type,rule.severity,rule.reason+source,eventId).run();
          flagsCreated++;
        }
      }
    }
    await audit(env,user.tenant_id,user.user_id,"learner_events.imported","learner_event",null);
    return json({ok:true,imported:imported,skipped:skipped,riskFlagsCreated:flagsCreated});
  }
  const riskMatch=path.match(/^\/api\/risks\/([a-f0-9-]+)\/resolve$/);
  if(riskMatch&&request.method==="POST"){
    const result=await env.DB.prepare("UPDATE risk_flags SET status='resolved',updated_at=CURRENT_TIMESTAMP WHERE id=? AND tenant_id=? AND status='open'").bind(riskMatch[1],user.tenant_id).run();
    if(!result.meta||!result.meta.changes)return json({error:"Open risk flag not found."},404);
    await audit(env,user.tenant_id,user.user_id,"risk.resolved","risk_flag",riskMatch[1]);
    return json({ok:true});
  }
  if (path === "/api/tasks" && request.method === "GET") {
    const rows=await env.DB.prepare("SELECT f.id,f.title,f.reason,f.due_at,f.status,f.created_at,f.assigned_to_user_id,f.completed_by_user_id,f.outcome_code,f.outcome_notes,f.completed_at,l.full_name AS learner_name,d.full_name AS lead_name,a.display_name AS assignee_name,c.display_name AS completed_by_name FROM followup_tasks f LEFT JOIN learners l ON l.id=f.learner_id AND l.tenant_id=f.tenant_id LEFT JOIN leads d ON d.id=f.lead_id AND d.tenant_id=f.tenant_id LEFT JOIN users a ON a.id=f.assigned_to_user_id LEFT JOIN users c ON c.id=f.completed_by_user_id WHERE f.tenant_id=? ORDER BY CASE f.status WHEN 'open' THEN 0 ELSE 1 END,f.due_at LIMIT 200").bind(user.tenant_id).all();
    return json({items:rows.results||[]});
  }
  if (path === "/api/tasks" && request.method === "POST") {
    const b=await parseBody(request);
    if (!b || safeText(b.title,160).length<3 || (!b.learnerId && !b.leadId)) return json({error:"Task title and a linked lead or learner are required."},400);
    const id=randomId();
    if (b.learnerId) {
      const exists=await env.DB.prepare("SELECT id FROM learners WHERE id=? AND tenant_id=?").bind(b.learnerId,user.tenant_id).first();
      if (!exists) return json({error:"Learner not found in this workspace."},404);
    }
    if (b.leadId) {
      const exists=await env.DB.prepare("SELECT id FROM leads WHERE id=? AND tenant_id=?").bind(b.leadId,user.tenant_id).first();
      if (!exists) return json({error:"Lead not found in this workspace."},404);
    }
    await env.DB.prepare("INSERT INTO followup_tasks (id,tenant_id,learner_id,lead_id,title,reason,due_at,assigned_to_user_id) VALUES (?,?,?,?,?,?,?,?)").bind(id,user.tenant_id,b.learnerId||null,b.leadId||null,safeText(b.title,160),safeText(b.reason,500),b.dueAt||null,user.user_id).run();
    await audit(env,user.tenant_id,user.user_id,"task.created","task",id);
    return json({ok:true,id:id},201);
  }
  const taskMatch=path.match(/^\/api\/tasks\/([a-f0-9-]+)\/complete$/);
  if (taskMatch && request.method === "POST") {
    const body=await parseBody(request);
    const allowedOutcomes=["reengaged","no_response","needs_support","payment_resolved","renewed","other"];
    const outcomeCode=body&&body.outcomeCode;
    if (allowedOutcomes.indexOf(outcomeCode)<0) return json({error:"Choose a valid intervention outcome before completing the task."},400);
    const result=await env.DB.prepare("UPDATE followup_tasks SET status='done',completed_at=CURRENT_TIMESTAMP,completed_by_user_id=?,outcome_code=?,outcome_notes=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND tenant_id=? AND status='open'").bind(user.user_id,outcomeCode,safeText(body.outcomeNotes,1000),taskMatch[1],user.tenant_id).run();
    if (!result.meta || !result.meta.changes) return json({error:"Open task not found."},404);
    await audit(env,user.tenant_id,user.user_id,"task.completed","task",taskMatch[1]);
    return json({ok:true,outcome:outcomeCode});
  }
  return json({error:"Not found."},404);
}

async function createIntegration(request, env, user) {
  const body = await parseBody(request);
  const name = safeText(body && body.name, 80);
  if (name.length < 2) return json({ error: "Integration name must be at least 2 characters." }, 400);
  const id = randomId();
  const token = randomHex(32);
  const tokenHash = await digest(token);
  await env.DB.prepare("INSERT INTO integrations (id,tenant_id,name,token_hash) VALUES (?,?,?,?)")
    .bind(id, user.tenant_id, name, tokenHash).run();
  await audit(env, user.tenant_id, user.user_id, "integration.created", "integration", id);
  return json({ ok: true, integration: { id, name, enabled: true }, signingToken: token, signatureInstructions: "Keep this token private. For each event, compute SHA-256(token) as lowercase hex, then HMAC-SHA256 over timestamp + '.' + eventId + '.' + exactRawRequestBody using those 32 digest bytes as the HMAC key. Send the hex signature in x-ss-signature, Unix seconds in x-ss-timestamp, and a unique ID in x-ss-event-id. The token is shown only once." }, 201);
}
async function receiveSignedWebhook(request, env, integrationId) {
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!/^[a-f0-9]{64}$/i.test(token)) return json({ error: "Invalid integration credentials." }, 401);
  const tokenHash = await digest(token);
  const integration = await env.DB.prepare("SELECT id,tenant_id,name,token_hash FROM integrations WHERE id=? AND enabled=1").bind(integrationId).first();
  if (!integration || !constantTimeHexEqual(integration.token_hash,tokenHash)) return json({ error: "Invalid integration credentials." }, 401);
  const timestamp = request.headers.get("x-ss-timestamp") || "";
  const eventId = request.headers.get("x-ss-event-id") || "";
  const signature = (request.headers.get("x-ss-signature") || "").toLowerCase();
  if (!/^\d{10}$/.test(timestamp) || Math.abs(Math.floor(Date.now()/1000)-Number(timestamp)) > 300) return json({ error: "Timestamp missing, invalid, or outside the five-minute replay window." }, 401);
  if (!/^[a-zA-Z0-9._:-]{8,160}$/.test(eventId) || !/^[a-f0-9]{64}$/.test(signature)) return json({ error: "Event ID or signature is invalid." }, 400);
  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (declaredLength > 16384) return json({ error: "Webhook payload exceeds 16 KB." }, 413);
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > 16384) return json({ error: "Webhook payload exceeds 16 KB." }, 413);
  const key = await crypto.subtle.importKey("raw", hexToBytes(tokenHash), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const signed = timestamp + "." + eventId + "." + raw;
  const valid = await crypto.subtle.verify("HMAC", key, hexToBytes(signature), new TextEncoder().encode(signed));
  if (!valid) return json({ error: "Signature verification failed." }, 401);
  let body;
  try { body = JSON.parse(raw); } catch { return json({ error: "Webhook body must be valid JSON." }, 400); }
  const allowed = ["activity","attendance_missed","onboarding_incomplete","renewal_due","payment_overdue"];
  if (!body || allowed.indexOf(body.eventType) < 0) return json({ error: "Unsupported eventType." }, 400);
  if (!body.learnerId && !validEmail(body.learnerEmail)) return json({ error: "Provide learnerId or learnerEmail." }, 400);
  let learner;
  if (body.learnerId) learner = await env.DB.prepare("SELECT id FROM learners WHERE id=? AND tenant_id=?").bind(safeText(body.learnerId,80),integration.tenant_id).first();
  else learner = await env.DB.prepare("SELECT id FROM learners WHERE lower(email)=? AND tenant_id=?").bind(body.learnerEmail.trim().toLowerCase(),integration.tenant_id).first();
  if (!learner) return json({ error: "Learner not found in this workspace." }, 404);
  const occurred = body.occurredAt ? new Date(body.occurredAt) : new Date();
  if (Number.isNaN(occurred.getTime())) return json({ error: "occurredAt must be a valid date." }, 400);
  if (occurred.getTime() > Date.now() + 300000 || occurred.getTime() < Date.now() - 365 * 86400000) return json({ error: "occurredAt must be within the last 365 days and not more than five minutes in the future." }, 400);
  const occurredAt = occurred.toISOString();
  const source = "webhook:" + integration.id;
  const eventDbId = randomId();
  const metadata = JSON.stringify(body.metadata && typeof body.metadata === "object" ? body.metadata : {}).slice(0,4000);
  const statements = [
    env.DB.prepare("INSERT OR IGNORE INTO webhook_receipts (integration_id,event_id,tenant_id) VALUES (?,?,?)")
      .bind(integration.id,eventId,integration.tenant_id),
    env.DB.prepare("INSERT OR IGNORE INTO learner_events (id,tenant_id,learner_id,source,source_event_id,event_type,occurred_at,payload_json) SELECT ?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM webhook_receipts WHERE integration_id=? AND event_id=?)")
      .bind(eventDbId,integration.tenant_id,learner.id,source,eventId,body.eventType,occurredAt,metadata,integration.id,eventId),
    env.DB.prepare("INSERT INTO audit_events (id,tenant_id,actor_user_id,action,entity_type,entity_id) SELECT ?,?,NULL,'webhook.event_received','learner_event',? WHERE changes()=1")
      .bind(randomId(),integration.tenant_id,eventDbId)
  ];
  if (body.eventType === "activity") {
    statements.push(env.DB.prepare("UPDATE learners SET last_activity_at=CASE WHEN last_activity_at IS NULL OR last_activity_at<? THEN ? ELSE last_activity_at END,updated_at=CURRENT_TIMESTAMP WHERE id=? AND tenant_id=? AND changes()=1")
      .bind(occurredAt,occurredAt,learner.id,integration.tenant_id));
    statements.push(env.DB.prepare("UPDATE risk_flags SET status='resolved',updated_at=CURRENT_TIMESTAMP WHERE tenant_id=? AND learner_id=? AND flag_type='inactive_learner' AND status='open' AND changes()=1")
      .bind(integration.tenant_id,learner.id));
  } else {
    const rules = {
      attendance_missed:["missed_attendance","medium","Missed attendance event received from "],
      onboarding_incomplete:["onboarding_incomplete","low","Onboarding is incomplete according to "],
      renewal_due:["renewal_due","medium","A renewal is approaching according to "],
      payment_overdue:["payment_overdue","high","An overdue payment event was received from "]
    };
    const rule = rules[body.eventType];
    statements.push(env.DB.prepare("INSERT INTO risk_flags (id,tenant_id,learner_id,flag_type,severity,reason,source_event_id) SELECT ?,?,?,?,?,?,? WHERE changes()=1 AND NOT EXISTS (SELECT 1 FROM risk_flags WHERE tenant_id=? AND learner_id=? AND flag_type=? AND status='open')")
      .bind(randomId(),integration.tenant_id,learner.id,rule[0],rule[1],rule[2]+integration.name,eventDbId,integration.tenant_id,learner.id,rule[0]));
  }
  const results = await env.DB.batch(statements);
  const inserted = Number(results[1] && results[1].meta && results[1].meta.changes || 0) === 1;
  return json({ ok:true, duplicate:!inserted, accepted:inserted }, inserted ? 202 : 200);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const webhookMatch = path.match(/^\/api\/webhooks\/([a-f0-9-]+)\/events$/);
    if (webhookMatch && request.method === "POST") {
      try { return await receiveSignedWebhook(request, env, webhookMatch[1]); } catch (error) { console.error(JSON.stringify({event:"webhook_error",integrationId:webhookMatch[1],message:String(error && error.message || error)})); return json({error:"Webhook could not be processed."},500); }
    }
    if (path.startsWith("/api/")) {
      if (!originAllowed(request,env)) return json({error:"Origin not allowed."},403);
      if (request.method === "OPTIONS") return new Response(null,{status:204,headers:{"access-control-allow-methods":"GET,POST,OPTIONS","access-control-allow-headers":"content-type","access-control-allow-origin":request.headers.get("origin")||"","access-control-allow-credentials":"true","vary":"Origin"}});
      if (request.method !== "GET" && request.method !== "POST") return json({error:"Method not allowed."},405);
      try {
        const auth = await handleAuth(request,env,path);
        if (auth) return auth;
        if (path === "/api/health") return json({ok:true,service:"studentsuccess-ai",environment:env.ENVIRONMENT||"unknown"});
        const user = await authenticate(request,env);
        if (!user) return json({error:"Authentication required."},401);
        return await handleApi(request,env,path,user);
      } catch (error) {
        console.error(JSON.stringify({event:"api_error",path:path,message:String(error && error.message || error)}));
        return json({error:"The request could not be completed. Please try again."},500);
      }
    }
    if (env.ASSETS) return env.ASSETS.fetch(request);
    return new Response("StudentSuccess AI is starting.",{headers:{"content-type":"text/plain; charset=utf-8"}});
  }
};
