/**
 * Thin browser bridge for the Rust `character-kit-player` WebAssembly runtime.
 *
 * Player state, commands, movement, jump physics, interaction distance, and
 * animation selection live in Rust. This module only translates the stable WASM
 * ABI into browser-friendly objects and synchronizes the selected bitmap clip.
 */

import {
  cloneBehaviorProfile,
  computeBehaviorProfileRoot,
  validateBehaviorProfile,
  verifyBehaviorProfile
} from "./behavior-profile.js";

export const PLAYER_RUNTIME_CONTRACT = "bitmap-player-2d@0.7.0";
export const SUPPORTED_PLAYER_RUNTIME_CONTRACTS = Object.freeze([
  "bitmap-player-2d@0.3.0",
  "bitmap-player-2d@0.4.0",
  "bitmap-player-2d@0.5.0",
  PLAYER_RUNTIME_CONTRACT
]);
export const PLAYER_WASM_URL = new URL("../wasm/player_runtime.wasm", import.meta.url);

const ACTION_IDS = Object.freeze({
  move_forward: 1,
  move_backward: 2,
  strafe_left: 3,
  strafe_right: 4,
  look: 5,
  jump: 6,
  crouch: 7,
  sprint: 8,
  toggle_hud: 9
});

const INTERACTION_IDS = Object.freeze({
  inspect: 1,
  click: 2,
  "character.click": 2,
  drop_registered: 3,
  "character.drop_registered": 3
});
const INTERACTION_NAMES = Object.freeze({
  2: "character.click",
  3: "character.drop_registered"
});
const SESSION_ROLE_IDS = Object.freeze({ controller: 1, visitor: 2 });
const SESSION_ROLE_NAMES = Object.freeze(["unknown", "controller", "visitor"]);
const CONFIG_IDS = Object.freeze({
  moveSpeed: 1,
  sprintMultiplier: 2,
  jumpVelocity: 3,
  gravity: 4,
  characterScale: 5
});

const FACING_NAMES = Object.freeze(["up", "right", "down", "left"]);
const MOTION_NAMES = Object.freeze([
  "idle",
  "walking",
  "running",
  "jumping",
  "falling",
  "landing",
  "action",
  "seated"
]);
const POSITION_NAMES = Object.freeze(["unknown", "standing", "seated"]);
const POSITION_CODES = Object.freeze({ standing: 1, seated: 2 });
const TRANSITION_CODES = Object.freeze({
  idle: 1,
  look: 2,
  "sit-down": 3,
  "stand-up": 4,
  "walk-left": 5,
  "walk-right": 6,
  "walk-forward": 7,
  "run-left": 8,
  "run-right": 9,
  "jump-left": 10,
  "jump-right": 11,
  "turn-around": 12,
  "tail-swish": 13,
  grooming: 14,
  happy: 15,
  startled: 16,
  annoyed: 17
});
const TRANSITION_NAMES = Object.freeze([
  null,
  "idle",
  "look",
  "sit-down",
  "stand-up",
  "walk-left",
  "walk-right",
  "walk-forward",
  "run-left",
  "run-right",
  "jump-left",
  "jump-right",
  "turn-around",
  "tail-swish",
  "grooming",
  "happy",
  "startled",
  "annoyed"
]);
const ANIMATION_NAMES = Object.freeze([
  "idle-breathing",
  "walk",
  "walk-forward",
  "walk-right",
  "run",
  "jump",
  "fall",
  "land",
  "happy",
  "tail-swish",
  "grooming",
  "startled",
  "annoyed",
  "sit-down",
  "jump-right",
  "fall-right",
  "land-right",
  "run-right",
  "stand-up",
  "blink-look-around",
  "turn-around"
]);
const ANIMATION_CODES = new Map(ANIMATION_NAMES.map((name, code) => [name, code]));

const RESULT_MESSAGES = Object.freeze({
  1: "Action completed",
  2: "Action not found",
  3: "Action unavailable",
  4: "Already airborne",
  5: "Target is out of range",
  6: "Interaction not found",
  7: "Interaction source is not registered",
  8: "Reaction chain is full",
  9: "No reaction is programmed for this interaction",
  10: "Interaction is locked for this actor",
  11: "Interaction registry is full"
});

