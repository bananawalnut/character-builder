import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const projectDirectory = resolve(import.meta.dirname, "..");
const packDirectory = resolve(process.argv[2] ?? "packs/starlight-cat");
const manifestPath = resolve(packDirectory, "manifest.json");
const catalogPath = resolve(
  projectDirectory,
  "drafts/starlight-cat/poses/animations/catalog.json"
);
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
const catalog = JSON.parse(await readFile(catalogPath, "utf8"));

if (!["0.9.6", "1.0.0"].includes(manifest.version)) {
  throw new Error(
    `Expected Starlight Cat 0.9.6 or 1.0.0, received ${manifest.version}.`
  );
}

const setSpecs = [
  {
    id: "run",
    label: "Run",
    direction: "right-profile, nose pointing left",
    facingDegrees: 270,
    phases: [
      "first extended contact",
      "first gathered suspension",
      "first landing compression",
      "opposite extension",
      "opposite gathered suspension",
      "opposite landing and drive"
    ],
    frameDurationsMs: [90, 90, 90, 90, 90, 90],
    loop: true
  },
  {
    id: "sit-down",
    label: "Sit down",
    direction: "left-profile, nose pointing right",
    facingDegrees: 90,
    phases: [
      "standing start",
      "early descent",
      "halfway descent",
      "deep squat",
      "near seated",
      "seated finish"
    ],
    frameDurationsMs: [160, 120, 120, 120, 120, 200],
    loop: false
  },
  {
    id: "stand-up",
    label: "Stand up",
    direction: "left-profile, nose pointing right",
    facingDegrees: 90,
    phases: [
      "seated start",
      "early rise",
      "deep rise",
      "halfway rise",
      "near standing",
      "standing finish"
    ],
    frameDurationsMs: [160, 120, 120, 120, 120, 200],
    loop: false
  },
  {
    id: "turn-around",
    label: "Turn around",
    direction: "standing 360-degree turn",
    facingDegreesByPose: [0, 90, 180, 270, 0],
    phases: [
      "front start",
      "left profile",
      "rear",
      "right profile",
      "front finish"
    ],
    frameDurationsMs: [180, 180, 180, 180, 180],
    loop: false
  },
  {
    id: "jump",
    label: "Jump",
    direction: "right-profile, nose pointing left",
    facingDegrees: 270,
    phases: ["launch crouch", "takeoff", "rising flight", "jump apex"],
    frameDurationsMs: [160, 120, 120, 200],
    loop: false
  },
  {
    id: "fall",
    label: "Fall",
    direction: "right-profile, nose pointing left",
    facingDegrees: 270,
    phases: ["apex handoff", "early descent", "late descent", "pre-contact"],
    frameDurationsMs: [160, 140, 120, 100],
    loop: false
  },
  {
    id: "land",
    label: "Land",
    direction: "right-profile, nose pointing left",
    facingDegrees: 270,
    phases: [
      "pre-contact handoff",
      "impact compression",
      "rebound recovery",
      "standing recovery"
    ],
    frameDurationsMs: [80, 160, 160, 240],
    loop: false
  },
  {
    id: "tail-swish",
    label: "Tail swish",
    direction: "front seated",
    facingDegrees: 0,
    phases: [
      "far viewer-left",
      "center pass",
      "far viewer-right",
      "return center",
      "far viewer-left return",
      "loop bridge"
    ],
    frameDurationsMs: [180, 180, 180, 180, 180, 180],
    loop: true
  },
  {
    id: "grooming",
    label: "Grooming",
    direction: "front seated",
    facingDegrees: 0,
    phases: [
      "neutral start",
      "paw lift",
      "paw lick",
      "cheek contact",
      "upward face sweep",
      "across-face apex",
      "downward face sweep",
      "cheek return",
      "paw lower",
      "neutral finish"
    ],
    frameDurationsMs: [240, 180, 220, 180, 160, 200, 160, 180, 180, 240],
    loop: true
  },
  ...["happy", "startled", "annoyed"].map((id) => ({
    id,
    label: `${id[0].toUpperCase()}${id.slice(1)}`,
    direction: "front seated",
    facingDegrees: 0,
    phases: ["neutral start", `peak ${id}`, `${id} settle`],
    frameDurationsMs: [120, 380, 260],
    loop: false
  }))
];

const productionSets = new Map(
  manifest.production.animationSets.map((animationSet) => [
    animationSet.id,
    animationSet
  ])
);
const existingPoseIds = new Set(manifest.poses.map((pose) => pose.id));
const existingFilePaths = new Set(manifest.files.map((file) => file.path));
const zeroDigest = "0".repeat(64);

function poseId(setId, index) {
  return `${setId}-${String(index + 1).padStart(2, "0")}`;
}

function frameSequence(spec) {
  const frames = spec.frameDurationsMs.map((durationMs, index) => ({
    poseId: poseId(spec.id, index),
    durationMs
  }));
  return {
    id: spec.id,
    label: spec.label,
    kind: "frame-sequence",
    durationMs: frames.reduce((total, frame) => total + frame.durationMs, 0),
    loop: spec.loop,
    frames
  };
}

