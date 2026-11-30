import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const packDirectory = resolve(process.argv[2] ?? "packs/starlight-cat");
const manifestPath = resolve(packDirectory, "manifest.json");
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));

if (!["0.9.5", "0.9.6"].includes(manifest.version)) {
  throw new Error(
    `Expected Starlight Cat 0.9.5 or 0.9.6, received ${manifest.version}.`
  );
}

function frameSequence({ id, label, poseIds, frameDurationMs }) {
  return {
    id,
    label,
    kind: "frame-sequence",
    durationMs: poseIds.length * frameDurationMs,
    loop: true,
    frames: poseIds.map((poseId) => ({
      poseId,
      durationMs: frameDurationMs
    }))
  };
}

const clips = [
  frameSequence({
    id: "idle-breathing",
    label: "Idle breathing",
    poseIds: [
      "idle-breathing-01",
      "idle-breathing-02",
      "idle-breathing-03",
      "idle-breathing-04",
      "idle-breathing-05",
      "idle-breathing-06"
    ],
    frameDurationMs: 400
  }),
  frameSequence({
    id: "walk",
    label: "Walk left",
    poseIds: [
      "walk-01",
      "walk-02",
      "walk-03",
      "walk-04",
      "walk-05",
      "walk-06",
      "walk-07",
      "walk-08"
    ],
    frameDurationMs: 100
  }),
  frameSequence({
    id: "walk-forward",
    label: "Walk forward",
    poseIds: [
      "walk-forward-01",
      "walk-forward-02",
      "walk-forward-03",
      "walk-forward-04",
      "walk-forward-05",
      "walk-forward-06",
      "walk-forward-07",
      "walk-forward-08"
    ],
    frameDurationMs: 100
  }),
  frameSequence({
    id: "walk-right",
    label: "Walk right",
    poseIds: [
      "walk-right-01",
      "walk-right-02",
      "walk-right-03",
      "walk-right-04",
      "walk-right-05",
      "walk-right-06",
      "walk-right-07",
      "walk-right-08"
    ],
    frameDurationMs: 100
  })
];

manifest.version = "0.9.6";
for (const view of manifest.production?.requiredViews ?? []) {
  if (view.id === "seated-000") {
    view.status = "approved";
  }
}

const clipById = new Map(clips.map((clip) => [clip.id, clip]));
manifest.animations = (manifest.animations ?? []).map(
  (clip) => clipById.get(clip.id) ?? clip
);
const declaredClipIds = new Set(manifest.animations.map((clip) => clip.id));
for (const clip of clips) {
  if (!declaredClipIds.has(clip.id)) {
    manifest.animations.push(clip);
  }
}

manifest.provenance.notes =
  "Version 0.9.6 records creator approval of seated 0 degrees, completing all 24 individual turnaround views. It adds four portable declarative bitmap frame-sequence clips without changing any pose image bytes or existing identifiers: idle-breathing uses six 400-millisecond frames for a 2400-millisecond loop; walk left, walk forward, and walk right each use eight 100-millisecond frames for an 800-millisecond loop. The existing blink-look-around clip remains unchanged. The vectorization gate remains blocked only because 60 planned animation poses have not yet been authored. No DREGG receipt, post-quantum signature, or creator signature is claimed. Archived 0.9.5 remains byte-for-byte unchanged.";

await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

console.log(
  `Prepared ${manifest.id}@${manifest.version}: seated 0° approved and five bitmap clips playable.`
);
