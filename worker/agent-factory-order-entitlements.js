import { getVerifiedBuyerOrder } from "./agent-factory-buyer-access.js";

function clean(value,max) {
  return String(value ?? "").trim().slice(0,max);
}
function changed(result) {
  return Number(result?.meta?.changes ?? result?.changes ?? 0)===1;
}
function validOrderId(value) {
  return /^[A-Za-z0-9_-]{8,80}$/.test(value);
}
async function markPaymentEvent(db,{eventRowId,status,now}) {
  await db.prepare("UPDATE af_order_payment_events SET status=?,processed_at=? WHERE id=? AND status IN ('received','rejected')")
    .bind(status,now,eventRowId).run();
}
async function readEntitlement(db,orderId) {
  return db.prepare("SELECT id,order_id,agent_id,agent_version_id,status,billing_type,created_at,revoked_at FROM af_order_entitlements WHERE order_id=? LIMIT 1")
    .bind(orderId).first();
}

export async function confirmVerifiedAgentFactoryOrderPayment({
  db,orderId,paymentProvider,providerReference,providerEventId,payloadSha256,
  amountMinor,currency,verification,now=new Date().toISOString()
}) {
  if(!db?.prepare || typeof db.batch!=="function") throw new Error("Order entitlement storage is unavailable.");
  const id=clean(orderId,80);
  if(!validOrderId(id)) throw new Error("A valid order ID is required.");
  const provider=clean(paymentProvider,32).toLowerCase();
  if(!/^[a-z0-9_-]{2,32}$/.test(provider) || provider==="not_selected") throw new Error("A supported payment provider is required.");
  const reference=clean(providerReference,160);
  if(!/^[A-Za-z0-9._:-]{6,160}$/.test(reference)) throw new Error("A valid provider payment reference is required.");
  const eventId=clean(providerEventId,160);
  if(!/^[A-Za-z0-9._:-]{8,160}$/.test(eventId)) throw new Error("A valid provider event ID is required.");
  const fingerprint=String(payloadSha256||"").toLowerCase();
  if(!/^[a-f0-9]{64}$/.test(fingerprint)) throw new Error("A verified payment event fingerprint is required.");
  const amount=Number(amountMinor);
  if(!Number.isSafeInteger(amount) || amount<=0) throw new Error("The verified payment amount is invalid.");
  const moneyCode=clean(currency,3).toUpperCase();
  if(!/^[A-Z]{3}$/.test(moneyCode)) throw new Error("The verified payment currency is invalid.");
  if(verification?.signatureVerified!==true || verification?.providerApiConfirmed!==true) {
    throw new Error("Payment must pass signature validation and server-side provider confirmation.");
  }

  const order=await db.prepare(
    "SELECT id,status,payment_provider,provider_reference,billing_type,amount_minor,currency,agent_id,agent_version_id,paid_at " +
    "FROM af_orders WHERE id=? AND agent_id IS NOT NULL LIMIT 1"
  ).bind(id).first();
  if(!order) throw new Error("Marketplace order not found.");

  const eventRowId=crypto.randomUUID();
  await db.prepare(
    "INSERT OR IGNORE INTO af_order_payment_events " +
    "(id,payment_provider,provider_event_id,order_id,event_type,payload_sha256,status,received_at) " +
    "VALUES(?,?,?,?,'payment_succeeded',?,'received',?)"
  ).bind(eventRowId,provider,eventId,id,fingerprint,now).run();
  const savedEvent=await db.prepare(
    "SELECT id,order_id,payload_sha256,status FROM af_order_payment_events " +
    "WHERE payment_provider=? AND provider_event_id=? LIMIT 1"
  ).bind(provider,eventId).first();
  if(!savedEvent || savedEvent.order_id!==id || savedEvent.payload_sha256!==fingerprint) {
    throw new Error("The provider event ID was reused with different payment data.");
  }
  if(savedEvent.status==="rejected") {
    return {paid:false,duplicate:true,reason:"previously_rejected"};
  }

  if(String(order.payment_provider).toLowerCase()!==provider || Number(order.amount_minor)!==amount || String(order.currency).toUpperCase()!==moneyCode) {
    await markPaymentEvent(db,{eventRowId:savedEvent.id,status:"rejected",now});
    throw new Error("The verified payment does not match the order provider, amount and currency.");
  }
  if(order.billing_type!=="one_time") {
    await markPaymentEvent(db,{eventRowId:savedEvent.id,status:"rejected",now});
    throw new Error("Subscription orders require the subscription entitlement lifecycle.");
  }
  if(savedEvent.status==="processed") {
    return {paid:true,duplicate:true,entitlement:await readEntitlement(db,id)};
  }
  if(order.status==="paid" && order.provider_reference===reference) {
    const entitlement=await readEntitlement(db,id);
    if(entitlement?.status==="active") {
      await markPaymentEvent(db,{eventRowId:savedEvent.id,status:"processed",now});
      return {paid:true,duplicate:true,entitlement};
    }
  }
  if(!["awaiting_payment","payment_failed"].includes(order.status)) {
    await markPaymentEvent(db,{eventRowId:savedEvent.id,status:"rejected",now});
    throw new Error("The order is not eligible for payment confirmation.");
  }
  const version=await db.prepare("SELECT id FROM af_agent_versions WHERE id=? AND agent_id=? LIMIT 1")
    .bind(order.agent_version_id,order.agent_id).first();
  if(!version) {
    await markPaymentEvent(db,{eventRowId:savedEvent.id,status:"rejected",now});
    throw new Error("The order's pinned immutable agent release is unavailable.");
  }

  let results;
  try {
    results=await db.batch([
      db.prepare(
        "UPDATE af_orders SET status='paid',provider_reference=?,paid_at=?,updated_at=? " +
        "WHERE id=? AND status IN ('awaiting_payment','payment_failed') AND LOWER(payment_provider)=? AND billing_type='one_time' " +
        "AND amount_minor=? AND UPPER(currency)=? AND agent_id IS NOT NULL AND agent_version_id IS NOT NULL " +
        "AND EXISTS (SELECT 1 FROM af_agent_versions v WHERE v.id=af_orders.agent_version_id AND v.agent_id=af_orders.agent_id) " +
        "AND NOT EXISTS (SELECT 1 FROM af_orders other WHERE other.payment_provider=? AND other.provider_reference=? AND other.id<>?)"
      ).bind(reference,now,now,id,provider,amount,moneyCode,provider,reference,id),
      db.prepare(
        "INSERT INTO af_order_events(id,order_id,event_type,from_status,to_status,actor,reason,created_at) " +
        "SELECT ?,?, 'paid', ?, 'paid', 'verified_payment_provider', 'Payment verified server-to-server.', ? WHERE changes()=1"
      ).bind(crypto.randomUUID(),id,order.status,now),
      db.prepare(
        "INSERT INTO af_order_entitlements(id,order_id,agent_id,agent_version_id,status,billing_type,created_at) " +
        "SELECT ?,id,agent_id,agent_version_id,'active','one_time',? FROM af_orders " +
        "WHERE id=? AND status='paid' AND provider_reference=? AND paid_at=? AND changes()=1"
      ).bind(crypto.randomUUID(),now,id,reference,now),
      db.prepare(
        "INSERT INTO af_order_entitlement_events(id,order_id,entitlement_id,event_type,actor,reason,created_at) " +
        "SELECT ?,order_id,id,'granted','verified_payment_provider'," +
        "'Verified one-time payment granted the pinned agent release.',? FROM af_order_entitlements " +
        "WHERE order_id=? AND status='active' AND changes()=1"
      ).bind(crypto.randomUUID(),now,id),
      db.prepare(
        "UPDATE af_order_payment_events SET status='processed',processed_at=? WHERE id=? AND status='received' " +
        "AND EXISTS (SELECT 1 FROM af_order_entitlements e JOIN af_orders o ON o.id=e.order_id " +
        "WHERE e.order_id=? AND e.status='active' AND o.status='paid' AND o.provider_reference=?)"
      ).bind(now,savedEvent.id,id,reference),
      db.prepare(
        "INSERT INTO activity_log(event_type,entity_type,entity_id,summary,details) " +
        "SELECT 'agent_factory_order_entitlement_granted','agent_factory_order',?," +
        "'Verified payment granted a one-time agent entitlement.',? WHERE changes()=1"
      ).bind(id,JSON.stringify({orderId:id,paymentProvider:provider,providerReference:reference,at:now}))
    ]);
  } catch(error) {
    const latest=await db.prepare("SELECT status,payment_provider,provider_reference FROM af_orders WHERE id=? LIMIT 1").bind(id).first();
    const entitlement=await readEntitlement(db,id);
    if(latest?.status==="paid" && latest.payment_provider===provider && latest.provider_reference===reference && entitlement?.status==="active") {
      await markPaymentEvent(db,{eventRowId:savedEvent.id,status:"processed",now});
      return {paid:true,duplicate:true,entitlement};
    }
    await markPaymentEvent(db,{eventRowId:savedEvent.id,status:"rejected",now});
    throw error;
  }

  if(changed(results?.[0]) && Number(results?.[4]?.meta?.changes ?? results?.[4]?.changes ?? 0)===1) {
    return {paid:true,duplicate:false,entitlement:await readEntitlement(db,id)};
  }
  const latest=await db.prepare("SELECT status,payment_provider,provider_reference FROM af_orders WHERE id=? LIMIT 1").bind(id).first();
  const entitlement=await readEntitlement(db,id);
  if(latest?.status==="paid" && latest.payment_provider===provider && latest.provider_reference===reference && entitlement?.status==="active") {
    await markPaymentEvent(db,{eventRowId:savedEvent.id,status:"processed",now});
    return {paid:true,duplicate:true,entitlement};
  }
  await markPaymentEvent(db,{eventRowId:savedEvent.id,status:"rejected",now});
  throw new Error("The order changed before payment confirmation could be committed.");
}

