import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { buildAgentArtifactDescriptor, storeAgentArtifact, readAgentArtifact, prepareAgentReleaseArtifacts, buildAgentReleaseProvenance, verifyAgentReleaseProvenance, MAX_AGENT_ARTIFACT_BYTES } from "./agent-factory-artifacts.js";

function memoryBucket() {
  const objects = new Map();
  return {
    objects,
    async put(key, value, options) {
      const bytes = new Uint8Array(value);
      const record = { bytes, customMetadata: options.customMetadata, httpMetadata: options.httpMetadata, httpEtag: '"etag-' + key.length + '"' };
      objects.set(key, record);
      return { httpEtag: record.httpEtag };
    },
    async get(key) {
      const value = objects.get(key);
      if (!value) return null;
      return { ...value, async arrayBuffer() { return value.bytes.slice().buffer; } };
    }
  };
}

test("creates content-addressed, version-scoped artifact descriptors", async () => {
  const descriptor = await buildAgentArtifactDescriptor({
    agentId: "agent_1", version: "1.2.3", artifactType: "package_json",
    content: JSON.stringify({ format: "openai-agent-factory-package" }),
    cryptoApi: webcrypto, idFactory: () => "artifact_1"
  });
  assert.equal(descriptor.id, "artifact_1");
  assert.ok(descriptor.object_key.includes("/package_json/") && descriptor.object_key.endsWith(".json"));
  assert.equal(descriptor.content_type, "application/json; charset=utf-8");
  assert.equal(descriptor.size_bytes, descriptor.bytes.byteLength);
});

test("stores and verifies artifact bytes and ownership metadata", async () => {
  const bucket = memoryBucket();
  const descriptor = await buildAgentArtifactDescriptor({
    agentId: "agent_1", version: "1.0.0", artifactType: "package_zip",
    content: new Uint8Array([80, 75, 3, 4]), cryptoApi: webcrypto, idFactory: () => "a1"
  });
  const stored = await storeAgentArtifact(bucket, descriptor);
  const restored = await readAgentArtifact(bucket, { ...stored, bytes: undefined }, { cryptoApi: webcrypto });
  assert.deepEqual(Array.from(restored.bytes), [80, 75, 3, 4]);
  assert.equal(restored.contentType, "application/zip");
  assert.equal(stored.etag, '"etag-' + descriptor.object_key.length + '"');
});

test("rejects tampering, wrong version metadata, and corrupt bytes", async () => {
  const bucket = memoryBucket();
  const descriptor = await buildAgentArtifactDescriptor({
    agentId: "agent_1", version: "1.0.0", artifactType: "package_zip",
    content: new Uint8Array([1, 2, 3]), cryptoApi: webcrypto
  });
  const stored = await storeAgentArtifact(bucket, descriptor);
  await assert.rejects(() => readAgentArtifact(bucket, { ...stored, version: "2.0.0" }, { cryptoApi: webcrypto }), /ownership metadata|invalid/);
  bucket.objects.get(descriptor.object_key).bytes[0] = 9;
  await assert.rejects(() => readAgentArtifact(bucket, stored, { cryptoApi: webcrypto }), /checksum/);
});

test("rejects malformed identifiers, invalid JSON, unsupported types and oversized artifacts", async () => {
  await assert.rejects(() => buildAgentArtifactDescriptor({ agentId: "../x", version: "1.0.0", artifactType: "package_zip", content: [1] }), /valid agent ID/);
  await assert.rejects(() => buildAgentArtifactDescriptor({ agentId: "a", version: "1.0", artifactType: "package_zip", content: [1] }), /semantic version/);
  await assert.rejects(() => buildAgentArtifactDescriptor({ agentId: "a", version: "1.0.0", artifactType: "package_json", content: "not-json", cryptoApi: webcrypto }), /valid UTF-8 JSON/);
  await assert.rejects(() => buildAgentArtifactDescriptor({ agentId: "a", version: "1.0.0", artifactType: "source_code", content: "x", cryptoApi: webcrypto }), /Unsupported/);
  await assert.rejects(() => buildAgentArtifactDescriptor({ agentId: "a", version: "1.0.0", artifactType: "package_zip", content: new Uint8Array(MAX_AGENT_ARTIFACT_BYTES + 1), cryptoApi: webcrypto }), /8 MiB/);
});

test("prepares both immutable release artifacts", async () => {
  const descriptors = await prepareAgentReleaseArtifacts({
    agentId: "agent_1", version: "1.0.0", packageData: { format: "openai-agent-factory-package" },
    packageZip: new Uint8Array([80, 75, 3, 4]), cryptoApi: webcrypto, idFactory: (() => { let n = 0; return () => "artifact_" + (++n); })()
  });
  assert.deepEqual(descriptors.map(x => x.artifact_type), ["package_json", "package_zip"]);
  assert.equal(new Set(descriptors.map(x => x.id)).size, 2);
});


