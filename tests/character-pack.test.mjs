import assert from "node:assert/strict";
import { test } from "node:test";
import {
  blake3,
  canonicalFileTableV2,
  canonicalPackDescriptor,
  canonicalProofStatement,
  CharacterPackError,
  canonicalFileTable,
  sha256,
  signingPayload,
  validateManifestShape,
  verifyPack
} from "../src/character-pack.js";

async function fixture(overrides = {}) {
  const bytes = new TextEncoder().encode("starlight");
  const digest = await sha256(bytes);
  const files = [
    {
      path: "assets/preview.txt",
      mediaType: "text/plain",
      role: "preview",
      bytes: bytes.byteLength,
      sha256: digest
    }
  ];
  const manifest = {
    schemaVersion: "1.0",
    id: "gallery.test-character",
    version: "0.1.0",
    name: "Test Character",
    kind: "2d-hybrid",
    runtime: {
      stage: "concept",
      renderMode: "model-sheet",
      pixelsPerUnit: 256,
      origin: "bottom-center"
    },
    entrypoints: {
      preview: "assets/preview.txt"
    },
    files,
    integrity: {
      algorithm: "sha256",
      canonicalization: "character-pack-file-table-v1",
      contentRoot: await sha256(canonicalFileTable(files))
    },
    creator: {
      displayName: "Unsigned fixture"
    },
    ...overrides
  };

  return { bytes, manifest };
}

async function blake3Fixture() {
  const { bytes, manifest } = await fixture();
  const file = manifest.files[0];
  file.digests = {
    "blake3-256": await blake3(bytes),
    "sha2-256": file.sha256
  };
  manifest.version = "0.2.0";
  manifest.poses = [
    {
      id: "front",
      label: "Front",
      asset: "assets/preview.txt",
      facingDegrees: 0,
      anchor: [0.5, 1],
      dimensions: {
        width: 1,
        height: 1
      },
      background: "transparent"
    }
  ];
  manifest.production = {
    strategy: "bitmap-first",
    phase: "bitmap-turnaround",
    sourcePolicy: "source-faithful-bitmap",
    vectorization: {
      status: "blocked",
      unlockWhen: "all-required-views-approved"
    },
    requiredViews: [
      {
        id: "front",
        label: "Front",
        facingDegrees: 0,
        status: "approved",
        pose: "front"
      },
      {
        id: "profile-right",
        label: "Profile right",
        facingDegrees: 90,
        status: "planned"
      }
    ]
  };
  manifest.adapterTargets = [
    {
      id: "web-rig",
      className: "WebRigAdapter",
      version: "0.1.0",
      status: "planned",
      inclusion: "optional",
      enabledByDefault: true,
      cost: "free",
      runtimeLicense: "project-native",
      requires: ["approved-bitmap-turnaround"]
    },
    {
      id: "spine",
      className: "SpineAdapter",
      version: "0.1.0",
      status: "blocked-license",
      inclusion: "external",
      enabledByDefault: false,
      cost: "paid-license",
      runtimeLicense: "Spine license required",
      requires: ["licensed-spine-export"]
    }
  ];
  manifest.integrity = {
    algorithm: "blake3-256",
    canonicalization: "character-pack-file-table-v2",
    contentRoot: await blake3(canonicalFileTableV2(manifest.files)),
    legacy: {
      algorithm: "sha256",
      canonicalization: "character-pack-file-table-v1",
      contentRoot: await sha256(canonicalFileTable(manifest.files))
    }
  };
  manifest.proofs = {
    version: "1.0",
    statement: {
      domain: "dregg.character-pack.v1",
      relation: "character_pack_commitment_v1",
      subject: `${manifest.id}@${manifest.version}`,
      descriptor: {
        algorithm: "blake3-256",
        value: ""
      },
      commitment: {
        algorithm: manifest.integrity.algorithm,
        value: manifest.integrity.contentRoot
      },
      digest: ""
    },
    dregg: {
      format: "dregg-semantic-receipt-v1",
      status: "unanchored",
      relation: "character_pack_commitment_v1",
      statementDigest: "",
      requiredReceiptBindings: [
        "old_root",
        "program_root",
        "vk8",
        "proof",
        "new_root",
        "result",
        "turn_index",
        "epoch"
      ],
      publicInputs: {}
    },
    authenticity: {
      status: "unsigned",
      acceptedSuites: ["ML-DSA-65", "SLH-DSA-SHAKE-128s"],
      legacySuites: ["Ed25519"]
    }
  };
  manifest.proofs.statement.descriptor.value = await blake3(
    canonicalPackDescriptor(manifest)
  );
  manifest.proofs.statement.digest = await blake3(canonicalProofStatement(manifest));
  manifest.proofs.dregg.statementDigest = manifest.proofs.statement.digest;
  manifest.proofs.dregg.publicInputs = {
    subject: manifest.proofs.statement.subject,
    descriptor: manifest.proofs.statement.descriptor,
    commitment: manifest.proofs.statement.commitment,
    statementDigest: manifest.proofs.statement.digest
  };
  return { bytes, manifest };
}

