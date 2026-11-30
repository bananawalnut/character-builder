import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  cloneBehaviorProfile,
  computeBehaviorProfileRoot,
  validateBehaviorProfile,
  verifyBehaviorProfile
} from "../src/behavior-profile.js";

const readJson = async (url) => JSON.parse(await readFile(url, "utf8"));
const profile = await readJson(
  new URL("../profiles/starlight-cat/default.behavior.json", import.meta.url)
);
const manifest = await readJson(
  new URL("../packs/starlight-cat/manifest.json", import.meta.url)
);

test("the default BehaviorProfile is independently rooted and bound to the cat pack", async () => {
  const verified = await verifyBehaviorProfile(profile, manifest);

  assert.equal(verified.root, profile.integrity.contentRoot);
  assert.equal(profile.dependencies[0].contentRoot, manifest.integrity.contentRoot);
  assert.notEqual(profile.integrity.contentRoot, manifest.integrity.contentRoot);
});

test("standing and seated are semantic positions with complete 30-degree variants", () => {
  validateBehaviorProfile(profile, manifest);

  assert.deepEqual(profile.positions.map(({ id }) => id), ["standing", "seated"]);
  for (const position of profile.positions) {
    assert.deepEqual(
      position.variants.map(({ facingDegrees }) => facingDegrees),
      Array.from({ length: 12 }, (_, index) => index * 30)
    );
  }
});

test("every animation transition terminates in a declared position", () => {
  const positionIds = new Set(profile.positions.map(({ id }) => id));

  for (const transition of profile.transitions) {
    assert.ok(positionIds.has(transition.fromPosition), transition.id);
    assert.ok(positionIds.has(transition.toPosition), transition.id);
    assert.equal(transition.terminal.positionId, transition.toPosition, transition.id);
    assert.equal(transition.terminal.poseSource, "destination-variant", transition.id);
  }
});

test("jump transitions are composite edges and not intermediate positions", () => {
  const positionIds = new Set(profile.positions.map(({ id }) => id));

  for (const id of ["jump-left", "jump-right"]) {
    const transition = profile.transitions.find((candidate) => candidate.id === id);
    assert.equal(transition.mode, "composite");
    assert.equal(transition.completion, "sequence.complete");
    assert.deepEqual(
      transition.segments.map(({ role }) => role),
      ["rising", "falling", "landing"]
    );
    assert.equal(transition.toPosition, "standing");
  }
  assert.equal(positionIds.has("jumping"), false);
  assert.equal(positionIds.has("falling"), false);
  assert.equal(positionIds.has("landing"), false);
});

test("a transition cannot target an undeclared terminal position", () => {
  const invalid = cloneBehaviorProfile(profile);
  invalid.transitions[0].toPosition = "floating";
  invalid.transitions[0].terminal.positionId = "floating";

  assert.throws(
    () => validateBehaviorProfile(invalid, manifest),
    /declared destination position/
  );
});

test("behavior edits change the behavior root without changing the pack root", async () => {
  const edited = cloneBehaviorProfile(profile);
  edited.transitions.find(({ id }) => id === "look").label = "Look and blink";
  const editedRoot = await computeBehaviorProfileRoot(edited);

  assert.notEqual(editedRoot, profile.integrity.contentRoot);
  assert.equal(edited.dependencies[0].contentRoot, manifest.integrity.contentRoot);
});

test("disabled catalog records stay available while only enabled topology must connect", () => {
  const authored = cloneBehaviorProfile(profile);
  for (const position of authored.positions) position.enabled = position.id === "standing";
  for (const transition of authored.transitions) transition.enabled = transition.id === "idle";

  assert.doesNotThrow(() => validateBehaviorProfile(authored, manifest));
  authored.transitions.find(({ id }) => id === "sit-down").enabled = true;
  assert.throws(
    () => validateBehaviorProfile(authored, manifest),
    /must connect enabled positions/
  );
});
