import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const packDirectory = resolve(process.argv[2] ?? "packs/starlight-cat");
const manifestPath = resolve(packDirectory, "manifest.json");
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));

if (!["0.8.0", "0.9.0"].includes(manifest.version)) {
  throw new Error(
    `Expected Starlight Cat 0.8.0 or 0.9.0, received ${manifest.version}.`
  );
}

const angles = Array.from({ length: 12 }, (_, index) => index * 30);
const padAngle = (angle) => String(angle).padStart(3, "0");
const standingLegacyPoses = new Map([
  [0, "front-standing"],
  [90, "profile-right"],
  [180, "rear-standing"],
  [270, "profile-left"]
]);
const seatedLegacyPoses = new Map([[0, "pose-01-front"]]);

const viewFor = (poseMode, angle) => {
  const legacyPoses =
    poseMode === "standing" ? standingLegacyPoses : seatedLegacyPoses;
  const angleId = padAngle(angle);
  const poseId = legacyPoses.get(angle) ?? `${poseMode}-${angleId}`;
  return {
    id: `${poseMode}-${angleId}`,
    label: `${poseMode === "standing" ? "Standing" : "Seated"} · ${angle}°`,
    facingDegrees: angle,
    status: legacyPoses.has(angle) ? "approved" : "review",
    pose: poseId
  };
};

const standingViews = angles.map((angle) => viewFor("standing", angle));
const seatedViews = angles.map((angle) => viewFor("seated", angle));
const generatedPoseIds = new Set([
  ...standingViews,
  ...seatedViews
].map((view) => view.pose));
for (const poseId of standingLegacyPoses.values()) generatedPoseIds.delete(poseId);
for (const poseId of seatedLegacyPoses.values()) generatedPoseIds.delete(poseId);

const generatedPoses = [...generatedPoseIds].map((poseId) => {
  const [poseMode, angleId] = poseId.split("-");
  const angle = Number(angleId);
  return {
    id: poseId,
    label: `${poseMode === "standing" ? "Standing" : "Seated"} · ${angle}°`,
    asset: `assets/poses/model-turnaround/${poseMode}/${poseId}.png`,
    facingDegrees: angle,
    anchor: [0.5, 1],
    dimensions: {
      width: 1254,
      height: 1254
    },
    background: "transparent"
  };
});

manifest.version = "0.9.0";
manifest.production.requiredViews = [...standingViews, ...seatedViews];
manifest.production.turnaroundSets = [
  {
    id: "standing",
    label: "Standing",
    poseMode: "standing",
    startDegrees: 0,
    incrementDegrees: 30,
    viewIds: standingViews.map((view) => view.id)
  },
  {
    id: "seated",
    label: "Seated",
    poseMode: "seated",
    startDegrees: 0,
    incrementDegrees: 30,
    viewIds: seatedViews.map((view) => view.id)
  }
];

const generatedPoseIdSet = new Set(generatedPoses.map((pose) => pose.id));
manifest.poses = [
  ...manifest.poses.filter((pose) => !generatedPoseIdSet.has(pose.id)),
  ...generatedPoses
];

const generatedPaths = new Set(generatedPoses.map((pose) => pose.asset));
manifest.files = [
  ...manifest.files.filter((file) => !generatedPaths.has(file.path)),
  ...[...generatedPaths].map((path) => ({
    path,
    mediaType: "image/png",
    role: "transparent-turnaround-pose",
    bytes: 0,
    sha256: "0".repeat(64),
    digests: {
      "blake3-256": "0".repeat(64),
      "sha2-256": "0".repeat(64)
    }
  }))
].sort((left, right) => left.path.localeCompare(right.path));

await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

console.log(
  `Prepared ${manifest.id}@${manifest.version}: ${standingViews.length} standing + ${seatedViews.length} seated views.`
);
