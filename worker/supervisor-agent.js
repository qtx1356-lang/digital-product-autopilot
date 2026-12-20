import { DurableObject } from "cloudflare:workers";
import { Lifecycle } from "agents/lifecycle";

// Persistent, named supervisor state. The task ledger remains in D1; this SQLite
// Durable Object stores the singleton supervisor's durable heartbeat/last-cycle view.
export class SupervisorAgent extends DurableObject {
  lifecycle = Lifecycle.install(this);

  onStart() {
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS supervisor_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        last_cycle_at TEXT,
        last_cycle_json TEXT NOT NULL DEFAULT '{}',
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    this.ctx.storage.sql.exec(
      "INSERT OR IGNORE INTO supervisor_state (id, last_cycle_json) VALUES (1, '{}')"
    );
  }

  async onRequest(request) {
    await this.lifecycle.start();
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname.endsWith("/status")) {
      const row = this.ctx.storage.sql.exec(
        "SELECT last_cycle_at, last_cycle_json, updated_at FROM supervisor_state WHERE id = 1"
      ).toArray()[0];
      let lastCycle = {};
      try { lastCycle = JSON.parse(row?.last_cycle_json || "{}"); } catch {}
      return Response.json({
        agent: "supervisor",
        persistence: "durable_object_sqlite",
        lastCycleAt: row?.last_cycle_at || null,
        lastCycle,
        updatedAt: row?.updated_at || null
      }, { headers: { "cache-control": "no-store" } });
    }

    if (request.method === "POST" && url.pathname.endsWith("/cycle")) {
      const raw = await request.text();
      if (raw.length > 6000) return Response.json({ error: "Cycle summary is too large." }, { status: 413 });
      let body;
      try { body = JSON.parse(raw || "{}"); } catch {
        return Response.json({ error: "Invalid JSON." }, { status: 400 });
      }
      const summary = body?.summary;
      if (!summary || typeof summary !== "object" || Array.isArray(summary)) {
        return Response.json({ error: "A cycle summary object is required." }, { status: 400 });
      }
      const safeSummary = {
        processed: Math.max(0, Math.min(100, Number(summary.processed) || 0)),
        tasks: Array.isArray(summary.tasks) ? summary.tasks.slice(0, 10).map(task => ({
          taskType: String(task?.taskType || "").slice(0, 60),
          status: String(task?.status || "").slice(0, 30),
          error: String(task?.error || "").slice(0, 180)
        })) : [],
        source: String(body.source || "worker").slice(0, 40)
      };
      this.ctx.storage.sql.exec(
        "UPDATE supervisor_state SET last_cycle_at = ?, last_cycle_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = 1",
        new Date().toISOString(),
        JSON.stringify(safeSummary)
      );
      return Response.json({ recorded: true, lastCycleAt: new Date().toISOString() });
    }

    return Response.json({ error: "Not found." }, { status: 404 });
  }
}
