import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const packDirectory = resolve(process.argv[2] ?? "packs/starlight-cat");
const manifestPath = resolve(packDirectory, "manifest.json");
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));

if (!["0.9.4", "0.9.5"].includes(manifest.version)) {
  throw new Error(
    `Expected Starlight Cat 0.9.4 or 0.9.5, received ${manifest.version}.`
  );
}

const seatedZeroId = "seated-000";
const seatedZeroAsset =
  "assets/poses/model-turnaround/seated/seated-000.png";
const seatedThirtyAsset =
  "assets/poses/model-turnaround/seated/seated-030.png";

manifest.version = "0.9.5";
manifest.entrypoints.preview = seatedZeroAsset;

if (manifest.presentation?.views?.[0]) {
  manifest.presentation.views[0] = {
    id: seatedZeroId,
    label: "Seated · 0°",
    facingDegrees: 0,
    asset: seatedZeroAsset,
    region: {
      x: 0,
      y: 0,
      width: 1254,
      height: 1254
    }
  };
}

for (const view of manifest.production?.requiredViews ?? []) {
  if (view.id === seatedZeroId) {
    view.status = "review";
    view.pose = seatedZeroId;
  }
}

const seatedZeroPose = {
  id: seatedZeroId,
  label: "Seated · 0°",
  asset: seatedZeroAsset,
  source: seatedThirtyAsset,
  facingDegrees: 0,
  anchor: [0.5, 1],
  dimensions: {
    width: 1254,
    height: 1254
  },
  background: "transparent"
};
const existingPoseIndex = manifest.poses.findIndex(
  (pose) => pose.id === seatedZeroId
);
if (existingPoseIndex >= 0) {
  manifest.poses[existingPoseIndex] = seatedZeroPose;
} else {
  manifest.poses.push(seatedZeroPose);
}

const existingFile = manifest.files.find(
  (file) => file.path === seatedZeroAsset
);
if (existingFile) {
  existingFile.mediaType = "image/png";
  existingFile.role = "transparent-turnaround-pose";
} else {
  manifest.files.push({
    path: seatedZeroAsset,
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
manifest.files.sort((left, right) => left.path.localeCompare(right.path));

manifest.provenance.notes =
  "Version 0.9.5 replaces only seated 0 degrees with a new head-on bitmap generated from the seated 30-degree pose as the authoritative identity, anatomy, posture, linework, scale, and tail-placement reference. The chroma-key source is preserved under drafts/starlight-cat/poses/turnaround-30deg/seated/seated-000-source.png. The transparent cutout is uniformly normalized to seated 30's 942-pixel visible height, 551-pixel horizontal center, and 1048-pixel baseline. Seated 0 is explicitly in review and is not approved; the other 23 turnaround views remain approved. The vectorization gate remains blocked because seated 0 awaits approval and 60 planned animation poses have not yet been authored. No DREGG receipt, post-quantum signature, or creator signature is claimed. Archived 0.9.4 remains byte-for-byte unchanged.";

await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

console.log(
  `Prepared ${manifest.id}@${manifest.version}: new seated 0° in review, 23/24 turnaround poses approved.`
);
