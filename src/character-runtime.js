import { CharacterPackError } from "./character-pack.js";

const allowedSvgElements = new Set([
  "svg",
  "g",
  "path",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
  "title",
  "desc"
]);

const allowedAnimationProperties = new Set(["transform", "opacity"]);
const safeIdentifier = /^[a-zA-Z][a-zA-Z0-9_-]*$/;

function runtimeError(message, code = "RUNTIME_INVALID") {
  return new CharacterPackError(message, code);
}

function emit(target, type, detail) {
  target.dispatchEvent(new CustomEvent(type, { detail }));
}

async function readJsonAsset(pack, path) {
  const blob = pack.assets.get(path);
  if (!blob) {
    throw runtimeError(`Runtime asset ${path} is missing.`, "RUNTIME_ASSET_MISSING");
  }

  try {
    return JSON.parse(await blob.text());
  } catch {
    throw runtimeError(`Runtime asset ${path} is not valid JSON.`, "RUNTIME_ASSET_INVALID");
  }
}

export function validateRig(rig) {
  if (!rig || typeof rig !== "object" || !Array.isArray(rig.bones) || rig.bones.length === 0) {
    throw runtimeError("The vector rig must declare at least one bone.", "RIG_INVALID");
  }

  if (rig.bones.length > 256) {
    throw runtimeError("The vector rig exceeds the 256-bone safety limit.", "RIG_TOO_LARGE");
  }

  const ids = new Set();
  for (const bone of rig.bones) {
    if (!safeIdentifier.test(bone.id) || !safeIdentifier.test(bone.element)) {
      throw runtimeError("Rig bone identifiers must be simple local identifiers.", "RIG_INVALID");
    }
    if (ids.has(bone.id)) {
      throw runtimeError(`Rig bone ${bone.id} is declared more than once.`, "RIG_INVALID");
    }
    if (
      !Array.isArray(bone.pivot) ||
      bone.pivot.length !== 2 ||
      bone.pivot.some((value) => typeof value !== "number" || value < 0 || value > 100)
    ) {
      throw runtimeError(`Rig bone ${bone.id} has an invalid pivot.`, "RIG_INVALID");
    }
    ids.add(bone.id);
  }

  for (const bone of rig.bones) {
    if (bone.parent !== null && !ids.has(bone.parent)) {
      throw runtimeError(`Rig bone ${bone.id} references missing parent ${bone.parent}.`, "RIG_INVALID");
    }
  }

  if (!ids.has(rig.root)) {
    throw runtimeError(`Rig root ${rig.root} is not declared.`, "RIG_INVALID");
  }

  return rig;
}

export function validateAnimationLibrary(library, rig) {
  if (!library || typeof library !== "object" || !Array.isArray(library.clips)) {
    throw runtimeError("The animation library must contain clips.", "ANIMATION_INVALID");
  }

  if (library.clips.length > 128) {
    throw runtimeError("The animation library exceeds the 128-clip safety limit.", "ANIMATION_TOO_LARGE");
  }

  const boneIds = new Set(rig.bones.map((bone) => bone.id));
  const clipIds = new Set();

  for (const clip of library.clips) {
    if (!safeIdentifier.test(clip.id) || clipIds.has(clip.id)) {
      throw runtimeError(`Animation clip ${String(clip.id)} has an invalid id.`, "ANIMATION_INVALID");
    }
    if (!Number.isFinite(clip.durationMs) || clip.durationMs < 16 || clip.durationMs > 120000) {
      throw runtimeError(`Animation clip ${clip.id} has an invalid duration.`, "ANIMATION_INVALID");
    }
    if (!Array.isArray(clip.tracks) || clip.tracks.length > 256) {
      throw runtimeError(`Animation clip ${clip.id} has invalid tracks.`, "ANIMATION_INVALID");
    }

    for (const track of clip.tracks) {
      if (!boneIds.has(track.target)) {
        throw runtimeError(
          `Animation clip ${clip.id} targets missing bone ${track.target}.`,
          "ANIMATION_INVALID"
        );
      }
      if (!Array.isArray(track.keyframes) || track.keyframes.length < 2 || track.keyframes.length > 64) {
        throw runtimeError(
          `Animation track ${clip.id}/${track.target} has invalid keyframes.`,
          "ANIMATION_INVALID"
        );
      }

      for (const keyframe of track.keyframes) {
        if (
          typeof keyframe.offset !== "number" ||
          keyframe.offset < 0 ||
          keyframe.offset > 1
        ) {
          throw runtimeError(
            `Animation track ${clip.id}/${track.target} has an invalid offset.`,
            "ANIMATION_INVALID"
          );
        }

        const properties = Object.keys(keyframe).filter((property) => property !== "offset");
        if (
          properties.length === 0 ||
          properties.some((property) => !allowedAnimationProperties.has(property))
        ) {
          throw runtimeError(
            `Animation track ${clip.id}/${track.target} uses unsupported properties.`,
            "ANIMATION_INVALID"
          );
        }
      }
    }

    clipIds.add(clip.id);
  }

  return library;
}