test("supports an optional immutable JavaScript execution artifact", async () => {
  const code = "return 'safe output';";
  const descriptor = await buildAgentArtifactDescriptor({
    agentId: "agent_1", version: "1.0.0", artifactType: "agent_code",
    content: code, cryptoApi: webcrypto, idFactory: () => "agent_code_1"
  });
  assert.equal(descriptor.content_type, "application/javascript; charset=utf-8");
  assert.ok(descriptor.object_key.includes("/agent_code/") && descriptor.object_key.endsWith(".js"));
  assert.equal(new TextDecoder().decode(descriptor.bytes), code);
  await assert.rejects(() => buildAgentArtifactDescriptor({
    agentId: "agent_1", version: "1.0.0", artifactType: "agent_code",
    content: "x".repeat(16385), cryptoApi: webcrypto
  }), /1–16,384/);
  await assert.rejects(() => prepareAgentReleaseArtifacts({
    agentId: "agent_1", version: "1.0.0",
    packageData: { format: "openai-agent-factory-package" },
    packageZip: new Uint8Array([80, 75, 3, 4]),
    agentCode: code, cryptoApi: webcrypto, idFactory: (() => { let n = 0; return () => "optional_" + (++n); })()
  }), /compiled from the reviewed package/);
});

test("automatically compiles a version-pinned agent_code artifact from a reviewed package", async () => {
  const packageData = {
    format: "openai-agent-factory-package",
    schema_version: 2,
    files: {
      "agent.json": {
        agent: { id: "agent_1", name: "Audit Agent", version: "1.0.0" },
        specification: {
          required_inputs: ["Website URL"],
          workflow_steps: [{ step: "Review input", input: "Task", action: "Prepare a structured execution plan", output: "Plan" }]
        }
      },
      "runtime.js": "trusted runtime",
      "README.md": "readme"
    }
  };
  const descriptors = await prepareAgentReleaseArtifacts({
    agentId: "agent_1", version: "2.0.0", packageData,
    packageZip: new Uint8Array([80, 75, 3, 4]),
    cryptoApi: webcrypto,
    idFactory: (() => { let n = 0; return () => "compiled_" + (++n); })()
  });
  assert.deepEqual(descriptors.map(item => item.artifact_type), ["package_json", "package_zip", "agent_code"]);
  const packageJson = JSON.parse(new TextDecoder().decode(descriptors[0].bytes));
  assert.equal(packageJson.files["agent.json"].agent.version, "2.0.0");
  assert.ok(new TextDecoder().decode(descriptors[1].bytes).includes('"version": "2.0.0"'));
  const source = new TextDecoder().decode(descriptors[2].bytes);
  assert.ok(source.includes('"version":"2.0.0"'));
});