const DEFAULT_CONFIG = Object.freeze({
  moveSpeed: 2.8,
  sprintMultiplier: 1.85,
  jumpVelocity: 5.2,
  gravity: 12,
  characterScale: 1
});

const DEFAULT_BOUNDS = Object.freeze({
  minX: -5.5,
  maxX: 5.5,
  minY: -3.2,
  maxY: 3.2
});

const DEFAULT_POSE = Object.freeze({
  position: Object.freeze({ x: -2.5, y: 1.5 }),
  facing: "down"
});

let compiledModulePromise = null;

export async function instantiateRuntime(source = PLAYER_WASM_URL) {
  if (source instanceof WebAssembly.Module) {
    return WebAssembly.instantiate(source, {});
  }
  if (source instanceof ArrayBuffer || ArrayBuffer.isView(source)) {
    const bytes = source instanceof ArrayBuffer
      ? source
      : source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength);
    const { instance } = await WebAssembly.instantiate(bytes, {});
    return instance;
  }

  if (!compiledModulePromise) {
    compiledModulePromise = (async () => {
      const response = await fetch(source);
      if (!response.ok) throw new Error(`Unable to load the player WASM: ${response.status}`);
      if (WebAssembly.compileStreaming) {
        try {
          return await WebAssembly.compileStreaming(Promise.resolve(response.clone()));
        } catch {
          // The array-buffer fallback also supports hosts without a WASM MIME mapping.
        }
      }
      return WebAssembly.compile(await response.arrayBuffer());
    })();
  }
  return WebAssembly.instantiate(await compiledModulePromise, {});
}

function decodeWasmString(exports, pointerFunction, lengthFunction) {
  const pointer = exports[pointerFunction]();
  const length = exports[lengthFunction]();
  const bytes = new Uint8Array(exports.memory.buffer, pointer, length);
  return new TextDecoder().decode(bytes);
}

function result(code, successMessage = RESULT_MESSAGES[code]) {
  return {
    success: code === 1,
    code,
    message: successMessage ?? "Runtime result unavailable"
  };
}

function actionValue(action) {
  const data = action.data ?? action.args ?? action.arguments ?? {};
  if (action.type === "sprint") return data.active ? 1 : 0;
  if (action.type === "look") return Number(data.direction ?? 0);
  return Number(data.amount ?? action.value ?? 0);
}

function transitionGraphs(profile) {
  return profile.transitions.filter(({ enabled }) => enabled !== false).map((transition) => ({
    id: transition.id,
    action: transition.trigger.runtimeId ?? transition.trigger.id,
    label: transition.label,
    status: transition.mode,
    fromPosition: transition.fromPosition,
    toPosition: transition.toPosition,
    terminal: structuredClone(transition.terminal),
    nodes: [
      { id: transition.fromPosition, position: transition.fromPosition, role: "position" },
      ...transition.segments.map((segment, index) => ({
        id: `${transition.id}-segment-${index + 1}`,
        clip: segment.clipId,
        role: segment.role
      })),
      { id: transition.toPosition, position: transition.toPosition, role: "terminal-position" }
    ],
    edges: [
      {
        from: transition.fromPosition,
        to: transition.toPosition,
        when: transition.trigger.runtimeId ?? transition.trigger.id,
        completion: transition.completion,
        terminal: transition.terminal.positionId
      }
    ]
  }));
}

export class DemoInteractable {
  constructor({ id, label, position, radius = 1.2, registration = null }) {
    this.id = id;
    this.label = label;
    this.position = { x: Number(position.x), y: Number(position.y) };
    this.radius = Number(radius);
    this.registration = registration;
    this.registered = Boolean(registration);
  }
}

export class ReactionChainBuilder {
  constructor(controller, interaction) {
    this.controller = controller;
    this.interaction = interaction;
    this.steps = [];
  }

  then(clipId) {
    this.steps.push(clipId);
    return this;
  }

  commit() {
    return this.controller.setReactionChain(this.interaction, this.steps);
  }
}

class PlayerPort {
  constructor(runtime) {
    this.runtime = runtime;
  }

  act(action) {
    return this.runtime.act(action);
  }

  interact(data) {
    return this.runtime.interactData(data);
  }