export function sanitizeVectorSvg(source) {
  const documentNode = new DOMParser().parseFromString(source, "image/svg+xml");
  const parseError = documentNode.querySelector("parsererror");
  if (parseError) {
    throw runtimeError("The vector asset is not valid SVG.", "VECTOR_INVALID");
  }

  const svg = documentNode.documentElement;
  if (svg.localName !== "svg") {
    throw runtimeError("The vector asset must have an SVG root.", "VECTOR_INVALID");
  }

  for (const element of [svg, ...svg.querySelectorAll("*")]) {
    if (!allowedSvgElements.has(element.localName)) {
      throw runtimeError(
        `SVG element <${element.localName}> is not allowed in a character pack.`,
        "VECTOR_UNSAFE"
      );
    }

    for (const attribute of [...element.attributes]) {
      const name = attribute.name.toLowerCase();
      const value = attribute.value.toLowerCase();
      if (
        name.startsWith("on") ||
        name === "href" ||
        name === "xlink:href" ||
        name === "style" ||
        value.includes("javascript:") ||
        value.includes("url(")
      ) {
        throw runtimeError(
          `SVG attribute ${attribute.name} is not allowed in a character pack.`,
          "VECTOR_UNSAFE"
        );
      }
    }
  }

  svg.removeAttribute("width");
  svg.removeAttribute("height");
  svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
  svg.classList.add("runtime-character-svg");
  return svg;
}

export class BaseCharacter extends EventTarget {
  constructor({ pack, container }) {
    super();
    if (!pack || !container) {
      throw runtimeError("A character requires a verified pack and mount container.");
    }

    this.pack = pack;
    this.container = container;
    this.state = "created";
    this.speed = 1;
    this.currentClipId = null;
    this.animations = [];
  }

  get classChain() {
    return ["BaseCharacter"];
  }

  get availableAnimations() {
    return [];
  }

  async mount() {
    throw runtimeError("BaseCharacter.mount() must be implemented by an adapter.");
  }

  play() {
    throw runtimeError("BaseCharacter.play() must be implemented by an adapter.");
  }

  setPose() {
    throw runtimeError(
      "This character adapter does not support direct pose selection.",
      "POSE_SELECTION_UNSUPPORTED"
    );
  }

  pause() {
    for (const animation of this.animations) animation.pause();
    this.state = "paused";
    emit(this, "statechange", this.snapshot());
  }

  resume() {
    for (const animation of this.animations) animation.play();
    this.state = "playing";
    emit(this, "statechange", this.snapshot());
  }

  setSpeed(multiplier) {
    const speed = Number(multiplier);
    if (!Number.isFinite(speed) || speed < 0.25 || speed > 2) {
      throw runtimeError("Character speed must be between 0.25 and 2.");
    }

    this.speed = speed;
    for (const animation of this.animations) animation.playbackRate = speed;
    emit(this, "statechange", this.snapshot());
  }

  snapshot() {
    return {
      state: this.state,
      speed: this.speed,
      clip: this.currentClipId,
      classChain: this.classChain
    };
  }

  dispose() {
    for (const animation of this.animations) animation.cancel();
    this.animations = [];
    this.container.replaceChildren();
    this.state = "disposed";
    emit(this, "statechange", this.snapshot());
  }
}

