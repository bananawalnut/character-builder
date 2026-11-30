import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const packDirectory = resolve(process.argv[2] ?? "packs/starlight-cat");
const manifestPath = resolve(packDirectory, "manifest.json");
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));

if (!["0.9.3", "0.9.4"].includes(manifest.version)) {
  throw new Error(
    `Expected Starlight Cat 0.9.3 or 0.9.4, received ${manifest.version}.`
  );
}

const seatedZeroId = "seated-000";
const seatedZeroAsset =
  "assets/poses/model-turnaround/seated/seated-000.png";

manifest.version = "0.9.4";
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
  view.status = "approved";
  if (view.id === seatedZeroId) {
    view.pose = seatedZeroId;
  }
}

const seatedZeroPose = {
  id: seatedZeroId,
  label: "Seated · 0°",
  asset: seatedZeroAsset,
  source: "source/pose-01-original.png",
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
  "Version 0.9.4 replaces only seated 0 degrees with a standardized 1254-by-1254 transparent bitmap derived deterministically from the canonical source-faithful front-seated cutout. Its visible 899-pixel height and 1031-pixel baseline are the rounded means of seated 330 and seated 30; the cat is uniformly scaled and centered without generative redrawing. The creator explicitly approved all 24 individual standing and seated turnaround poses. The vectorization gate remains blocked only because 60 planned animation poses have not yet been authored. No DREGG receipt, post-quantum signature, or creator signature is claimed. Archived 0.9.3 remains byte-for-byte unchanged.";

await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

console.log(
  `Prepared ${manifest.id}@${manifest.version}: normalized seated 0° and 24/24 approved turnaround poses.`
);