test("canonical file tables are sorted by path", () => {
  const table = canonicalFileTable([
    { path: "z", bytes: 2, sha256: "b" },
    { path: "a", bytes: 1, sha256: "a" }
  ]);

  assert.equal(table, "a\u00001\u0000a\nz\u00002\u0000b\n");
});

test("BLAKE3 matches the official empty-input vector", async () => {
  assert.equal(
    await blake3(new Uint8Array()),
    "af1349b9f5f9a1a6a0404dea36dcc9499bcb25c9adc112b7cc9a93cae41f3262"
  );
});

test("a DREGG-ready BLAKE3 pack verifies both digest generations", async () => {
  const { bytes, manifest } = await blake3Fixture();
  const pack = await verifyPack(manifest, async () => bytes);

  assert.equal(pack.manifest.integrity.algorithm, "blake3-256");
  assert.equal(pack.checks[0].algorithm, "blake3-256");
  assert.equal(pack.proofs.statement, "verified");
  assert.equal(pack.proofs.dregg.status, "unanchored");
  assert.equal(pack.proofs.authenticity.status, "unsigned");
});

test("pack verification reports incremental asset and byte progress", async () => {
  const { bytes, manifest } = await blake3Fixture();
  const progress = [];

  await verifyPack(manifest, async () => bytes, {
    onProgress: (update) => progress.push(update)
  });

  assert.deepEqual(progress, [
    {
      path: manifest.files[0].path,
      verified: 1,
      total: 1,
      verifiedBytes: bytes.byteLength,
      totalBytes: bytes.byteLength
    }
  ]);
});

test("pack verification bounds parallel asset work and preserves manifest order", async () => {
  const { bytes, manifest } = await fixture();
  manifest.files = ["a", "b", "c", "d"].map((name) => ({
    ...manifest.files[0],
    path: `assets/${name}.txt`
  }));
  manifest.entrypoints.preview = manifest.files[0].path;
  manifest.integrity.contentRoot = await sha256(canonicalFileTable(manifest.files));

  let activeResolvers = 0;
  let maximumResolvers = 0;
  const pack = await verifyPack(
    manifest,
    async () => {
      activeResolvers += 1;
      maximumResolvers = Math.max(maximumResolvers, activeResolvers);
      await new Promise((resolve) => setTimeout(resolve, 5));
      activeResolvers -= 1;
      return bytes;
    },
    { concurrency: 2 }
  );

  assert.equal(maximumResolvers, 2);
  assert.deepEqual(
    pack.checks.map((check) => check.path),
    manifest.files.map((file) => file.path)
  );
  assert.deepEqual([...pack.assets.keys()], manifest.files.map((file) => file.path));
});

test("a DREGG statement cannot be substituted across character versions", async () => {
  const { bytes, manifest } = await blake3Fixture();
  manifest.proofs.statement.subject = "gallery.other-character@0.2.0";

  await assert.rejects(
    () => verifyPack(manifest, async () => bytes),
    (error) =>
      error instanceof CharacterPackError &&
      error.code === "PROOF_STATEMENT_INVALID"
  );
});

test("DREGG public inputs must bind the same character statement", async () => {
  const { bytes, manifest } = await blake3Fixture();
  manifest.proofs.dregg.publicInputs.statementDigest = "0".repeat(64);

  await assert.rejects(
    () => verifyPack(manifest, async () => bytes),
    (error) =>
      error instanceof CharacterPackError &&
      error.code === "DREGG_ENVELOPE_INVALID"
  );
});

