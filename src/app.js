import { BUNDLED_EXAMPLE } from "./bundled-example.js";
import {
  CharacterPackError,
  installPack,
  listInstalledPacks,
  loadBundledPack,
  loadInstalledPack,
  loadPackFromFiles,
  packTypeOf,
  uninstallPack
} from "./character-pack.js";
import { createCharacter } from "./character-runtime.js";
import { BitmapGameDemo } from "./bitmap-game-demo.js";
import { InteractableObjectRuntime } from "./object-runtime.js";
import {
  assertCollectionMember,
  loadBundledCatalog,
  loadBundledCollection
} from "./pack-catalog.js";

const elements = {
  animationControls: document.querySelector("#animation-controls"),
  animationDraftSets: document.querySelector("#animation-draft-sets"),
  animationPlay: document.querySelector("#animation-play"),
  animationRestart: document.querySelector("#animation-restart"),
  animationSpeed: document.querySelector("#animation-speed"),
  animationDraftStatus: document.querySelector("#animation-draft-status"),
  animationDraftTitle: document.querySelector("#animation-draft-title"),
  animationPlanSummary: document.querySelector("#animation-plan-summary"),
  animationSets: document.querySelector("#animation-sets"),
  assetChecks: document.querySelector("#asset-checks"),
  assetSummary: document.querySelector("#asset-summary"),
  adapterSelectionSummary: document.querySelector("#adapter-selection-summary"),
  adapterTargets: document.querySelector("#adapter-targets"),
  bundledPacks: document.querySelector("#bundled-packs"),
  characterMount: document.querySelector("#character-mount"),
  characterName: document.querySelector("#character-name"),
  characterVersion: document.querySelector("#character-version"),
  classChain: document.querySelector("#runtime-class-chain"),
  contentHash: document.querySelector("#content-hash"),
  contentHashButton: document.querySelector("#copy-hash"),
  contractAdapter: document.querySelector("#contract-adapter"),
  collectionStatus: document.querySelector("#collection-status"),
  creatorStatus: document.querySelector("#creator-status"),
  descriptorHash: document.querySelector("#descriptor-hash"),
  dreggStatus: document.querySelector("#dregg-status"),
  gameDemo: document.querySelector("#bitmap-game-demo"),
  fileInput: document.querySelector("#pack-input"),
  importButton: document.querySelector("#import-pack"),
  installButton: document.querySelector("#install-pack"),
  installedList: document.querySelector("#installed-list"),
  loadBundledButton: document.querySelector("#load-bundled"),
  objectActorLevel: document.querySelector("#object-actor-level"),
  objectActorLevelOutput: document.querySelector("#object-actor-level-output"),
  objectActorPermissions: document.querySelector("#object-actor-permissions"),
  objectCallResult: document.querySelector("#object-call-result"),
  objectContractPanel: document.querySelector("#object-contract-panel"),
  objectInteractionList: document.querySelector("#object-interaction-list"),
  objectVisualTabs: document.querySelector("#object-visual-tabs"),
  packSize: document.querySelector("#pack-size"),
  poseAlpha: document.querySelector("#pose-alpha"),
  poseDimensions: document.querySelector("#pose-dimensions"),
  poseLabel: document.querySelector("#pose-label"),
  pqStatus: document.querySelector("#pq-status"),
  progressBar: document.querySelector("#readiness-progress"),
  progressLabel: document.querySelector("#readiness-label"),
  productionGate: document.querySelector("#production-gate"),
  productionProgress: document.querySelector("#production-progress"),
  productionProgressLabel: document.querySelector("#production-progress-label"),
  rootStatus: document.querySelector("#root-status"),
  rootSource: document.querySelector("#root-source"),
  stageMode: document.querySelector("#stage-mode"),
  statementHash: document.querySelector("#statement-hash"),
  turnaroundAngle: document.querySelector("#turnaround-angle"),
  turnaroundConvention: document.querySelector("#turnaround-convention"),
  turnaroundImage: document.querySelector("#turnaround-image"),
  turnaroundLabel: document.querySelector("#turnaround-viewer-title"),
  turnaroundNext: document.querySelector("#turnaround-next"),
  turnaroundPrevious: document.querySelector("#turnaround-previous"),
  turnaroundSetControls: document.querySelector("#turnaround-set-controls"),
  turnaroundThumbnails: document.querySelector("#turnaround-thumbnails"),
  turnaroundToggle: document.querySelector("#turnaround-toggle"),
  runtimeAdapter: document.querySelector("#runtime-adapter"),
  runtimeClip: document.querySelector("#runtime-clip"),
  runtimeFrame: document.querySelector("#runtime-frame"),
  runtimeState: document.querySelector("#runtime-state"),
  stage: document.querySelector("#stage"),
  stageHint: document.querySelector("#stage-hint"),
  stageToolbarLabel: document.querySelector("#stage-toolbar-label"),
  statusLive: document.querySelector("#status-live"),
  storageHint: document.querySelector("#storage-hint"),
  viewPlan: document.querySelector("#view-plan")
};

let currentPack = null;
let currentCharacter = null;
let currentGameDemo = null;
let gameDemoObserver = null;
let currentObject = null;
let bundledCatalog = null;
let bundledCollection = null;
let selectedBundledPackId = BUNDLED_EXAMPLE.packId;
let turnaroundTimer = null;
let turnaroundViews = [];
let turnaroundSets = [];
let activeTurnaroundSetId = null;
let turnaroundRotation = [];
let turnaroundIndex = 0;
let turnaroundPlaying = false;
let loadSequence = 0;
let lastProgressAnnouncement = -1;
const turnaroundObjectUrls = new Map();
const draftObjectUrls = new Map();
const turnaroundButtons = new Map();
const turnaroundSetButtons = new Map();
const bundledPackButtons = new Map();
const selectedAdapterTargets = new Set();
const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

function setStatus(message, tone = "neutral") {
  if (elements.statusLive.textContent === message && elements.statusLive.dataset.tone === tone) {
    return;
  }
  elements.statusLive.textContent = message;
  elements.statusLive.dataset.tone = tone;
}

function bundledPackEntry() {
  return bundledCatalog?.packs.find((pack) => pack.id === selectedBundledPackId) ?? null;
}

function bundledManifestUrl(entry = bundledPackEntry()) {
  return entry ? `./packs/${entry.manifest}` : BUNDLED_EXAMPLE.manifestUrl;
}

function bundledObjectEntries() {
  return (bundledCatalog?.packs ?? []).filter(
    (entry) =>
      entry.packType === "object" &&
      (!bundledCollection || entry.collection === bundledCollection.id)
  );
}

async function loadGameObjectPack(entry) {
  const pack = await loadBundledPack(`./packs/${entry.manifest}`);
  if (entry.collection && bundledCollection?.id === entry.collection) {
    assertCollectionMember(bundledCollection, pack.manifest);
  }
  return pack;
}

