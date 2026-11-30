import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";

import { verifyBehaviorProfile } from "../src/behavior-profile.js";

const profilePath = path.resolve(process.argv[2] ?? "profiles/starlight-cat/default.behavior.json");
const packPath = path.resolve(process.argv[3] ?? "packs/starlight-cat/manifest.json");

const [profile, manifest] = await Promise.all([
  fs.readFile(profilePath, "utf8").then(JSON.parse),
  fs.readFile(packPath, "utf8").then(JSON.parse)
]);
const result = await verifyBehaviorProfile(profile, manifest);
console.log(`verified ${profile.id}@${profile.version}`);
console.log(`root blake3-256:${result.root}`);
console.log(`${profile.positions.length} positions · ${profile.transitions.length} transitions · ${profile.reactions.length} reactions`);
