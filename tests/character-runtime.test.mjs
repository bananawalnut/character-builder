import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  CharacterPackError
} from "../src/character-pack.js";
import {
  BitmapPoseCharacter,
  CharacterAdapter,
  createCharacter,
  StarlightCatCharacter,
  StarlightCatPose,
  WebBitmapAdapter,
  WebRigAdapter,
  validateAnimationLibrary,
  validateBitmapAnimationClips,
  validatePoseManifest,
  validateRig
} from "../src/character-runtime.js";

function rigFixture() {
  return {
    root: "root",
    bones: [
      {
        id: "root",
        element: "cat-root",
        parent: null,
        pivot: [50, 50]
      },
      {
        id: "head",
        element: "head",
        parent: "root",
        pivot: [50, 80]
      }
    ]
  };
}

function animationFixture() {
  return {
    clips: [
      {
        id: "idle",
        durationMs: 1000,
        loop: true,
        tracks: [
          {
            target: "head",
            keyframes: [
              { offset: 0, transform: "rotate(0deg)" },
              { offset: 1, transform: "rotate(2deg)" }
            ]
          }
        ]
      }
    ]
  };
}

test("the vector rig accepts a bounded parent-child hierarchy", () => {
  const rig = rigFixture();
  assert.equal(validateRig(rig), rig);
});

test("the vector rig rejects missing parents", () => {
  const rig = rigFixture();
  rig.bones[1].parent = "missing";
  assert.throws(() => validateRig(rig), (error) => {
    return error instanceof CharacterPackError && error.code === "RIG_INVALID";
  });
});

test("animation clips reject targets outside the rig", () => {
  const library = animationFixture();
  library.clips[0].tracks[0].target = "missing";
  assert.throws(() => validateAnimationLibrary(library, rigFixture()), (error) => {
    return error instanceof CharacterPackError && error.code === "ANIMATION_INVALID";
  });
});

test("the concrete cat exposes the shared class hierarchy", () => {
  const character = new StarlightCatCharacter({
    pack: {},
    container: {
      replaceChildren() {}
    }
  });

  assert.deepEqual(character.classChain, [
    "BaseCharacter",
    "VectorCharacter",
    "StarlightCatCharacter"
  ]);
});

function poseManifestFixture() {
  return {
    poses: [
      {
        id: "pose-01-front",
        label: "Pose 01 · Front seated",
        asset: "assets/pose-01-front.png",
        anchor: [0.5, 1],
        dimensions: {
          width: 814,
          height: 600
        },
        background: "transparent"
      }
    ]
  };
}

test("a bitmap pose declares normalized anchors and exact dimensions", () => {
  const manifest = poseManifestFixture();
  assert.equal(validatePoseManifest(manifest), manifest.poses);
});

test("bitmap poses reject anchors outside the normalized canvas", () => {
  const manifest = poseManifestFixture();
  manifest.poses[0].anchor = [0.5, 2];
  assert.throws(() => validatePoseManifest(manifest), (error) => {
    return error instanceof CharacterPackError && error.code === "POSE_INVALID";
  });
});

test("bitmap frame sequences bind explicit pose ids and frame timing", () => {
  const manifest = poseManifestFixture();
  manifest.poses.push(
    {
      ...manifest.poses[0],
      id: "blink-closed",
      label: "Blink closed",
      asset: "assets/blink-closed.png"
    },
    {
      ...manifest.poses[0],
      id: "look-right",
      label: "Look right",
      asset: "assets/look-right.png"
    }
  );
  manifest.animations = [
    {
      id: "blink-look",
      label: "Blink / look",
      kind: "frame-sequence",
      durationMs: 2440,
      loop: true,
      frames: [
        { poseId: "pose-01-front", durationMs: 1100 },
        { poseId: "blink-closed", durationMs: 120 },
        { poseId: "look-right", durationMs: 1100 },
        { poseId: "blink-closed", durationMs: 120 }
      ]
    }
  ];

  assert.deepEqual(validateBitmapAnimationClips(manifest), manifest.animations);
});

test("bitmap frame sequences reject missing poses and mismatched durations", () => {
  const manifest = poseManifestFixture();
  manifest.animations = [
    {
      id: "blink-look",
      label: "Blink / look",
      kind: "frame-sequence",
      durationMs: 200,
      loop: true,
      frames: [
        { poseId: "pose-01-front", durationMs: 100 },
        { poseId: "missing", durationMs: 100 }
      ]
    }
  ];

  assert.throws(() => validateBitmapAnimationClips(manifest), (error) => {
    return (
      error instanceof CharacterPackError &&
      error.code === "BITMAP_ANIMATION_INVALID"
    );
  });

  manifest.animations[0].frames[1].poseId = "pose-01-front";
  manifest.animations[0].durationMs = 250;
  assert.throws(() => validateBitmapAnimationClips(manifest), (error) => {
    return (
      error instanceof CharacterPackError &&
      error.code === "BITMAP_ANIMATION_DURATION_INVALID"
    );
  });
});

