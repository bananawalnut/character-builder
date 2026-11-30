import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  BitmapGameplayController,
  DemoInteractable,
  PLAYER_RUNTIME_CONTRACT
} from "../src/player-runtime.js";
import { pointWithinRect } from "../src/bitmap-game-demo.js";

const wasmBytes = await readFile(
  new URL("../wasm/player_runtime.wasm", import.meta.url)
);

class FakeBitmapCharacter {
  constructor() {
    this.state = "ready";
    this.plays = [];
    this.availableAnimations = [
      ["idle-breathing", 2400, true],
      ["walk", 800, true],
      ["walk-forward", 800, true],
      ["walk-right", 800, true],
      ["run", 540, true],
      ["run-right", 540, true],
      ["jump", 600, false],
      ["jump-right", 600, false],
      ["fall", 520, false],
      ["fall-right", 520, false],
      ["land", 640, false],
      ["land-right", 640, false],
      ["happy", 760, false],
      ["tail-swish", 1080, true],
      ["grooming", 1940, true],
      ["startled", 760, false],
      ["annoyed", 760, false],
      ["sit-down", 840, false],
      ["stand-up", 840, false],
      ["blink-look-around", 2440, true],
      ["turn-around", 900, false]
    ].map(([id, durationMs, loop]) => ({ id, label: id, durationMs, loop }));
  }

  play(clipId) {
    assert.ok(this.availableAnimations.some((clip) => clip.id === clipId));
    this.plays.push(clipId);
    this.state = "playing";
  }
}

async function createController(options = {}) {
  return BitmapGameplayController.create({
    character: new FakeBitmapCharacter(),
    wasmSource: wasmBytes,
    ...options
  });
}

test("the browser bridge loads the Rust/WASM 2D player contract and schemas", async () => {
  const controller = await createController();
  const snapshot = controller.snapshot();

  assert.equal(snapshot.contract, PLAYER_RUNTIME_CONTRACT);
  assert.deepEqual(Object.keys(snapshot.pose.position).sort(), ["x", "y"]);
  assert.ok(
    controller.player
      .get_interactions()
      .some((interaction) => interaction.name === "move_forward")
  );
  assert.equal(snapshot.animationGraphSchema, "behavior-profile@0.1.0");
  assert.ok(snapshot.animationGraphs.length >= 17);
  assert.equal(snapshot.positionState, "standing");
  assert.equal(snapshot.activeTransition, "idle");
  assert.equal(snapshot.behavior.positions.length, 2);
  assert.ok(
    snapshot.behavior.transitions.every(
      ({ toPosition, terminal }) => terminal.positionId === toPosition
    )
  );
  assert.equal(snapshot.activeAnimationGraph.id, "idle");
  assert.equal(snapshot.characterInteractionSchema, "character-interactions@0.1.0");
  assert.equal(snapshot.reactionSchema, "reaction-chain@0.1.0");
  assert.deepEqual(
    snapshot.registeredInteractions.map(({ id }) => id),
    ["character.click", "character.drop_registered"]
  );
});

test("Player.act(action) dispatches one action object through WASM", async () => {
  const controller = await createController();
  const initialX = controller.snapshot().pose.position.x;
  const outcome = controller.player.act({
    type: "strafe_right",
    data: { amount: 1 }
  });

  assert.equal(outcome.success, true);
  assert.ok(controller.player.get_state().pose.position.x > initialX);
  assert.equal(controller.player.get_state().facing, "right");
});

test("Player.interact(data) dispatches one interaction object through WASM", async () => {
  const target = new DemoInteractable({
    id: "orb",
    label: "Test orb",
    position: { x: 0.5, y: -0.5 },
    radius: 1
  });
  const controller = await createController({ target });
  controller.player.set_state({ position: target.position, facing: "down" });

  assert.deepEqual(controller.player.interact({ action: "inspect", target }), {
    success: true,
    code: 1,
    message: "Test orb acknowledged the character."
  });
});

