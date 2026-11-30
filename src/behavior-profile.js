import { BUNDLED_EXAMPLE } from "./bundled-example.js";
import { blake3, canonicalJson } from "./character-pack.js";

export const BEHAVIOR_PROFILE_SCHEMA = "behavior-profile@0.1.0";
export const DEFAULT_BEHAVIOR_PROFILE_URL = BUNDLED_EXAMPLE.behaviorProfileUrl;

const LOCAL_ID = /^[a-z][a-z0-9-]*$/;
const SEMVER = /^[0-9]+\.[0-9]+\.[0-9]+$/;
const DIGEST = /^[a-f0-9]{64}$/;

export class BehaviorProfileError extends Error {
  constructor(message, code = "BEHAVIOR_PROFILE_INVALID") {
    super(message);
    this.name = "BehaviorProfileError";
    this.code = code;
  }
}

export function cloneBehaviorProfile(profile) {
  return structuredClone(profile);
}

export function canonicalBehaviorDescriptor(profile) {
  const { integrity: _integrity, $schema: _schema, ...descriptor } = profile;
  return canonicalJson(descriptor);
}

export async function computeBehaviorProfileRoot(profile) {
  return blake3(canonicalBehaviorDescriptor(profile));
}

function requireUnique(items, field, code) {
  const values = new Set();
  for (const item of items) {
    const value = item?.[field];
    if (typeof value !== "string" || !LOCAL_ID.test(value) || values.has(value)) {
      throw new BehaviorProfileError(`Invalid or duplicate ${field}: ${String(value)}`, code);
    }
    values.add(value);
  }
  return values;
}

function validatePosition(position, poseIds, animationIds) {
  if (
    (position.enabled !== undefined && typeof position.enabled !== "boolean") ||
    typeof position.label !== "string" ||
    typeof position.posture !== "string" ||
    !position.hold ||
    !Array.isArray(position.variants) ||
    position.variants.length === 0
  ) {
    throw new BehaviorProfileError(`Position ${position.id} is incomplete.`, "POSITION_INVALID");
  }
  if (position.hold.clipId && animationIds && !animationIds.has(position.hold.clipId)) {
    throw new BehaviorProfileError(
      `Position ${position.id} references missing hold clip ${position.hold.clipId}.`,
      "POSITION_HOLD_MISSING"
    );
  }
  if (position.hold.poseId && poseIds && !poseIds.has(position.hold.poseId)) {
    throw new BehaviorProfileError(
      `Position ${position.id} references missing hold pose ${position.hold.poseId}.`,
      "POSITION_HOLD_MISSING"
    );
  }
  const angles = new Set();
  for (const variant of position.variants) {
    if (
      !Number.isInteger(variant?.facingDegrees) ||
      variant.facingDegrees < 0 ||
      variant.facingDegrees >= 360 ||
      angles.has(variant.facingDegrees) ||
      (poseIds ? !poseIds.has(variant?.poseId) : !LOCAL_ID.test(variant?.poseId ?? ""))
    ) {
      throw new BehaviorProfileError(
        `Position ${position.id} has an invalid facing variant.`,
        "POSITION_VARIANT_INVALID"
      );
    }
    angles.add(variant.facingDegrees);
  }
  if (
    !Number.isFinite(position.anchor?.x) ||
    !Number.isFinite(position.anchor?.y) ||
    position.anchor.x < 0 ||
    position.anchor.x > 1 ||
    position.anchor.y < 0 ||
    position.anchor.y > 1 ||
    !Number.isFinite(position.bounds?.width) ||
    !Number.isFinite(position.bounds?.height) ||
    position.bounds.width <= 0 ||
    position.bounds.width > 1 ||
    position.bounds.height <= 0 ||
    position.bounds.height > 1
  ) {
    throw new BehaviorProfileError(
      `Position ${position.id} has invalid normalized geometry.`,
      "POSITION_GEOMETRY_INVALID"
    );
  }
}