  get_interactions() {
    return this.runtime.interactionSchemas.map((schema) => structuredClone(schema));
  }

  get_registered_interactions() {
    return this.runtime.registeredInteractions.map((schema) => structuredClone(schema));
  }

  get_state() {
    return this.runtime.snapshot();
  }

  set_state(state) {
    const position = state?.pose?.position ?? state?.position;
    if (!position) throw new TypeError("Player.set_state requires a 2D position.");
    const facing = state?.pose?.facing ?? state?.facing ?? "down";
    const facingCode = Math.max(0, FACING_NAMES.indexOf(facing));
    this.runtime.exports.runtime_set_state(
      Number(position.x),
      Number(position.y),
      facingCode
    );
    this.runtime.notify();
    return this.get_state();
  }
}

export class BitmapGameplayController {
  static async create(options) {
    const instance = await instantiateRuntime(options.wasmSource);
    let behaviorVerification = null;
    if (instance.exports.runtime_behavior_profile_ptr) {
      const profile = JSON.parse(
        decodeWasmString(
          instance.exports,
          "runtime_behavior_profile_ptr",
          "runtime_behavior_profile_len"
        )
      );
      behaviorVerification = await verifyBehaviorProfile(
        profile,
        options.character?.pack?.manifest ?? null
      );
    }
    return new BitmapGameplayController({ ...options, instance, behaviorVerification });
  }

  constructor({
    character,
    instance,
    config = {},
    target = null,
    onChange = null,
    behaviorVerification = null
  }) {
    if (!character || typeof character.play !== "function") {
      throw new TypeError("BitmapGameplayController requires a mounted bitmap character.");
    }
    if (!instance?.exports?.runtime_update) {
      throw new TypeError("BitmapGameplayController requires the Rust player WASM instance.");
    }

    this.character = character;
    this.exports = instance.exports;
    this.onChange = typeof onChange === "function" ? onChange : () => {};
    this.target = target ?? new DemoInteractable({
      id: "signal-orb",
      label: "Signal orb",
      position: { x: 3.2, y: -1.2 },
      radius: 1.25,
      registration: "demo.signal-orb@0.1.0"
    });
    this.availableAnimationIds = new Set(
      (character.availableAnimations ?? []).map((clip) => clip.id)
    );
    this.animationMetadata = new Map(
      (character.availableAnimations ?? []).map((clip) => [clip.id, clip])
    );
    this.eventLog = [];
    this.lastInteraction = "Move near the signal orb and press E to inspect.";
    this.currentAnimation = null;
    this.lastNotificationKey = null;
    this.behaviorProfile = behaviorVerification?.profile
      ? cloneBehaviorProfile(behaviorVerification.profile)
      : null;
    this.behaviorDraft = this.behaviorProfile
      ? cloneBehaviorProfile(this.behaviorProfile)
      : null;
    this.behaviorProfileRoot = behaviorVerification?.root ?? null;
    this.behaviorDraftRoot = this.behaviorProfileRoot;
    this.behaviorDraftDirty = false;
    this.behaviorDraftApplied = false;

    this.contract = decodeWasmString(
      this.exports,
      "runtime_contract_ptr",
      "runtime_contract_len"
    );
    if (!SUPPORTED_PLAYER_RUNTIME_CONTRACTS.includes(this.contract)) {
      throw new Error(`Unsupported player WASM contract: ${this.contract}`);
    }
    this.interactionSchemas = JSON.parse(
      decodeWasmString(this.exports, "runtime_schemas_ptr", "runtime_schemas_len")
    );
    const graphContract = this.behaviorDraft
      ? {
          schema: this.behaviorDraft.schema,
          graphs: transitionGraphs(this.behaviorDraft)
        }
      : JSON.parse(
          decodeWasmString(
            this.exports,
            "runtime_animation_graphs_ptr",
            "runtime_animation_graphs_len"
          )
        );
    this.animationGraphSchema = graphContract.schema;
    this.animationGraphs = graphContract.graphs;
    const interactionContract = this.exports.runtime_character_interactions_ptr
      ? JSON.parse(
          decodeWasmString(
            this.exports,
            "runtime_character_interactions_ptr",
            "runtime_character_interactions_len"
          )
        )
      : {
          schema: "character-interactions@0.0.0",
          reactionSchema: null,
          subject: "Player",
          interactions: []
        };
    this.characterInteractionSchema = interactionContract.schema;
    this.reactionSchema = interactionContract.reactionSchema;
    this.registeredInteractions = interactionContract.interactions;
    this.supportsReactionChains = Boolean(
      this.exports.runtime_receive_character_interaction &&
        this.exports.runtime_reaction_clear &&
        this.exports.runtime_reaction_append
    );

    this.exports.runtime_reset();
    if (this.behaviorProfile) this.#compileBehaviorProfile(this.behaviorProfile);
    this.exports.runtime_set_target(
      this.target.position.x,
      this.target.position.y,
      this.target.radius
    );
    for (const [key, value] of Object.entries(config)) this.setConfig(key, value, false);
    this.player = new PlayerPort(this);
    this.syncAnimation(true);
    this.notify();
  }