function updateBundledPackBrowser() {
  const selected = bundledPackEntry();
  for (const [id, button] of bundledPackButtons) {
    button.setAttribute("aria-pressed", String(id === selectedBundledPackId));
  }
  elements.loadBundledButton.textContent = selected ? `Load ${selected.name}` : "Load selected pack";
}

function renderBundledPackBrowser() {
  elements.bundledPacks.replaceChildren();
  bundledPackButtons.clear();
  for (const entry of bundledCatalog?.packs ?? []) {
    const button = document.createElement("button");
    const name = document.createElement("strong");
    const type = document.createElement("span");
    button.type = "button";
    button.dataset.packId = entry.id;
    button.setAttribute("aria-pressed", String(entry.id === selectedBundledPackId));
    name.textContent = entry.name;
    type.textContent = entry.packType;
    button.append(name, type);
    button.addEventListener("click", () => {
      selectedBundledPackId = entry.id;
      updateBundledPackBrowser();
      setStatus(`${entry.name} selected. Choose Load to verify and open it.`, "neutral");
    });
    bundledPackButtons.set(entry.id, button);
    elements.bundledPacks.append(button);
  }
  updateBundledPackBrowser();
}

async function initializeBundledCatalog() {
  try {
    bundledCatalog = await loadBundledCatalog("./packs/catalog.json");
    if (!bundledCatalog.packs.some((entry) => entry.id === selectedBundledPackId)) {
      selectedBundledPackId = (bundledCatalog.packs.find((entry) => entry.packType === "character")
        ?? bundledCatalog.packs[0])?.id;
    }
    const collectionEntry = bundledCatalog.collections.find(
      (entry) => entry.id === bundledPackEntry()?.collection
    );
    if (collectionEntry) {
      bundledCollection = await loadBundledCollection(
        `./packs/${collectionEntry.manifest}`
      );
      elements.collectionStatus.textContent = `${bundledCollection.members.length} packs · member table checked`;
    } else {
      elements.collectionStatus.textContent = `${bundledCatalog.packs.length} standalone packs`;
    }
    renderBundledPackBrowser();
  } catch (error) {
    elements.collectionStatus.textContent = "Catalog unavailable";
    setStatus(`Pack catalog unavailable: ${error.message}`, "error");
  }
}

function objectActorContext() {
  return {
    level: Number(elements.objectActorLevel.value),
    permissions: elements.objectActorPermissions.value
      .split(",")
      .map((permission) => permission.trim())
      .filter(Boolean)
  };
}

function inputEditor(interaction) {
  const fields = document.createElement("div");
  fields.className = "object-interaction-card__inputs";
  const controls = new Map();
  for (const [name, property] of Object.entries(interaction.input?.properties ?? {})) {
    const label = document.createElement("label");
    const text = document.createElement("span");
    const input = property.enum ? document.createElement("select") : document.createElement("input");
    text.textContent = name;
    input.dataset.interactionInput = name;
    if (property.enum) {
      for (const value of property.enum) {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = value;
        input.append(option);
      }
    } else {
      input.type = property.type === "number" ? "number" : "text";
      input.placeholder = property.type ?? "value";
    }
    label.append(text, input);
    fields.append(label);
    controls.set(name, input);
  }
  return {
    element: fields,
    value: () =>
      Object.fromEntries(
        [...controls].map(([name, input]) => [
          name,
          input.type === "number" ? Number(input.value) : input.value
        ])
      )
  };
}

function renderObjectInteractions() {
  if (!currentObject) return;
  const offers = currentObject.describeInteractions(objectActorContext());
  elements.objectActorLevelOutput.value = elements.objectActorLevel.value;
  elements.objectActorLevelOutput.textContent = elements.objectActorLevel.value;
  elements.objectInteractionList.replaceChildren();

  for (const interaction of offers) {
    const card = document.createElement("article");
    const heading = document.createElement("header");
    const title = document.createElement("div");
    const label = document.createElement("strong");
    const id = document.createElement("code");
    const status = document.createElement("span");
    const description = document.createElement("p");
    const requirements = document.createElement("p");
    const call = document.createElement("code");
    const invoke = document.createElement("button");
    const editor = inputEditor(interaction);

    card.className = "object-interaction-card";
    card.dataset.status = interaction.status;
    label.textContent = interaction.label;
    id.textContent = interaction.qualifiedId;
    status.className = "state-pill";
    status.dataset.state = interaction.status === "available" ? "verified" : "pending";
    status.textContent = `${interaction.status} · tier ${interaction.tier}`;
    title.append(label, id);
    heading.append(title, status);
    description.textContent = interaction.description;
    requirements.className = "object-interaction-card__requirements";
    requirements.textContent = interaction.requirements.length
      ? interaction.requirements
          .map((requirement) =>
            requirement.type === "level"
              ? `Unlocks at level ${requirement.required}`
              : `Requires ${requirement.permission}`
          )
          .join(" · ")
      : "Callable by the current actor context";
    call.className = "object-interaction-card__call";
    call.textContent = `invokeInteraction("${interaction.qualifiedId}", input)`;
    invoke.type = "button";
    invoke.textContent = "Invoke through WASM";
    invoke.disabled = interaction.status !== "available";
    invoke.addEventListener("click", () => {
      const outcome = currentObject.invokeInteraction(
        interaction.qualifiedId,
        editor.value(),
        objectActorContext()
      );
      elements.objectCallResult.textContent = JSON.stringify(outcome, null, 2);
      renderObjectInteractions();
    });
    card.append(heading, description, requirements, editor.element, call, invoke);
    elements.objectInteractionList.append(card);
  }
}

async function showObjectVisual(visualId) {
  if (!currentObject || !currentPack) return;
  const visual = await currentObject.setVisual(visualId);
  for (const [id, button] of objectVisualButtons) {
    button.setAttribute("aria-pressed", String(id === visual.id));
  }
  const blob = currentPack.assets.get(visual.asset);
  const previous = turnaroundObjectUrls.get("object-preview");
  if (previous) URL.revokeObjectURL(previous);
  const url = URL.createObjectURL(blob);
  turnaroundObjectUrls.set("object-preview", url);
  elements.turnaroundImage.src = url;
  elements.turnaroundImage.alt = `${currentPack.manifest.name}, ${visual.label}`;
  elements.turnaroundLabel.textContent = visual.label;
  elements.turnaroundAngle.textContent = "ObjectPack visual";
  elements.poseLabel.textContent = visual.label;
  elements.poseDimensions.textContent = `${visual.dimensions.width} × ${visual.dimensions.height} px`;
  elements.poseAlpha.textContent = "RGBA · transparent";
}

const objectVisualButtons = new Map();

function renderObjectContractPanel(pack) {
  elements.objectContractPanel.hidden = false;
  elements.objectVisualTabs.replaceChildren();
  objectVisualButtons.clear();
  for (const visual of pack.manifest.object.visuals) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = visual.label ?? visual.id;
    button.setAttribute("aria-pressed", String(visual.id === currentObject.currentVisualId));
    button.addEventListener("click", () => showObjectVisual(visual.id));
    objectVisualButtons.set(visual.id, button);
    elements.objectVisualTabs.append(button);
  }
  renderObjectInteractions();
}