export async function revokeAgentFactoryOrderEntitlement({db,orderId,actor="authorized_owner",reason="",now=new Date().toISOString()}) {
  if(!db?.prepare || typeof db.batch!=="function") throw new Error("Order entitlement storage is unavailable.");
  const id=clean(orderId,80);
  if(!validOrderId(id)) throw new Error("A valid order ID is required.");
  if(actor!=="authorized_owner") throw new Error("Only an authorized owner can revoke a refunded order entitlement.");
  const order=await db.prepare("SELECT id,status FROM af_orders WHERE id=? AND agent_id IS NOT NULL LIMIT 1").bind(id).first();
  if(!order || order.status!=="refunded") throw new Error("An entitlement can only be revoked after the order is refunded.");
  const entitlement=await readEntitlement(db,id);
  if(!entitlement || entitlement.status!=="active") return {revoked:false,entitlement:entitlement||null};
  const results=await db.batch([
    db.prepare("UPDATE af_order_entitlements SET status='revoked',revoked_at=? WHERE order_id=? AND status='active' AND EXISTS (SELECT 1 FROM af_orders WHERE id=? AND status='refunded')").bind(now,id,id),
    db.prepare(
      "INSERT INTO af_order_entitlement_events(id,order_id,entitlement_id,event_type,actor,reason,created_at) " +
      "SELECT ?,order_id,id,'revoked','authorized_owner',?,? FROM af_order_entitlements " +
      "WHERE order_id=? AND status='revoked' AND revoked_at=? AND changes()=1"
    ).bind(crypto.randomUUID(),clean(reason,300)||"Order refunded.",now,id,now),
    db.prepare(
      "INSERT INTO activity_log(event_type,entity_type,entity_id,summary,details) " +
      "SELECT 'agent_factory_order_entitlement_revoked','agent_factory_order',?," +
      "'Refunded order entitlement revoked.',? WHERE changes()=1"
    ).bind(id,JSON.stringify({orderId:id,reason:clean(reason,300),at:now}))
  ]);
  return {revoked:changed(results?.[0]),entitlement:await readEntitlement(db,id)};
}

