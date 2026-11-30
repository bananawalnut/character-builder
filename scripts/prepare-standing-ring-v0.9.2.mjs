import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const packDirectory = resolve(process.argv[2] ?? "packs/starlight-cat");
const manifestPath = resolve(packDirectory, "manifest.json");
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));

if (!["0.9.1", "0.9.2"].includes(manifest.version)) {
  throw new Error(
    `Expected Starlight Cat 0.9.1 or 0.9.2, received ${manifest.version}.`
  );
}

const standingAngles = Array.from({ length: 12 }, (_, index) => index * 30);
const standingIds = standingAngles.map(
  (angle) => `standing-${String(angle).padStart(3, "0")}`
);

manifest.version = "0.9.2";

for (const turnaroundSet of manifest.production?.turnaroundSets ?? []) {
  turnaroundSet.positiveDirection = "viewer-orbit-right";
  if (turnaroundSet.id === "standing") {
    turnaroundSet.viewIds = standingIds;
  }
}

for (const angle of standingAngles) {
  const angleCode = String(angle).padStart(3, "0");
  const poseId = `standing-${angleCode}`;
  const asset = `assets/poses/model-turnaround/standing/${poseId}.png`;
  const requiredView = manifest.production?.requiredViews?.find(
    (view) => view.id === poseId
  );

  if (!requiredView) {
    throw new Error(`The ${poseId} required view is missing.`);
  }

  requiredView.pose = poseId;
  requiredView.status = "review";

  const poseRecord = {
    id: poseId,
    label: `Standing · ${angle}°`,
    asset,
    facingDegrees: angle,
    anchor: [0.5, 1],
    dimensions: {
      width: 1254,
      height: 1254
    },
    background: "transparent"
  };
  const existingPoseIndex = manifest.poses.findIndex((pose) => pose.id === poseId);
  if (existingPoseIndex >= 0) {
    manifest.poses[existingPoseIndex] = poseRecord;
  } else {
    manifest.poses.push(poseRecord);
  }

  const existingFile = manifest.files.find((file) => file.path === asset);
  if (existingFile) {
    existingFile.mediaType = "image/png";
    existingFile.role = "transparent-turnaround-pose";
  } else {
    manifest.files.push({
      path: asset,
      mediaType: "image/png",
      role: "transparent-turnaround-pose",
      bytes: 0,
      sha256: "0".repeat(64),
      digests: {
        "blake3-256": "0".repeat(64),
        "sha2-256": "0".repeat(64)
      }
    });
  }
}

manifest.files.sort((left, right) => left.path.localeCompare(right.path));
manifest.provenance.notes =
  "Version 0.9.2 replaces the complete standing turnaround with one neutral four-paw standing pose rotated in 30-degree viewer-orbit-right increments. The cat looks straight along its own body axis: 0 degrees is square front, 90 degrees faces screen-left, 180 degrees is rear, and 270 degrees faces screen-right. All twelve replacement bitmaps use standardized standing-XXX ids and remain in review; no approval, DREGG receipt, post-quantum signature, or creator signature is claimed. Archived 0.9.1 remains byte-for-byte unchanged.";

await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

console.log(
  `Prepared ${manifest.id}@${manifest.version}: ${standingIds.length}-view standing ring, viewer orbit right.`
);