export function validatePoseManifest(manifest) {
  if (!Array.isArray(manifest.poses) || manifest.poses.length === 0) {
    throw runtimeError("A bitmap character must declare at least one pose.", "POSE_INVALID");
  }

  const ids = new Set();
  for (const pose of manifest.poses) {
    if (
      !safeIdentifier.test(pose.id) ||
      ids.has(pose.id) ||
      typeof pose.label !== "string" ||
      typeof pose.asset !== "string"
    ) {
      throw runtimeError("Bitmap pose identifiers and assets must be valid.", "POSE_INVALID");
    }
    if (
      !Array.isArray(pose.anchor) ||
      pose.anchor.length !== 2 ||
      pose.anchor.some((value) => typeof value !== "number" || value < 0 || value > 1)
    ) {
      throw runtimeError(`Bitmap pose ${pose.id} has an invalid anchor.`, "POSE_INVALID");
    }
    if (
      !Number.isSafeInteger(pose.dimensions?.width) ||
      pose.dimensions.width < 1 ||
      !Number.isSafeInteger(pose.dimensions?.height) ||
      pose.dimensions.height < 1
    ) {
      throw runtimeError(`Bitmap pose ${pose.id} has invalid dimensions.`, "POSE_INVALID");
    }
    ids.add(pose.id);
  }

  return manifest.poses;
}

export function validateBitmapAnimationClips(manifest) {
  const poses = new Set((manifest.poses ?? []).map((pose) => pose.id));
  const clips = (manifest.animations ?? []).filter(
    (clip) => clip.kind === "frame-sequence"
  );
  const clipIds = new Set();

  for (const clip of clips) {
    if (
      !safeIdentifier.test(clip.id) ||
      clipIds.has(clip.id) ||
      typeof clip.label !== "string" ||
      clip.label.length === 0 ||
      !Number.isSafeInteger(clip.durationMs) ||
      clip.durationMs < 16 ||
      clip.durationMs > 120000 ||
      typeof clip.loop !== "boolean" ||
      !Array.isArray(clip.frames) ||
      clip.frames.length < 2 ||
      clip.frames.length > 128
    ) {
      throw runtimeError(
        "A bitmap frame-sequence clip is malformed or duplicated.",
        "BITMAP_ANIMATION_INVALID"
      );
    }

    let declaredDuration = 0;
    for (const frame of clip.frames) {
      if (
        !safeIdentifier.test(frame?.poseId) ||
        !poses.has(frame.poseId) ||
        !Number.isSafeInteger(frame.durationMs) ||
        frame.durationMs < 16 ||
        frame.durationMs > 120000
      ) {
        throw runtimeError(
          `Bitmap animation ${clip.id} has an invalid frame.`,
          "BITMAP_ANIMATION_INVALID"
        );
      }
      declaredDuration += frame.durationMs;
    }

    if (declaredDuration !== clip.durationMs) {
      throw runtimeError(
        `Bitmap animation ${clip.id} duration does not match its frames.`,
        "BITMAP_ANIMATION_DURATION_INVALID"
      );
    }
    clipIds.add(clip.id);
  }

  return clips;
}

class FrameSequenceController {
  constructor({ frames, loop, playbackRate = 1, onFrame, onFinish }) {
    this.frames = frames;
    this.loop = loop;
    this.onFrame = onFrame;
    this.onFinish = onFinish;
    this.index = 0;
    this.remainingMs = frames[0].durationMs;
    this.rate = playbackRate;
    this.timer = null;
    this.startedAt = null;
    this.running = false;
    this.started = false;
    this.cancelled = false;
  }

  get playbackRate() {
    return this.rate;
  }

  set playbackRate(value) {
    if (this.running) {
      this.#captureElapsed();
      this.rate = value;
      this.#schedule();
      return;
    }
    this.rate = value;
  }

  play() {
    if (this.cancelled || this.running) return;
    if (!this.started) {
      this.started = true;
      this.onFrame(this.frames[this.index], this.index);
    }
    this.running = true;
    this.#schedule();
  }

  pause() {
    if (!this.running) return;
    this.#captureElapsed();
    this.running = false;
  }

  cancel() {
    clearTimeout(this.timer);
    this.timer = null;
    this.running = false;
    this.cancelled = true;
  }

  #now() {
    return globalThis.performance?.now?.() ?? Date.now();
  }

  #captureElapsed() {
    clearTimeout(this.timer);
    this.timer = null;
    if (this.startedAt !== null) {
      const elapsed = (this.#now() - this.startedAt) * this.rate;
      this.remainingMs = Math.max(0, this.remainingMs - elapsed);
    }
    this.startedAt = null;
  }

  #schedule() {
    this.startedAt = this.#now();
    this.timer = setTimeout(
      () => this.#advance(),
      Math.max(0, this.remainingMs / this.rate)
    );
  }

  #advance() {
    this.timer = null;
    this.startedAt = null;
    this.index += 1;

    if (this.index >= this.frames.length) {
      if (!this.loop) {
        this.index = this.frames.length - 1;
        this.remainingMs = 0;
        this.running = false;
        this.onFinish();
        return;
      }
      this.index = 0;
    }

    this.remainingMs = this.frames[this.index].durationMs;
    this.onFrame(this.frames[this.index], this.index);
    this.#schedule();
  }
}

