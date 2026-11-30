import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  packTypeOf,
  qualifiedInteractionId,
  verifyPack
} from "../src/character-pack.js";
import { InteractableObjectRuntime } from "../src/object-runtime.js";
import {
  objectVisualItems,
  registeredSceneSource,
  sceneObjectSpawnPoint
} from "../src/bitmap-scene-objects.js";
import {
  instantiateRuntime,
  PLAYER_RUNTIME_CONTRACT
} from "../src/player-runtime.js";

if (typeof globalThis.CustomEvent === "undefined") {
  globalThis.CustomEvent = class CustomEvent extends Event {
    constructor(type, options = {}) {
      super(type);
      this.detail = options.detail;
    }
  };
}

const wasmBytes = await readFile(new URL("../wasm/player_runtime.wasm", import.meta.url));

async function loadObjectPack(name) {
  const base = new URL(`../packs/objects/${name}/`, import.meta.url);
  const manifest = JSON.parse(await readFile(new URL("manifest.json", base), "utf8"));
  return verifyPack(manifest, async (path) => readFile(new URL(path, base)));
}

test("ObjectPacks verify independently and expose namespaced interaction identifiers", async () => {
  const pack = await loadObjectPack("cushion");

  assert.equal(packTypeOf(pack.manifest), "object");
  assert.equal(pack.manifest.object.class, "InteractableObject");
  assert.deepEqual(
    pack.manifest.interactions.map((interaction) =>
      qualifiedInteractionId(pack.manifest, interaction.id)
    ),
    ["character-kit.cushion/inspect", "character-kit.cushion/rest"]
  );
});

test("the Rust/WASM object registry enforces levels before declarative effects run", async () => {
  const pack = await loadObjectPack("cushion");
  const instance = await instantiateRuntime(wasmBytes);
  const runtime = new InteractableObjectRuntime({ pack, mount: null, instance });

  assert.equal(runtime.contract, PLAYER_RUNTIME_CONTRACT);
  assert.equal(
    runtime.describeInteractions({ level: 0 })
      .find((interaction) => interaction.id === "rest").status,
    "locked"
  );
  assert.equal(
    runtime.invokeInteraction("character-kit.cushion/rest", {}, { level: 0 }).code,
    10
  );

  const accepted = runtime.invokeInteraction(
    "character-kit.cushion/rest",
    {},
    { level: 1 }
  );
  assert.equal(accepted.success, true);
  assert.equal(accepted.state.occupantRequested, true);
  assert.deepEqual(accepted.events, [
    {
      type: "cushion.rest.requested",
      interaction: "character-kit.cushion/rest"
    }
  ]);
});

test("Biscuit variants remain one object identity with one callable contract", async () => {
  const pack = await loadObjectPack("biscuit");

  assert.deepEqual(
    pack.manifest.object.visuals.map(({ id }) => id),
    ["square", "oblong"]
  );
  assert.deepEqual(
    pack.manifest.interactions.map(({ id, tier }) => [id, tier]),
    [["inspect", 0], ["pick-up", 0], ["offer", 2]]
  );
});

test("the bitmap scene shelf derives its props and registration from verified ObjectPacks", async () => {
  const packs = await Promise.all([
    loadObjectPack("cushion"),
    loadObjectPack("plate"),
    loadObjectPack("biscuit")
  ]);
  const items = packs.flatMap(objectVisualItems);

  assert.deepEqual(
    items.map(({ packId, visualId }) => [packId, visualId]),
    [
      ["character-kit.cushion", "ornate-square"],
      ["character-kit.plate", "decorative-oval"],
      ["character-kit.biscuit", "square"],
      ["character-kit.biscuit", "oblong"]
    ]
  );

  const source = registeredSceneSource(items[0], "character-kit.cushion:1");
  assert.equal(source.registered, true);
  assert.equal(source.registration, "character-kit.cushion@0.1.0");
  assert.equal(source.packId, "character-kit.cushion");
  assert.notDeepEqual(sceneObjectSpawnPoint(0), sceneObjectSpawnPoint(1));
});