  get config() {
    return Object.fromEntries(
      Object.entries(CONFIG_IDS).map(([key, id]) => [key, this.exports.runtime_get_config(id)])
    );
  }

  act(action) {
    const normalized = typeof action === "string" ? { type: action } : action;
    const actionId = ACTION_IDS[normalized?.type];
    if (!actionId) return result(2);
    const code = this.exports.runtime_act(actionId, actionValue(normalized));
    this.syncAnimation(true);
    return result(code, code === 1 ? `${normalized.type} accepted` : undefined);
  }

  interactData(data) {
    const interactionId = INTERACTION_IDS[data?.action];
    const target = data?.target;
    if (!interactionId || !target?.position) return result(6);
    const code = this.exports.runtime_interact(
      interactionId,
      target.position.x,
      target.position.y,
      target.radius
    );
    return result(
      code,
      code === 1
        ? `${target.label} acknowledged the character.`
        : code === 5
          ? `Move closer to ${target.label}.`
          : undefined
    );
  }

  setSessionRole(role) {
    const roleId = SESSION_ROLE_IDS[role];
    if (!roleId || !this.exports.runtime_set_session_role) {
      return result(3, `Unsupported session role: ${role}`);
    }
    const outcome = result(
      this.exports.runtime_set_session_role(roleId),
      role === "controller"
        ? "You control the cat."
        : "You are another player. Click the cat or drag a registered object onto it."
    );
    if (outcome.success) this.log("session.role", outcome.message);
    this.notify();
    return outcome;
  }

  receiveInteraction(data) {
    const interactionId = INTERACTION_IDS[data?.action];
    if (!interactionId || !this.supportsReactionChains) return result(6);
    const sourceRegistered = Boolean(data?.source?.registered);
    const code = this.exports.runtime_receive_character_interaction(
      interactionId,
      sourceRegistered ? 1 : 0
    );
    const interaction = INTERACTION_NAMES[interactionId] ?? data.action;
    const outcome = result(
      code,
      code === 1
        ? `${interaction} accepted; the Rust reaction chain is running.`
        : undefined
    );
    this.log(interaction, outcome.message);
    this.syncAnimation(true);
    this.notify();
    return outcome;
  }

  on(interaction) {
    return new ReactionChainBuilder(this, interaction);
  }

  getReactionChains() {
    if (!this.supportsReactionChains) return [];
    return this.registeredInteractions.map((interaction) => {
      const interactionId = INTERACTION_IDS[interaction.id];
      const length = this.exports.runtime_reaction_chain_len(interactionId);
      const steps = Array.from({ length }, (_, index) => {
        const animationCode = this.exports.runtime_reaction_chain_animation(
          interactionId,
          index
        );
        return ANIMATION_NAMES[animationCode] ?? `unknown:${animationCode}`;
      });
      return { interaction: interaction.id, steps };
    });
  }

