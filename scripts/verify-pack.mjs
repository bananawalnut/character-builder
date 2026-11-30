import { readFile } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { verifyPack } from "../src/character-pack.js";

if (!globalThis.crypto) {
  const { webcrypto } = await import("node:crypto");
  globalThis.crypto = webcrypto;
}

const packDirectory = resolve(process.argv[2] ?? "");
const manifest = JSON.parse(await readFile(resolve(packDirectory, "manifest.json"), "utf8"));
const verified = await verifyPack(manifest, async (path) => {
  const filePath = resolve(packDirectory, path);
  if (!filePath.startsWith(`${packDirectory}${sep}`)) {
    throw new Error(`Unsafe file path: ${path}`);
  }
  return readFile(filePath);
});

console.log(`verified ${verified.key}`);
console.log(`root ${manifest.integrity.algorithm}:${manifest.integrity.contentRoot}`);
if (manifest.integrity.legacy) {
  console.log(`legacy sha256:${manifest.integrity.legacy.contentRoot}`);
}
console.log(`dregg ${verified.proofs.dregg.status}`);
console.log(`authenticity ${verified.proofs.authenticity.status}`);
console.log(`signature ${verified.signature.status}`);
