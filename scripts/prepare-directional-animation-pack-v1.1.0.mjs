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

if (!["1.0.0", "1.1.0"].includes(manifest.version)) {
  throw new Error(
    `Expected Starlight Cat 1.0.0 or 1.1.0, received ${manifest.version}.`
  );
}

const zeroDigest = "0".repeat(64);
const leftDirection = {
  id: "left",
  facingDegrees: 270,
  travelVector: { x: -1, y: 0 }
};
const rightDirection = {
  id: "right",
  facingDegrees: 90,
  travelVector: { x: 1, y: 0 }
};

const derivedSets = [
  {
    id: "run-right",
    sourceId: "run",
    label: "Run right",
    phases: [
      "first extended contact",
      "first gathered suspension",
      "first landing compression",
      "opposite extension",
      "opposite gathered suspension",
      "opposite landing and drive"
    ],
    frameDurationsMs: [90, 90, 90, 90, 90, 90],
    loop: true,
    minPoses: 6,
    maxPoses: 8,
    direction: rightDirection
  },
  {
    id: "jump-right",
    sourceId: "jump",
    label: "Jump right",
    phases: ["launch crouch", "takeoff", "rising flight", "jump apex"],
    frameDurationsMs: [160, 120, 120, 200],
    loop: false,
    minPoses: 4,
    maxPoses: 8,
    direction: rightDirection
  },
  {
    id: "fall-right",
    sourceId: "fall",
    label: "Fall right",
    phases: ["apex handoff", "early descent", "late descent", "pre-contact"],
    frameDurationsMs: [160, 140, 120, 100],
    loop: false,
    minPoses: 4,
    maxPoses: 8,
    direction: rightDirection
  },
  {
    id: "land-right",
    sourceId: "land",
    label: "Land right",
    phases: [
      "pre-contact handoff",
      "impact compression",
      "rebound recovery",
      "standing recovery"
    ],
    frameDurationsMs: [80, 160, 160, 240],
    loop: false,
    minPoses: 4,
    maxPoses: 8,
    direction: rightDirection
  }
];

const existingSets = new Map(
  manifest.production.animationSets.map((animationSet) => [animationSet.id, animationSet])
);
for (const id of ["run", "jump", "fall", "land"]) {
  const animationSet = existingSets.get(id);
  if (!animationSet) throw new Error(`Missing source animation set: ${id}.`);
  animationSet.direction = structuredClone(leftDirection);
}

for (const spec of derivedSets) {
  if (!existingSets.has(spec.id)) {
    const sourceIndex = manifest.production.animationSets.findIndex(
      (animationSet) => animationSet.id === spec.sourceId
    );
    const animationSet = {
      id: spec.id,
      label: spec.label,
      assetDirectory: `assets/poses/animations/${spec.id}`,
      minPoses: spec.minPoses,
      maxPoses: spec.maxPoses,
      targetPoses: spec.phases.length,
      playback: spec.loop ? "loop" : "once",
      direction: structuredClone(spec.direction),
      derivedFrom: {
        animationSetId: spec.sourceId,
        transform: "lossless-horizontal-mirror"
      },
      poseIds: spec.phases.map(
        (_, index) => `${spec.id}-${String(index + 1).padStart(2, "0")}`
      )
    };
    manifest.production.animationSets.splice(sourceIndex + 1, 0, animationSet);
    existingSets.set(spec.id, animationSet);
  }
}

const poseIds = new Set(manifest.poses.map((pose) => pose.id));
const filePaths = new Set(manifest.files.map((file) => file.path));
for (const spec of derivedSets) {
  const animationSet = existingSets.get(spec.id);
  animationSet.poseIds.forEach((id, index) => {
    const sourcePoseId = `${spec.sourceId}-${String(index + 1).padStart(2, "0")}`;
    const asset = `${animationSet.assetDirectory}/${id}.png`;
    if (!poseIds.has(id)) {
      manifest.poses.push({
        id,
        label: `${spec.label} · ${spec.phases[index]}`,
        asset,
        facingDegrees: spec.direction.facingDegrees,
        anchor: [0.5, 1],
        dimensions: { width: 1254, height: 1254 },
        background: "transparent",
        derivedFrom: {
          poseId: sourcePoseId,
          transform: "lossless-horizontal-mirror"
        }
      });
      poseIds.add(id);
    }
    if (!filePaths.has(asset)) {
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
      filePaths.add(asset);
    }
  });
}

