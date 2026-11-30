import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { blake3 } from "@noble/hashes/blake3.js";

function blake3Hex(bytes) {
  return Buffer.from(blake3(bytes)).toString("hex");
}

function canonicalMembers(members) {
  return [...members]
    .sort((left, right) => left.id.localeCompare(right.id))
    .map(
      (member) =>
        `${member.id}\0${member.version}\0${member.packType}\0${member.contentRoot}\0${member.manifest}\n`
    )
    .join("");
}

const collectionPath = resolve(process.argv[2] ?? "");
const collection = JSON.parse(await readFile(collectionPath, "utf8"));
const collectionDirectory = dirname(collectionPath);

for (const member of collection.members) {
  const manifest = JSON.parse(
    await readFile(resolve(collectionDirectory, member.manifest), "utf8")
  );
  member.id = manifest.id;
  member.version = manifest.version;
  member.packType = manifest.packType ?? "character";
  member.contentRoot = manifest.integrity.contentRoot;
}

collection.integrity.contentRoot = blake3Hex(
  Buffer.from(canonicalMembers(collection.members))
);
await writeFile(collectionPath, `${JSON.stringify(collection, null, 2)}\n`);
console.log(`${collection.id}@${collection.version}`);
console.log(`blake3-256:${collection.integrity.contentRoot}`);
