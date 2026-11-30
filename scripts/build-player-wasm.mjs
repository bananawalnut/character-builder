import { copyFile, mkdir, stat } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const manifest = resolve(root, "runtime/player-wasm/Cargo.toml");
const build = spawnSync(
  "cargo",
  ["build", "--manifest-path", manifest, "--target", "wasm32-unknown-unknown", "--release"],
  { cwd: root, stdio: "inherit" }
);

if (build.status !== 0) process.exit(build.status ?? 1);

const source = resolve(
  root,
  "runtime/player-wasm/target/wasm32-unknown-unknown/release/character_kit_player.wasm"
);
const outputDirectory = resolve(root, "wasm");
const output = resolve(outputDirectory, "player_runtime.wasm");
await mkdir(outputDirectory, { recursive: true });
await copyFile(source, output);

const { size } = await stat(output);
console.log(`built wasm/player_runtime.wasm (${size} bytes)`);