  setReactionChain(interaction, steps) {
    if (!this.supportsReactionChains) {
      return result(3, "This runtime does not expose editable reaction chains.");
    }
    const interactionId = INTERACTION_IDS[interaction];
    const normalized = [...steps];
    if (!interactionId || normalized.length > 8) return result(8);
    for (const clipId of normalized) {
      if (!this.animationMetadata.has(clipId) || !ANIMATION_CODES.has(clipId)) {
        return result(2, `Animation unavailable: ${clipId}`);
      }
    }

    let outcome = result(this.exports.runtime_reaction_clear(interactionId));
    for (const clipId of normalized) {
      const clip = this.animationMetadata.get(clipId);
      outcome = result(
        this.exports.runtime_reaction_append(
          interactionId,
          ANIMATION_CODES.get(clipId),
          clip.durationMs ?? 1
        )
      );
      if (!outcome.success) break;
    }
    if (outcome.success) {
      this.log("reaction.program", `${interaction} → ${normalized.join(" → ") || "∅"}`);
      const reaction = this.behaviorDraft?.reactions.find(
        ({ runtimeId }) => runtimeId === interaction
      );
      if (reaction) {
        reaction.steps = [
          ...normalized.map((clipId) => ({ type: "play", clipId })),
          { type: "return", positionId: reaction.terminal.positionId }
        ];
        this.#markBehaviorDraftChanged();
      }
    }
    this.notify();
    return outcome;
  }

  resetReactionChains() {
    if (!this.supportsReactionChains) return result(3);
    this.exports.runtime_reaction_reset_defaults();
    if (this.behaviorProfile) {
      this.behaviorDraft = cloneBehaviorProfile(this.behaviorProfile);
      this.behaviorDraftRoot = this.behaviorProfileRoot;
      this.behaviorDraftDirty = false;
      this.behaviorDraftApplied = false;
      this.animationGraphs = transitionGraphs(this.behaviorDraft);
    }
    this.log("reaction.reset", "Default click and registered-drop chains restored.");
    this.notify();
    return result(1);
  }

  updateTransitionDraft(transitionId, patch) {
    const transition = this.behaviorDraft?.transitions.find(({ id }) => id === transitionId);
    if (!transition) return result(2, `Transition unavailable: ${transitionId}`);
    const previous = structuredClone(transition);
    Object.assign(transition, structuredClone(patch));
    try {
      validateBehaviorProfile(this.behaviorDraft, this.character.pack?.manifest ?? null);
    } catch (error) {
      Object.assign(transition, previous);
      return result(3, error.message);
    }
    this.animationGraphs = transitionGraphs(this.behaviorDraft);
    this.#markBehaviorDraftChanged();
    this.notify(true);
    return result(1, `${transition.label} updated in the local behavior draft.`);
  }

  async applyBehaviorDraft() {
    if (!this.behaviorDraft) return result(3, "No behavior profile is loaded.");
    const root = await computeBehaviorProfileRoot(this.behaviorDraft);
    this.behaviorDraft.integrity.contentRoot = root;
    validateBehaviorProfile(this.behaviorDraft, this.character.pack?.manifest ?? null);
    const compiled = this.#compileBehaviorProfile(this.behaviorDraft);
    if (!compiled.success) return compiled;
    this.behaviorDraftRoot = root;
    this.behaviorDraftApplied = true;
    this.log("behavior.apply", `Local profile ${root.slice(0, 12)}… applied; pack unchanged.`);
    this.notify(true);
    return result(1, "Local behavior draft applied to the preview.");
  }

  exportBehaviorDraft() {
    return cloneBehaviorProfile(this.behaviorDraft);
  }

  replaceBehaviorDraft(profile, { dirty = true } = {}) {
    const next = cloneBehaviorProfile(profile);
    validateBehaviorProfile(next, this.character.pack?.manifest ?? null);
    this.behaviorDraft = next;
    this.animationGraphs = transitionGraphs(next);
    if (this.supportsReactionChains) {
      for (const reaction of next.reactions) {
        const interactionId = INTERACTION_IDS[reaction.runtimeId];
        if (!interactionId) continue;
        this.exports.runtime_reaction_clear(interactionId);
        for (const step of reaction.steps.filter(({ type }) => type === "play")) {
          const clip = this.animationMetadata.get(step.clipId);
          const animationCode = ANIMATION_CODES.get(step.clipId);
          if (!clip || animationCode === undefined) continue;
          this.exports.runtime_reaction_append(
            interactionId,
            animationCode,
            clip.durationMs ?? 1
          );
        }
      }
    }
    this.behaviorDraftDirty = dirty;
    this.behaviorDraftApplied = false;
    this.behaviorDraftRoot = dirty ? null : next.integrity.contentRoot;
    if (dirty) this.#markBehaviorDraftChanged();
    this.notify(true);
    return result(1, "Behavior draft loaded into the local editor.");
  }

