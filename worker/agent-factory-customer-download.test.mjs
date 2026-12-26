import test from "node:test";
import assert from "node:assert/strict";
import { buildCustomerAgentDownload } from "./agent-factory-customer-download.js";

function fakeDb(row) {
  const calls=[];
  return { calls, prepare(sql) { return { bind(...args) { calls.push({sql,args}); return { async first(){ return row; } }; } }; } };
}
const baseRow={
  agent_id:"agent-1",agent_version_id:"version-1",version:"1.2.0",
  snapshot_json:JSON.stringify({package:{format:"agent-package",files:{}}})
};

test("download resolves only the immutable published version assigned to the credential",async()=>{
  const db=fakeDb(baseRow);
  const result=await buildCustomerAgentDownload({
    db,tokenHash:"a".repeat(64),
    buildAgentPackageZip:async pkg=>new Uint8Array([80,75,3,4])
  });
  assert.equal(result.agentId,"agent-1");
  assert.equal(result.version,"1.2.0");
  assert.equal(result.storage,"verified_snapshot_fallback");
  assert.deepEqual([...result.bytes],[80,75,3,4]);
  assert.ok(db.calls[0].sql.includes("v.id=c.agent_version_id AND v.agent_id=c.agent_id"));
  assert.ok(db.calls[0].sql.includes("l.agent_version_id=v.id AND l.status='published'"));
  assert.ok(db.calls[0].sql.includes("c.status='active' AND c.revoked_at IS NULL"));
  assert.ok(db.calls[0].sql.includes("julianday(c.expires_at)>julianday('now')"));
  assert.deepEqual(db.calls[0].args,["a".repeat(64)]);
});

test("uses integrity-verifying R2 reader when an artifact exists",async()=>{
  const row={...baseRow,artifact_id:"artifact-1",artifact_agent_id:"agent-1",artifact_version:"1.2.0",
    artifact_type:"package_zip",object_key:"agent-factory/agent-1/versions/1.2.0/package_zip/a.zip",
    size_bytes:4,sha256:"b".repeat(64),etag:"etag"};
  let readArgs;
  const result=await buildCustomerAgentDownload({
    db:fakeDb(row),tokenHash:"c".repeat(64),artifactBucket:{},
    readArtifact:async(bucket,metadata)=>{readArgs=metadata;return {bytes:new Uint8Array([1,2,3,4]),etag:"verified-etag"};},
    buildAgentPackageZip:async()=>new Uint8Array([0])
  });
  assert.equal(result.storage,"r2_verified");
  assert.equal(result.etag,"verified-etag");
  assert.equal(readArgs.sha256,"b".repeat(64));
});

test("does not expose an agent when credential is revoked, expired, unpublished or missing",async()=>{
  const result=await buildCustomerAgentDownload({db:fakeDb(null),tokenHash:"d".repeat(64),buildAgentPackageZip:async()=>new Uint8Array([1])});
  assert.equal(result,null);
});

test("rejects malformed credential hashes, broken snapshots and oversized archives",async()=>{
  await assert.rejects(()=>buildCustomerAgentDownload({db:fakeDb(baseRow),tokenHash:"bad",buildAgentPackageZip:async()=>new Uint8Array([1])}),/credential hash/);
  await assert.rejects(()=>buildCustomerAgentDownload({db:fakeDb({...baseRow,snapshot_json:"{"}),tokenHash:"e".repeat(64),buildAgentPackageZip:async()=>new Uint8Array([1])}),/snapshot/);
  await assert.rejects(()=>buildCustomerAgentDownload({db:fakeDb(baseRow),tokenHash:"f".repeat(64),buildAgentPackageZip:async()=>new Uint8Array(8*1024*1024+1)}),/allowed size/);
});