function hideObjectContractPanel() {
  elements.objectContractPanel.hidden = true;
  elements.objectInteractionList.replaceChildren();
  elements.objectVisualTabs.replaceChildren();
  objectVisualButtons.clear();
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(2)} MB`;
}

function shortenHash(hash) {
  return `${hash.slice(0, 12)}…${hash.slice(-10)}`;
}

function clearTurnaroundViewer() {
  clearInterval(turnaroundTimer);
  turnaroundTimer = null;
  turnaroundPlaying = false;
  turnaroundViews = [];
  turnaroundSets = [];
  activeTurnaroundSetId = null;
  turnaroundRotation = [];
  turnaroundIndex = 0;
  turnaroundButtons.clear();
  turnaroundSetButtons.clear();
  for (const url of turnaroundObjectUrls.values()) URL.revokeObjectURL(url);
  turnaroundObjectUrls.clear();
  elements.turnaroundSetControls.replaceChildren();
  elements.turnaroundThumbnails.replaceChildren();
  elements.turnaroundImage.removeAttribute("src");
}

function setTurnaroundPlaying(playing) {
  clearInterval(turnaroundTimer);
  turnaroundTimer = null;
  turnaroundPlaying = Boolean(playing && turnaroundRotation.length > 1);
  elements.turnaroundToggle.textContent = turnaroundPlaying ? "Pause 360" : "Rotate 360";
  elements.turnaroundToggle.setAttribute("aria-pressed", String(turnaroundPlaying));
  if (turnaroundPlaying) {
    turnaroundTimer = setInterval(() => {
      showTurnaroundView(turnaroundIndex + 1);
    }, 900);
  }
}

function showTurnaroundView(index) {
  if (turnaroundRotation.length === 0) return;
  turnaroundIndex =
    ((index % turnaroundRotation.length) + turnaroundRotation.length) %
    turnaroundRotation.length;
  const view = turnaroundRotation[turnaroundIndex];
  const activeSet = turnaroundSets.find((set) => set.id === activeTurnaroundSetId);
  elements.turnaroundImage.src = view.url;
  elements.turnaroundImage.alt = `${currentPack.manifest.name}, ${view.label} standalone pose`;
  elements.turnaroundLabel.textContent = `${view.label} · ${view.status}`;
  elements.turnaroundAngle.textContent = `${view.facingDegrees}° · ${
    activeSet?.poseMode ?? "pose"
  }`;
  for (const [id, button] of turnaroundButtons) {
    button.setAttribute("aria-current", String(id === view.id));
  }
}

function showStandaloneTurnaround(view) {
  setTurnaroundPlaying(false);
  const rotationIndex = turnaroundRotation.findIndex((candidate) => candidate.id === view.id);
  if (rotationIndex >= 0) {
    showTurnaroundView(rotationIndex);
    return;
  }
  elements.turnaroundImage.src = view.url;
  elements.turnaroundImage.alt = `${currentPack.manifest.name}, ${view.label} standalone pose`;
  elements.turnaroundLabel.textContent = view.label;
  elements.turnaroundAngle.textContent = `${view.facingDegrees}° · standalone`;
  for (const [id, button] of turnaroundButtons) {
    button.setAttribute("aria-current", String(id === view.id));
  }
}

function selectTurnaroundSet(setId, autoplay = true) {
  const nextSet = turnaroundSets.find((set) => set.id === setId);
  if (!nextSet) return;

  setTurnaroundPlaying(false);
  activeTurnaroundSetId = nextSet.id;
  elements.turnaroundConvention.textContent =
    nextSet.positiveDirection === "viewer-orbit-right"
      ? "0° front · + angles: viewer orbits right · 90° nose screen-left"
      : nextSet.positiveDirection === "screen-left"
        ? "0° front · positive angles turn screen-left"
        : "0° front · positive angles turn screen-right";
  turnaroundRotation = [...nextSet.views];
  turnaroundIndex = 0;
  turnaroundButtons.clear();
  elements.turnaroundThumbnails.replaceChildren();

  for (const [id, button] of turnaroundSetButtons) {
    button.setAttribute("aria-pressed", String(id === activeTurnaroundSetId));
  }

  for (const view of turnaroundRotation) {
    const button = document.createElement("button");
    const image = document.createElement("img");
    const label = document.createElement("span");
    button.type = "button";
    button.dataset.viewId = view.id;
    button.dataset.status = view.status;
    button.setAttribute(
      "aria-label",
      `Show ${nextSet.label.toLowerCase()} ${view.facingDegrees} degree pose, ${view.status}`
    );
    button.setAttribute("aria-current", "false");
    image.src = view.url;
    image.alt = "";
    image.width = 512;
    image.height = 512;
    label.textContent = `${view.facingDegrees}°`;
    button.append(image, label);
    button.addEventListener("click", () => showStandaloneTurnaround(view));
    turnaroundButtons.set(view.id, button);
    elements.turnaroundThumbnails.append(button);
  }

  const enabled = turnaroundRotation.length > 1;
  elements.turnaroundPrevious.disabled = !enabled;
  elements.turnaroundNext.disabled = !enabled;
  elements.turnaroundToggle.disabled = !enabled;
  showTurnaroundView(0);
  setTurnaroundPlaying(autoplay && enabled);
}

function renderTurnaroundViewer(pack) {
  clearTurnaroundViewer();
  const { manifest } = pack;
  const poseById = new Map((manifest.poses ?? []).map((pose) => [pose.id, pose]));
  const declaredViews = (manifest.production?.requiredViews ?? [])
    .filter((view) => view.status !== "planned" && poseById.has(view.pose))
    .map((view) => ({ ...view, pose: poseById.get(view.pose) }));

  if (declaredViews.length === 0) {
    const fallbackPose = manifest.poses?.[0];
    const asset = fallbackPose?.asset ?? manifest.entrypoints.preview;
    declaredViews.push({
      id: fallbackPose?.id ?? "preview",
      label: fallbackPose?.label ?? "Pack preview",
      facingDegrees: fallbackPose?.facingDegrees ?? 0,
      status: "approved",
      pose: fallbackPose ?? { asset }
    });
  }

  turnaroundViews = declaredViews.map((view) => {
    const asset = pack.assets.get(view.pose.asset);
    const url = URL.createObjectURL(asset);
    turnaroundObjectUrls.set(view.id, url);
    return { ...view, url };
  });
  const viewById = new Map(turnaroundViews.map((view) => [view.id, view]));
  turnaroundSets = (manifest.production?.turnaroundSets ?? [])
    .map((set) => ({
      ...set,
      views: set.viewIds.map((viewId) => viewById.get(viewId)).filter(Boolean)
    }))
    .filter((set) => set.views.length > 0);

  if (turnaroundSets.length === 0) {
    const standingViews = turnaroundViews.filter((view) => view.id !== "front-seated");
    turnaroundSets = [
      {
        id: "turnaround",
        label: "Turnaround",
        poseMode: "standing",
        views: standingViews.length > 0 ? standingViews : turnaroundViews
      }
    ];
  }

  for (const set of turnaroundSets) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = `${set.label} · ${set.views.length} poses`;
    button.setAttribute("aria-pressed", "false");
    button.addEventListener("click", () => selectTurnaroundSet(set.id));
    turnaroundSetButtons.set(set.id, button);
    elements.turnaroundSetControls.append(button);
  }

  selectTurnaroundSet(turnaroundSets[0].id, !prefersReducedMotion.matches);
}

function selectRuntimePose(poseId, context = "Authored pose") {
  if (!currentCharacter || !currentPack?.manifest.poses?.some((pose) => pose.id === poseId)) {
    return;
  }
  try {
    currentCharacter.setPose(poseId);
    const pose = currentPack.manifest.poses.find((candidate) => candidate.id === poseId);
    setStatus(`${context} · ${pose.label} displayed in the production preview.`, "success");
  } catch (error) {
    setStatus(`Could not preview ${poseId}: ${error.message}`, "error");
  }
}

function selectAnimationSet(animationSet, authoredPoseIds) {
  if (!currentCharacter || authoredPoseIds.length === 0) return;
  const clip = currentCharacter.availableAnimations.find(
    (candidate) => candidate.id === animationSet.id
  );
  if (clip) {
    currentCharacter.play(clip.id);
    setStatus(`${clip.label} selected from the production map and playing.`, "success");
    return;
  }
  selectRuntimePose(
    authoredPoseIds[0],
    `${animationSet.label} · timing not authored, showing pose 01`
  );
}

function getAnimationPoseStats(manifest) {
  const authoredPoseIds = new Set((manifest.poses ?? []).map((pose) => pose.id));
  const animationSets = manifest.production?.animationSets ?? [];
  const total = animationSets.reduce(
    (count, animationSet) => count + animationSet.poseIds.length,
    0
  );
  const authored = animationSets.reduce(
    (count, animationSet) =>
      count +
      animationSet.poseIds.filter((poseId) => authoredPoseIds.has(poseId)).length,
    0
  );
  const maximum = animationSets.reduce(
    (count, animationSet) => count + animationSet.maxPoses,
    0
  );

  return { animationSets, authoredPoseIds, authored, total, maximum };
}

function renderChecks(pack) {
  elements.assetChecks.replaceChildren();
  const verifiedBytes = pack.checks.reduce((total, check) => total + check.bytes, 0);
  elements.assetSummary.textContent = `${pack.checks.length}/${pack.manifest.files.length} files · ${formatBytes(
    verifiedBytes
  )}`;

  for (const check of pack.checks) {
    const row = document.createElement("li");
    const mark = document.createElement("span");
    const details = document.createElement("span");
    const path = document.createElement("strong");
    const metadata = document.createElement("small");

    mark.className = "asset-check__mark";
    mark.setAttribute("aria-hidden", "true");
    mark.textContent = "✓";
    path.textContent = check.path;
    metadata.textContent = `${formatBytes(check.bytes)} · ${check.algorithm} · ${shortenHash(
      check.digest
    )}`;
    details.append(path, metadata);
    row.append(mark, details);
    elements.assetChecks.append(row);
  }
}

function renderReadiness(manifest) {
  if (packTypeOf(manifest) === "object") {
    const interactionCount = manifest.interactions?.length ?? 0;
    elements.progressBar.style.setProperty("--progress", "100%");
    elements.progressLabel.textContent = `${interactionCount} disclosed interaction contract${
      interactionCount === 1 ? "" : "s"
    } · Object runtime ready`;
    elements.stageHint.textContent =
      "The bitmap visual, object state, unlock requirements, and declarative effects match this ObjectPack manifest.";
    return;
  }
  if (manifest.production) {
    const approvedViews = manifest.production.requiredViews.filter(
      (view) => view.status === "approved"
    ).length;
    const requiredViews = manifest.production.requiredViews.length;
    const animationStats = getAnimationPoseStats(manifest);
    const approved = approvedViews + animationStats.authored;
    const total = requiredViews + animationStats.total;
    elements.progressBar.style.setProperty("--progress", `${(approved / total) * 100}%`);
    elements.progressLabel.textContent = `${approved} of ${total} · Individual bitmap poses ready`;
    elements.stageHint.textContent =
      approved === total
        ? manifest.production.vectorization.status === "ready"
          ? "Every required bitmap pose is approved. Optional vector conversion is ready; the bitmap pack remains canonical."
          : "Every required bitmap pose is approved. The vector conversion gate may now open."
        : `Vectorization remains locked until ${total - approved} more source-faithful bitmap pose${
            total - approved === 1 ? " is" : "s are"
          } approved.`;
    return;
  }

  const stageIndex = {
    concept: 1,
    "runtime-art": 2,
    animated: 3
  }[manifest.runtime.stage] ?? 1;
  const labels = {
    concept: "1 of 3 · Concept verified",
    "runtime-art": "2 of 3 · Runtime art ready",
    animated: "3 of 3 · Motion pack ready"
  };
  const hints = {
    concept: "Next: separate the body into riggable layers and define attachment points.",
    "runtime-art": "Pose 01 is isolated. Next: approve this source-locked cutout, then add profile and rear poses.",
    animated: "Motion clips and adapter fixtures are available."
  };

  elements.progressBar.style.setProperty("--progress", `${(stageIndex / 3) * 100}%`);
  elements.progressLabel.textContent = labels[manifest.runtime.stage];
  elements.stageHint.textContent = hints[manifest.runtime.stage];
}

function renderAdapterSelection() {
  const selected = [...selectedAdapterTargets];
  elements.adapterSelectionSummary.textContent =
    selected.length === 0
      ? "No future export target selected. The verified bitmap pack remains unchanged."
      : `Planned export: ${selected.join(
          " + "
        )}. Runtime code stays host-supplied and outside the character pack.`;
}

function renderAnimationDraftLibrary(pack) {
  const { manifest } = pack;
  const poseById = new Map((manifest.poses ?? []).map((pose) => [pose.id, pose]));
  const sets = packTypeOf(manifest) === "character"
    ? manifest.production?.animationSets ?? []
    : [];
  elements.animationDraftSets.replaceChildren();
  elements.animationDraftTitle.textContent = `${sets.length} bitmap pose sets`;
  elements.animationDraftStatus.textContent = sets.length
    ? `${sets.reduce((total, set) => total + set.poseIds.length, 0)} poses · verified pack bytes`
    : "No animation pose sets declared";
  elements.animationDraftStatus.dataset.state = sets.length ? "verified" : "pending";

  for (const animationSet of sets) {
    const section = document.createElement("section");
    const heading = document.createElement("div");
    const title = document.createElement("div");
    const label = document.createElement("strong");
    const metadata = document.createElement("span");
    const count = document.createElement("span");
    const frames = document.createElement("div");
    section.className = "animation-draft-set";
    section.dataset.animationSet = animationSet.id;
    label.textContent = animationSet.label;
    metadata.textContent = `${animationSet.direction?.id ?? "undirected"} · ${animationSet.playback}`;
    count.textContent = `${animationSet.poseIds.length} pack poses`;
    heading.className = "animation-draft-set__heading";
    title.append(label, metadata);
    heading.append(title, count);
    frames.className = "animation-draft-frames";

    for (const poseId of animationSet.poseIds) {
      const pose = poseById.get(poseId);
      if (!pose || !pack.assets.has(pose.asset)) continue;
      const frame = document.createElement("article");
      const image = document.createElement("img");
      const copy = document.createElement("div");
      const id = document.createElement("code");
      const phase = document.createElement("span");
      image.alt = `${manifest.name} · ${pose.label}`;
      image.width = pose.dimensions.width;
      image.height = pose.dimensions.height;
      image.loading = "lazy";
      id.textContent = pose.id;
      phase.textContent = pose.label;
      copy.append(id, phase);
      frame.dataset.poseId = pose.id;
      frame.tabIndex = 0;
      frame.setAttribute("role", "button");
      frame.setAttribute("aria-label", `Preview pose ${pose.id}: ${pose.label}`);
      frame.addEventListener("click", () => selectRuntimePose(pose.id, `${animationSet.label} gallery`));
      frame.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          selectRuntimePose(pose.id, `${animationSet.label} gallery`);
        }
      });
      frame.append(image, copy);
      frames.append(frame);
    }
    section.append(heading, frames);
    elements.animationDraftSets.append(section);
  }
  elements.animationDraftSets.setAttribute("aria-busy", "false");
}

function bindVerifiedDraftImages(pack) {
  for (const url of draftObjectUrls.values()) URL.revokeObjectURL(url);
  draftObjectUrls.clear();
  if (packTypeOf(pack.manifest) !== "character") return;
  const poseById = new Map((pack.manifest.poses ?? []).map((pose) => [pose.id, pose]));
  for (const frame of elements.animationDraftSets.querySelectorAll("[data-pose-id]")) {
    const pose = poseById.get(frame.dataset.poseId);
    const blob = pose ? pack.assets.get(pose.asset) : null;
    const image = frame.querySelector("img");
    if (!blob || !image) continue;
    const url = URL.createObjectURL(blob);
    draftObjectUrls.set(pose.id, url);
    image.src = url;
  }
}

function renderProductionPlan(manifest) {
  elements.viewPlan.replaceChildren();
  elements.animationSets.replaceChildren();
  elements.adapterTargets.replaceChildren();
  selectedAdapterTargets.clear();

  const production = manifest.production;
  if (!production) {
    elements.productionProgressLabel.textContent = "Legacy pack · no bitmap gate";
    elements.productionProgress.style.setProperty("--progress", "0%");
    elements.productionGate.textContent = "Not declared";
    elements.productionGate.dataset.state = "pending";
    const item = document.createElement("li");
    item.className = "view-plan__empty";
    item.textContent = "This stored version predates the bitmap-first production contract.";
    elements.viewPlan.append(item);
    elements.animationPlanSummary.textContent =
      "This stored version does not declare individual animation pose sets.";
    const empty = document.createElement("p");
    empty.className = "animation-sets__empty";
    empty.textContent = "No animation production map declared.";
    elements.animationSets.append(empty);
  } else {
    const approvedViews = production.requiredViews.filter(
      (view) => view.status === "approved"
    ).length;
    const animationStats = getAnimationPoseStats(manifest);
    const approved = approvedViews + animationStats.authored;
    const total = production.requiredViews.length + animationStats.total;
    elements.productionProgressLabel.textContent = `${approved} / ${total} approved`;
    elements.productionProgress.style.setProperty(
      "--progress",
      `${(approved / total) * 100}%`
    );
    elements.productionGate.textContent =
      production.vectorization.status === "blocked"
        ? "Vector conversion locked"
        : `Vector conversion ${production.vectorization.status}`;
    elements.productionGate.dataset.state =
      production.vectorization.status === "blocked" ? "pending" : "verified";

    production.requiredViews.forEach((view, index) => {
      const item = document.createElement("li");
      const ordinal = document.createElement("span");
      const body = document.createElement("div");
      const label = document.createElement("strong");
      const metadata = document.createElement("small");
      const status = document.createElement("span");

      ordinal.className = "view-plan__ordinal";
      ordinal.textContent = String(index + 1).padStart(2, "0");
      label.textContent = view.label;
      metadata.textContent = `${view.facingDegrees}° · ${
        view.pose ? `pose ${view.pose}` : "bitmap not authored"
      }`;
      status.className = "view-plan__status";
      status.dataset.state = view.status;
      status.textContent = view.status;
      body.append(label, metadata);
      item.append(ordinal, body, status);
      if (view.pose) {
        item.classList.add("view-plan__item--interactive");
        item.tabIndex = 0;
        item.setAttribute("role", "button");
        item.setAttribute("aria-label", `Preview ${view.status} pose ${view.label}`);
        item.addEventListener("click", () =>
          selectRuntimePose(view.pose, "Turnaround production map")
        );
        item.addEventListener("keydown", (event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            selectRuntimePose(view.pose, "Turnaround production map");
          }
        });
      }
      elements.viewPlan.append(item);
    });

    if (animationStats.animationSets.length === 0) {
      elements.animationPlanSummary.textContent =
        "This pack version predates explicit animation pose sets.";
      const empty = document.createElement("p");
      empty.className = "animation-sets__empty";
      empty.textContent = "No animation production map declared.";
      elements.animationSets.append(empty);
    } else {
      elements.animationPlanSummary.textContent = `${
        animationStats.animationSets.length
      } sets · ${animationStats.authored} / ${
        animationStats.total
      } target poses authored · supported range ${animationStats.total}–${
        animationStats.maximum
      }`;

      for (const animationSet of animationStats.animationSets) {
        const authoredPoseIds = animationSet.poseIds.filter((poseId) =>
          animationStats.authoredPoseIds.has(poseId)
        );
        const authored = authoredPoseIds.length;
        const playable = (manifest.animations ?? []).some(
          (clip) => clip.kind === "frame-sequence" && clip.id === animationSet.id
        );
        const details = document.createElement("details");
        const summary = document.createElement("summary");
        const heading = document.createElement("span");
        const name = document.createElement("strong");
        const metadata = document.createElement("small");
        const count = document.createElement("span");
        const progress = document.createElement("div");
        const progressFill = document.createElement("span");
        const directory = document.createElement("code");
        const poses = document.createElement("ol");

        details.className = "animation-set";
        details.dataset.animationSet = animationSet.id;
        details.dataset.preview = playable
          ? "playable"
          : authored > 0
            ? "pose"
            : "planned";
        name.textContent = animationSet.label;
        const direction = animationSet.direction
          ? ` · direction ${animationSet.direction.id} · vector (${animationSet.direction.travelVector.x}, ${animationSet.direction.travelVector.y})`
          : "";
        metadata.textContent = `range ${animationSet.minPoses}–${
          animationSet.maxPoses
        } · target ${animationSet.targetPoses} · ${animationSet.playback}${direction}`;
        heading.append(name, metadata);
        count.textContent = `${authored} / ${animationSet.targetPoses}${
          playable ? " · playable" : ""
        }`;
        count.className = "animation-set__count";
        summary.append(heading, count);

        progress.className = "animation-set__progress";
        progress.style.setProperty(
          "--set-progress",
          `${(authored / animationSet.targetPoses) * 100}%`
        );
        progress.append(progressFill);

        directory.className = "animation-set__directory";
        directory.textContent = `${animationSet.assetDirectory}/`;

        poses.className = "animation-set__poses";
        animationSet.poseIds.forEach((poseId, index) => {
          const item = document.createElement("li");
          const ordinal = document.createElement("span");
          const id = document.createElement("code");
          const state = document.createElement("span");
          const isAuthored = animationStats.authoredPoseIds.has(poseId);

          ordinal.textContent = String(index + 1).padStart(2, "0");
          id.textContent = poseId;
          state.textContent = isAuthored ? "authored" : "planned";
          state.dataset.state = isAuthored ? "approved" : "planned";
          if (isAuthored) {
            item.classList.add("animation-set__pose--interactive");
            item.tabIndex = 0;
            item.setAttribute("role", "button");
            item.setAttribute("aria-label", `Preview authored pose ${poseId}`);
            item.addEventListener("click", () =>
              selectRuntimePose(poseId, `${animationSet.label} production map`)
            );
            item.addEventListener("keydown", (event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                selectRuntimePose(poseId, `${animationSet.label} production map`);
              }
            });
          }
          item.append(ordinal, id, state);
          poses.append(item);
        });

        details.addEventListener("toggle", () => {
          if (details.open) {
            selectAnimationSet(animationSet, authoredPoseIds);
          }
        });
        details.append(summary, progress, directory, poses);
        elements.animationSets.append(details);
      }
    }
  }

  const targets = manifest.adapterTargets ?? [];
  if (targets.length === 0) {
    const item = document.createElement("li");
    item.className = "adapter-target adapter-target--empty";
    item.textContent = "No future adapter targets declared by this pack version.";
    elements.adapterTargets.append(item);
  }

  for (const target of targets) {
    const item = document.createElement("li");
    const label = document.createElement("label");
    const input = document.createElement("input");
    const copy = document.createElement("span");
    const heading = document.createElement("span");
    const name = document.createElement("strong");
    const badge = document.createElement("small");
    const detail = document.createElement("small");
    const disabled = target.cost === "paid-license" || target.status === "blocked-license";

    item.className = "adapter-target";
    input.type = "checkbox";
    input.checked = target.enabledByDefault && !disabled;
    input.disabled = disabled;
    input.setAttribute("aria-label", `Include ${target.className} as an export target`);
    if (input.checked) selectedAdapterTargets.add(target.className);

    name.textContent = target.className;
    badge.className = "adapter-target__badge";
    badge.dataset.cost = target.cost;
    badge.textContent =
      target.cost === "free"
        ? "Free · native"
        : target.cost === "free-runtime"
          ? "Free runtime · MIT"
          : "Paid license · external";
    heading.append(name, badge);
    detail.textContent =
      disabled
        ? "Unavailable in the free build; no Spine runtime or export is bundled."
        : `${target.status} · ${target.requires.join(" · ")}`;
    copy.append(heading, detail);
    label.append(input, copy);
    item.append(label);
    elements.adapterTargets.append(item);

    input.addEventListener("change", () => {
      if (input.checked) {
        selectedAdapterTargets.add(target.className);
      } else {
        selectedAdapterTargets.delete(target.className);
      }
      renderAdapterSelection();
    });
  }
  renderAdapterSelection();
}

function renderRuntimeState(snapshot) {
  elements.runtimeState.textContent = snapshot.state;
  const availableAnimations = currentCharacter?.availableAnimations ?? [];
  const hasAnimations = availableAnimations.length > 0;
  const selectedClip = snapshot.clip
    ? availableAnimations.find((clip) => clip.id === snapshot.clip)
    : null;

  elements.animationControls.dataset.state = hasAnimations ? snapshot.state : "static";
  elements.animationPlay.disabled = !hasAnimations;
  elements.animationRestart.disabled = !hasAnimations;
  elements.animationSpeed.disabled = !hasAnimations;
  elements.animationSpeed.value = String(snapshot.speed);
  elements.animationPlay.textContent =
    snapshot.state === "playing"
      ? "Pause"
      : snapshot.state === "paused"
        ? "Resume"
        : "Play";
  elements.animationPlay.setAttribute(
    "aria-pressed",
    String(snapshot.state === "playing")
  );
  elements.runtimeClip.textContent = selectedClip?.label ?? "Standalone pose";
  elements.runtimeFrame.textContent =
    snapshot.frame && snapshot.frameCount
      ? `${snapshot.frame} / ${snapshot.frameCount}`
      : "—";

  document.querySelectorAll("[data-pose-id]").forEach((frame) => {
    frame.classList.toggle("is-runtime-frame", frame.dataset.poseId === snapshot.pose);
  });

  if (!snapshot.pose) return;
  const pose = currentPack.manifest.poses?.find((candidate) => candidate.id === snapshot.pose);
  elements.stageMode.textContent = selectedClip
    ? "Bitmap animation · frame sequence"
    : "Standalone bitmap pose · selected";
  elements.poseLabel.textContent = pose?.label ?? snapshot.pose;
  elements.poseDimensions.textContent = `${snapshot.dimensions.width} × ${snapshot.dimensions.height} px`;
  elements.poseAlpha.textContent =
    snapshot.background === "transparent" ? "RGBA · transparent" : "Opaque";
}

function clearScheduledGameDemo() {
  gameDemoObserver?.disconnect();
  gameDemoObserver = null;
  currentGameDemo?.dispose();
  currentGameDemo = null;
}

async function mountGameDemo(pack) {
  if (currentPack !== pack || currentGameDemo) return;
  elements.gameDemo.dataset.state = "loading";
  const gameStatus = elements.gameDemo.querySelector("[data-game-ui='status']");
  if (gameStatus) gameStatus.textContent = "Loading the Rust/WASM playground…";
  const demo = new BitmapGameDemo({
    pack,
    root: elements.gameDemo,
    objectPackEntries: bundledObjectEntries(),
    loadObjectPack: loadGameObjectPack
  });
  currentGameDemo = demo;
  try {
    await demo.mount();
  } catch (error) {
    if (currentGameDemo !== demo) return;
    currentGameDemo = null;
    elements.gameDemo.dataset.state = "error";
    if (gameStatus) gameStatus.textContent = `Playground unavailable: ${error.message}`;
  }
}

function scheduleGameDemo(pack) {
  const gameStatus = elements.gameDemo.querySelector("[data-game-ui='status']");
  elements.gameDemo.dataset.state = "deferred";
  if (gameStatus) {
    gameStatus.textContent = "Playground ready to load when this section enters view.";
  }
  if (!("IntersectionObserver" in window)) {
    mountGameDemo(pack);
    return;
  }
  gameDemoObserver = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      gameDemoObserver?.disconnect();
      gameDemoObserver = null;
      mountGameDemo(pack);
    },
    { rootMargin: "320px 0px" }
  );
  gameDemoObserver.observe(elements.gameDemo);
}

async function renderPack(pack, rootSource = "Self-declared manifest root") {
  currentCharacter?.dispose();
  clearScheduledGameDemo();
  currentObject?.dispose();
  currentObject = null;
  currentPack = pack;
  const { manifest } = pack;
  const packType = packTypeOf(manifest);
  document.body.dataset.packType = packType;
  const totalBytes = manifest.files.reduce((total, file) => total + file.bytes, 0);

  elements.characterName.textContent = manifest.name;
  elements.characterVersion.textContent = `v${manifest.version}`;
  elements.stage.textContent = manifest.production?.phase ?? manifest.runtime.stage;
  elements.packSize.textContent = formatBytes(totalBytes);
  elements.storageHint.textContent = `Saving stores approximately ${formatBytes(
    totalBytes
  )} on this device. You can remove it from the installed-pack list.`;
  elements.contentHash.textContent = manifest.integrity.contentRoot;
  elements.contentHash.title = manifest.integrity.contentRoot;
  elements.rootStatus.textContent =
    manifest.integrity.algorithm === "blake3-256"
      ? "Files match manifest · BLAKE3"
      : "Files match manifest · SHA-256";
  elements.rootStatus.dataset.state = "verified";
  elements.rootSource.textContent = rootSource;
  elements.creatorStatus.textContent = pack.signature.label;
  elements.creatorStatus.dataset.state = pack.signature.status;
  elements.dreggStatus.textContent = pack.proofs.dregg.label;
  elements.dreggStatus.dataset.state =
    pack.proofs.dregg.status === "unanchored" ? "pending" : "unsigned";
  elements.pqStatus.textContent = pack.proofs.authenticity.label;
  elements.pqStatus.dataset.state =
    pack.proofs.authenticity.status === "unsigned" ? "pending" : "unsigned";
  const descriptorDigest = manifest.proofs?.statement?.descriptor?.value;
  elements.descriptorHash.textContent = descriptorDigest
    ? descriptorDigest
    : "Legacy pack · metadata not committed";
  elements.descriptorHash.title = descriptorDigest ?? "";
  const statementDigest = manifest.proofs?.statement?.digest;
  elements.statementHash.textContent = statementDigest
    ? statementDigest
    : "Legacy pack · no DREGG statement";
  elements.statementHash.title = statementDigest ?? "";
  elements.runtimeAdapter.textContent = `${manifest.runtime.adapter?.id ?? "unknown"}@${
    manifest.runtime.adapter?.version ?? "unknown"
  }`;
  elements.contractAdapter.textContent = elements.runtimeAdapter.textContent;
  elements.stageMode.textContent =
    packType === "object"
      ? "ObjectPack · transparent bitmap"
      : manifest.production
        ? manifest.animations?.some((clip) => clip.kind === "frame-sequence")
          ? "Bitmap animation · frame sequence"
          : "Model sheet · bitmap turnaround"
        : "Model sheet · first pose";

  renderChecks(pack);
  renderAnimationDraftLibrary(pack);
  bindVerifiedDraftImages(pack);
  renderReadiness(manifest);
  elements.stageToolbarLabel.textContent =
    packType === "object"
      ? "Interactable object · transparent bitmap"
      : "Standalone model poses · 30° player";

  if (packType === "object") {
    clearTurnaroundViewer();
    elements.turnaroundPrevious.disabled = true;
    elements.turnaroundNext.disabled = true;
    elements.turnaroundToggle.disabled = true;
    elements.turnaroundConvention.textContent =
      "Independent ObjectPack · disclosed interactions · Rust/WASM invocation";
    currentObject = await InteractableObjectRuntime.create({
      pack,
      mount: elements.characterMount
    });
    await currentObject.mount();
    await showObjectVisual(currentObject.currentVisualId);
    renderObjectContractPanel(pack);
    elements.classChain.textContent =
      "InteractableObject → IInteractable · ObjectPack → InteractableObjectRuntime";
    elements.animationControls.querySelectorAll("button, select").forEach((control) => {
      control.disabled = true;
    });
    elements.runtimeClip.textContent = "Static object visual";
    elements.runtimeState.textContent = "ready";
    elements.runtimeFrame.textContent = "—";
    elements.installButton.disabled = false;
    setStatus(
      `${manifest.name} files match its manifest · ${manifest.interactions.length} disclosed interaction contracts ready.`,
      "success"
    );
    return;
  }

  hideObjectContractPanel();
  elements.animationControls.querySelectorAll("button, select").forEach((control) => {
    control.disabled = false;
  });
  renderProductionPlan(manifest);
  renderTurnaroundViewer(pack);

  currentCharacter = createCharacter(pack, elements.characterMount, {
    preloadAnimations: false
  });
  currentCharacter.addEventListener("statechange", (event) => {
    renderRuntimeState(event.detail);
  });
  await currentCharacter.mount();

  if (manifest.runtime.adapter?.id === "web-bitmap") {
    scheduleGameDemo(pack);
  } else {
    elements.gameDemo.dataset.state = "unsupported";
    const gameStatus = elements.gameDemo.querySelector("[data-game-ui='status']");
    if (gameStatus) {
      gameStatus.textContent = "This demo frame currently supports bitmap character packs only.";
    }
  }

  elements.classChain.textContent = currentCharacter.classChain.join(" → ");
  renderRuntimeState(currentCharacter.snapshot());
  elements.installButton.disabled = false;

  const defaultClip = currentCharacter.availableAnimations[0];
  if (defaultClip && !prefersReducedMotion.matches) {
    currentCharacter.play(defaultClip.id);
    setStatus(
      `${manifest.name} files match its manifest · ${defaultClip.label} playing locally.`,
      "success"
    );
  } else {
    const activeLabel = currentCharacter.currentPose?.label ?? "preview";
    setStatus(
      `${manifest.name} files match its manifest · ${activeLabel} displayed locally.`,
      "success"
    );
  }
}

async function refreshInstalled() {
  const records = await listInstalledPacks();
  elements.installedList.replaceChildren();

  if (records.length === 0) {
    const empty = document.createElement("li");
    empty.className = "installed-empty";
    empty.textContent = "No packs installed on this device yet.";
    elements.installedList.append(empty);
    return;
  }

  for (const record of records) {
    const button = document.createElement("button");
    const remove = document.createElement("button");
    const name = document.createElement("span");
    const metadata = document.createElement("small");

    button.type = "button";
    button.className = "installed-pack";
    name.textContent = record.manifest.name;
    metadata.textContent = `${record.manifest.version} · ${shortenHash(
      record.manifest.integrity.contentRoot
    )}`;
    button.append(name, metadata);
    button.addEventListener("click", async () => {
      await performLoad(
        () => loadInstalledPack(record.key),
        "Checking installed pack files…",
        "Installed local copy · root not independently anchored"
      );
    });
    remove.type = "button";
    remove.className = "installed-pack__remove";
    remove.textContent = "Remove";
    remove.setAttribute("aria-label", `Remove ${record.manifest.name} ${record.manifest.version} from this device`);
    remove.addEventListener("click", async () => {
      await uninstallPack(record.key);
      await refreshInstalled();
      setStatus(`${record.manifest.name} removed from this device.`, "success");
    });
    const item = document.createElement("li");
    item.className = "installed-record";
    item.append(button, remove);
    elements.installedList.append(item);
  }
}

function setLoadControlsDisabled(disabled) {
  elements.loadBundledButton.disabled = disabled;
  elements.importButton.disabled = disabled;
  elements.installButton.disabled = disabled || !currentPack;
  for (const button of bundledPackButtons.values()) button.disabled = disabled;
  elements.progressBar.setAttribute("aria-busy", String(disabled));
}

async function performLoad(
  loader,
  pendingMessage,
  rootSource = "Self-declared manifest root"
) {
  const sequence = ++loadSequence;
  try {
    setStatus(pendingMessage);
    setLoadControlsDisabled(true);
    const pack = await loader(sequence);
    if (sequence !== loadSequence) return;
    await renderPack(pack, rootSource);
  } catch (error) {
    if (sequence !== loadSequence) return;
    const message =
      error instanceof CharacterPackError ? error.message : `Unexpected error: ${error.message}`;
    setStatus(message, "error");
  } finally {
    if (sequence === loadSequence) setLoadControlsDisabled(false);
  }
}

function showBundledManifest(manifest, sequence = loadSequence) {
  if (sequence !== loadSequence) return;
  const totalBytes = manifest.files.reduce((total, file) => total + file.bytes, 0);
  elements.characterName.textContent = manifest.name;
  elements.characterVersion.textContent = `v${manifest.version}`;
  elements.stage.textContent = manifest.production?.phase ?? manifest.runtime.stage;
  elements.packSize.textContent = formatBytes(totalBytes);
  elements.turnaroundLabel.textContent = "Bundled preview · verifying";
  elements.progressLabel.textContent = `0 of ${manifest.files.length} assets`;
  elements.progressBar.style.setProperty("--progress", "0%");
  elements.progressBar.setAttribute("aria-valuenow", "0");
  elements.stageHint.textContent =
    "The bitmap preview is ready. Parallel local BLAKE3 verification is unlocking gameplay.";
  elements.rootStatus.textContent = "Checking manifest files · BLAKE3";
  elements.rootStatus.dataset.state = "pending";
}

function showBundledProgress(
  { path, verified, total, verifiedBytes, totalBytes },
  sequence = loadSequence
) {
  if (sequence !== loadSequence) return;
  const percentage = total === 0 ? 0 : Math.round((verified / total) * 100);
  elements.progressLabel.textContent = `${verified} of ${total} assets`;
  elements.progressBar.style.setProperty("--progress", `${percentage}%`);
  elements.progressBar.setAttribute("aria-valuenow", String(percentage));
  elements.stageHint.textContent = `${formatBytes(verifiedBytes)} of ${formatBytes(
    totalBytes
  )} verified locally.`;
  elements.turnaroundLabel.textContent = `Verifying bitmap pack in parallel · ${percentage}%`;
  elements.rootStatus.textContent = `Checking files · ${verified}/${total}`;
  elements.rootStatus.dataset.state = "pending";
  if (percentage === 100 || percentage >= lastProgressAnnouncement + 10) {
    lastProgressAnnouncement = percentage;
    setStatus(`Checking pack files · ${percentage}% · ${path}`, "neutral");
  }
}

function loadBundledSelection() {
  const entry = bundledPackEntry();
  lastProgressAnnouncement = -1;
  return performLoad(
    async (sequence) => {
      const pack = await loadBundledPack(bundledManifestUrl(entry), {
        onManifest: (manifest) => showBundledManifest(manifest, sequence),
        onProgress: (progress) => showBundledProgress(progress, sequence)
      });
      if (entry?.collection && bundledCollection?.id === entry.collection) {
        assertCollectionMember(bundledCollection, pack.manifest);
      }
      return pack;
    },
    `Opening ${entry?.name ?? "the bundled pack"}…`,
    entry?.collection
      ? "Bundled collection member · local app source · not creator-anchored"
      : "Bundled local manifest · not creator-anchored"
  );
}

elements.loadBundledButton.addEventListener("click", () => {
  loadBundledSelection();
});

elements.importButton.addEventListener("click", () => elements.fileInput.click());
elements.fileInput.addEventListener("change", () => {
  if (elements.fileInput.files.length > 0) {
    performLoad(
      () => loadPackFromFiles(elements.fileInput.files),
      "Checking the selected folder locally…",
      "Selected local folder · self-declared root"
    );
  }
});

elements.installButton.addEventListener("click", async () => {
  if (!currentPack) return;
  try {
    await installPack(currentPack);
    await refreshInstalled();
    setStatus(`${currentPack.manifest.name} installed on this device.`, "success");
  } catch (error) {
    setStatus(`Could not install pack: ${error.message}`, "error");
  }
});

elements.contentHashButton.addEventListener("click", async () => {
  if (!currentPack) return;
  await navigator.clipboard.writeText(currentPack.manifest.integrity.contentRoot);
  setStatus("Content hash copied.", "success");
});

elements.animationPlay.addEventListener("click", () => {
  if (!currentCharacter?.availableAnimations.length) return;
  if (currentCharacter.state === "playing") {
    currentCharacter.pause();
  } else if (currentCharacter.state === "paused") {
    currentCharacter.resume();
  } else {
    currentCharacter.play(currentCharacter.availableAnimations[0].id);
  }
});

elements.animationRestart.addEventListener("click", () => {
  if (!currentCharacter?.availableAnimations.length) return;
  currentCharacter.play(
    currentCharacter.currentClipId ?? currentCharacter.availableAnimations[0].id
  );
});

elements.animationSpeed.addEventListener("change", () => {
  if (!currentCharacter) return;
  currentCharacter.setSpeed(elements.animationSpeed.value);
});

elements.objectActorLevel.addEventListener("input", () => {
  renderObjectInteractions();
});

elements.objectActorPermissions.addEventListener("input", () => {
  renderObjectInteractions();
});

elements.turnaroundToggle.addEventListener("click", () => {
  setTurnaroundPlaying(!turnaroundPlaying);
});

elements.turnaroundPrevious.addEventListener("click", () => {
  setTurnaroundPlaying(false);
  showTurnaroundView(turnaroundIndex - 1);
});

elements.turnaroundNext.addEventListener("click", () => {
  setTurnaroundPlaying(false);
  showTurnaroundView(turnaroundIndex + 1);
});

prefersReducedMotion.addEventListener("change", (event) => {
  if (!event.matches) return;
  setTurnaroundPlaying(false);
  currentCharacter?.pause?.();
});

await refreshInstalled();
await initializeBundledCatalog();
await loadBundledSelection();