for (const spec of setSpecs) {
  const productionSet = productionSets.get(spec.id);
  if (!productionSet) {
    throw new Error(`Production animation set ${spec.id} is missing.`);
  }
  if (productionSet.poseIds.length !== spec.phases.length) {
    throw new Error(
      `${spec.id} declares ${productionSet.poseIds.length} poses but ${spec.phases.length} phases.`
    );
  }

  productionSet.poseIds.forEach((id, index) => {
    if (id !== poseId(spec.id, index)) {
      throw new Error(`${spec.id} pose order is not canonical at ${id}.`);
    }
    const asset = `${productionSet.assetDirectory}/${id}.png`;
    if (!existingPoseIds.has(id)) {
      manifest.poses.push({
        id,
        label: `${spec.label} · ${spec.phases[index]}`,
        asset,
        facingDegrees:
          spec.facingDegreesByPose?.[index] ?? spec.facingDegrees ?? 0,
        anchor: [0.5, 1],
        dimensions: {
          width: 1254,
          height: 1254
        },
        background: "transparent"
      });
      existingPoseIds.add(id);
    }
    if (!existingFilePaths.has(asset)) {
      manifest.files.push({
        path: asset,
        mediaType: "image/png",
        role: "transparent-animation-pose",
        bytes: 0,
        sha256: zeroDigest,
        digests: {
          "blake3-256": zeroDigest,
          "sha2-256": zeroDigest
        }
      });
      existingFilePaths.add(asset);
    }
  });
}

const newClipById = new Map(
  setSpecs.map((spec) => [spec.id, frameSequence(spec)])
);
manifest.animations = (manifest.animations ?? []).map(
  (clip) => newClipById.get(clip.id) ?? clip
);
const declaredClipIds = new Set(manifest.animations.map((clip) => clip.id));
for (const spec of setSpecs) {
  if (!declaredClipIds.has(spec.id)) {
    manifest.animations.push(newClipById.get(spec.id));
  }
}

manifest.version = "1.0.0";
manifest.runtime.stage = "animated";
manifest.production.vectorization.status = "ready";
manifest.poses.sort((left, right) => left.asset.localeCompare(right.asset));
manifest.files.sort((left, right) => left.path.localeCompare(right.path));
manifest.provenance.notes =
  "Version 1.0.0 completes the approved bitmap-first production target: all 24 turnaround views and all 93 animation pose ids now resolve to separate 1254x1254 transparent RGBA files. Twelve additive declarative frame-sequence clips were added for run, sit down, stand up, turn around, jump, fall, land, tail swish, grooming, happy, startled, and annoyed. Sit/stand share reversed boundary poses, jump/fall/land share continuous boundary poses, and intentional held/reversed frames remain separate addressable files. Runtime stage is animated and the vectorization gate is ready, but no vector conversion is performed. No DREGG receipt, post-quantum signature, or creator signature is claimed. Archived 0.9.6 remains byte-for-byte unchanged.";

const specById = new Map(setSpecs.map((spec) => [spec.id, spec]));
const oldCatalogSets = new Map(
  catalog.sets.map((animationSet) => [animationSet.id, animationSet])
);
catalog.basisPackVersion = "1.0.0";
catalog.status = "approved";
catalog.approval = {
  approvedAt: new Date().toISOString(),
  approvedSets: manifest.production.animationSets.map(
    (animationSet) => animationSet.id
  ),
  reviewSets: []
};
catalog.sets = manifest.production.animationSets.map((animationSet) => {
  const existing = oldCatalogSets.get(animationSet.id);
  const spec = specById.get(animationSet.id);
  const clip = manifest.animations.find(
    (candidate) => candidate.id === animationSet.id
  );
  if (existing && !spec) {
    return {
      ...existing,
      clip: {
        status: "playable",
        kind: clip.kind,
        durationMs: clip.durationMs,
        frameDurationsMs: clip.frames.map((frame) => frame.durationMs)
      },
      poses: existing.poses.map((pose) => ({ ...pose, status: "approved" }))
    };
  }
  if (!spec || !clip) {
    throw new Error(`Catalog metadata is missing for ${animationSet.id}.`);
  }
  return {
    id: animationSet.id,
    label: animationSet.label,
    playback: animationSet.playback,
    clip: {
      status: "playable",
      kind: clip.kind,
      durationMs: clip.durationMs,
      frameDurationsMs: clip.frames.map((frame) => frame.durationMs)
    },
    direction: spec.direction,
    packTargetDirectory: animationSet.assetDirectory,
    poses: animationSet.poseIds.map((id, index) => ({
      id,
      phase: spec.phases[index],
      asset: `${animationSet.id}/${id}.png`,
      width: 1254,
      height: 1254,
      status: "approved"
    }))
  };
});

await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
await writeFile(catalogPath, `${JSON.stringify(catalog, null, 2)}\n`);

console.log(
  `Prepared ${manifest.id}@${manifest.version}: ${manifest.poses.length} poses and ${manifest.animations.length} playable clips.`
);
