import { blake3 as nobleBlake3 } from "../node_modules/@noble/hashes/blake3.js";

const encoder = new TextEncoder();

export class CharacterPackError extends Error {
  constructor(message, code = "PACK_INVALID") {
    super(message);
    this.name = "CharacterPackError";
    this.code = code;
  }
}

export function packTypeOf(manifest) {
  return manifest?.packType ?? "character";
}

export function qualifiedInteractionId(manifest, localId) {
  return `${manifest.id}/${localId}`;
}

export function assertSafePath(path) {
  if (
    typeof path !== "string" ||
    path.length === 0 ||
    path.startsWith("/") ||
    path.includes("\\") ||
    path.split("/").includes("..")
  ) {
    throw new CharacterPackError(`Unsafe asset path: ${String(path)}`, "UNSAFE_PATH");
  }
}

function bytesToHex(bytes) {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function decodeBase64Url(value) {
  const base64 = value.replaceAll("-", "+").replaceAll("_", "/");
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");

  if (typeof Buffer !== "undefined") {
    return Uint8Array.from(Buffer.from(padded, "base64"));
  }

  return Uint8Array.from(atob(padded), (character) => character.charCodeAt(0));
}

async function asArrayBuffer(source) {
  if (source instanceof ArrayBuffer) {
    return source;
  }

  if (ArrayBuffer.isView(source)) {
    return source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength);
  }

  if (source && typeof source.arrayBuffer === "function") {
    return source.arrayBuffer();
  }

  throw new CharacterPackError("Asset resolver returned an unreadable value.", "ASSET_UNREADABLE");
}

export async function sha256(source) {
  const bytes = typeof source === "string" ? encoder.encode(source) : await asArrayBuffer(source);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return bytesToHex(new Uint8Array(digest));
}

export async function blake3(source) {
  const bytes = typeof source === "string" ? encoder.encode(source) : await asArrayBuffer(source);
  return bytesToHex(nobleBlake3(new Uint8Array(bytes)));
}

export async function digestForAlgorithm(algorithm, source) {
  if (algorithm === "sha256" || algorithm === "sha2-256") {
    return sha256(source);
  }
  if (algorithm === "blake3-256") {
    return blake3(source);
  }
  throw new CharacterPackError(
    `Unsupported digest algorithm ${String(algorithm)}.`,
    "DIGEST_UNSUPPORTED"
  );
}

export function canonicalFileTable(files) {
  return [...files]
    .sort((left, right) => left.path.localeCompare(right.path))
    .map((file) => `${file.path}\0${file.bytes}\0${file.sha256}\n`)
    .join("");
}

export function canonicalFileTableV2(files) {
  return [...files]
    .sort((left, right) => left.path.localeCompare(right.path))
    .map((file) => {
      const blake3Digest = file.digests?.["blake3-256"];
      const sha2Digest = file.digests?.["sha2-256"] ?? file.sha256;
      return `${file.path}\0${file.bytes}\0blake3-256:${blake3Digest}\0sha2-256:${sha2Digest}\n`;
    })
    .join("");
}

