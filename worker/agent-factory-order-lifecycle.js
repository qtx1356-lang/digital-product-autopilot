import { transitionAgentFactoryOrder } from "./agent-factory-orders.js";

function clean(value,max) {
  return String(value ?? "").trim().slice(0,max);
}

function changed(result) {
  return Number(result?.meta?.changes ?? result?.changes ?? 0) > 0;
}

function parseSnapshot(value) {
  if(!value) return {};
  try { const parsed=JSON.parse(value); return parsed && typeof parsed==="object" ? parsed : {}; }
  catch { return {}; }
}

async function updateWithAudit(db,{updateSql,updateValues,event,legacySummary}) {
  if(typeof db.batch!=="function") throw new Error("Atomic order history storage is unavailable.");
  const eventId=crypto.randomUUID();
  const statements=[
    db.prepare(updateSql).bind(...updateValues),
    db.prepare(`
      INSERT INTO af_order_events
        (id,order_id,event_type,from_status,to_status,actor,reason,created_at)
      SELECT ?,?,?,?,?,?,?,? WHERE changes()=1
    `).bind(eventId,event.orderId,event.eventType,event.fromStatus,event.toStatus,event.actor,clean(event.reason,300),event.at),
    db.prepare(`
      INSERT INTO activity_log (event_type,entity_type,entity_id,summary,details)
      SELECT 'agent_factory_order_status','agent_factory_order',?,?,?
      WHERE changes()=1
    `).bind(
      event.orderId,
      legacySummary,
      JSON.stringify({orderId:event.orderId,fromStatus:event.fromStatus,toStatus:event.toStatus,actor:event.actor,reason:clean(event.reason,300),at:event.at})
    )
  ];
  const results=await db.batch(statements);
  return changed(results?.[0]);
}

export async function expireAgentFactoryOrderDrafts({db,now=new Date().toISOString(),limit=100}) {
  if(!db?.prepare || typeof db.batch!=="function") throw new Error("Order storage is unavailable.");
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
    const didChange=await updateWithAudit(db,{
      updateSql:`
        UPDATE af_orders SET status='expired',updated_at=?
        WHERE id=? AND status=? AND expires_at IS NOT NULL AND expires_at <= ?
      `,
      updateValues:[now,row.id,row.status,now],
      event:{orderId:row.id,eventType:"expired",fromStatus:row.status,toStatus:"expired",actor:"system",reason:"Order draft passed its expiry time.",at:now},
      legacySummary:"Marketplace order changed from "+row.status+" to expired."
    });
    if(didChange) expired++;
  }
  return {expired,checked:(due.results||[]).length,as_of:now};
}

export async function cancelAgentFactoryOrder({db,orderId,reason="",now=new Date().toISOString()}) {
  if(!db?.prepare || typeof db.batch!=="function") throw new Error("Order storage is unavailable.");
  const id=clean(orderId,80);
  if(!/^[A-Za-z0-9_-]{8,80}$/.test(id)) throw new Error("A valid order ID is required.");
  const row=await db.prepare("SELECT id,status FROM af_orders WHERE id=? AND agent_id IS NOT NULL LIMIT 1").bind(id).first();
  if(!row) throw new Error("Marketplace order not found.");
  const transition=transitionAgentFactoryOrder({currentStatus:row.status,nextStatus:"cancelled",actor:"authorized_owner"});
  const didChange=await updateWithAudit(db,{
    updateSql:`
      UPDATE af_orders SET status='cancelled',cancelled_at=?,updated_at=?
      WHERE id=? AND status=?
    `,
    updateValues:[now,now,id,row.status],
    event:{orderId:id,eventType:"cancelled",fromStatus:transition.previous_status,toStatus:"cancelled",actor:"authorized_owner",reason:clean(reason,300),at:now},
    legacySummary:"Marketplace order changed from "+transition.previous_status+" to cancelled."
  });
  if(!didChange) throw new Error("The order changed concurrently. Refresh the order and try again.");
  return {id,status:"cancelled",previous_status:transition.previous_status,updated_at:now};
}

export async function getAgentFactoryOrderDetail({db,orderId}) {
  if(!db?.prepare) throw new Error("Order storage is unavailable.");
  const id=clean(orderId,80);
  if(!/^[A-Za-z0-9_-]{8,80}$/.test(id)) throw new Error("A valid order ID is required.");
  const row=await db.prepare(`
    SELECT o.id,o.listing_id,o.agent_id,o.agent_version_id,o.product_title,o.customer_email,
      o.billing_type,o.amount_minor,o.currency,o.status,o.created_at,o.updated_at,o.expires_at,
      o.paid_at,o.cancelled_at,o.refunded_at,o.product_snapshot_json,o.commercial_terms_json,
      o.order_snapshot_json,l.title AS listing_title
    FROM af_orders o LEFT JOIN af_listings l ON l.id=o.listing_id
    WHERE o.id=? AND o.agent_id IS NOT NULL LIMIT 1
  `).bind(id).first();
  if(!row) return null;
  const events=await db.prepare(`
    SELECT id,event_type,from_status,to_status,actor,reason,created_at
    FROM af_order_events WHERE order_id=? ORDER BY created_at ASC,id ASC LIMIT 100
  `).bind(id).all();
  return {
    order:{
      id:row.id,listing_id:row.listing_id,agent_id:row.agent_id,agent_version_id:row.agent_version_id,
      product_title:row.product_title,listing_title:row.listing_title,customer_email:row.customer_email,
      billing_type:row.billing_type,amount_minor:row.amount_minor,currency:row.currency,status:row.status,
      created_at:row.created_at,updated_at:row.updated_at,expires_at:row.expires_at,
      paid_at:row.paid_at,cancelled_at:row.cancelled_at,refunded_at:row.refunded_at,
      product_snapshot:parseSnapshot(row.product_snapshot_json),
      commercial_terms_snapshot:parseSnapshot(row.commercial_terms_json),
      order_snapshot:parseSnapshot(row.order_snapshot_json)
    },
    events:events.results||[]
  };
}
