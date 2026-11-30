import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const packDirectory = resolve(process.argv[2] ?? "packs/starlight-cat");
const manifestPath = resolve(packDirectory, "manifest.json");
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));

if (!["0.9.2", "0.9.3"].includes(manifest.version)) {
  throw new Error(
    `Expected Starlight Cat 0.9.2 or 0.9.3, received ${manifest.version}.`
  );
}

manifest.version = "0.9.3";
manifest.provenance.notes =
  "Version 0.9.3 preserves the v0.9.2 standing drawings and direction contract while normalizing all twelve transparent standing bitmaps to the shared apparent height established by the 90-degree and 270-degree profile anchors. Every pose uses a 1254-by-1254 canvas, an 856-pixel visible silhouette height, horizontal centering, and the same 1160-pixel ground baseline. Scaling is uniform per bitmap: no pose, linework, gaze, proportion, or transparency content is redrawn. All standing replacements remain in review; no approval, DREGG receipt, post-quantum signature, or creator signature is claimed. Archived 0.9.2 remains byte-for-byte unchanged.";

await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

console.log(
  `Prepared ${manifest.id}@${manifest.version}: profile-anchored standing scale.`
);