export function canonicalJson(value) {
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

export function canonicalPackDescriptor(manifest) {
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

export function canonicalProofStatement(manifest) {
  const statement = manifest.proofs?.statement;
  if (!statement) {
    throw new CharacterPackError("The proof statement is missing.", "PROOF_STATEMENT_MISSING");
  }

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

export function signingPayload(manifest) {
  if (manifest.proofs?.statement) {
    return canonicalProofStatement(manifest);
  }

  return [
    "character-pack-v1",
    manifest.id,
    manifest.version,
    manifest.integrity.contentRoot
  ].join("\n");
}

function validateObjectPack(manifest, seenPaths) {
  if (manifest.kind !== "2d-object" || manifest.runtime?.renderMode !== "object-sprite") {
    throw new CharacterPackError(
      "ObjectPacks must declare kind 2d-object and render mode object-sprite.",
      "OBJECT_RUNTIME_INVALID"
    );
  }
  if (
    manifest.object?.class !== "InteractableObject" ||
    manifest.object?.interactionSchema !== "object-interactions@0.1.0" ||
    !Array.isArray(manifest.object?.visuals) ||
    manifest.object.visuals.length === 0 ||
    !Array.isArray(manifest.interactions)
  ) {
    throw new CharacterPackError("The ObjectPack declaration is incomplete.", "OBJECT_INVALID");
  }

  const visualIds = new Set();
  let defaultVisuals = 0;
  for (const visual of manifest.object.visuals) {
    assertSafePath(visual?.asset);
    if (
      !/^[a-z][a-z0-9-]*$/.test(visual?.id ?? "") ||
      visualIds.has(visual.id) ||
      !seenPaths.has(visual.asset) ||
      !Number.isSafeInteger(visual?.dimensions?.width) ||
      visual.dimensions.width < 1 ||
      !Number.isSafeInteger(visual?.dimensions?.height) ||
      visual.dimensions.height < 1
    ) {
      throw new CharacterPackError("An ObjectPack visual is invalid.", "OBJECT_VISUAL_INVALID");
    }
    defaultVisuals += visual.default === true ? 1 : 0;
    visualIds.add(visual.id);
  }
  if (defaultVisuals !== 1) {
    throw new CharacterPackError(
      "ObjectPacks must declare exactly one default visual.",
      "OBJECT_VISUAL_DEFAULT_INVALID"
    );
  }

  const interactionIds = new Set();
  for (const interaction of manifest.interactions) {
    if (
      !/^[a-z][a-z0-9-]*$/.test(interaction?.id ?? "") ||
      interactionIds.has(interaction.id) ||
      !/^[0-9]+\.[0-9]+\.[0-9]+$/.test(interaction?.version ?? "") ||
      typeof interaction.label !== "string" ||
      interaction.label.length === 0 ||
      typeof interaction.description !== "string" ||
      !Number.isSafeInteger(interaction.tier) ||
      interaction.tier < 0 ||
      !["public", "hidden-until-discovered"].includes(interaction.disclosure) ||
      interaction.input?.type !== "object" ||
      interaction.output?.type !== "object" ||
      !Array.isArray(interaction.access?.all) ||
      !Array.isArray(interaction.effects)
    ) {
      throw new CharacterPackError(
        "An ObjectPack interaction contract is malformed or duplicated.",
        "OBJECT_INTERACTION_INVALID"
      );
    }
    for (const requirement of interaction.access.all) {
      const levelClaim =
        requirement?.claim === "player.level" &&
        [">=", "gte"].includes(requirement?.operator) &&
        Number.isSafeInteger(requirement?.value) &&
        requirement.value >= 0;
      const permission =
        typeof requirement?.permission === "string" && requirement.permission.length > 0;
      if (!levelClaim && !permission) {
        throw new CharacterPackError(
          `Interaction ${interaction.id} has an unsupported access requirement.`,
          "OBJECT_INTERACTION_ACCESS_INVALID"
        );
      }
    }
    for (const effect of interaction.effects) {
      if (
        !["emit", "set_state"].includes(effect?.type) ||
        (effect.type === "emit" && typeof effect.event !== "string") ||
        (effect.type === "set_state" && typeof effect.path !== "string")
      ) {
        throw new CharacterPackError(
          `Interaction ${interaction.id} has an unsupported declarative effect.`,
          "OBJECT_INTERACTION_EFFECT_INVALID"
        );
      }
    }
    interactionIds.add(interaction.id);
  }
}

export function validateManifestShape(manifest) {
  if (!manifest || typeof manifest !== "object") {
    throw new CharacterPackError("Manifest must be a JSON object.");
  }

  const requiredStrings = ["schemaVersion", "id", "version", "name", "kind"];
  for (const field of requiredStrings) {
    if (typeof manifest[field] !== "string" || manifest[field].length === 0) {
      throw new CharacterPackError(`Manifest is missing ${field}.`);
    }
  }

  if (!manifest.schemaVersion.startsWith("1.")) {
    throw new CharacterPackError(
      `Unsupported schema version ${manifest.schemaVersion}.`,
      "SCHEMA_UNSUPPORTED"
    );
  }

  if (!["character", "object"].includes(packTypeOf(manifest))) {
    throw new CharacterPackError(`Unsupported pack type ${String(manifest.packType)}.`);
  }

  if (!Array.isArray(manifest.files) || manifest.files.length === 0) {
    throw new CharacterPackError("Manifest must contain at least one file.");
  }

  const seenPaths = new Set();
  for (const file of manifest.files) {
    assertSafePath(file.path);
    if (seenPaths.has(file.path)) {
      throw new CharacterPackError(`Duplicate asset path: ${file.path}`);
    }
    seenPaths.add(file.path);

    if (!Number.isSafeInteger(file.bytes) || file.bytes < 0) {
      throw new CharacterPackError(`Invalid byte length for ${file.path}.`);
    }

    if (!/^[a-f0-9]{64}$/.test(file.sha256)) {
      throw new CharacterPackError(`Invalid SHA-256 digest for ${file.path}.`);
    }

    if (file.digests !== undefined) {
      for (const algorithm of ["blake3-256", "sha2-256"]) {
        if (!/^[a-f0-9]{64}$/.test(file.digests?.[algorithm] ?? "")) {
          throw new CharacterPackError(
            `Invalid ${algorithm} digest for ${file.path}.`,
            "DIGEST_INVALID"
          );
        }
      }
      if (file.digests["sha2-256"] !== file.sha256) {
        throw new CharacterPackError(
          `Legacy SHA-256 fields disagree for ${file.path}.`,
          "DIGEST_MISMATCH"
        );
      }
    }
  }

  const supportedIntegrityModes = new Map([
    ["sha256", "character-pack-file-table-v1"],
    ["blake3-256", "character-pack-file-table-v2"]
  ]);
  if (
    !supportedIntegrityModes.has(manifest.integrity?.algorithm) ||
    supportedIntegrityModes.get(manifest.integrity.algorithm) !==
      manifest.integrity?.canonicalization ||
    !/^[a-f0-9]{64}$/.test(manifest.integrity?.contentRoot ?? "")
  ) {
    throw new CharacterPackError("Manifest integrity declaration is invalid.");
  }

  if (
    manifest.integrity.algorithm === "blake3-256" &&
    manifest.files.some((file) => !file.digests)
  ) {
    throw new CharacterPackError(
      "BLAKE3 packs must declare both BLAKE3 and SHA-256 file digests.",
      "DIGEST_MISSING"
    );
  }

  if (manifest.integrity.algorithm === "blake3-256" && !manifest.proofs) {
    throw new CharacterPackError(
      "BLAKE3 packs must declare a proof envelope.",
      "PROOF_ENVELOPE_MISSING"
    );
  }

  if (manifest.integrity.legacy !== undefined) {
    const legacy = manifest.integrity.legacy;
    if (
      legacy.algorithm !== "sha256" ||
      legacy.canonicalization !== "character-pack-file-table-v1" ||
      !/^[a-f0-9]{64}$/.test(legacy.contentRoot ?? "")
    ) {
      throw new CharacterPackError("The legacy integrity declaration is invalid.");
    }
  }

  if (manifest.proofs !== undefined) {
    const statement = manifest.proofs.statement;
    const dregg = manifest.proofs.dregg;
    const expectedProof =
      packTypeOf(manifest) === "object"
        ? {
            domain: "dregg.portable-pack.v1",
            relation: "portable_pack_commitment_v1"
          }
        : {
            domain: "dregg.character-pack.v1",
            relation: "character_pack_commitment_v1"
          };
    if (
      statement?.domain !== expectedProof.domain ||
      statement?.relation !== expectedProof.relation ||
      statement?.subject !== `${manifest.id}@${manifest.version}` ||
      statement?.descriptor?.algorithm !== "blake3-256" ||
      !/^[a-f0-9]{64}$/.test(statement?.descriptor?.value ?? "") ||
      statement?.commitment?.algorithm !== manifest.integrity.algorithm ||
      statement?.commitment?.value !== manifest.integrity.contentRoot ||
      !/^[a-f0-9]{64}$/.test(statement?.digest ?? "")
    ) {
      throw new CharacterPackError(
        "The proof statement is not bound to this pack version.",
        "PROOF_STATEMENT_INVALID"
      );
    }
    if (
      dregg?.format !== "dregg-semantic-receipt-v1" ||
      !["unanchored", "attached-unverified"].includes(dregg?.status) ||
      dregg?.relation !== statement.relation ||
      dregg?.statementDigest !== statement.digest ||
      dregg?.publicInputs?.subject !== statement.subject ||
      dregg?.publicInputs?.descriptor?.algorithm !== statement.descriptor.algorithm ||
      dregg?.publicInputs?.descriptor?.value !== statement.descriptor.value ||
      dregg?.publicInputs?.commitment?.algorithm !== statement.commitment.algorithm ||
      dregg?.publicInputs?.commitment?.value !== statement.commitment.value ||
      dregg?.publicInputs?.statementDigest !== statement.digest
    ) {
      throw new CharacterPackError(
        "The DREGG proof envelope is invalid.",
        "DREGG_ENVELOPE_INVALID"
      );
    }
    const requiredReceiptBindings = [
      "old_root",
      "program_root",
      "vk8",
      "proof",
      "new_root",
      "result",
      "turn_index",
      "epoch"
    ];
    if (
      !Array.isArray(dregg.requiredReceiptBindings) ||
      dregg.requiredReceiptBindings.length !== requiredReceiptBindings.length ||
      requiredReceiptBindings.some(
        (binding) => !dregg.requiredReceiptBindings.includes(binding)
      )
    ) {
      throw new CharacterPackError(
        "The DREGG envelope omits a required semantic-receipt binding.",
        "DREGG_BINDING_MISSING"
      );
    }
    if (
      dregg.status === "attached-unverified" &&
      (!dregg.receipt || typeof dregg.receipt !== "object")
    ) {
      throw new CharacterPackError(
        "An attached DREGG receipt must include its public receipt fields.",
        "DREGG_RECEIPT_MISSING"
      );
    }
  }

  if (manifest.production !== undefined) {
    const production = manifest.production;
    if (
      production?.strategy !== "bitmap-first" ||
      !["bitmap-turnaround", "rig-planning", "vectorization", "animation"].includes(
        production?.phase
      ) ||
      production?.sourcePolicy !== "source-faithful-bitmap" ||
      ![
        "all-required-views-approved",
        "all-required-poses-approved"
      ].includes(production?.vectorization?.unlockWhen) ||
      !["blocked", "ready", "complete"].includes(production?.vectorization?.status) ||
      !Array.isArray(production?.requiredViews) ||
      production.requiredViews.length === 0
    ) {
      throw new CharacterPackError(
        "The bitmap-first production declaration is invalid.",
        "PRODUCTION_INVALID"
      );
    }

    const viewIds = new Set();
    const poseById = new Map((manifest.poses ?? []).map((pose) => [pose.id, pose]));
    const poseIds = new Set(poseById.keys());
    if (production.turnaroundAssetDirectory !== undefined) {
      assertSafePath(production.turnaroundAssetDirectory);
    }
    for (const view of production.requiredViews) {
      if (
        !/^[a-z][a-z0-9-]*$/.test(view?.id ?? "") ||
        viewIds.has(view.id) ||
        typeof view.label !== "string" ||
        view.label.length === 0 ||
        typeof view.facingDegrees !== "number" ||
        view.facingDegrees < 0 ||
        view.facingDegrees >= 360 ||
        !["planned", "draft", "review", "approved"].includes(view.status)
      ) {
        throw new CharacterPackError(
          "A bitmap turnaround view is malformed or duplicated.",
          "PRODUCTION_VIEW_INVALID"
        );
      }
      if (view.status === "approved" && !poseIds.has(view.pose)) {
        throw new CharacterPackError(
          `Approved bitmap view ${view.id} must reference a declared pose.`,
          "PRODUCTION_POSE_MISSING"
        );
      }
      if (
        view.status === "approved" &&
        production.turnaroundAssetDirectory &&
        !poseById
          .get(view.pose)
          ?.asset.startsWith(`${production.turnaroundAssetDirectory}/`)
      ) {
        throw new CharacterPackError(
          `Approved bitmap view ${view.id} is outside the turnaround pose directory.`,
          "PRODUCTION_POSE_DIRECTORY_INVALID"
        );
      }
      viewIds.add(view.id);
    }

    const turnaroundSets = production.turnaroundSets ?? [];
    if (!Array.isArray(turnaroundSets)) {
      throw new CharacterPackError(
        "Turnaround sets must be an array.",
        "TURNAROUND_SET_INVALID"
      );
    }
    const turnaroundSetIds = new Set();
    const assignedTurnaroundViews = new Set();
    const viewById = new Map(
      production.requiredViews.map((view) => [view.id, view])
    );
    for (const turnaroundSet of turnaroundSets) {
      const expectedViewCount =
        Number.isSafeInteger(turnaroundSet?.incrementDegrees) &&
        turnaroundSet.incrementDegrees > 0 &&
        360 % turnaroundSet.incrementDegrees === 0
          ? 360 / turnaroundSet.incrementDegrees
          : 0;
      if (
        !/^[a-z][a-z0-9-]*$/.test(turnaroundSet?.id ?? "") ||
        turnaroundSetIds.has(turnaroundSet.id) ||
        typeof turnaroundSet.label !== "string" ||
        turnaroundSet.label.length === 0 ||
        !["standing", "seated"].includes(turnaroundSet.poseMode) ||
        !Number.isSafeInteger(turnaroundSet.startDegrees) ||
        turnaroundSet.startDegrees < 0 ||
        turnaroundSet.startDegrees >= 360 ||
        expectedViewCount === 0 ||
        (turnaroundSet.positiveDirection !== undefined &&
          !["screen-right", "screen-left", "viewer-orbit-right"].includes(
            turnaroundSet.positiveDirection
          )) ||
        !Array.isArray(turnaroundSet.viewIds) ||
        turnaroundSet.viewIds.length !== expectedViewCount
      ) {
        throw new CharacterPackError(
          "A turnaround set is malformed or duplicated.",
          "TURNAROUND_SET_INVALID"
        );
      }

      turnaroundSet.viewIds.forEach((viewId, index) => {
        const view = viewById.get(viewId);
        const expectedAngle =
          (turnaroundSet.startDegrees +
            index * turnaroundSet.incrementDegrees) %
          360;
        if (
          !view ||
          assignedTurnaroundViews.has(viewId) ||
          view.facingDegrees !== expectedAngle
        ) {
          throw new CharacterPackError(
            `Turnaround set ${turnaroundSet.id} must reference one unique view at every declared angle.`,
            "TURNAROUND_SET_VIEW_INVALID"
          );
        }
        assignedTurnaroundViews.add(viewId);
      });
      turnaroundSetIds.add(turnaroundSet.id);
    }

    const animationSets = production.animationSets ?? [];
    if (!Array.isArray(animationSets)) {
      throw new CharacterPackError(
        "Bitmap animation sets must be an array.",
        "ANIMATION_SET_INVALID"
      );
    }

    const animationSetIds = new Set();
    const animationPoseIds = new Set();
    for (const animationSet of animationSets) {
      if (
        !/^[a-z][a-z0-9-]*$/.test(animationSet?.id ?? "") ||
        animationSetIds.has(animationSet.id) ||
        typeof animationSet.label !== "string" ||
        animationSet.label.length === 0 ||
        typeof animationSet.assetDirectory !== "string" ||
        animationSet.assetDirectory.length === 0 ||
        !Number.isSafeInteger(animationSet.minPoses) ||
        !Number.isSafeInteger(animationSet.maxPoses) ||
        !Number.isSafeInteger(animationSet.targetPoses) ||
        animationSet.minPoses < 1 ||
        animationSet.minPoses > animationSet.targetPoses ||
        animationSet.targetPoses > animationSet.maxPoses ||
        !["loop", "once"].includes(animationSet.playback) ||
        !Array.isArray(animationSet.poseIds) ||
        animationSet.poseIds.length !== animationSet.targetPoses
      ) {
        throw new CharacterPackError(
          "A bitmap animation set is malformed or duplicated.",
          "ANIMATION_SET_INVALID"
        );
      }
      assertSafePath(animationSet.assetDirectory);
      if (animationSet.direction !== undefined) {
        const direction = animationSet.direction;
        if (
          !["left", "right", "forward", "backward"].includes(direction?.id) ||
          typeof direction.facingDegrees !== "number" ||
          direction.facingDegrees < 0 ||
          direction.facingDegrees >= 360 ||
          typeof direction.travelVector?.x !== "number" ||
          direction.travelVector.x < -1 ||
          direction.travelVector.x > 1 ||
          typeof direction.travelVector?.y !== "number" ||
          direction.travelVector.y < -1 ||
          direction.travelVector.y > 1 ||
          (direction.travelVector.x === 0 && direction.travelVector.y === 0)
        ) {
          throw new CharacterPackError(
            "Animation direction metadata is invalid.",
            "ANIMATION_DIRECTION_INVALID"
          );
        }
      }

      const localPoseIds = new Set();
      for (const poseId of animationSet.poseIds) {
        if (
          !/^[a-z][a-z0-9-]*$/.test(poseId ?? "") ||
          localPoseIds.has(poseId) ||
          animationPoseIds.has(poseId)
        ) {
          throw new CharacterPackError(
            "Animation pose ids must be valid and globally unique.",
            "ANIMATION_POSE_INVALID"
          );
        }
        const authoredPose = poseById.get(poseId);
        if (
          authoredPose &&
          !authoredPose.asset.startsWith(`${animationSet.assetDirectory}/`)
        ) {
          throw new CharacterPackError(
            `Animation pose ${poseId} is outside its declared animation-set directory.`,
            "ANIMATION_POSE_DIRECTORY_INVALID"
          );
        }
        localPoseIds.add(poseId);
        animationPoseIds.add(poseId);
      }
      animationSetIds.add(animationSet.id);
    }

    if (
      animationSets.length > 0 &&
      production.vectorization.unlockWhen !== "all-required-poses-approved"
    ) {
      throw new CharacterPackError(
        "Bitmap animation plans must keep vectorization gated on every required pose.",
        "ANIMATION_GATE_INVALID"
      );
    }

    const allViewsApproved = production.requiredViews.every(
      (view) => view.status === "approved"
    );
    const allAnimationPosesApproved = [...animationPoseIds].every((poseId) =>
      poseIds.has(poseId)
    );
    const vectorizationRequirementsMet =
      allViewsApproved &&
      (production.vectorization.unlockWhen === "all-required-views-approved" ||
        allAnimationPosesApproved);
    if (
      !vectorizationRequirementsMet &&
      production.vectorization.status !== "blocked"
    ) {
      throw new CharacterPackError(
        "Vectorization cannot unlock before every required bitmap pose is approved.",
        "VECTORIZATION_GATE_INVALID"
      );
    }
  }

  if (manifest.adapterTargets !== undefined) {
    if (!Array.isArray(manifest.adapterTargets)) {
      throw new CharacterPackError(
        "Adapter targets must be an array.",
        "ADAPTER_TARGET_INVALID"
      );
    }
    const targetIds = new Set();
    for (const target of manifest.adapterTargets) {
      if (
        !/^[a-z][a-z0-9-]*$/.test(target?.id ?? "") ||
        targetIds.has(target.id) ||
        !/^[A-Z][A-Za-z0-9]*Adapter$/.test(target.className ?? "") ||
        !/^[0-9]+\.[0-9]+\.[0-9]+$/.test(target.version ?? "") ||
        !["available", "planned", "blocked-license"].includes(target.status) ||
        !["builtin", "optional", "external"].includes(target.inclusion) ||
        typeof target.enabledByDefault !== "boolean" ||
        !["free", "free-runtime", "paid-license"].includes(target.cost) ||
        typeof target.runtimeLicense !== "string" ||
        target.runtimeLicense.length === 0 ||
        !Array.isArray(target.requires)
      ) {
        throw new CharacterPackError(
          "An adapter target is malformed or duplicated.",
          "ADAPTER_TARGET_INVALID"
        );
      }
      if (
        target.cost === "paid-license" &&
        (target.enabledByDefault ||
          target.inclusion !== "external" ||
          target.status !== "blocked-license")
      ) {
        throw new CharacterPackError(
          "Paid adapter targets must remain disabled and externally supplied.",
          "ADAPTER_LICENSE_INVALID"
        );
      }
      targetIds.add(target.id);
    }
  }

  if (!manifest.entrypoints || typeof manifest.entrypoints !== "object") {
    throw new CharacterPackError("Manifest entrypoints are missing.");
  }

  for (const path of Object.values(manifest.entrypoints)) {
    assertSafePath(path);
  }

  if (packTypeOf(manifest) === "object") {
    validateObjectPack(manifest, seenPaths);
  }

  if (manifest.runtime?.renderMode === "sprite") {
    if (!Array.isArray(manifest.poses) || manifest.poses.length === 0) {
      throw new CharacterPackError(
        "Bitmap packs must declare at least one pose.",
        "POSE_MISSING"
      );
    }
    for (const pose of manifest.poses) {
      assertSafePath(pose.asset);
      if (!seenPaths.has(pose.asset)) {
        throw new CharacterPackError(
          `Pose ${String(pose.id)} references an undeclared asset.`,
          "POSE_ASSET_MISSING"
        );
      }
      if (pose.source !== undefined) {
        assertSafePath(pose.source);
        if (!seenPaths.has(pose.source)) {
          throw new CharacterPackError(
            `Pose ${String(pose.id)} references an undeclared source.`,
            "POSE_SOURCE_MISSING"
          );
        }
      }
    }

    if (manifest.animations !== undefined && !Array.isArray(manifest.animations)) {
      throw new CharacterPackError(
        "Bitmap animations must be an array.",
        "BITMAP_ANIMATION_INVALID"
      );
    }
    const animationIds = new Set();
    const declaredPoseIds = new Set(manifest.poses.map((pose) => pose.id));
    for (const animation of manifest.animations ?? []) {
      if (animation.kind === undefined) {
        continue;
      }
      if (
        animation.kind !== "frame-sequence" ||
        !/^[a-z][a-z0-9-]*$/.test(animation.id ?? "") ||
        animationIds.has(animation.id) ||
        typeof animation.label !== "string" ||
        animation.label.length === 0 ||
        !Number.isSafeInteger(animation.durationMs) ||
        animation.durationMs < 16 ||
        animation.durationMs > 120000 ||
        typeof animation.loop !== "boolean" ||
        !Array.isArray(animation.frames) ||
        animation.frames.length < 2 ||
        animation.frames.length > 128
      ) {
        throw new CharacterPackError(
          "A bitmap frame-sequence animation is malformed or duplicated.",
          "BITMAP_ANIMATION_INVALID"
        );
      }

      let frameDuration = 0;
      for (const frame of animation.frames) {
        if (
          !/^[a-z][a-z0-9-]*$/.test(frame?.poseId ?? "") ||
          !declaredPoseIds.has(frame.poseId) ||
          !Number.isSafeInteger(frame.durationMs) ||
          frame.durationMs < 16 ||
          frame.durationMs > 120000
        ) {
          throw new CharacterPackError(
            `Bitmap animation ${animation.id} has an invalid frame.`,
            "BITMAP_ANIMATION_INVALID"
          );
        }
        frameDuration += frame.durationMs;
      }
      if (frameDuration !== animation.durationMs) {
        throw new CharacterPackError(
          `Bitmap animation ${animation.id} duration does not match its frames.`,
          "BITMAP_ANIMATION_DURATION_INVALID"
        );
      }
      animationIds.add(animation.id);
    }
  }

  if (
    ["skeletal-2d", "hybrid-2d"].includes(manifest.runtime?.renderMode) &&
    (!manifest.entrypoints.rig || !manifest.entrypoints.animations)
  ) {
    throw new CharacterPackError(
      "Animated vector packs must declare rig and animation entrypoints.",
      "RUNTIME_ENTRYPOINT_MISSING"
    );
  }
}

export async function verifyCreatorSignature(manifest) {
  const signature = manifest.creator?.signature;
  if (!signature) {
    return {
      status: "unsigned",
      label: "Creator signature not configured"
    };
  }

  if (signature.algorithm !== "Ed25519") {
    throw new CharacterPackError(
      `Unsupported signature algorithm ${signature.algorithm}.`,
      "SIGNATURE_UNSUPPORTED"
    );
  }

  try {
    const publicKey = await globalThis.crypto.subtle.importKey(
      "raw",
      decodeBase64Url(signature.publicKey),
      "Ed25519",
      false,
      ["verify"]
    );
    const valid = await globalThis.crypto.subtle.verify(
      "Ed25519",
      publicKey,
      decodeBase64Url(signature.value),
      encoder.encode(signingPayload(manifest))
    );

    if (!valid) {
      throw new CharacterPackError(
        "Creator signature does not match this pack version.",
        "SIGNATURE_INVALID"
      );
    }

    return {
      status: "verified",
      label: `Signed by ${manifest.creator.displayName}`
    };
  } catch (error) {
    if (error instanceof CharacterPackError) {
      throw error;
    }
    throw new CharacterPackError(
      `Creator signature could not be verified: ${error.message}`,
      "SIGNATURE_UNAVAILABLE"
    );
  }
}

export async function verifyPack(manifest, resolveAsset, options = {}) {
  validateManifestShape(manifest);

  const canonicalTable =
    manifest.integrity.canonicalization === "character-pack-file-table-v2"
      ? canonicalFileTableV2(manifest.files)
      : canonicalFileTable(manifest.files);
  const declaredRoot = await digestForAlgorithm(
    manifest.integrity.algorithm,
    canonicalTable
  );
  if (declaredRoot !== manifest.integrity.contentRoot) {
    throw new CharacterPackError(
      "The manifest file table does not match its content root.",
      "CONTENT_ROOT_INVALID"
    );
  }

  if (manifest.integrity.legacy) {
    const legacyRoot = await sha256(canonicalFileTable(manifest.files));
    if (legacyRoot !== manifest.integrity.legacy.contentRoot) {
      throw new CharacterPackError(
        "The SHA-256 compatibility root is invalid.",
        "LEGACY_ROOT_INVALID"
      );
    }
  }

  let proofStatus = {
    statement: "legacy",
    dregg: {
      status: "not-declared",
      label: "No DREGG envelope"
    },
    authenticity: {
      status: "classical",
      label: "Legacy signature policy"
    }
  };
  if (manifest.proofs) {
    const descriptorDigest = await blake3(canonicalPackDescriptor(manifest));
    if (descriptorDigest !== manifest.proofs.statement.descriptor.value) {
      throw new CharacterPackError(
        "The BLAKE3 pack descriptor commitment is invalid.",
        "PACK_DESCRIPTOR_INVALID"
      );
    }
    const statementDigest = await blake3(canonicalProofStatement(manifest));
    if (statementDigest !== manifest.proofs.statement.digest) {
      throw new CharacterPackError(
        "The BLAKE3 proof statement digest is invalid.",
        "PROOF_STATEMENT_DIGEST_INVALID"
      );
    }
    proofStatus = {
      statement: "verified",
      dregg: {
        status: manifest.proofs.dregg.status,
        label:
          manifest.proofs.dregg.status === "unanchored"
            ? "DREGG envelope ready · receipt pending"
            : "DREGG receipt attached · verifier pending"
      },
      authenticity: {
        status: manifest.proofs.authenticity?.status ?? "unsigned",
        label:
          manifest.proofs.authenticity?.status === "unsigned"
            ? "PQ signature slot ready · unsigned"
            : "PQ signature attached · verifier pending"
      }
    };
  }

  const assetResults = new Array(manifest.files.length);
  const checks = new Array(manifest.files.length);
  const totalBytes = manifest.files.reduce((total, file) => total + file.bytes, 0);
  const requestedConcurrency = Number(options.concurrency ?? 8);
  const concurrency = Math.max(
    1,
    Math.min(
      manifest.files.length,
      12,
      Number.isSafeInteger(requestedConcurrency) ? requestedConcurrency : 8
    )
  );
  let nextFileIndex = 0;
  let verifiedCount = 0;
  let verifiedBytes = 0;
  let verificationError = null;

  const verifyFile = async (file, index) => {
    const resolved = await resolveAsset(file.path);
    const bytes = await asArrayBuffer(resolved);

    if (bytes.byteLength !== file.bytes) {
      throw new CharacterPackError(
        `${file.path} has ${bytes.byteLength} bytes; expected ${file.bytes}.`,
        "ASSET_SIZE_INVALID"
      );
    }

    const declaredDigests = file.digests ?? {
      "sha2-256": file.sha256
    };
    const verifiedDigests = {};
    for (const [algorithm, expectedDigest] of Object.entries(declaredDigests)) {
      const actualDigest = await digestForAlgorithm(algorithm, bytes);
      if (actualDigest !== expectedDigest) {
        throw new CharacterPackError(
          `${file.path} failed ${algorithm} verification.`,
          "ASSET_HASH_INVALID"
        );
      }
      verifiedDigests[algorithm] = actualDigest;
    }

    assetResults[index] = new Blob([bytes], { type: file.mediaType });
    checks[index] = {
      path: file.path,
      bytes: file.bytes,
      algorithm: manifest.integrity.algorithm,
      digest:
        verifiedDigests[manifest.integrity.algorithm] ??
        verifiedDigests["sha2-256"],
      digests: verifiedDigests,
      sha256: verifiedDigests["sha2-256"],
      status: "verified"
    };
    verifiedCount += 1;
    verifiedBytes += file.bytes;
    options.onProgress?.({
      path: file.path,
      verified: verifiedCount,
      total: manifest.files.length,
      verifiedBytes,
      totalBytes
    });
  };

  const verifyNext = async () => {
    while (!verificationError) {
      const index = nextFileIndex;
      nextFileIndex += 1;
      if (index >= manifest.files.length) return;

      try {
        await verifyFile(manifest.files[index], index);
      } catch (error) {
        verificationError ??= error;
      }
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => verifyNext()));
  if (verificationError) throw verificationError;

  const assets = new Map(
    manifest.files.map((file, index) => [file.path, assetResults[index]])
  );

  for (const [name, path] of Object.entries(manifest.entrypoints)) {
    if (!assets.has(path)) {
      throw new CharacterPackError(
        `${name} entrypoint is not present in the file table.`,
        "ENTRYPOINT_MISSING"
      );
    }
  }

  const signature = await verifyCreatorSignature(manifest);

  return {
    key: `${manifest.id}@${manifest.version}`,
    manifest,
    assets,
    checks,
    signature,
    proofs: proofStatus,
    verifiedAt: new Date().toISOString()
  };
}

export async function loadBundledPack(manifestUrl, options = {}) {
  const response = await fetch(manifestUrl, { cache: "no-store" });
  if (!response.ok) {
    throw new CharacterPackError(`Unable to load ${manifestUrl}.`, "MANIFEST_UNAVAILABLE");
  }

  const manifest = await response.json();
  const base = new URL(".", new URL(manifestUrl, window.location.href));
  validateManifestShape(manifest);
  options.onManifest?.(manifest);

  return verifyPack(manifest, async (path) => {
    assertSafePath(path);
    const assetUrl = new URL(path, base);
    assetUrl.searchParams.set("characterPackRoot", manifest.integrity.contentRoot);
    const assetResponse = await fetch(assetUrl, { cache: "force-cache" });
    if (!assetResponse.ok) {
      throw new CharacterPackError(`Unable to load ${path}.`, "ASSET_UNAVAILABLE");
    }
    return assetResponse.arrayBuffer();
  }, options);
}

export async function loadPackFromFiles(fileList) {
  const files = [...fileList];
  const manifestFile = files.find((file) => {
    const relative = file.webkitRelativePath || file.name;
    return relative === "manifest.json" || relative.endsWith("/manifest.json");
  });

  if (!manifestFile) {
    throw new CharacterPackError("The selected folder does not contain manifest.json.");
  }

  const manifestRelativePath = manifestFile.webkitRelativePath || manifestFile.name;
  const prefix = manifestRelativePath.slice(0, -"manifest.json".length);
  const byPath = new Map();

  for (const file of files) {
    const relative = file.webkitRelativePath || file.name;
    if (relative.startsWith(prefix)) {
      byPath.set(relative.slice(prefix.length), file);
    }
  }

  const manifest = JSON.parse(await manifestFile.text());
  return verifyPack(manifest, async (path) => {
    const file = byPath.get(path);
    if (!file) {
      throw new CharacterPackError(`Selected folder is missing ${path}.`);
    }
    return file;
  });
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("character-kit", 1);

    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains("packs")) {
        database.createObjectStore("packs", { keyPath: "key" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function databaseRequest(mode, operation) {
  return openDatabase().then(
    (database) =>
      new Promise((resolve, reject) => {
        const transaction = database.transaction("packs", mode);
        const store = transaction.objectStore("packs");
        const request = operation(store);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
        transaction.oncomplete = () => database.close();
      })
  );
}

export async function installPack(pack) {
  const assets = [...pack.assets].map(([path, blob]) => ({ path, blob }));
  await databaseRequest("readwrite", (store) =>
    store.put({
      key: pack.key,
      manifest: pack.manifest,
      assets,
      installedAt: new Date().toISOString()
    })
  );
}

export async function listInstalledPacks() {
  const records = await databaseRequest("readonly", (store) => store.getAll());
  return records.sort((left, right) => left.manifest.name.localeCompare(right.manifest.name));
}

export async function uninstallPack(key) {
  await databaseRequest("readwrite", (store) => store.delete(key));
}

export async function loadInstalledPack(key) {
  const record = await databaseRequest("readonly", (store) => store.get(key));
  if (!record) {
    throw new CharacterPackError(`Installed pack ${key} was not found.`);
  }

  const byPath = new Map(record.assets.map((asset) => [asset.path, asset.blob]));
  return verifyPack(record.manifest, async (path) => byPath.get(path));
}
