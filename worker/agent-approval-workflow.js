import { WorkflowEntrypoint } from "cloudflare:workers";

export class AgentApprovalWorkflow extends WorkflowEntrypoint {
  async run(event, step) {
    const payload = event.payload || {};
    const approvalId = String(payload.approvalId || "");
    if (!approvalId) throw new Error("Approval workflow requires an approval ID.");

    const initial = await step.do("load-approval-request", async () => {
      const row = await this.env.DB.prepare("SELECT id,status,expires_at,payload_sha256 FROM agent_approvals WHERE id=? LIMIT 1").bind(approvalId).first();
      if (!row) throw new Error("Approval request no longer exists.");
      return row;
    });
    if (initial.status !== "pending") return { approvalId, status: initial.status, alreadyDecided: true };

    try {
      const eventResult = await step.waitForEvent("wait-for-owner-decision", {
        type: "approval-decision",
        timeout: "7 days"
      });
      return await step.do("verify-and-record-owner-decision", async () => {
        const decision = eventResult?.payload || {};
        if (decision.approvalId !== approvalId || decision.payloadSha256 !== initial.payload_sha256) {
          throw new Error("Approval decision did not match the immutable request.");
        }
        const row = await this.env.DB.prepare("SELECT status,payload_sha256,expires_at FROM agent_approvals WHERE id=? LIMIT 1").bind(approvalId).first();
        if (!row || row.payload_sha256 !== initial.payload_sha256 || !["approved","rejected"].includes(row.status)) {
          throw new Error("Approval decision is not persisted or its payload has changed.");
        }
        return { approvalId, status: row.status, expiresAt: row.expires_at, decidedBy: decision.decidedBy || "workspace_owner", sideEffectExecuted: false };
      });
    } catch (error) {
      const reconciliation = await step.do("reconcile-approval-after-wait-error", async () => {
        const row = await this.env.DB.prepare("SELECT status,expires_at FROM agent_approvals WHERE id=? LIMIT 1").bind(approvalId).first();
        if (!row) return null;
        if (["approved","rejected","expired"].includes(row.status)) {
          return { approvalId, status: row.status, sideEffectExecuted: false };
        }
        if (row.status === "pending" && row.expires_at) {
          await this.env.DB.prepare("UPDATE agent_approvals SET status='expired',decided_at=CURRENT_TIMESTAMP WHERE id=? AND status='pending' AND datetime(expires_at)<=CURRENT_TIMESTAMP").bind(approvalId).run();
          const refreshed = await this.env.DB.prepare("SELECT status FROM agent_approvals WHERE id=? LIMIT 1").bind(approvalId).first();
          if (refreshed?.status === "expired") return { approvalId, status: "expired", sideEffectExecuted: false };
        }
        return null;
      });
      if (reconciliation) return reconciliation;
      throw error;
    }
  }
}
