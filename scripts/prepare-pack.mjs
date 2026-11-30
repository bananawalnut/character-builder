import { createHash } from "node:crypto";
import { readFile, stat, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { blake3 } from "@noble/hashes/blake3.js";

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function blake3Hex(bytes) {
  return Buffer.from(blake3(bytes)).toString("hex");
}

function canonicalFileTable(files) {
  return [...files]
    .sort((left, right) => left.path.localeCompare(right.path))
    .map((file) => `${file.path}\0${file.bytes}\0${file.sha256}\n`)
    .join("");
}

function canonicalFileTableV2(files) {
  return [...files]
    .sort((left, right) => left.path.localeCompare(right.path))
    .map(
      (file) =>
        `${file.path}\0${file.bytes}\0blake3-256:${file.digests["blake3-256"]}\0sha2-256:${file.digests["sha2-256"]}\n`
    )
    .join("");
}

function canonicalJson(value) {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  }
  const entries = Object.keys(value)
    .filter((key) => value[key] !== undefined)
    .sort((left, right) => left.localeCompare(right))
    .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`);
  return `{${entries.join(",")}}`;
}

function canonicalPackDescriptor(manifest) {
  return canonicalJson({
    schemaVersion: manifest.schemaVersion,
    packType: manifest.packType,
    id: manifest.id,
    version: manifest.version,
    name: manifest.name,
    kind: manifest.kind,
    runtime: manifest.runtime,
    entrypoints: manifest.entrypoints,
    presentation: manifest.presentation,
    production: manifest.production,
    poses: manifest.poses,
    animations: manifest.animations,
    modules: manifest.modules,
    adapters: manifest.adapters,
    adapterTargets: manifest.adapterTargets,
    object: manifest.object,
    interactions: manifest.interactions,
    files: manifest.files,
    creator: {
      displayName: manifest.creator?.displayName,
      identifier: manifest.creator?.identifier
    },
    provenance: manifest.provenance,
    proofPolicy: manifest.proofs
      ? {
          dregg: {
            format: manifest.proofs.dregg.format,
            relation: manifest.proofs.dregg.relation,
            requiredReceiptBindings: manifest.proofs.dregg.requiredReceiptBindings
          },
          authenticity: {
            acceptedSuites: manifest.proofs.authenticity.acceptedSuites,
            legacySuites: manifest.proofs.authenticity.legacySuites
          }
        }
      : undefined
  });
}

function canonicalProofStatement(manifest) {
  const statement = manifest.proofs.statement;
  return [
    statement.domain === "dregg.portable-pack.v1"
      ? "portable-pack-proof-v1"
      : "character-pack-proof-v2",
    statement.domain,
    statement.relation,
    statement.subject,
    `descriptor:${statement.descriptor.algorithm}:${statement.descriptor.value}`,
    `${statement.commitment.algorithm}:${statement.commitment.value}`
  ].join("\n");
}

const packDirectory = resolve(process.argv[2] ?? "");
const manifestPath = resolve(packDirectory, "manifest.json");
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));

for (const file of manifest.files) {
  const filePath = resolve(packDirectory, file.path);
  if (!filePath.startsWith(`${packDirectory}/`)) {
    throw new Error(`Unsafe file path: ${file.path}`);
  }
  const bytes = await readFile(filePath);
  file.bytes = (await stat(filePath)).size;
  file.sha256 = sha256(bytes);
  file.digests = {
    "blake3-256": blake3Hex(bytes),
    "sha2-256": file.sha256
  };
}

if (manifest.integrity.algorithm === "blake3-256") {
  manifest.integrity.contentRoot = blake3Hex(
    Buffer.from(canonicalFileTableV2(manifest.files))
  );
  manifest.integrity.legacy = {
    algorithm: "sha256",
    canonicalization: "character-pack-file-table-v1",
    contentRoot: sha256(Buffer.from(canonicalFileTable(manifest.files)))
  };

  manifest.proofs.statement.subject = `${manifest.id}@${manifest.version}`;
  manifest.proofs.statement.commitment = {
    algorithm: manifest.integrity.algorithm,
    value: manifest.integrity.contentRoot
  };
  manifest.proofs.statement.descriptor = {
    algorithm: "blake3-256",
    value: blake3Hex(Buffer.from(canonicalPackDescriptor(manifest)))
  };
  manifest.proofs.statement.digest = blake3Hex(
    Buffer.from(canonicalProofStatement(manifest))
  );
  manifest.proofs.dregg.statementDigest = manifest.proofs.statement.digest;
  manifest.proofs.dregg.publicInputs = {
    subject: manifest.proofs.statement.subject,
    descriptor: manifest.proofs.statement.descriptor,
    commitment: manifest.proofs.statement.commitment,
    statementDigest: manifest.proofs.statement.digest
  };
} else {
  manifest.integrity.contentRoot = sha256(Buffer.from(canonicalFileTable(manifest.files)));
}

await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

console.log(`${manifest.id}@${manifest.version}`);
console.log(`${manifest.integrity.algorithm}:${manifest.integrity.contentRoot}`);