export async function buildAgentFactoryOrderEntitlementDownload({
  db,orderId,sessionToken,pepper,artifactBucket=null,readArtifact,buildAgentPackageZip
}) {
  if(!db?.prepare) throw new Error("Order entitlement storage is unavailable.");
  if(typeof buildAgentPackageZip!=="function") throw new Error("The package archive builder is unavailable.");
  const id=clean(orderId,80);
  if(!validOrderId(id)) throw new Error("A valid order ID is required.");
  const buyer=await getVerifiedBuyerOrder({db,orderId:id,sessionToken,pepper});
  if(!buyer || buyer.order.status!=="paid" || buyer.entitlement?.status!=="active") return null;
  const row=await db.prepare(
    "SELECT o.agent_id,o.agent_version_id,v.version,v.snapshot_json," +
    "a.id AS artifact_id,a.agent_id AS artifact_agent_id,a.version AS artifact_version," +
    "a.artifact_type,a.object_key,a.size_bytes,a.sha256,a.etag " +
    "FROM af_orders o " +
    "JOIN af_order_entitlements e ON e.order_id=o.id AND e.status='active' AND e.agent_id=o.agent_id AND e.agent_version_id=o.agent_version_id AND e.billing_type=o.billing_type " +
    "JOIN af_agent_versions v ON v.id=o.agent_version_id AND v.agent_id=o.agent_id " +
    "LEFT JOIN af_agent_artifacts a ON a.agent_version_id=v.id AND a.artifact_type='package_zip' " +
    "WHERE o.id=? AND o.status='paid' AND o.billing_type='one_time' LIMIT 1"
  ).bind(id).first();
  if(!row) return null;
  let bytes,etag="",storage="verified_snapshot_fallback";
  if(row.artifact_id && artifactBucket && typeof readArtifact==="function") {
    const artifact=await readArtifact(artifactBucket,{
      agent_id:row.artifact_agent_id,version:row.artifact_version,artifact_type:row.artifact_type,
      object_key:row.object_key,size_bytes:row.size_bytes,sha256:row.sha256,etag:row.etag
    });
    bytes=artifact.bytes;etag=artifact.etag||"";storage="r2_verified";
  } else {
    let snapshot;
    try { snapshot=JSON.parse(row.snapshot_json||"{}"); }
    catch { throw new Error("The purchased immutable agent release snapshot is invalid."); }
    if(!snapshot.package || typeof snapshot.package!=="object") throw new Error("The purchased agent package is unavailable.");
    bytes=await buildAgentPackageZip(snapshot.package);
  }
  if(!(bytes instanceof Uint8Array) && !(bytes instanceof ArrayBuffer)) throw new Error("The purchased agent archive is invalid.");
  const archive=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes);
  if(!archive.byteLength || archive.byteLength>8*1024*1024) throw new Error("The purchased agent archive exceeds the allowed size.");
  return {orderId:id,agentId:row.agent_id,version:row.version,bytes:archive,etag,storage};
}

export async function getAgentFactoryOrderEntitlement({db,orderId}) {
  if(!db?.prepare) throw new Error("Order entitlement storage is unavailable.");
  const id=clean(orderId,80);
  if(!validOrderId(id)) throw new Error("A valid order ID is required.");
  return readEntitlement(db,id);
}
