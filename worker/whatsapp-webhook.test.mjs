import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { verifyWhatsAppWebhookSignature, processWhatsAppStatusWebhook } from "./whatsapp-webhook.js";

test("validates Meta SHA-256 webhook signatures", async () => {
  const body = JSON.stringify({object:"whatsapp_business_account"});
  const secret = "test-secret";
  const signature = "sha256=" + createHmac("sha256",secret).update(body).digest("hex");
  assert.equal(await verifyWhatsAppWebhookSignature(body,signature,secret),true);
  assert.equal(await verifyWhatsAppWebhookSignature(body,signature,"wrong-secret"),false);
  assert.equal(await verifyWhatsAppWebhookSignature(body,"",secret),false);
});

test("updates delivery status only for matching WhatsApp provider message IDs", async () => {
  const updates=[];
  const env={DB:{prepare(sql){return {bind(...args){return {
    async first(){return args[0]==="wamid.known"?{id:"event1",business_id:"biz1",details_json:"{}"}:null;},
    async run(){updates.push({sql,args});return {meta:{changes:1}};}
  };}};}}};
  const result=await processWhatsAppStatusWebhook(env,{entry:[{changes:[{value:{statuses:[
    {id:"wamid.known",status:"delivered",timestamp:"1790000000"},
    {id:"wamid.unknown",status:"read"},
    {id:"wamid.ignored",status:"accepted"}
  ]}}]}]});
  assert.deepEqual(result,{received:3,updated:1,unmatched:1,ignored:1});
  assert.equal(updates[0].args[0],"delivered");
  assert.equal(JSON.parse(updates[0].args[1]).delivery.status,"delivered");
});