test("a completed one-shot bitmap clip remains on its last valid frame", async () => {
  const manifest = poseManifestFixture();
  manifest.poses.push({
    ...manifest.poses[0],
    id: "pose-02-finish",
    label: "Finish",
    asset: "assets/pose-02-finish.png"
  });
  manifest.animations = [
    {
      id: "one-shot",
      label: "One shot",
      kind: "frame-sequence",
      durationMs: 32,
      loop: false,
      frames: [
        { poseId: "pose-01-front", durationMs: 16 },
        { poseId: "pose-02-finish", durationMs: 16 }
      ]
    }
  ];
  const character = new BitmapPoseCharacter({
    pack: {
      manifest
    },
    container: {
      replaceChildren() {}
    }
  });

  character.play("one-shot");
  await new Promise((resolve) => setTimeout(resolve, 60));

  assert.equal(character.snapshot().state, "ready");
  assert.equal(character.snapshot().pose, "pose-02-finish");
  assert.equal(character.snapshot().frame, 2);
  assert.equal(character.snapshot().frameCount, 2);
});

test("the active Starlight Cat pack exposes all 21 portable bitmap clips", async () => {
  const manifest = JSON.parse(
    await readFile(
      new URL("../packs/starlight-cat/manifest.json", import.meta.url),
      "utf8"
    )
  );
  const clips = validateBitmapAnimationClips(manifest);

  assert.deepEqual(
    clips.map((clip) => clip.id),
    [
      "blink-look-around",
      "idle-breathing",
      "walk",
      "walk-forward",
      "walk-right",
      "run",
      "run-right",
      "sit-down",
      "stand-up",
      "turn-around",
      "jump",
      "jump-right",
      "fall",
      "fall-right",
      "land",
      "land-right",
      "tail-swish",
      "grooming",
      "happy",
      "startled",
      "annoyed"
    ]
  );
  assert.deepEqual(
    clips.map((clip) => [clip.id, clip.durationMs, clip.frames.length]),
    [
      ["blink-look-around", 2440, 4],
      ["idle-breathing", 2400, 6],
      ["walk", 800, 8],
      ["walk-forward", 800, 8],
      ["walk-right", 800, 8],
      ["run", 540, 6],
      ["run-right", 540, 6],
      ["sit-down", 840, 6],
      ["stand-up", 840, 6],
      ["turn-around", 900, 5],
      ["jump", 600, 4],
      ["jump-right", 600, 4],
      ["fall", 520, 4],
      ["fall-right", 520, 4],
      ["land", 640, 4],
      ["land-right", 640, 4],
      ["tail-swish", 1080, 6],
      ["grooming", 1940, 10],
      ["happy", 760, 3],
      ["startled", 760, 3],
      ["annoyed", 760, 3]
    ]
  );
});

test("the active Starlight Cat production target has every planned bitmap pose", async () => {
  const manifest = JSON.parse(
    await readFile(
      new URL("../packs/starlight-cat/manifest.json", import.meta.url),
      "utf8"
    )
  );
  const authoredPoseIds = new Set(manifest.poses.map((pose) => pose.id));
  const plannedPoseIds = manifest.production.animationSets.flatMap(
    (animationSet) => animationSet.poseIds
  );

  assert.equal(plannedPoseIds.length, 111);
  assert.ok(plannedPoseIds.every((poseId) => authoredPoseIds.has(poseId)));
  assert.equal(manifest.runtime.stage, "animated");
  assert.deepEqual(manifest.production.vectorization, {
    status: "ready",
    unlockWhen: "all-required-poses-approved"
  });
  assert.deepEqual(
    manifest.production.animationSets.map((animationSet) => animationSet.id),
    manifest.animations
      .map((clip) => clip.id)
      .sort(
        (left, right) =>
          manifest.production.animationSets.findIndex(
            (animationSet) => animationSet.id === left
          ) -
          manifest.production.animationSets.findIndex(
            (animationSet) => animationSet.id === right
          )
      )
  );
});

test("directional derived sets preserve explicit source provenance", async () => {
  const manifest = JSON.parse(
    await readFile(
      new URL("../packs/starlight-cat/manifest.json", import.meta.url),
      "utf8"
    )
  );

  for (const id of ["run-right", "jump-right", "fall-right", "land-right"]) {
    const animationSet = manifest.production.animationSets.find((set) => set.id === id);
    assert.equal(animationSet.direction.id, "right");
    assert.equal(animationSet.derivedFrom.transform, "lossless-horizontal-mirror");
    for (const poseId of animationSet.poseIds) {
      const pose = manifest.poses.find((candidate) => candidate.id === poseId);
      assert.equal(pose.derivedFrom.transform, "lossless-horizontal-mirror");
    }
  }
});