test("the proof descriptor binds runtime-facing character metadata", async () => {
  const { bytes, manifest } = await blake3Fixture();
  manifest.runtime.pixelsPerUnit = 128;

  await assert.rejects(
    () => verifyPack(manifest, async () => bytes),
    (error) =>
      error instanceof CharacterPackError &&
      error.code === "PACK_DESCRIPTOR_INVALID"
  );
});

test("bitmap-first packs keep vectorization blocked until every view is approved", async () => {
  const { bytes, manifest } = await blake3Fixture();
  manifest.production.vectorization.status = "ready";

  await assert.rejects(
    () => verifyPack(manifest, async () => bytes),
    (error) =>
      error instanceof CharacterPackError &&
      error.code === "VECTORIZATION_GATE_INVALID"
  );
});

test("approved turnaround views must reference a declared bitmap pose", async () => {
  const { bytes, manifest } = await blake3Fixture();
  manifest.production.requiredViews[0].pose = "missing";

  await assert.rejects(
    () => verifyPack(manifest, async () => bytes),
    (error) =>
      error instanceof CharacterPackError &&
      error.code === "PRODUCTION_POSE_MISSING"
  );
});

test("turnaround sets can declare complete ordered 30-degree pose rings", async () => {
  const { manifest } = await blake3Fixture();
  manifest.production.requiredViews = Array.from({ length: 12 }, (_, index) => ({
    id: `standing-${String(index * 30).padStart(3, "0")}`,
    label: `Standing ${index * 30} degrees`,
    facingDegrees: index * 30,
    status: "planned"
  }));
  manifest.production.turnaroundSets = [
    {
      id: "standing",
      label: "Standing",
      poseMode: "standing",
      startDegrees: 0,
      incrementDegrees: 30,
      positiveDirection: "viewer-orbit-right",
      viewIds: manifest.production.requiredViews.map((view) => view.id)
    }
  ];

  assert.doesNotThrow(() => validateManifestShape(manifest));
});

test("turnaround sets reject an unknown positive-angle direction", async () => {
  const { manifest } = await blake3Fixture();
  manifest.production.turnaroundSets = [
    {
      id: "standing",
      label: "Standing",
      poseMode: "standing",
      startDegrees: 0,
      incrementDegrees: 180,
      positiveDirection: "clockwise-ish",
      viewIds: ["front", "profile-right"]
    }
  ];

  assert.throws(() => validateManifestShape(manifest), (error) => {
    return (
      error instanceof CharacterPackError &&
      error.code === "TURNAROUND_SET_INVALID"
    );
  });
});

test("turnaround sets reject missing or out-of-order angles", async () => {
  const { manifest } = await blake3Fixture();
  manifest.production.turnaroundSets = [
    {
      id: "standing",
      label: "Standing",
      poseMode: "standing",
      startDegrees: 0,
      incrementDegrees: 180,
      viewIds: ["front", "profile-right"]
    }
  ];

  assert.throws(() => validateManifestShape(manifest), (error) => {
    return (
      error instanceof CharacterPackError &&
      error.code === "TURNAROUND_SET_VIEW_INVALID"
    );
  });
});

test("animation sets reserve an explicit globally unique id for every bitmap pose", async () => {
  const { manifest } = await blake3Fixture();
  manifest.production.vectorization.unlockWhen = "all-required-poses-approved";
  manifest.production.animationSets = [
    {
      id: "idle-breathing",
      label: "Idle breathing",
      assetDirectory: "assets/poses/animations/idle-breathing",
      minPoses: 2,
      maxPoses: 4,
      targetPoses: 2,
      playback: "loop",
      poseIds: ["idle-breathing-01", "idle-breathing-02"]
    },
    {
      id: "tail-swish",
      label: "Tail swish",
      assetDirectory: "assets/poses/animations/tail-swish",
      minPoses: 2,
      maxPoses: 4,
      targetPoses: 2,
      playback: "loop",
      poseIds: ["tail-swish-01", "tail-swish-02"]
    }
  ];

  assert.doesNotThrow(() => validateManifestShape(manifest));
});