test("the WASM controller moves across a flat 2D plane and selects directional clips", async () => {
  const controller = await createController();
  const initial = controller.snapshot();

  controller.setInput("move_forward", true);
  const forward = controller.update(50);
  assert.ok(forward.pose.position.y < initial.pose.position.y);
  assert.equal(forward.animation, "walk-forward");
  assert.equal(forward.motionState, "walking");

  controller.setInput("move_forward", false);
  controller.setInput("strafe_right", true);
  controller.setSprint(true);
  const running = controller.update(50);
  assert.ok(running.pose.position.x > forward.pose.position.x);
  assert.equal(running.animation, "run-right");
  assert.equal(running.motionState, "running");
  assert.equal(running.facing, "right");
});

test("jump elevation stays separate from the 2D world position", async () => {
  const controller = await createController();
  const worldPosition = controller.snapshot().pose.position;

  assert.equal(controller.jump().success, true);
  let snapshot = controller.update(50);
  assert.ok(snapshot.elevation > 0);
  assert.deepEqual(snapshot.pose.position, worldPosition);
  assert.equal(snapshot.animation, "jump-right");
  assert.equal(snapshot.activeAnimationGraph.id, "jump-right");

  for (let frame = 0; frame < 100 && !snapshot.grounded; frame += 1) {
    snapshot = controller.update(50);
  }
  assert.equal(snapshot.grounded, true);
  assert.equal(snapshot.elevation, 0);
  assert.ok(controller.character.plays.includes("fall-right"));
  assert.ok(controller.character.plays.includes("land-right"));
});

test("left and right airborne graphs retain facing across jump, fall, and land", async () => {
  for (const [direction, expected] of [
    ["strafe_left", ["jump", "fall", "land"]],
    ["strafe_right", ["jump-right", "fall-right", "land-right"]]
  ]) {
    const controller = await createController();
    controller.setInput(direction, true);
    controller.update(50);
    controller.setInput(direction, false);
    controller.jump();
    let snapshot = controller.update(50);
    assert.equal(snapshot.animation, expected[0]);
    for (let frame = 0; frame < 100 && !snapshot.grounded; frame += 1) {
      snapshot = controller.update(50);
    }
    assert.ok(controller.character.plays.includes(expected[1]));
    assert.ok(controller.character.plays.includes(expected[2]));
  }
});

test("crouch holds the seated bitmap and returns through stand-up", async () => {
  const controller = await createController();
  assert.equal(controller.crouch().success, true);
  let snapshot;
  for (let frame = 0; frame < 18; frame += 1) snapshot = controller.update(50);
  assert.equal(snapshot.motionState, "seated");
  assert.equal(snapshot.animation, "sit-down");
  assert.equal(snapshot.positionState, "seated");
  assert.equal(snapshot.activeAnimationGraph.id, "sit-down");

  controller.crouch();
  snapshot = controller.snapshot();
  assert.equal(snapshot.animation, "stand-up");
  assert.equal(snapshot.positionState, "seated");

  for (let frame = 0; frame < 18; frame += 1) snapshot = controller.update(50);
  assert.equal(snapshot.positionState, "standing");
  assert.equal(snapshot.activeTransition, "idle");
});

test("nearby interaction triggers bitmap feedback through the Rust player", async () => {
  const controller = await createController();
  const target = controller.snapshot().target;
  controller.player.set_state({ position: target.position, facing: "down" });

  const outcome = controller.interact();

  assert.equal(outcome.success, true);
  assert.equal(controller.snapshot().animation, "happy");
  assert.equal(controller.snapshot().eventLog[0].action, "perform_animation");
  assert.ok(controller.snapshot().eventLog.some((entry) => entry.action === "inspect"));
});

test("WASM gameplay tuning is bounded and kept outside the character pack", async () => {
  const controller = await createController();

  assert.equal(controller.setConfig("moveSpeed", 999), 8);
  assert.ok(Math.abs(controller.setConfig("characterScale", 0) - 0.65) < 0.0001);
  assert.throws(() => controller.setConfig("unknown", 1), /Unknown gameplay setting/);
  assert.equal(controller.snapshot().config.moveSpeed, 8);
});

