import { transitionAgentFactoryOrder } from "./agent-factory-orders.js";

function clean(value,max) {
  return String(value ?? "").trim().slice(0,max);
}

function changed(result) {
  return Number(result?.meta?.changes ?? result?.changes ?? 0) > 0;
}

async function writeOrderAudit(db,{orderId,fromStatus,toStatus,actor,reason,at}) {
  await db.prepare(`
    INSERT INTO activity_log (event_type,entity_type,entity_id,summary,details)
    VALUES ('agent_factory_order_status','agent_factory_order',?,?,?)
  `).bind(
    orderId,
    "Marketplace order changed from " + fromStatus + " to " + toStatus + ".",
    JSON.stringify({orderId,fromStatus,toStatus,actor,reason:clean(reason,300),at})
  ).run();
}

export async function expireAgentFactoryOrderDrafts({db,now=new Date().toISOString(),limit=100}) {
  if(!db?.prepare) throw new Error("Order storage is unavailable.");
  const boundedLimit=Math.max(1,Math.min(250,Math.floor(Number(limit)||100)));
  const due=await db.prepare(`
    SELECT id,status FROM af_orders
    WHERE agent_id IS NOT NULL
      AND status IN ('draft','awaiting_payment','payment_failed')
      AND expires_at IS NOT NULL AND expires_at <= ?
    ORDER BY expires_at ASC LIMIT ?
  `).bind(now,boundedLimit).all();
  let expired=0;
  for(const row of due.results||[]) {
    const result=await db.prepare(`
      UPDATE af_orders SET status='expired',updated_at=?
      WHERE id=? AND status=? AND expires_at IS NOT NULL AND expires_at <= ?
    `).bind(now,row.id,row.status,now).run();
    if(!changed(result)) continue;
    expired++;
    try {
      await writeOrderAudit(db,{orderId:row.id,fromStatus:row.status,toStatus:"expired",actor:"system",reason:"Order draft passed its expiry time.",at:now});
    } catch {}
  }
  return {expired,checked:(due.results||[]).length,as_of:now};
}

export async function cancelAgentFactoryOrder({db,orderId,reason="",now=new Date().toISOString()}) {
  if(!db?.prepare) throw new Error("Order storage is unavailable.");
  const id=clean(orderId,80);
  if(!/^[A-Za-z0-9_-]{8,80}$/.test(id)) throw new Error("A valid order ID is required.");
  const row=await db.prepare("SELECT id,status FROM af_orders WHERE id=? AND agent_id IS NOT NULL LIMIT 1").bind(id).first();
  if(!row) throw new Error("Marketplace order not found.");
  const transition=transitionAgentFactoryOrder({currentStatus:row.status,nextStatus:"cancelled",actor:"authorized_owner"});
  const result=await db.prepare(`
    UPDATE af_orders SET status='cancelled',cancelled_at=?,updated_at=?
    WHERE id=? AND status=?
  `).bind(now,now,id,row.status).run();
  if(!changed(result)) throw new Error("The order changed concurrently. Refresh the order and try again.");
  try {
    await writeOrderAudit(db,{orderId:id,fromStatus:transition.previous_status,toStatus:"cancelled",actor:"authorized_owner",reason:clean(reason,300),at:now});
  } catch {}
  return {id,status:"cancelled",previous_status:transition.previous_status,updated_at:now};
}