test("animation pose ids cannot be reused between animation sets", async () => {
  const { manifest } = await blake3Fixture();
  manifest.production.vectorization.unlockWhen = "all-required-poses-approved";
  manifest.production.animationSets = [
    {
      id: "idle",
      label: "Idle",
      assetDirectory: "assets/poses/animations/idle",
      minPoses: 1,
      maxPoses: 2,
      targetPoses: 1,
      playback: "loop",
      poseIds: ["shared-pose-01"]
    },
    {
      id: "walk",
      label: "Walk",
      assetDirectory: "assets/poses/animations/walk",
      minPoses: 1,
      maxPoses: 2,
      targetPoses: 1,
      playback: "loop",
      poseIds: ["shared-pose-01"]
    }
  ];

  assert.throws(() => validateManifestShape(manifest), {
    code: "ANIMATION_POSE_INVALID"
  });
});

test("animation direction metadata is additive and normalized", async () => {
  const { manifest } = await blake3Fixture();
  manifest.production.vectorization.unlockWhen = "all-required-poses-approved";
  manifest.production.animationSets = [
    {
      id: "walk-right",
      label: "Walk right",
      assetDirectory: "assets/poses/animations/walk-right",
      minPoses: 1,
      maxPoses: 2,
      targetPoses: 1,
      playback: "loop",
      direction: {
        id: "right",
        facingDegrees: 90,
        travelVector: {
          x: 1,
          y: 0
        }
      },
      poseIds: ["walk-right-01"]
    }
  ];

  assert.doesNotThrow(() => validateManifestShape(manifest));
});

test("animation direction metadata rejects a stationary travel vector", async () => {
  const { manifest } = await blake3Fixture();
  manifest.production.vectorization.unlockWhen = "all-required-poses-approved";
  manifest.production.animationSets = [
    {
      id: "walk-forward",
      label: "Walk forward",
      assetDirectory: "assets/poses/animations/walk-forward",
      minPoses: 1,
      maxPoses: 2,
      targetPoses: 1,
      playback: "loop",
      direction: {
        id: "forward",
        facingDegrees: 0,
        travelVector: {
          x: 0,
          y: 0
        }
      },
      poseIds: ["walk-forward-01"]
    }
  ];

  assert.throws(() => validateManifestShape(manifest), {
    code: "ANIMATION_DIRECTION_INVALID"
  });
});

test("animation target counts must equal their explicit pose-id lists", async () => {
  const { manifest } = await blake3Fixture();
  manifest.production.vectorization.unlockWhen = "all-required-poses-approved";
  manifest.production.animationSets = [
    {
      id: "walk",
      label: "Walk",
      assetDirectory: "assets/poses/animations/walk",
      minPoses: 2,
      maxPoses: 4,
      targetPoses: 3,
      playback: "loop",
      poseIds: ["walk-01", "walk-02"]
    }
  ];

  assert.throws(() => validateManifestShape(manifest), {
    code: "ANIMATION_SET_INVALID"
  });
});

test("authored animation poses must live inside their declared set directory", async () => {
  const { manifest } = await blake3Fixture();
  manifest.production.vectorization.unlockWhen = "all-required-poses-approved";
  manifest.production.animationSets = [
    {
      id: "idle",
      label: "Idle",
      assetDirectory: "assets/poses/animations/idle",
      minPoses: 1,
      maxPoses: 2,
      targetPoses: 1,
      playback: "loop",
      poseIds: ["front"]
    }
  ];

  assert.throws(() => validateManifestShape(manifest), {
    code: "ANIMATION_POSE_DIRECTORY_INVALID"
  });
});

test("animation plans keep vectorization locked until every pose exists", async () => {
  const { manifest } = await blake3Fixture();
  manifest.production.vectorization = {
    status: "ready",
    unlockWhen: "all-required-poses-approved"
  };
  manifest.production.animationSets = [
    {
      id: "walk",
      label: "Walk",
      assetDirectory: "assets/poses/animations/walk",
      minPoses: 1,
      maxPoses: 2,
      targetPoses: 1,
      playback: "loop",
      poseIds: ["walk-01"]
    }
  ];

  assert.throws(() => validateManifestShape(manifest), {
    code: "VECTORIZATION_GATE_INVALID"
  });
});

