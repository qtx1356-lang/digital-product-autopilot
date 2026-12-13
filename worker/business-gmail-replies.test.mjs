import test from "node:test";
import assert from "node:assert/strict";
import { checkBusinessGmailReplies } from "./business-gmail-replies.js";

function dbFixture(rows) {
  const inserted = new Set();
  return {
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async all() { return { results: rows }; },
            async run() { const id=args[0]; if(inserted.has(id)) return {meta:{changes:0}}; inserted.add(id); return {meta:{changes:1}}; }
          };
        }
      };
    }
  };
}

test("records an inbound business reply once and classifies positive interest", async () => {
  const env={DB:dbFixture([{id:"send1",business_id:"biz1",recipient:"owner@example.com",provider_message_id:"sent1"}])};
  const original=globalThis.fetch;
  globalThis.fetch=async url => String(url).includes("/messages/")?new Response(JSON.stringify({threadId:"thread1"}),{status:200}):new Response(JSON.stringify({messages:[
    {id:"sent1",snippet:"sent"},
    {id:"reply1",snippet:"We would like to hire you. Please proceed.",internalDate:"1790000000000",payload:{headers:[{name:"From",value:"Client <client@example.com>"},{name:"Subject",value:"Re: proposal"},{name:"Date",value:"2026-12-13"}]}}
  ]}),{status:200});
  try {
    const first=await checkBusinessGmailReplies(env,{authorization:"Bearer x"},"owner@example.com");
    const second=await checkBusinessGmailReplies(env,{authorization:"Bearer x"},"owner@example.com");
    assert.equal(first.repliesFound,1);
    assert.equal(first.replies[0].classification,"positive");
    assert.equal(second.repliesFound,0);
  } finally { globalThis.fetch=original; }
});

test("returns safely when Gmail thread lookup fails", async () => {
  const env={DB:dbFixture([{id:"send1",business_id:"biz1",recipient:"owner@example.com",provider_message_id:"sent1"}])};
  const original=globalThis.fetch;
  globalThis.fetch=async()=>new Response("failure",{status:503});
  try { const result=await checkBusinessGmailReplies(env,{authorization:"Bearer x"},"owner@example.com"); assert.equal(result.failures,1); }
  finally { globalThis.fetch=original; }
});