  restoreBehaviorProfile() {
    if (!this.behaviorProfile) return result(3, "No verified behavior profile is loaded.");
    this.exports.runtime_reaction_reset_defaults();
    this.behaviorDraft = cloneBehaviorProfile(this.behaviorProfile);
    this.animationGraphs = transitionGraphs(this.behaviorDraft);
    this.behaviorDraftRoot = this.behaviorProfileRoot;
    this.behaviorDraftDirty = false;
    this.behaviorDraftApplied = false;
    this.#compileBehaviorProfile(this.behaviorProfile);
    this.notify(true);
    return result(1, "Verified default behavior restored.");
  }

  #markBehaviorDraftChanged() {
    this.behaviorDraftDirty = true;
    this.behaviorDraftApplied = false;
    this.behaviorDraftRoot = null;
    computeBehaviorProfileRoot(this.behaviorDraft).then((root) => {
      this.behaviorDraftRoot = root;
      this.notify(true);
    });
  }

  #compileBehaviorProfile(profile) {
    if (
      !this.exports.runtime_behavior_reset ||
      !this.exports.runtime_behavior_set_transition
    ) {
      return result(3, "This runtime cannot compile behavior profiles.");
    }
    this.exports.runtime_behavior_reset();
    const initialPositionCode = POSITION_CODES[profile.initialPosition];
    if (!initialPositionCode) return result(3, `Initial position ${profile.initialPosition} cannot be compiled.`);
    for (const transition of profile.transitions.filter(({ enabled }) => enabled !== false)) {
      const transitionCode = TRANSITION_CODES[transition.id];
      const fromCode = POSITION_CODES[transition.fromPosition];
      const toCode = POSITION_CODES[transition.toPosition];
      const segmentCodes = transition.segments.map(({ clipId }) => ANIMATION_CODES.get(clipId));
      if (
        !transitionCode ||
        !fromCode ||
        !toCode ||
        segmentCodes.some((code) => code === undefined) ||
        segmentCodes.length > 4
      ) {
        this.exports.runtime_behavior_reset();
        return result(3, `Transition ${transition.id} cannot be compiled by this runtime.`);
      }
      const padded = [...segmentCodes, 0, 0, 0, 0].slice(0, 4);
      const code = this.exports.runtime_behavior_set_transition(
        transitionCode,
        fromCode,
        toCode,
        segmentCodes.length,
        ...padded
      );
      if (code !== 1) {
        this.exports.runtime_behavior_reset();
        return result(code, `Rust rejected transition ${transition.id}.`);
      }
    }
    if (
      this.exports.runtime_behavior_set_initial_position &&
      this.exports.runtime_behavior_set_initial_position(initialPositionCode) !== 1
    ) {
      this.exports.runtime_behavior_reset();
      return result(3, `Rust rejected initial position ${profile.initialPosition}.`);
    }
    return result(1, "Behavior profile compiled into the Rust runtime.");
  }

  setConfig(key, value, notify = true) {
    const id = CONFIG_IDS[key];
    if (!id) throw new RangeError(`Unknown gameplay setting: ${key}`);
    const next = this.exports.runtime_set_config(id, Number(value));
    if (notify) this.notify();
    return next;
  }

  setInput(action, active) {
    const id = ACTION_IDS[action];
    if (![1, 2, 3, 4].includes(id)) {
      throw new RangeError(`Unknown 2D movement input: ${action}`);
    }
    return result(this.exports.runtime_set_input(id, active ? 1 : 0));
  }

  setSprint(active) {
    const outcome = this.player.act({ type: "sprint", data: { active } });
    this.notify();
    return outcome;
  }

  jump() {
    const outcome = this.player.act({
      type: "jump",
      data: { amount: this.config.jumpVelocity }
    });
    if (outcome.success) this.log("jump", "Jump started");
    this.notify();
    return outcome;
  }

  crouch() {
    const outcome = this.player.act({ type: "crouch" });
    if (outcome.success) this.log("crouch", "Sit / stand transition started");
    this.notify();
    return outcome;
  }

  toggleHud() {
    const outcome = this.player.act({ type: "toggle_hud" });
    this.notify();
    return outcome;
  }

  playAnimation(clipId) {
    const clip = this.animationMetadata.get(clipId);
    const animationCode = ANIMATION_CODES.get(clipId);
    if (!clip || animationCode === undefined) {
      return { success: false, message: `Animation unavailable: ${clipId}` };
    }
    const code = this.exports.runtime_play_animation(
      animationCode,
      clip.durationMs ?? 0,
      clip.loop ? 1 : 0
    );
    this.syncAnimation(true);
    this.log("perform_animation", `Playing ${clip.label ?? clipId}`);
    this.notify();
    return result(code, this.lastInteraction);
  }

  playTransition(transitionId) {
    const transition = this.behaviorDraft?.transitions.find(({ id }) => id === transitionId);
    const transitionCode = TRANSITION_CODES[transitionId];
    if (!transition || !transitionCode || !this.exports.runtime_play_transition) {
      return result(2, `Transition unavailable: ${transitionId}`);
    }
    const code = this.exports.runtime_play_transition(transitionCode);
    if (code === 1) {
      this.syncAnimation(true);
      this.log("behavior.transition", `Playing ${transition.label}`);
    }
    this.notify(true);
    return result(code, code === 1 ? `${transition.label} started in Rust.` : undefined);
  }

  interact() {
    const outcome = this.player.interact({ action: "inspect", target: this.target });
    this.log("inspect", outcome.message);
    if (outcome.success) this.playAnimation("happy");
    this.notify();
    return outcome;
  }

  isNearTarget() {
    return Boolean(this.exports.runtime_near_target());
  }

  reset() {
    this.exports.runtime_reset();
    this.exports.runtime_set_target(
      this.target.position.x,
      this.target.position.y,
      this.target.radius
    );
    this.syncAnimation(true);
    this.log("reset", "Player returned to the 2D spawn point.");
    this.notify();
  }

  update(deltaMs) {
    this.exports.runtime_update(Number(deltaMs));
    this.syncAnimation();
    return this.notify();
  }

  syncAnimation(restart = false) {
    const clipId = ANIMATION_NAMES[this.exports.runtime_animation()] ?? "idle-breathing";
    if (!this.availableAnimationIds.has(clipId)) return false;
    if (!restart && this.currentAnimation === clipId && this.character.state === "playing") {
      return true;
    }
    this.character.play(clipId);
    this.currentAnimation = clipId;
    return true;
  }

  activeAnimationGraph(animation, facing, motionState, sprinting) {
    const id = (() => {
      if (["jump-right", "fall-right", "land-right"].includes(animation)) return "jump-right";
      if (["jump", "fall", "land"].includes(animation)) return "jump-left";
      if (animation === "run-right") return "run-right";
      if (animation === "run") return "run-left";
      if (animation === "walk-right") return "walk-right";
      if (animation === "walk") return "walk-left";
      if (animation === "walk-forward") return "walk-forward";
      if (animation === "sit-down" || motionState === "seated") return "sit-down";
      if (animation === "stand-up") return "stand-up";
      if (animation === "blink-look-around") return "look";
      if (animation === "turn-around") return "turn-around";
      if (["tail-swish", "grooming", "happy", "startled", "annoyed"].includes(animation)) {
        return animation;
      }
      return "idle";
    })();
    return this.animationGraphs.find((graph) => graph.id === id) ?? this.animationGraphs[0];
  }

  log(action, message) {
    this.lastInteraction = message;
    this.eventLog.unshift({ action, message });
    this.eventLog = this.eventLog.slice(0, 5);
  }

  notify(force = false) {
    const snapshot = this.snapshot();
    const notificationKey = JSON.stringify({
      position: snapshot.pose.position,
      elevation: snapshot.elevation,
      elevationVelocity: snapshot.elevationVelocity,
      grounded: snapshot.grounded,
      sprinting: snapshot.sprinting,
      facing: snapshot.facing,
      motionState: snapshot.motionState,
      animation: snapshot.animation,
      sessionRole: snapshot.sessionRole,
      activeReaction: snapshot.activeReaction,
      positionState: snapshot.positionState,
      activeTransition: snapshot.activeTransition,
      behavior: snapshot.behavior,
      nearTarget: snapshot.nearTarget,
      hudVisible: snapshot.hudVisible,
      config: snapshot.config,
      lastInteraction: snapshot.lastInteraction,
      eventLog: snapshot.eventLog
    });
    if (force || notificationKey !== this.lastNotificationKey) {
      this.lastNotificationKey = notificationKey;
      this.onChange(snapshot);
    }
    return snapshot;
  }

  snapshot() {
    const facing = FACING_NAMES[this.exports.runtime_facing()] ?? "down";
    const motionState = MOTION_NAMES[this.exports.runtime_motion()] ?? "idle";
    const animation = ANIMATION_NAMES[this.exports.runtime_animation()] ?? "idle-breathing";
    const sprinting = Boolean(this.exports.runtime_sprinting());
    const sessionRole = this.exports.runtime_session_role
      ? SESSION_ROLE_NAMES[this.exports.runtime_session_role()] ?? "unknown"
      : "controller";
    const activeReactionCode = this.exports.runtime_active_reaction
      ? this.exports.runtime_active_reaction()
      : 0;
    const positionState = this.exports.runtime_position_state
      ? POSITION_NAMES[this.exports.runtime_position_state()] ?? "unknown"
      : motionState === "seated"
        ? "seated"
        : "standing";
    const activeTransition = this.exports.runtime_active_transition
      ? TRANSITION_NAMES[this.exports.runtime_active_transition()] ?? null
      : this.activeAnimationGraph(animation, facing, motionState, sprinting)?.id ?? null;
    return {
      contract: this.contract,
      pose: {
        position: {
          x: this.exports.runtime_x(),
          y: this.exports.runtime_y()
        },
        facing
      },
      elevation: this.exports.runtime_elevation(),
      elevationVelocity: this.exports.runtime_vertical_velocity(),
      grounded: Boolean(this.exports.runtime_grounded()),
      sprinting,
      facing,
      motionState,
      positionState,
      activeTransition,
      animation,
      sessionRole,
      characterInteractionSchema: this.characterInteractionSchema,
      reactionSchema: this.reactionSchema,
      registeredInteractions: this.player?.get_registered_interactions() ?? [],
      reactionChains: this.getReactionChains(),
      activeReaction: activeReactionCode
        ? {
            interaction: INTERACTION_NAMES[activeReactionCode],
            step: this.exports.runtime_active_reaction_step()
          }
        : null,
      animationGraphSchema: this.animationGraphSchema,
      animationGraphs: this.animationGraphs,
      activeAnimationGraph: this.activeAnimationGraph(
        animation,
        facing,
        motionState,
        sprinting
      ),
      behavior: this.behaviorDraft
        ? {
            schema: this.behaviorDraft.schema,
            id: this.behaviorDraft.id,
            version: this.behaviorDraft.version,
            sourceRoot: this.behaviorProfileRoot,
            draftRoot: this.behaviorDraftRoot,
            dirty: this.behaviorDraftDirty,
            applied: this.behaviorDraftApplied,
            packRoot: this.character.pack?.manifest?.integrity?.contentRoot ?? null,
            initialPosition: this.behaviorDraft.initialPosition,
            positions: this.behaviorDraft.positions.map((position) => structuredClone(position)),
            transitions: this.behaviorDraft.transitions.map((transition) =>
              structuredClone(transition)
            ),
            reactions: this.behaviorDraft.reactions.map((reaction) => structuredClone(reaction))
          }
        : null,
      nearTarget: this.isNearTarget(),
      target: {
        id: this.target.id,
        label: this.target.label,
        position: { ...this.target.position },
        radius: this.target.radius
      },
      hudVisible: Boolean(this.exports.runtime_hud_visible()),
      config: this.config,
      interactionSchemas: this.player?.get_interactions() ?? this.interactionSchemas,
      lastInteraction: this.lastInteraction,
      eventLog: this.eventLog.map((entry) => ({ ...entry }))
    };
  }
}

export const bitmapGameplayDefaults = Object.freeze({
  config: DEFAULT_CONFIG,
  bounds: DEFAULT_BOUNDS,
  pose: DEFAULT_POSE
});