test("bitmap frame-sequence clips are additive and reference declared poses", async () => {
  const { manifest } = await blake3Fixture();
  manifest.runtime.renderMode = "sprite";
  manifest.animations = [
    {
      id: "blink-look",
      label: "Blink / look",
      kind: "frame-sequence",
      durationMs: 240,
      loop: true,
      frames: [
        { poseId: "front", durationMs: 120 },
        { poseId: "front", durationMs: 120 }
      ]
    }
  ];

  assert.doesNotThrow(() => validateManifestShape(manifest));
});

test("bitmap frame-sequence clips reject undeclared poses", async () => {
  const { manifest } = await blake3Fixture();
  manifest.runtime.renderMode = "sprite";
  manifest.animations = [
    {
      id: "blink-look",
      label: "Blink / look",
      kind: "frame-sequence",
      durationMs: 240,
      loop: true,
      frames: [
        { poseId: "front", durationMs: 120 },
        { poseId: "missing", durationMs: 120 }
      ]
    }
  ];

  assert.throws(() => validateManifestShape(manifest), {
    code: "BITMAP_ANIMATION_INVALID"
  });
});

test("paid adapter targets cannot become default bundled dependencies", async () => {
  const { bytes, manifest } = await blake3Fixture();
  manifest.adapterTargets[1].enabledByDefault = true;

  await assert.rejects(
    () => verifyPack(manifest, async () => bytes),
    (error) =>
      error instanceof CharacterPackError &&
      error.code === "ADAPTER_LICENSE_INVALID"
  );
});

test("DREGG envelopes cannot omit a universal receipt binding", async () => {
  const { bytes, manifest } = await blake3Fixture();
  manifest.proofs.dregg.requiredReceiptBindings =
    manifest.proofs.dregg.requiredReceiptBindings.filter(
      (binding) => binding !== "program_root"
    );

  await assert.rejects(
    () => verifyPack(manifest, async () => bytes),
    (error) =>
      error instanceof CharacterPackError &&
      error.code === "DREGG_BINDING_MISSING"
  );
});

test("a valid pack verifies every asset and the content root", async () => {
  const { bytes, manifest } = await fixture();
  const pack = await verifyPack(manifest, async () => bytes);

  assert.equal(pack.key, "gallery.test-character@0.1.0");
  assert.equal(pack.checks[0].status, "verified");
  assert.equal(pack.signature.status, "unsigned");
  assert.equal(pack.assets.get("assets/preview.txt").size, bytes.byteLength);
});

test("asset tampering is rejected", async () => {
  const { manifest } = await fixture();

  await assert.rejects(
    () => verifyPack(manifest, async () => new TextEncoder().encode("changed!!!")),
    (error) =>
      error instanceof CharacterPackError &&
      ["ASSET_HASH_INVALID", "ASSET_SIZE_INVALID"].includes(error.code)
  );
});

test("unsafe file paths are rejected before asset reads", async () => {
  const { manifest } = await fixture();
  manifest.files[0].path = "../preview.txt";

  assert.throws(() => validateManifestShape(manifest), {
    code: "UNSAFE_PATH"
  });
});

test("the signing payload binds id, version, and content root", async () => {
  const { manifest } = await fixture();
  assert.equal(
    signingPayload(manifest),
    `character-pack-v1\ngallery.test-character\n0.1.0\n${manifest.integrity.contentRoot}`
  );
});

test("an Ed25519 creator signature verifies the immutable character version", async () => {
  const { bytes, manifest } = await fixture();
  const keyPair = await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"]);
  const publicKey = new Uint8Array(await crypto.subtle.exportKey("raw", keyPair.publicKey));
  const signature = new Uint8Array(
    await crypto.subtle.sign(
      "Ed25519",
      keyPair.privateKey,
      new TextEncoder().encode(signingPayload(manifest))
    )
  );

  manifest.creator = {
    displayName: "Test Creator",
    signature: {
      algorithm: "Ed25519",
      publicKey: Buffer.from(publicKey).toString("base64url"),
      value: Buffer.from(signature).toString("base64url")
    }
  };

  const pack = await verifyPack(manifest, async () => bytes);
  assert.equal(pack.signature.status, "verified");
  assert.equal(pack.signature.label, "Signed by Test Creator");
});