export class BitmapPoseCharacter extends BaseCharacter {
  constructor(options) {
    super(options);
    this.preloadAnimations = options.preloadAnimations !== false;
    this.poses =
      Array.isArray(this.pack.manifest.poses) && this.pack.manifest.poses.length > 0
        ? validatePoseManifest(this.pack.manifest)
        : [
            {
              id: "legacy-preview",
              label: "Legacy model-sheet preview",
              asset: this.pack.manifest.entrypoints.preview,
              anchor: [0.5, 1],
              dimensions: null,
              background: "opaque"
            }
          ];
    this.library = validateBitmapAnimationClips(this.pack.manifest);
    this.currentPose = this.poses[0];
    this.image = null;
    this.objectUrls = new Map();
  }

  get classChain() {
    return ["BaseCharacter", "BitmapPoseCharacter"];
  }

  get availableAnimations() {
    return this.library;
  }

  #getPose(poseId) {
    const pose = this.poses.find((candidate) => candidate.id === poseId);
    if (!pose) {
      throw runtimeError(`Bitmap pose ${poseId} is not available.`, "POSE_MISSING");
    }
    return pose;
  }

  #getPoseUrl(pose) {
    if (this.objectUrls.has(pose.id)) {
      return this.objectUrls.get(pose.id);
    }

    const asset = this.pack.assets.get(pose.asset);
    if (!asset || !["image/png", "image/webp"].includes(asset.type)) {
      throw runtimeError(
        `Bitmap pose ${pose.id} must resolve to a PNG or WebP asset.`,
        "BITMAP_MISSING"
      );
    }
    const url = URL.createObjectURL(asset);
    this.objectUrls.set(pose.id, url);
    return url;
  }

  async #preloadAnimationFrames() {
    const poseIds = new Set(
      this.library.flatMap((clip) => clip.frames.map((frame) => frame.poseId))
    );
    await Promise.all(
      [...poseIds].map(async (poseId) => {
        const pose = this.#getPose(poseId);
        const image = new Image();
        image.src = this.#getPoseUrl(pose);
        await image.decode();
        if (
          image.naturalWidth !== pose.dimensions.width ||
          image.naturalHeight !== pose.dimensions.height
        ) {
          throw runtimeError(
            `Bitmap dimensions do not match the ${pose.id} declaration.`,
            "BITMAP_DIMENSIONS_INVALID"
          );
        }
      })
    );
  }

  #renderPose(poseId) {
    const pose = this.#getPose(poseId);
    this.currentPose = pose;
    if (this.image) {
      this.image.src = this.#getPoseUrl(pose);
      this.image.alt = `${this.pack.manifest.name}, ${pose.label}`;
    }
  }

  setPose(poseId) {
    for (const animation of this.animations) animation.cancel();
    this.animations = [];
    this.currentClipId = null;
    this.#renderPose(poseId);
    this.state = "ready";
    emit(this, "posechange", this.snapshot());
    emit(this, "statechange", this.snapshot());
  }

  async mount() {
    const image = document.createElement("img");
    image.className = "runtime-character-bitmap";
    image.alt = `${this.pack.manifest.name}, ${this.currentPose.label}`;
    image.decoding = "async";

    await new Promise((resolve, reject) => {
      image.addEventListener("load", resolve, { once: true });
      image.addEventListener(
        "error",
        () => reject(runtimeError("The bitmap pose could not be decoded.", "BITMAP_INVALID")),
        { once: true }
      );
      image.src = this.#getPoseUrl(this.currentPose);
    });

    if (
      this.currentPose.dimensions &&
      (image.naturalWidth !== this.currentPose.dimensions.width ||
        image.naturalHeight !== this.currentPose.dimensions.height)
    ) {
      throw runtimeError(
        `Bitmap dimensions do not match the ${this.currentPose.id} declaration.`,
        "BITMAP_DIMENSIONS_INVALID"
      );
    }

    if (!this.currentPose.dimensions) {
      this.currentPose = {
        ...this.currentPose,
        dimensions: {
          width: image.naturalWidth,
          height: image.naturalHeight
        }
      };
    }

    this.image = image;
    this.container.replaceChildren(image);
    if (this.preloadAnimations) await this.#preloadAnimationFrames();
    this.state = "ready";
    emit(this, "ready", this.snapshot());
    return this;
  }

  play(clipId) {
    const clip = this.library.find((candidate) => candidate.id === clipId);
    if (!clip) {
      if (this.library.length === 0) {
        throw runtimeError("This character version contains a static pose only.", "POSE_STATIC");
      }
      throw runtimeError(`Animation clip ${clipId} is not available.`, "CLIP_MISSING");
    }

    for (const animation of this.animations) animation.cancel();
    this.currentClipId = clip.id;
    this.state = "playing";
    const controller = new FrameSequenceController({
      frames: clip.frames,
      loop: clip.loop,
      playbackRate: this.speed,
      onFrame: (frame, index) => {
        this.#renderPose(frame.poseId);
        emit(this, "framechange", {
          clip: clip.id,
          pose: frame.poseId,
          frame: index + 1,
          frameCount: clip.frames.length
        });
        emit(this, "statechange", this.snapshot());
      },
      onFinish: () => {
        this.state = "ready";
        this.currentClipId = null;
        emit(this, "statechange", this.snapshot());
      }
    });
    this.animations = [controller];
    controller.play();
    emit(this, "statechange", this.snapshot());
  }

  snapshot() {
    const activeController = this.animations[0];
    return {
      ...super.snapshot(),
      pose: this.currentPose.id,
      dimensions: this.currentPose.dimensions,
      background: this.currentPose.background,
      frame:
        activeController instanceof FrameSequenceController
          ? activeController.index + 1
          : null,
      frameCount:
        activeController instanceof FrameSequenceController
          ? activeController.frames.length
          : null
    };
  }

  dispose() {
    for (const url of this.objectUrls.values()) URL.revokeObjectURL(url);
    this.objectUrls.clear();
    this.image = null;
    super.dispose();
  }
}