test("the session role switches between controlling and interacting with the cat", async () => {
  const controller = await createController();

  assert.equal(controller.setSessionRole("visitor").success, true);
  assert.equal(controller.snapshot().sessionRole, "visitor");
  assert.equal(
    controller.player.act({ type: "strafe_right", data: { amount: 1 } }).code,
    3
  );

  const reaction = controller.receiveInteraction({ action: "character.click" });
  assert.equal(reaction.success, true);
  assert.equal(controller.snapshot().animation, "blink-look-around");
  assert.deepEqual(controller.snapshot().activeReaction, {
    interaction: "character.click",
    step: 1
  });

  controller.update(2440);
  assert.equal(controller.snapshot().animation, "happy");
  assert.equal(controller.snapshot().activeReaction.step, 2);
});

test("registered-object drops are rejected unless the source is registered", async () => {
  const controller = await createController();
  controller.setSessionRole("visitor");

  assert.equal(
    controller.receiveInteraction({
      action: "character.drop_registered",
      source: { registered: false }
    }).code,
    7
  );
  assert.equal(
    controller.receiveInteraction({
      action: "character.drop_registered",
      source: { registered: true }
    }).success,
    true
  );
  assert.equal(controller.snapshot().animation, "startled");
});

test("reaction chains are edited through the fluent interface and executed by WASM", async () => {
  const controller = await createController();
  const programmed = controller
    .on("character.click")
    .then("annoyed")
    .then("happy")
    .commit();

  assert.equal(programmed.success, true);
  assert.deepEqual(
    controller
      .getReactionChains()
      .find(({ interaction }) => interaction === "character.click").steps,
    ["annoyed", "happy"]
  );

  controller.setSessionRole("visitor");
  controller.receiveInteraction({ action: "character.click" });
  assert.equal(controller.snapshot().animation, "annoyed");
  controller.update(760);
  assert.equal(controller.snapshot().animation, "happy");
});

test("applied behavior drafts compile terminal positions into Rust/WASM", async () => {
  const controller = await createController();
  const before = controller.exportBehaviorDraft();
  const updated = controller.updateTransitionDraft("happy", {
    toPosition: "seated",
    terminal: {
      ...before.transitions.find(({ id }) => id === "happy").terminal,
      positionId: "seated"
    }
  });

  assert.equal(updated.success, true);
  assert.equal(controller.snapshot().behavior.dirty, true);
  assert.equal((await controller.applyBehaviorDraft()).success, true);
  assert.equal(controller.snapshot().behavior.applied, true);
  assert.equal(controller.playTransition("happy").success, true);

  let snapshot;
  for (let frame = 0; frame < 16; frame += 1) snapshot = controller.update(50);
  assert.equal(snapshot.positionState, "seated");
  assert.equal(snapshot.activeTransition, null);
  assert.equal(
    controller.exportBehaviorDraft().dependencies[0].contentRoot,
    before.dependencies[0].contentRoot
  );
});

test("the authored machine disables catalog edges that were not added", async () => {
  const controller = await createController();
  const authored = controller.exportBehaviorDraft();
  for (const position of authored.positions) position.enabled = position.id === "standing";
  for (const transition of authored.transitions) transition.enabled = transition.id === "idle";

  controller.replaceBehaviorDraft(authored, { dirty: true });
  assert.equal((await controller.applyBehaviorDraft()).success, true);
  assert.equal(controller.snapshot().animationGraphs.length, 1);
  assert.equal(controller.playTransition("happy").success, false);
  assert.equal(controller.jump().success, false);
});

test("the authored initial position is committed by Rust when the machine is applied", async () => {
  const controller = await createController();
  const authored = controller.exportBehaviorDraft();
  authored.initialPosition = "seated";

  controller.replaceBehaviorDraft(authored, { dirty: true });
  assert.equal((await controller.applyBehaviorDraft()).success, true);
  assert.equal(controller.snapshot().positionState, "seated");
  assert.equal(controller.snapshot().motionState, "seated");
  controller.reset();
  assert.equal(controller.snapshot().positionState, "seated");
});

test("registered-object drops use the character square as their hit target", () => {
  const characterSquare = { left: 20, right: 120, top: 40, bottom: 140 };
  assert.equal(pointWithinRect(70, 90, characterSquare), true);
  assert.equal(pointWithinRect(20, 40, characterSquare), true);
  assert.equal(pointWithinRect(121, 90, characterSquare), false);
});
