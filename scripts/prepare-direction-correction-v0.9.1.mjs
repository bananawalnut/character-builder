import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const packDirectory = resolve(process.argv[2] ?? "packs/starlight-cat");
const manifestPath = resolve(packDirectory, "manifest.json");
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));

if (!["0.9.0", "0.9.1"].includes(manifest.version)) {
  throw new Error(
    `Expected Starlight Cat 0.9.0 or 0.9.1, received ${manifest.version}.`
  );
}

manifest.version = "0.9.1";

for (const turnaroundSet of manifest.production?.turnaroundSets ?? []) {
  turnaroundSet.positiveDirection = "screen-right";
}

const correctedFront = manifest.production?.requiredViews?.find(
  (view) => view.id === "standing-000"
);
if (!correctedFront) {
  throw new Error("The standing-000 view is missing.");
}
correctedFront.status = "review";

manifest.provenance.notes =
  "Version 0.9.1 corrects the turnaround convention so positive angles turn the cat toward screen-right from the head-on 0-degree view. It replaces the false seated standing-000 bitmap with an all-four-paws standing pose, replaces both 60-degree poses with stronger three-quarter views, and corrects the 90/270 profile asset assignments. Archived 0.9.0 remains unchanged. Corrected generated poses remain in review; no DREGG receipt or creator signature is claimed.";

await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

console.log(
  `Prepared ${manifest.id}@${manifest.version}: screen-right positive-angle correction.`
);