test("chained transition sets share byte-identical boundary poses", async () => {
  const pairs = [
    ["jump/jump-04.png", "fall/fall-01.png"],
    ["fall/fall-04.png", "land/land-01.png"],
    ["jump-right/jump-right-04.png", "fall-right/fall-right-01.png"],
    ["fall-right/fall-right-04.png", "land-right/land-right-01.png"],
    ["sit-down/sit-down-06.png", "stand-up/stand-up-01.png"],
    ["sit-down/sit-down-01.png", "stand-up/stand-up-06.png"]
  ];

  for (const [from, to] of pairs) {
    const [fromBytes, toBytes] = await Promise.all([
      readFile(new URL(`../packs/starlight-cat/assets/poses/animations/${from}`, import.meta.url)),
      readFile(new URL(`../packs/starlight-cat/assets/poses/animations/${to}`, import.meta.url))
    ]);
    assert.deepEqual(fromBytes, toBytes, `${from} should hand off exactly to ${to}`);
  }
});

test("the static cat pose exposes its bitmap class hierarchy", () => {
  const manifest = poseManifestFixture();
  manifest.poses.push({
    ...manifest.poses[0],
    id: "profile-right",
    label: "Profile right",
    asset: "assets/profile-right.png"
  });
  const character = new StarlightCatPose({
    pack: {
      manifest
    },
    container: {
      replaceChildren() {}
    }
  });

  assert.ok(character instanceof BitmapPoseCharacter);
  assert.deepEqual(character.classChain, [
    "BaseCharacter",
    "BitmapPoseCharacter",
    "StarlightCatPose"
  ]);
  assert.equal(character.snapshot().pose, "pose-01-front");
  assert.equal(character.snapshot().background, "transparent");
  assert.deepEqual(character.availableAnimations, []);
  assert.equal(typeof character.setPose, "function");

  character.setPose("profile-right");
  assert.equal(character.snapshot().pose, "profile-right");
  assert.equal(character.snapshot().state, "ready");
});

test("legacy model-sheet packs retain a bitmap preview compatibility path", () => {
  const character = new BitmapPoseCharacter({
    pack: {
      manifest: {
        entrypoints: {
          preview: "assets/model-sheet.png"
        }
      }
    },
    container: {
      replaceChildren() {}
    }
  });

  assert.equal(character.snapshot().pose, "legacy-preview");
  assert.equal(character.snapshot().background, "opaque");
});

test("the browser adapter exposes its exact id, version, and supported render modes", () => {
  const adapter = new WebBitmapAdapter();

  assert.ok(adapter instanceof CharacterAdapter);
  assert.equal(adapter.id, "web-bitmap");
  assert.equal(adapter.version, "0.1.0");
  assert.deepEqual(adapter.renderModes, ["sprite", "model-sheet"]);
  assert.equal(
    adapter.supports({
      runtime: {
        renderMode: "sprite",
        adapter: {
          id: "web-bitmap",
          version: "0.1.0"
        }
      }
    }),
    true
  );
});

test("bitmap game consumers can opt out of duplicate eager frame preloading", () => {
  const manifest = {
    ...poseManifestFixture(),
    runtime: {
      renderMode: "sprite",
      adapter: {
        id: "web-bitmap",
        version: "0.1.0"
      }
    }
  };
  const character = new WebBitmapAdapter().create(
    { manifest },
    { replaceChildren() {} },
    { preloadAnimations: false }
  );

  assert.equal(character.preloadAnimations, false);
});

test("the free web rig adapter is registered against the engine-neutral rig modes", () => {
  const adapter = new WebRigAdapter();

  assert.ok(adapter instanceof CharacterAdapter);
  assert.equal(adapter.id, "web-rig");
  assert.equal(adapter.version, "0.1.0");
  assert.deepEqual(adapter.renderModes, ["skeletal-2d", "hybrid-2d"]);
  assert.equal(
    adapter.supports({
      runtime: {
        renderMode: "skeletal-2d",
        adapter: {
          id: "web-rig",
          version: "0.1.0"
        }
      }
    }),
    true
  );
});

test("the adapter factory rejects undeclared implementations", () => {
  assert.throws(
    () =>
      createCharacter(
        {
          manifest: {
            runtime: {
              renderMode: "sprite",
              adapter: {
                id: "game-unknown",
                version: "9.0.0"
              }
            }
          }
        },
        {
          replaceChildren() {}
        }
      ),
    (error) =>
      error instanceof CharacterPackError &&
      error.code === "ADAPTER_UNSUPPORTED"
  );
});