function validateTransition(transition, positionIds, animationIds, maxSegments) {
  if (
    (transition.enabled !== undefined && typeof transition.enabled !== "boolean") ||
    !positionIds.has(transition.fromPosition) ||
    !positionIds.has(transition.toPosition) ||
    transition.terminal?.positionId !== transition.toPosition
  ) {
    throw new BehaviorProfileError(
      `Transition ${transition.id} must end at a declared destination position.`,
      "TRANSITION_TERMINAL_INVALID"
    );
  }
  if (
    !["ambient", "one-shot", "sustained", "composite"].includes(transition.mode) ||
    !["action", "interaction", "ambient"].includes(transition.trigger?.kind) ||
    typeof transition.trigger?.id !== "string" ||
    !Array.isArray(transition.segments) ||
    transition.segments.length === 0 ||
    transition.segments.length > maxSegments ||
    !["clip.complete", "sequence.complete", "input.release", "cancel"].includes(
      transition.completion
    ) ||
    transition.terminal?.poseSource !== "destination-variant" ||
    !["preserve", "movement", "opposite"].includes(transition.terminal?.facing)
  ) {
    throw new BehaviorProfileError(
      `Transition ${transition.id} is malformed.`,
      "TRANSITION_INVALID"
    );
  }
  for (const segment of transition.segments) {
    if (
      (animationIds ? !animationIds.has(segment?.clipId) : !LOCAL_ID.test(segment?.clipId ?? "")) ||
      !["transition", "loop", "rising", "falling", "landing", "reaction"].includes(
        segment?.role
      )
    ) {
      throw new BehaviorProfileError(
        `Transition ${transition.id} references an invalid animation segment.`,
        "TRANSITION_SEGMENT_INVALID"
      );
    }
  }
  if (
    transition.mode === "sustained" &&
    (!transition.segments.some((segment) => segment.role === "loop") ||
      transition.completion !== "input.release")
  ) {
    throw new BehaviorProfileError(
      `Sustained transition ${transition.id} needs a loop and input-release exit.`,
      "TRANSITION_EXIT_MISSING"
    );
  }
  if (transition.mode === "composite" && transition.segments.length < 2) {
    throw new BehaviorProfileError(
      `Composite transition ${transition.id} needs multiple animation segments.`,
      "TRANSITION_COMPOSITE_INVALID"
    );
  }
}