export class VectorCharacter extends BaseCharacter {
  constructor(options) {
    super(options);
    this.rig = null;
    this.library = null;
    this.svg = null;
    this.bones = new Map();
    this.highlightedBone = null;
  }

  get classChain() {
    return ["BaseCharacter", "VectorCharacter"];
  }

  get availableAnimations() {
    return this.library?.clips ?? [];
  }

  async mount() {
    const { preview, rig, animations } = this.pack.manifest.entrypoints;
    if (!rig || !animations) {
      throw runtimeError(
        "A vector character requires rig and animation entrypoints.",
        "RUNTIME_ENTRYPOINT_MISSING"
      );
    }

    const vectorBlob = this.pack.assets.get(preview);
    if (!vectorBlob || vectorBlob.type !== "image/svg+xml") {
      throw runtimeError("The vector preview entrypoint must be an SVG asset.", "VECTOR_MISSING");
    }

    this.rig = validateRig(await readJsonAsset(this.pack, rig));
    this.library = validateAnimationLibrary(
      await readJsonAsset(this.pack, animations),
      this.rig
    );
    const parsedSvg = sanitizeVectorSvg(await vectorBlob.text());
    this.svg = document.importNode(parsedSvg, true);
    this.container.replaceChildren(this.svg);

    const elementsById = new Map(
      [...this.svg.querySelectorAll("[id]")].map((element) => [element.id, element])
    );
    for (const bone of this.rig.bones) {
      const element = elementsById.get(bone.element);
      if (!element) {
        throw runtimeError(
          `Vector asset is missing rig element #${bone.element}.`,
          "RIG_ELEMENT_MISSING"
        );
      }
      element.style.transformBox = "fill-box";
      element.style.transformOrigin = `${bone.pivot[0]}% ${bone.pivot[1]}%`;
      element.dataset.runtimeBone = bone.id;
      this.bones.set(bone.id, element);
    }

    this.state = "ready";
    emit(this, "ready", this.snapshot());
    return this;
  }

  play(clipId) {
    const clip = this.library?.clips.find((candidate) => candidate.id === clipId);
    if (!clip) {
      throw runtimeError(`Animation clip ${clipId} is not available.`, "CLIP_MISSING");
    }

    for (const animation of this.animations) animation.cancel();
    this.animations = clip.tracks.map((track) => {
      const element = this.bones.get(track.target);
      const animation = element.animate(track.keyframes, {
        duration: clip.durationMs,
        iterations: clip.loop ? Infinity : 1,
        easing: clip.easing ?? "linear",
        fill: clip.loop ? "none" : "forwards"
      });
      animation.playbackRate = this.speed;
      return animation;
    });

    this.currentClipId = clip.id;
    this.state = "playing";
    emit(this, "statechange", this.snapshot());
  }