const clips = new Map(manifest.animations.map((clip) => [clip.id, clip]));
for (const spec of derivedSets) {
  if (!clips.has(spec.id)) {
    const frames = spec.frameDurationsMs.map((durationMs, index) => ({
      poseId: `${spec.id}-${String(index + 1).padStart(2, "0")}`,
      durationMs
    }));
    const clip = {
      id: spec.id,
      label: spec.label,
      kind: "frame-sequence",
      durationMs: frames.reduce((total, frame) => total + frame.durationMs, 0),
      loop: spec.loop,
      frames
    };
    const sourceIndex = manifest.animations.findIndex((item) => item.id === spec.sourceId);
    manifest.animations.splice(sourceIndex + 1, 0, clip);
    clips.set(spec.id, clip);
  }
}

manifest.version = "1.1.0";
manifest.poses.sort((left, right) => left.asset.localeCompare(right.asset));
manifest.files.sort((left, right) => left.path.localeCompare(right.path));
manifest.provenance.notes =
  "Version 1.1.0 adds lossless horizontal bitmap counterparts for run, jump, fall, and land so the Rust/WASM player preserves screen-facing continuity throughout rightward locomotion and the full airborne chain. The existing left jump/fall/land handoffs and sit/stand reverse handoffs remain byte-identical at their boundaries; the derived right chains preserve the same property. Animation graphs remain declarative runtime metadata and contain no executable pack code. No DREGG receipt, post-quantum signature, or creator signature is claimed. Archived 1.0.0 remains byte-for-byte unchanged.";

const catalogSets = new Map(catalog.sets.map((animationSet) => [animationSet.id, animationSet]));
for (const spec of derivedSets) {
  if (!catalogSets.has(spec.id)) {
    const clip = clips.get(spec.id);
    catalog.sets.push({
      id: spec.id,
      label: spec.label,
      playback: spec.loop ? "loop" : "once",
      clip: {
        status: "playable",
        kind: clip.kind,
        durationMs: clip.durationMs,
        frameDurationsMs: clip.frames.map((frame) => frame.durationMs)
      },
      direction: `left-profile, nose pointing right; lossless mirror of ${spec.sourceId}`,
      packTargetDirectory: `assets/poses/animations/${spec.id}`,
      derivedFrom: {
        animationSetId: spec.sourceId,
        transform: "lossless-horizontal-mirror"
      },
      poses: spec.phases.map((phase, index) => ({
        id: `${spec.id}-${String(index + 1).padStart(2, "0")}`,
        phase,
        asset: `${spec.id}/${spec.id}-${String(index + 1).padStart(2, "0")}.png`,
        width: 1254,
        height: 1254,
        status: "approved"
      }))
    });
  }
}
catalog.basisPackVersion = "1.1.0";
catalog.approval.approvedAt = new Date().toISOString();
catalog.approval.approvedSets = manifest.production.animationSets.map(({ id }) => id);
catalog.approval.reviewSets = [];
const setOrder = new Map(
  manifest.production.animationSets.map(({ id }, index) => [id, index])
);
catalog.sets.sort((left, right) => setOrder.get(left.id) - setOrder.get(right.id));

await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
await writeFile(catalogPath, `${JSON.stringify(catalog, null, 2)}\n`);

console.log(
  `Prepared ${manifest.id}@${manifest.version}: ${manifest.poses.length} poses and ${manifest.animations.length} playable clips.`
);