export function validateBehaviorProfile(profile, characterManifest = null) {
  if (!profile || typeof profile !== "object" || profile.schema !== BEHAVIOR_PROFILE_SCHEMA) {
    throw new BehaviorProfileError("Unsupported or missing behavior profile schema.");
  }
  if (
    typeof profile.id !== "string" ||
    !SEMVER.test(profile.version ?? "") ||
    !Array.isArray(profile.dependencies) ||
    profile.dependencies.length === 0 ||
    !Array.isArray(profile.positions) ||
    !Array.isArray(profile.transitions) ||
    !Array.isArray(profile.reactions)
  ) {
    throw new BehaviorProfileError("Behavior profile declaration is incomplete.");
  }
  for (const dependency of profile.dependencies) {
    if (
      typeof dependency?.packId !== "string" ||
      !SEMVER.test(dependency?.version ?? "") ||
      !DIGEST.test(dependency?.contentRoot ?? "")
    ) {
      throw new BehaviorProfileError("Behavior profile dependency is invalid.", "DEPENDENCY_INVALID");
    }
  }
  if (characterManifest) {
    const dependency = profile.dependencies.find(({ packId }) => packId === characterManifest.id);
    if (
      !dependency ||
      dependency.version !== characterManifest.version ||
      dependency.contentRoot !== characterManifest.integrity?.contentRoot
    ) {
      throw new BehaviorProfileError(
        "Behavior profile does not bind the loaded character pack root.",
        "DEPENDENCY_MISMATCH"
      );
    }
  }

  const poseIds = characterManifest
    ? new Set((characterManifest.poses ?? []).map(({ id }) => id))
    : null;
  const animationIds = characterManifest
    ? new Set((characterManifest.animations ?? []).map(({ id }) => id))
    : null;
  const positionIds = requireUnique(profile.positions, "id", "POSITION_DUPLICATE");
  const enabledPositionIds = new Set(
    profile.positions.filter(({ enabled }) => enabled !== false).map(({ id }) => id)
  );
  if (!enabledPositionIds.has(profile.initialPosition)) {
    throw new BehaviorProfileError("Initial position is not declared.", "INITIAL_POSITION_MISSING");
  }
  for (const position of profile.positions) validatePosition(position, poseIds, animationIds);

  requireUnique(profile.transitions, "id", "TRANSITION_DUPLICATE");
  const maxSegments = profile.limits?.maxTransitionSegments ?? 8;
  for (const transition of profile.transitions) {
    validateTransition(transition, positionIds, animationIds, maxSegments);
    if (
      transition.enabled !== false &&
      (!enabledPositionIds.has(transition.fromPosition) ||
        !enabledPositionIds.has(transition.toPosition))
    ) {
      throw new BehaviorProfileError(
        `Enabled transition ${transition.id} must connect enabled positions.`,
        "TRANSITION_POSITION_DISABLED"
      );
    }
  }

  requireUnique(profile.reactions, "id", "REACTION_DUPLICATE");
  const maxReactionSteps = profile.limits?.maxReactionSteps ?? 8;
  for (const reaction of profile.reactions) {
    if (
      !positionIds.has(reaction.fromPosition) ||
      !Array.isArray(reaction.steps) ||
      reaction.steps.length > maxReactionSteps ||
      (!positionIds.has(reaction.terminal?.positionId) &&
        reaction.terminal?.positionId !== "resume")
    ) {
      throw new BehaviorProfileError(`Reaction ${reaction.id} is invalid.`, "REACTION_INVALID");
    }
    for (const step of reaction.steps) {
      if (
        step.type === "play" &&
        (animationIds ? !animationIds.has(step.clipId) : !LOCAL_ID.test(step.clipId ?? ""))
      ) {
        throw new BehaviorProfileError(
          `Reaction ${reaction.id} references missing clip ${step.clipId}.`,
          "REACTION_CLIP_MISSING"
        );
      }
      if (
        step.type === "return" &&
        step.positionId !== "resume" &&
        !positionIds.has(step.positionId)
      ) {
        throw new BehaviorProfileError(
          `Reaction ${reaction.id} returns to an unknown position.`,
          "REACTION_TERMINAL_INVALID"
        );
      }
      if (!["play", "return", "emit"].includes(step.type)) {
        throw new BehaviorProfileError(
          `Reaction ${reaction.id} has an unsupported step.`,
          "REACTION_STEP_INVALID"
        );
      }
    }
  }

  if (
    profile.integrity?.algorithm !== "blake3-256" ||
    profile.integrity?.canonicalization !== "behavior-profile-json-v1" ||
    !DIGEST.test(profile.integrity?.contentRoot ?? "")
  ) {
    throw new BehaviorProfileError("Behavior profile integrity is invalid.", "INTEGRITY_INVALID");
  }
  return profile;
}

export async function verifyBehaviorProfile(profile, characterManifest = null) {
  validateBehaviorProfile(profile, characterManifest);
  const root = await computeBehaviorProfileRoot(profile);
  if (root !== profile.integrity.contentRoot) {
    throw new BehaviorProfileError(
      "Behavior profile bytes do not match its BLAKE3 commitment.",
      "INTEGRITY_MISMATCH"
    );
  }
  return { profile, root, verified: true };
}

export async function loadBehaviorProfile(
  source = DEFAULT_BEHAVIOR_PROFILE_URL,
  characterManifest = null
) {
  const response = await fetch(source);
  if (!response.ok) throw new BehaviorProfileError(`Unable to load behavior profile: ${response.status}`);
  return verifyBehaviorProfile(await response.json(), characterManifest);
}

export function behaviorProfileSummary(profile) {
  return {
    id: profile.id,
    version: profile.version,
    positions: profile.positions.length,
    transitions: profile.transitions.length,
    reactions: profile.reactions.length,
    root: profile.integrity.contentRoot
  };
}
