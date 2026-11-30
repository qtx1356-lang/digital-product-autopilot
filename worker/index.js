const RESOURCE_CONFIG = {
  opportunities: { table: "opportunities", fields: ["title","client_name","source_url","budget","status","description","notes"] },
  proposals: { table: "proposals", fields: ["opportunity_id","client_email","subject","body","status"] },
  clients: { table: "clients", fields: ["name","email","website","notes"] },
  projects: { table: "projects", fields: ["name","client_name","agreed_amount","due_date","status","scope"] },
  payments: { table: "payments", fields: ["project_id","client_name","amount","due_date","status","razorpay_payment_link_id"] }
};

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json; charset=utf-8" }
});

function withCors(response, origin) {
  const headers = new Headers(response.headers);
  headers.set("access-control-allow-origin", origin);
  headers.set("access-control-allow-methods", "GET,POST,PATCH,DELETE,OPTIONS");
  headers.set("access-control-allow-headers", "Authorization,Content-Type");
  headers.set("vary", "Origin");
  return new Response(response.body, { status: response.status, headers });
}

function cleanRecord(input, fields) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const output = {};
  for (const field of fields) {
    if (Object.prototype.hasOwnProperty.call(input, field)) {
      const value = input[field];
      if (value === null || ["string","number"].includes(typeof value)) output[field] = value;
    }
  }
  return output;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    const allowedOrigin = env.ALLOWED_ORIGIN || "http://localhost:8000";
    const corsOrigin = origin === allowedOrigin ? origin : allowedOrigin;

    if (request.method === "OPTIONS") {
      return withCors(new Response(null, { status: 204 }), corsOrigin);
    }
    if (url.pathname === "/health" && request.method === "GET") {
      return withCors(json({ ok: true, service: "freelancepilot-api" }), corsOrigin);
    }

    if (!env.DB) return withCors(json({ error: "Database binding DB is not configured." }, 503), corsOrigin);
    if (!env.API_TOKEN) return withCors(json({ error: "API authentication is not configured." }, 503), corsOrigin);
    if (request.headers.get("Authorization") !== `Bearer ${env.API_TOKEN}`) {
      return withCors(json({ error: "Unauthorized" }, 401), corsOrigin);
    }

    const match = url.pathname.match(/^\/api\/(opportunities|proposals|clients|projects|payments)(?:\/([A-Za-z0-9_-]+))?$/);
    if (!match) return withCors(json({ error: "Not found" }, 404), corsOrigin);
    const [, resource, id] = match;
    const config = RESOURCE_CONFIG[resource];

    try {
      if (request.method === "GET") {
        const result = id
          ? await env.DB.prepare(`SELECT * FROM ${config.table} WHERE id = ?`).bind(id).first()
          : await env.DB.prepare(`SELECT * FROM ${config.table} ORDER BY created_at DESC LIMIT 200`).all();
        if (id && !result) return withCors(json({ error: "Record not found" }, 404), corsOrigin);
        return withCors(json(id ? result : result.results), corsOrigin);
      }

      if (request.method === "POST") {
        if (id) return withCors(json({ error: "Use collection URL to create records" }, 400), corsOrigin);
        const record = cleanRecord(await request.json(), config.fields);
        if (!record || Object.keys(record).length === 0) return withCors(json({ error: "Provide at least one valid field" }, 400), corsOrigin);
        const keys = Object.keys(record);
        const placeholders = keys.map(() => "?").join(", ");
        const values = keys.map(key => record[key]);
        const result = await env.DB.prepare(
          `INSERT INTO ${config.table} (${keys.join(", ")}) VALUES (${placeholders}) RETURNING *`
        ).bind(...values).first();
        return withCors(json(result, 201), corsOrigin);
      }

      if (request.method === "PATCH" && id) {
        const record = cleanRecord(await request.json(), config.fields);
        if (!record || Object.keys(record).length === 0) return withCors(json({ error: "Provide fields to update" }, 400), corsOrigin);
        const keys = Object.keys(record);
        const assignments = keys.map(key => `${key} = ?`).join(", ");
        const result = await env.DB.prepare(
          `UPDATE ${config.table} SET ${assignments}, updated_at = CURRENT_TIMESTAMP WHERE id = ? RETURNING *`
        ).bind(...keys.map(key => record[key]), id).first();
        if (!result) return withCors(json({ error: "Record not found" }, 404), corsOrigin);
        return withCors(json(result), corsOrigin);
      }

      if (request.method === "DELETE" && id) {
        const result = await env.DB.prepare(`DELETE FROM ${config.table} WHERE id = ? RETURNING id`).bind(id).first();
        if (!result) return withCors(json({ error: "Record not found" }, 404), corsOrigin);
        return withCors(json({ deleted: true, id: result.id }), corsOrigin);
      }

      return withCors(json({ error: "Method not allowed" }, 405), corsOrigin);
    } catch (error) {
      return withCors(json({ error: "Request failed", detail: env.ENVIRONMENT === "development" ? String(error) : undefined }, 500), corsOrigin);
    }
  }
};