test("creates verifiable release provenance bound to certification and artifact digests", async () => {
  const cryptoApi = webcrypto;
  const artifacts = await prepareAgentReleaseArtifacts({
    agentId:"agent_1", version:"1.2.3",
    packageData:{
      format:"openai-agent-factory-package",schema_version:2,
      files:{
        "agent.json":{agent:{id:"agent_1",name:"Audit Agent",version:"1.2.3"},specification:{required_inputs:["Task"],workflow_steps:[{step:"Review task",input:"Task",action:"Prepare a safe structured plan",output:"Plan"}]}},
        "runtime.js":"trusted runtime","README.md":"reviewed package"
      }
    },
    packageZip:new Uint8Array([80,75,3,4]),
    cryptoApi
  });
  const certificationReport={
    status:"passed",passed:3,failed:0,total:3,
    deliverableValidation:{status:"passed",passed:3,failed:0,total:3},
    specificationFingerprint:"a".repeat(64)
  };
  const provenance=await buildAgentReleaseProvenance({
    agentId:"agent_1",version:"1.2.3",
    specificationFingerprint:"a".repeat(64),
    certificationReport,artifacts,
    builderVersionId:"worker-version-123",
    sourceRevision:"abcdef0123456789",
    generatedAt:"2026-12-27T12:00:00.000Z",
    cryptoApi
  });
  assert.equal(provenance.schema_version,1);
  assert.equal(provenance.predicate_type,"https://businessfix.ai/agent-factory/provenance/v1");
  assert.equal(provenance.subjects.length,3);
  assert.deepEqual(provenance.subjects.map(item=>item.name),["agent_code","package_json","package_zip"]);
  assert.ok(provenance.subjects.every(item=>/^[a-f0-9]{64}$/.test(item.digest.sha256)));
  assert.equal(provenance.source.specification_fingerprint,"a".repeat(64));
  assert.equal(provenance.source.source_revision,"abcdef0123456789");
  assert.equal(provenance.builder.version_id,"worker-version-123");
  assert.match(provenance.provenance_sha256,/^[a-f0-9]{64}$/);
  const changed=await buildAgentReleaseProvenance({
    agentId:"agent_1",version:"1.2.3",specificationFingerprint:"a".repeat(64),
    certificationReport,artifacts,builderVersionId:"worker-version-123",
    sourceRevision:"abcdef0123456789",generatedAt:"2026-12-27T12:00:00.000Z",cryptoApi
  });
  assert.equal(changed.provenance_sha256,provenance.provenance_sha256);
});
test("rejects stale certification and mismatched artifact identity in release provenance", async () => {
  const certificationReport={status:"passed",passed:3,failed:0,total:3,deliverableValidation:{status:"passed",passed:3,failed:0,total:3},specificationFingerprint:"b".repeat(64)};
  const base={agentId:"agent_1",version:"1.0.0",specificationFingerprint:"b".repeat(64),certificationReport,artifacts:[
    {agent_id:"agent_1",version:"1.0.0",artifact_type:"package_json",sha256:"a".repeat(64),size_bytes:20,content_type:"application/json; charset=utf-8"},
    {agent_id:"agent_1",version:"1.0.0",artifact_type:"package_zip",sha256:"b".repeat(64),size_bytes:20,content_type:"application/zip"}
  ],cryptoApi:webcrypto};
  await assert.rejects(()=>buildAgentReleaseProvenance({...base,specificationFingerprint:"c".repeat(64)}),/current passing certification/);
  await assert.rejects(()=>buildAgentReleaseProvenance({...base,artifacts:base.artifacts.map(item=>({...item,agent_id:"another_agent"}))}),/invalid or duplicate artifact/);
  await assert.rejects(()=>buildAgentReleaseProvenance({...base,artifacts:[base.artifacts[0]]}),/package JSON and ZIP/);
});

test("verifies provenance digest, release identity and stored artifact metadata", async () => {
  const artifacts=[
    {agent_id:"agent_1",version:"1.2.3",artifact_type:"package_json",sha256:"a".repeat(64),size_bytes:20,content_type:"application/json; charset=utf-8"},
    {agent_id:"agent_1",version:"1.2.3",artifact_type:"package_zip",sha256:"b".repeat(64),size_bytes:30,content_type:"application/zip"}
  ];
  const body={
    schema_version:1,predicate_type:"https://businessfix.ai/agent-factory/provenance/v1",
    builder:{id:"cloudflare-worker:businessfix-agent-factory-release",version_id:null},
    source:{agent_id:"agent_1",version:"1.2.3",specification_fingerprint:"c".repeat(64),source_revision:null},
    materials:[{name:"acceptance-certification-report",digest:{sha256:"d".repeat(64)}}],
    subjects:artifacts.map(item=>({name:item.artifact_type,digest:{sha256:item.sha256},size_bytes:item.size_bytes,content_type:item.content_type})).sort((a,b)=>a.name.localeCompare(b.name)),
    certification:{status:"passed",acceptance_tests_passed:3,deliverable_checks_passed:3,specification_fingerprint:"c".repeat(64)},
    generated_at:"2026-12-27T12:00:00.000Z"
  };
  const digest=Array.from(new Uint8Array(await webcrypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(body)))),b=>b.toString(16).padStart(2,"0")).join("");
  const manifest={...body,provenance_sha256:digest};
  const result=await verifyAgentReleaseProvenance(manifest,{agentId:"agent_1",version:"1.2.3",specificationFingerprint:"c".repeat(64),artifacts,cryptoApi:webcrypto});
  assert.equal(result.valid,true);
  assert.equal(result.status,"manifest_verified");
  assert.equal(result.verified_subjects,2);
  const mismatch=await verifyAgentReleaseProvenance(manifest,{agentId:"another",cryptoApi:webcrypto});
  assert.equal(mismatch.status,"release_identity_mismatch");
  const wrongArtifact=await verifyAgentReleaseProvenance(manifest,{artifacts:[{...artifacts[0],sha256:"e".repeat(64)},artifacts[1]],cryptoApi:webcrypto});
  assert.equal(wrongArtifact.status,"artifact_metadata_mismatch");
  const tampered=await verifyAgentReleaseProvenance({...manifest,source:{...manifest.source,version:"9.9.9"}},{cryptoApi:webcrypto});
  assert.equal(tampered.status,"manifest_digest_mismatch");
});