  highlightBone(boneId) {
    if (this.highlightedBone) {
      this.bones.get(this.highlightedBone)?.classList.remove("is-highlighted");
    }
    this.highlightedBone = boneId;
    this.bones.get(boneId)?.classList.add("is-highlighted");
    emit(this, "bonechange", { bone: boneId });
  }
}

export class StarlightCatCharacter extends VectorCharacter {
  get classChain() {
    return ["BaseCharacter", "VectorCharacter", "StarlightCatCharacter"];
  }

  async mount() {
    await super.mount();
    this.play("idle");
    return this;
  }
}

export class StarlightCatPose extends BitmapPoseCharacter {
  get classChain() {
    return ["BaseCharacter", "BitmapPoseCharacter", "StarlightCatPose"];
  }
}

export class CharacterAdapter {
  constructor({ id, version, renderModes }) {
    if (
      !safeIdentifier.test(id) ||
      typeof version !== "string" ||
      version.length === 0 ||
      !Array.isArray(renderModes) ||
      renderModes.length === 0
    ) {
      throw runtimeError("An adapter must declare an id, version, and render modes.");
    }

    this.id = id;
    this.version = version;
    this.renderModes = Object.freeze([...renderModes]);
  }

  supports(manifest) {
    const declaredAdapter = manifest?.runtime?.adapter;
    return (
      declaredAdapter?.id === this.id &&
      declaredAdapter?.version === this.version &&
      this.renderModes.includes(manifest.runtime.renderMode)
    );
  }

  create() {
    throw runtimeError(
      "CharacterAdapter.create() must be implemented by an engine adapter.",
      "ADAPTER_ABSTRACT"
    );
  }
}

export class WebBitmapAdapter extends CharacterAdapter {
  constructor() {
    super({
      id: "web-bitmap",
      version: "0.1.0",
      renderModes: ["sprite", "model-sheet"]
    });
  }

  create(pack, container, options = {}) {
    if (!this.supports(pack?.manifest)) {
      throw runtimeError(
        "The web bitmap adapter does not support this pack declaration.",
        "ADAPTER_UNSUPPORTED"
      );
    }
    if (pack.manifest.id === "character-kit.starlight-cat") {
      return new StarlightCatPose({ pack, container, ...options });
    }
    return new BitmapPoseCharacter({ pack, container, ...options });
  }
}

function createVectorRuntime(pack, container) {
  if (pack.manifest.id === "character-kit.starlight-cat") {
    return new StarlightCatCharacter({ pack, container });
  }
  return new VectorCharacter({ pack, container });
}

export class WebRigAdapter extends CharacterAdapter {
  constructor() {
    super({
      id: "web-rig",
      version: "0.1.0",
      renderModes: ["skeletal-2d", "hybrid-2d"]
    });
  }

  create(pack, container) {
    if (!this.supports(pack?.manifest)) {
      throw runtimeError(
        "The free web rig adapter does not support this pack declaration.",
        "ADAPTER_UNSUPPORTED"
      );
    }
    return createVectorRuntime(pack, container);
  }
}

export class WebVectorAdapter extends CharacterAdapter {
  constructor() {
    super({
      id: "web-vector",
      version: "0.1.0",
      renderModes: ["skeletal-2d", "hybrid-2d"]
    });
  }

  create(pack, container) {
    if (!this.supports(pack?.manifest)) {
      throw runtimeError(
        "The web vector adapter does not support this pack declaration.",
        "ADAPTER_UNSUPPORTED"
      );
    }
    return createVectorRuntime(pack, container);
  }
}

export const installedAdapters = Object.freeze([
  new WebBitmapAdapter(),
  new WebRigAdapter(),
  new WebVectorAdapter()
]);

export function createCharacter(pack, container, options = {}) {
  const declaration = pack?.manifest?.runtime?.adapter;
  const adapter = installedAdapters.find((candidate) => candidate.supports(pack?.manifest));
  if (adapter) {
    return adapter.create(pack, container, options);
  }
  throw runtimeError(
    `No local adapter implements ${declaration?.id ?? "unknown"}@${
      declaration?.version ?? "unknown"
    } for ${pack?.manifest?.runtime?.renderMode ?? "unknown"}.`,
    "ADAPTER_UNSUPPORTED"
  );
}
