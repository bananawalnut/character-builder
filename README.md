# Character Kit

Character Kit is a local-first 2D character builder and runtime.
Starlight Cat is its first bundled example, with 142 poses, 21 animations, and
three independent ObjectPacks. The reusable core loads and verifies packs, selects
rendering adapters, and supports separately rooted behavior editing.
A character or interactable object is a declarative folder whose assets are individually
hashed and whose root digest can later be signed by a creator or anchored on-chain.

The included web interface:

- loads the supplied Starlight Cat as a transparent PNG pose;
- toggles between the cat and three independently verifiable ObjectPacks;
- discloses and invokes object-defined namespaced interactions, input schemas, tiers,
  level gates, permission gates, and effects through Rust/WASM;
- verifies every asset with BLAKE3 and SHA-256 in the browser;
- checks the pack's primary BLAKE3 root and SHA-256 migration root;
- validates a domain-separated DREGG-compatible proof statement;
- mounts the character through a shared class interface;
- plays all 21 pack-declared bitmap frame sequences with pause, restart, and speed controls;
- provides a playable flat 2D bitmap arena with a Rust/WASM Player runtime, movement,
  jumping, nearby-object interaction, animation triggers, and live tuning controls;
- switches the local session between controlling the cat and acting as another player;
- registers interactions on the cat and edits their ordered default reaction chains;
- edits positions, action transitions, interaction contracts, and reactions in a
  Behavior Studio whose drafts have an independent BLAKE3 root, including a draggable
  full-machine builder where users add position and animation-edge templates, connect
  them, remove them, and select an initial position;
- exposes the exact pose dimensions and source relationship;
- imports a local character folder without uploading it;
- stores verified packs in IndexedDB on the current device; and
- verifies an Ed25519 creator signature when a pack includes one.

No UI framework or paid character runtime is required for this first slice. The
verifier uses the dependency-local `@noble/hashes` BLAKE3 implementation.

## Run it

Requirements: Git LFS, Node 20.20 or newer, and Rust 1.96.0 with the WASM target.

```bash
git clone https://github.com/bananawalnut/character-builder.git
cd character-builder
git lfs install --local
git lfs pull
git lfs fsck
npm ci --ignore-scripts --no-audit --no-fund
rustup toolchain install 1.96.0 --profile minimal
rustup target add --toolchain 1.96.0 wasm32-unknown-unknown
npm run check
npm run dev
```

Open `http://127.0.0.1:4173`.

The rendered technical specification is available at
`http://127.0.0.1:4173/docs.html`. It separates the browser rendering hierarchy,
Rust trait/composition hierarchy, pack aggregation model, interaction lifecycle, and
bounded verification claims so arrows cannot be mistaken for inheritance.

Opening `index.html` directly now forwards to that HTTP origin. Browsers assign
`file://` pages a `null` origin and block the ES-module, WASM, and asset requests needed
by the character runtime. The loopback development server therefore supplies permissive
read-only CORS headers for its static GET/HEAD resources and handles OPTIONS preflight;
it does not enable credentialed cross-origin requests.


## Core and examples

| Area | Responsibility |
|---|---|
| `src/character-pack.js`, `src/pack-catalog.js`, `schema/` | Portable pack loading, content commitments, collections, and contracts |
| `src/character-runtime.js`, `src/object-runtime.js` | Rendering adapters, pose/clip playback, and object consumers |
| `src/behavior-profile.js`, `src/behavior-flowchart.js` | Behavior validation, independent roots, and graph editing |
| `runtime/player-wasm/`, `src/player-runtime.js` | Bounded Rust gameplay and its browser ABI |
| `src/app.js`, `src/bitmap-game-demo.js`, `index.html` | Browser builder and demonstration host |
| `packs/`, `profiles/starlight-cat/`, `src/bundled-example.js` | Bundled example data and host defaults |

[Build another character](docs/character-builder.md) describes the extension path.
The pack loader and bitmap renderer accept other valid character packs. The arena
currently expects the bundled movement/animation vocabulary, and Rust embeds the
example's default BehaviorProfile at compile time. The `StarlightCatPose` and legacy
`StarlightCatCharacter` subclasses retain their compatibility names. This first pass
does not claim arbitrary gameplay rigs or image generation from a prompt.

[Optional agent workflow](docs/agent-workflow.md) supplies reviewable prompts; no
Hermes service or agent dependency is required.

## Publication and rights

This public source snapshot excludes private recovery history, raw prompts, session
records, and forensic material. Existing pack identities, manifests, asset bytes,
and integrity roots are retained. This is a development derivative, not an exact
historical recovery release. [Rights and attribution](RIGHTS.md) keeps code and art
licensing explicit: public visibility does not provide an open-source or artwork
license. Third-party dependencies keep their own licenses.

Historical JSON Schemas have known strict-conformance defects. Existing checks
exercise application validation, integrity, and runtime behavior; they do not
certify complete JSON Schema conformance or execution correctness. The missing
private draft-catalog request has been removed; the gallery now uses verified
manifest data. Complete mobile, assistive-technology, and cross-browser acceptance
remain outside the automated suite.

## Staged browser boot

The page includes the bundled seated bitmap as a high-priority bootstrap preview, so
the character is visible before JavaScript finishes loading or the full lossless pack
has been hashed. The preview is explicitly labelled as verifying and never unlocks
gameplay or claims trust. `loadBundledPack(url, options?)` verifies assets through a
bounded parallel pipeline, then promotes the pack to the interactive runtime only after
every declared asset passes its byte-length, BLAKE3, and SHA-256 checks.
Bundled asset URLs are also namespaced by the declared content root and may be cached
as immutable bytes. Reloads still re-hash those local bytes before trust or gameplay is
promoted, but avoid repeatedly transferring the unchanged 135 MB source pack.

The optional loader callbacks are additive and existing one-argument callers continue
to work unchanged:

```js
loadBundledPack(url, {
  onManifest(manifest) {},
  onProgress({ path, verified, total, verifiedBytes, totalBytes }) {}
});
```

The primary preview and gameplay runtime both decode animation bitmaps lazily. Their
source blobs still come from the completely verified local pack; this only removes all
111 animation-frame decodes from the initial interaction path.

## Pack layout

```text
packs/
├── catalog.json
├── objects/
│   ├── cushion/
│   │   ├── manifest.json
│   │   └── assets/cushion.png
│   ├── plate/
│   │   ├── manifest.json
│   │   └── assets/plate.png
│   └── biscuit/
│       ├── manifest.json
│       ├── assets/biscuit-square.png
│       └── assets/biscuit-oblong.png
└── starlight-cat/
    ├── collection.json
    └── ...

profiles/
└── starlight-cat/
    └── default.behavior.json

schema/
└── behavior-profile.schema.json
```

The active cat pack remains byte-for-byte unchanged at
`character-kit.starlight-cat@1.1.0`. `collection.json` is an optional composition
record: it commits exact member pack roots but does not copy, own, or make any member
dependent on another. Every listed object can therefore ship with the cat, with a
different character, or by itself.

```text
packs/starlight-cat/
├── manifest.json
├── assets/
│   └── poses/
│       ├── model-turnaround/
│       │   ├── <legacy-anchor-id>.png
│       │   ├── standing/
│       │   │   └── standing-<angle>.png
│       │   └── seated/
│       │       └── seated-<angle>.png
│       └── animations/
│           └── <animation-set-id>/
│               └── <pose-id>.png
├── source/
│   └── pose-01-original.png
└── versions/
    ├── 0.2.0/
    ├── 0.3.0/
    ├── 0.4.0/
    ├── 0.5.0/
    ├── 0.6.0/
    ├── 0.7.0/
    ├── 0.8.0/
    ├── 0.9.0/
    ├── 0.9.1/
    ├── 0.9.2/
    ├── 0.9.3/
    ├── 0.9.4/
    ├── 0.9.5/
    ├── 0.9.6/
    └── 1.0.0/
```

## Object packs and collections

The bundled catalog currently exposes four independently loadable packs:

| Pack | Type | Visuals | Disclosed interactions |
|---|---|---:|---|
| Starlight Cat | Character | 142 poses | Character interaction registry |
| Cushion | Object | 1 | `inspect`, `rest` |
| Plate | Object | 1 | `inspect`, `place-item` |
| Biscuit | Object | 2 variants | `inspect`, `pick-up`, `offer` |

Object interaction ids are local to their manifest and become callable namespaced ids
at runtime, such as `character-kit.cushion/rest`. Each contract carries its own semantic
version, label, description, discovery policy, tier, JSON-shaped input and output,
access requirements, and declarative effects. Current access requirements support
minimum player levels and permission strings. The browser workbench lets a caller vary
both claims, inspect locked and available calls, fill required inputs, and invoke an
available interaction through `InteractableObjectRuntime` and the Rust/WASM registry.

```text
ObjectPack manifest
└── InteractableObjectRuntime (browser boundary)
    └── InteractableObject (Rust/WASM)
        └── realizes IInteractable
```

The implementation and compatibility sequence is recorded in
[`docs/object-pack-plan.md`](docs/object-pack-plan.md).

The active `1.1.0` development pack contains 142 standalone transparent RGBA poses
plus the untouched source reference. The 143 declared files total 135.51 MiB because
the source-authoring bitmaps remain lossless PNGs. A later delivery profile can add
lossless WebP/AVIF or atlases without replacing these canonical originals. Prior pack
versions are archived under `versions/` and are not part of the active pack or its
content root.

The model sheet now declares two ordered pose rings: 12 standing bitmaps and 12 seated
bitmaps, each beginning at 0° and advancing in exact 30° increments through 330°.
Positive angles mean the viewer orbits right, so the cat faces screen-left at 90°,
rear at 180°, and screen-right at 270°. The complete standing ring now uses one
neutral four-paw stance: the square 0° cat looks straight ahead, while its head,
gaze, torso, and paws rotate together at every subsequent angle. All twelve standing
bitmaps share the 856px apparent height established by the 90° and 270° profiles,
horizontal centering, and a 1160px ground baseline. Seated 0° is a new head-on
bitmap based on seated 30° as the authoritative pose and identity reference. It
matches seated 30° at a 942px visible height, 551px horizontal center, and 1048px
baseline on the same 1254 × 1254 transparent canvas. All 24 standing and seated
turnaround views are approved. The older named
front/profile/rear and 45°/315° assets are
preserved as compatibility poses, but are not members of the standing 30° ring. Generation sources and private review records are retained separately; they are
not included in this public repository.

All 21 animation sets are complete as 111 separate 1254 × 1254 transparent PNG poses:

```text
packs/starlight-cat/assets/poses/animations/
├── idle-breathing/     6 poses · loop
├── blink-look-around/  3 poses · loop
├── walk/               8 poses · left loop
├── walk-forward/       8 poses · forward loop
├── walk-right/         8 poses · right loop
├── run/                6 poses · loop
├── run-right/          6 poses · right loop
├── sit-down/           6 poses · once
├── stand-up/           6 poses · once
├── turn-around/        5 poses · once
├── jump/               4 poses · once
├── jump-right/         4 poses · once
├── fall/               4 poses · once
├── fall-right/         4 poses · once
├── land/               4 poses · once
├── land-right/         4 poses · once
├── tail-swish/         6 poses · loop
├── grooming/          10 poses · loop
├── happy/              3 poses · once
├── startled/           3 poses · once
└── annoyed/            3 poses · once
```

Every pose has its own id, manifest record, BLAKE3 digest, SHA-256 migration digest,
and transparent file. The pose gallery is derived from the active verified manifest and asset blobs.
Original generation drafts are retained privately and are not required to run it.

## Playable bitmap animations

The pack now exposes 21 engine-neutral bitmap animations. Blink / look retains
its authored hold timing:

```json
{
  "id": "blink-look-around",
  "label": "Blink / look around",
  "kind": "frame-sequence",
  "durationMs": 2440,
  "loop": true,
  "frames": [
    { "poseId": "blink-look-around-01", "durationMs": 1100 },
    { "poseId": "blink-look-around-02", "durationMs": 120 },
    { "poseId": "blink-look-around-03", "durationMs": 1100 },
    { "poseId": "blink-look-around-02", "durationMs": 120 }
  ]
}
```

Playback contains four timed frames while storing only three pose assets; the blink
pose is referenced twice. `BitmapPoseCharacter` preloads those assets, swaps them
without executing pack code, and exposes playback through `play()`, `pause()`,
`resume()`, and `setSpeed()`. The browser starts this clip automatically and exposes
pause, restart, and 0.5×–2× speed controls.

The complete portable clip table is:

| Clip | Frames | Duration | Playback |
|---|---:|---:|---|
| Blink / look around | 4 timed / 3 assets | 2440ms | Loop |
| Idle breathing | 6 | 2400ms | Loop |
| Walk left (`walk`) | 8 | 800ms | Loop |
| Walk forward | 8 | 800ms | Loop |
| Walk right | 8 | 800ms | Loop |
| Run | 6 | 540ms | Loop |
| Sit down | 6 | 840ms | Once |
| Stand up | 6 | 840ms | Once |
| Turn around | 5 | 900ms | Once |
| Jump | 4 | 600ms | Once |
| Fall | 4 | 520ms | Once |
| Land | 4 | 640ms | Once |
| Tail swish | 6 | 1080ms | Loop |
| Grooming | 10 | 1940ms | Loop |
| Happy | 3 | 760ms | Once |
| Startled | 3 | 760ms | Once |
| Annoyed | 3 | 760ms | Once |

Expanding any set in the production map starts its clip through the same
`BitmapPoseCharacter.play(clipId)` interface.

The top workspace is the standalone model-pose viewer. It switches between complete
standing and seated 12-pose rings, displays every bitmap in a normalized square player
card, and rotates in 30° order from 0° through 330°. Approval state remains visible
on every pose. The production section owns the sticky runtime preview.
Expanding a playable animation set starts its declared clip, expanding an authored set
without timing selects its first pose, and selecting any available turnaround or
animation pose calls `setPose(poseId)` directly.

## Bitmap gameplay demo

The **Bitmap gameplay lab** is the first game-adapter proving ground. It mounts a
second `StarlightCatPose` through `WebBitmapAdapter`, with animation preloading disabled
for the demo instance so the browser does not decode all 111 frames twice. Frames are
resolved lazily from the already verified local pack as actions request them.

The original SWRL code was used only as naming input. The runtime is adapted for this
2D bitmap character and implemented in dependency-free Rust compiled to WebAssembly:

```text
IState (trait) ← GameplayState
IInteractable (trait) ← Entity<S>, Player, DemoInteractable, and InteractableObject

Player
├── composes Entity<GameplayState>
├── owns CommandRegistry
├── pose: PlayerPose2D { position: Vec2, facing }
├── set_state(state): void
├── get_state(): PlayerState2D
├── get_interactions(): InteractionSchema[]
├── get_registered_interactions(): CharacterInteraction[]
├── act(action: PlayerAction): InteractionResult
└── interact(data: InteractionData): InteractionResult

ReactionRegistry
├── ReactionChain::on(interaction).then(animation, duration)
├── defaults character.click → blink-look-around → happy
├── defaults character.drop_registered → startled → tail-swish
└── rejects registered-object interactions from unregistered sources

BitmapGameplayController
├── owns Player
├── owns DemoInteractable
├── controls StarlightCatPose
├── maps WASD → x/y movement → directional walk clips
├── maps Shift → facing-aware run or direction-safe forward fallback
├── maps Space → separate elevation → left/right jump/fall/land chain
├── maps C → sit-down / seated hold / stand-up
├── switches controller / visitor session roles
├── receives registered interactions targeting the cat
├── executes and exposes editable reaction chains
├── owns BehaviorRegistry, positionState, and activeTransition
├── compiles position-terminal transitions through the WASM ABI
└── dispatches E through Player.interact(data)
```

The behavior hierarchy is composition rather than inheritance:

```text
BehaviorProfile
├── composes 1..* CharacterPosition
├── composes 1..* AnimationTransition
└── composes 0..* ReactionPlan

AnimationTransition
├── references fromPosition
├── contains 1..4 animation segments
└── terminates at toPosition

BitmapGameplayController
└── owns BehaviorRegistry (the bounded Rust compilation)
```

`standing` and `seated` are semantic positions, each with twelve 30-degree bitmap
variants. Jump, fall, and land are not positions: the left and right paths are
three-segment composite transitions that both terminate at `standing`. Every transition
MUST name a declared source and destination position, and its terminal position MUST
equal that destination.

`DemoInteractable` remains the fixed Signal Orb test fixture. `InteractableObject` is
the configurable non-playable class used by ObjectPacks; its hollow UML realization
arrow points toward `IInteractable`, meaning the object implements that interface.

The Rust crate is split into behavior registry, contract, entity, command registry, reaction registry,
player, controller, and ABI modules under `runtime/player-wasm/src/`.
`wasm/player_runtime.wasm` is the
browser artifact. `src/player-runtime.js` is deliberately only a thin bridge that
loads the module, converts browser action objects to ABI values, and asks the existing
bitmap adapter to display the animation selected by Rust. DOM events and rendering
remain in `src/bitmap-game-demo.js`; no player state or movement physics live there.

The live panel adjusts walk speed, sprint multiplier, jump force, gravity, and
character scale without changing `manifest.json` or any committed asset. Direct
animation buttons exercise idle, look, turn, tail, grooming, and reaction clips. The
action-schema list and interaction log show the actual command contract being dispatched
rather than a UI-only approximation. The full-machine editor reads the verified
`behavior-profile@0.1.0` embedded by Rust/WASM and renders the machine authored by the
user—not the entire pack capability catalog. The verified profile remains available as
a template. A new machine begins with Standing + Idle; the palette adds verified
position and action-transition templates, and source/terminal connections can be made
on the canvas. Selecting a node opens its contract; dragging or arrow-key movement
changes workspace layout only, while topology, endpoint, mode, completion, and initial
position edits change the local BehaviorProfile draft. The graph marks the active Rust
position and transition and keeps each composite airborne chain inside one edge.
Applying a valid draft compiles the complete machine—source positions, terminal
positions, and animation segments—into the bounded Rust registry; it does not change
the character pack root.
The adjacent reaction editor reads `character-interactions@0.1.0` and
`reaction-chain@0.1.0` from the WASM producer. It edits the Rust registry through the
ABI and displays the same fluent `on(...).then(...)` chain a native or Character Server
client can construct. Pointer clicks and registered-object drops are only browser input
adapters for those transport-neutral interactions.

The arena HUD also derives a scene-prop shelf from the active collection's verified
ObjectPacks. Each declared visual is independently addable—including both Biscuit
variants—and every click creates a new temporary scene instance. Instances can be
repositioned by pointer drag and cleared together. Dropping one onto the cat while in
the visitor role dispatches `character.drop_registered` with the source pack's verified
`<pack-id>@<version>` registration; controller mode only edits scene placement. These
placements are deliberately ephemeral host state and do not mutate the CharacterPack,
ObjectPacks, collection root, or reaction registry.

This is an adapted consumer rather than an SWRL runtime dependency. The canonical
`.catpack` remains declarative and contains
no physics, input mapping, world state, or executable gameplay. Other games can keep the
same character and replace only `BitmapGameplayController` with their native controller.

## Character interface

The web adapter implements a small class hierarchy:

```text
BaseCharacter
└── BitmapPoseCharacter
    └── StarlightCatPose
```

The actual adapter boundary is:

```text
CharacterAdapter
├── id: string
├── version: string
├── renderModes: readonly string[]
├── supports(manifest): boolean
└── create(pack, mount, options?): BaseCharacter

BaseCharacter
├── mount(): Promise<this>
├── play(clipId?): void
├── setPose(poseId): void
├── pause(): void
├── resume(): void
├── setSpeed(multiplier): void
├── snapshot(): CharacterSnapshot
└── dispose(): void
```

`WebBitmapAdapter`, `WebRigAdapter`, and the legacy `WebVectorAdapter` are concrete
registered implementations. The selected adapter must match the manifest's exact
adapter id, version, and render mode before it may create a runtime. The base class
owns lifecycle and state.
`BitmapPoseCharacter` owns safe PNG mounting, validates every referenced frame against
its declared dimensions, emits `posechange` for direct standalone selection, and runs
declarative frame-sequence clips. Packs without such clips remain static, retain direct
pose selection when poses are declared, and `play()` still rejects with `POSE_STATIC`.
The optional `CharacterRuntimeOptions` argument is additive. The bitmap gameplay demo
uses `{ preloadAnimations: false }`; existing two-argument consumers retain eager
preloading. The `setPose()` method is also additive: existing adapter identifiers, stored manifests, and
decoders remain valid; adapters that do not support it reject with
`POSE_SELECTION_UNSUPPORTED`. The browser UI includes the complete signatures,
playback event surface, and a UML class diagram.

## Bitmap-first production gate

The active pack records 24 required turnaround views:

```text
Standing  000 030 060 090 120 150 180 210 240 270 300 330
Seated    000 030 060 090 120 150 180 210 240 270 300 330

Approved  all 12 standing views · all 12 seated views
```

`production.vectorization.status` is now `ready`: every required turnaround view is
approved, references a declared bitmap pose, and all 111 animation pose ids exist as
individual top-level poses. This opens the optional conversion gate without performing
or requiring vector conversion.

## Individual animation poses

Animation planning never uses an implicit frame count or sprite-sheet rectangle.
Every required bitmap reserves a globally unique pose id inside exactly one ordered
animation set. The first production target uses the lower bound of each requested
range:

| Set | Target | Supported range | Playback |
|---|---:|---:|---|
| Idle breathing | 6 | 6–12 | Loop |
| Blink / look around | 3 | 3–6 | Loop |
| Walk left (`walk`) | 8 | 8–12 | Loop |
| Walk forward | 8 | 8–12 | Loop |
| Walk right | 8 | 8–12 | Loop |
| Run | 6 | 6–8 | Loop |
| Run right | 6 | 6–8 | Loop |
| Sit down | 6 | 6–10 | Once |
| Stand up | 6 | 6–10 | Once |
| Turn around | 5 | 5–8 | Once |
| Jump | 4 | 4–8 | Once |
| Jump right | 4 | 4–8 | Once |
| Fall | 4 | 4–8 | Once |
| Fall right | 4 | 4–8 | Once |
| Land | 4 | 4–8 | Once |
| Land right | 4 | 4–8 | Once |
| Tail swish | 6 | 6–10 | Loop |
| Grooming | 10 | 10–16 | Loop |
| Happy | 3 | 3–6 | Once |
| Startled | 3 | 3–6 | Once |
| Annoyed | 3 | 3–6 | Once |

That is **111 explicitly named and approved target poses** in 21 sets. Every id exists
as an individual top-level `poses[]` record backed by
its own declared bitmap asset under the set's `assetDirectory`. Validation rejects
authored poses stored outside that directory. Intentional holds, reversed transition
frames, and shared jump/fall/land boundaries remain separately addressable files even
when their image bytes match.

Directional locomotion uses an additive, engine-neutral interface:

```json
{
  "direction": {
    "id": "forward",
    "facingDegrees": 0,
    "travelVector": { "x": 0, "y": 1 }
  }
}
```

`walk` retains its stable historical id and means left travel `(-1, 0)`;
`walk-forward` travels `(0, 1)`; and `walk-right` travels `(1, 0)`. The stable `run`,
`jump`, `fall`, and `land` ids now explicitly describe left-facing motion; their
`-right` counterparts are lossless horizontal mirrors with provenance recorded on
every derived pose. Older readers may ignore the optional `direction` and
`derivedFrom` objects, while adapters that understand them can map the actual vector
to their own world coordinate system.

## Optional adapter targets

The verified pack contains declarative art and metadata only. Adapter selections in
the browser are local export preferences, not mutations of the signed manifest:

```text
WebRigAdapter  optional · selected by default · free project-native runtime
RiveAdapter    optional · off by default       · MIT runtime, export not yet authored
SpineAdapter   external · disabled             · Spine license required
```

`WebRigAdapter` is implemented as the free vanilla web target for future
`skeletal-2d` and `hybrid-2d` packs. `WebVectorAdapter` remains installed as a legacy
reader for cached `0.2.0` data. Rive and Spine are not dependencies of the current
client, and their runtime code is not embedded in a character pack.

## Integrity model

Each `files[]` entry contains its byte length plus BLAKE3-256 and SHA-256 digests. The
primary pack root is the BLAKE3 digest of this UTF-8 file table, sorted by path:

```text
<path>\0<bytes>\0blake3-256:<digest>\0sha2-256:<digest>\n
```

The domain-separated proof statement is:

```text
character-pack-proof-v2
dregg.character-pack.v1
character_pack_commitment_v1
<character id>@<version>
descriptor:blake3-256:<pack descriptor digest>
blake3-256:<content root>
```

The descriptor is a deterministic JSON commitment over pack identity, runtime,
entrypoints, presentation, bitmap-production gates, poses, object visuals, interactions,
modules, current adapters, future adapter targets, files, provenance, and proof policy.
Its BLAKE3 digest prevents
gameplay-facing metadata from being changed while retaining the same asset root. The
complete statement digest is exposed to a DREGG semantic receipt. The manifest names
the receipt fields that must bind it: `old_root`,
`program_root`, `vk8`, `proof`, `new_root`, `result`, `turn_index`, and `epoch`. The
current status is `unanchored`; this is a semantic adapter envelope, not a claim of
DREGG wire-format finality. The app does not claim a DREGG proof until an actual
receipt is attached and verified.

A hash proves byte integrity, not creator identity. The authenticity policy accepts
ML-DSA-65 or SLH-DSA-SHAKE-128s for post-quantum signatures and retains Ed25519 as a
legacy suite. The active pack is explicitly unsigned because no creator key has been
configured.

## Compatibility mode

The version history below describes the original pack development. Historical
archives and generation drafts are retained separately and are not included in
this public snapshot. The active v1.1.0 pack is bundled.

Schema `1.x` is additive:

- readers must ignore unknown optional fields;
- existing required fields are not renamed in place;
- runtime rigs, animation clips, modules, and adapters are optional;
- old immutable pack versions remain loadable by digest.

This keeps the browser loader and future game adapters reading the same pack contract.
Older SHA-256-only packs remain hash-verifiable if already cached locally. Version
`0.4.0` added BLAKE3 and the proof envelope. Version `0.5.0` added the bitmap
production gate and adapter-target declarations. Version `0.6.0` adds explicit
ordered animation pose sets and moves the active front pose into the enforceable
`assets/poses/model-turnaround/` hierarchy. That path change intentionally creates new
BLAKE3 and SHA-256 roots even though the PNG bytes are unchanged; archived `0.5.0`
retains the earlier roots and flat path. Version `0.7.0` promotes the approved
seven-view turnaround and 33 animation frames, and adds optional left, forward, and
right locomotion direction metadata. Archived `0.6.0` remains loadable without the
new field. Version `0.8.0` adds the optional bitmap `frame-sequence` clip shape and
the first playable blink/look loop. Archived `0.7.0` remains static and loadable.
Because no image bytes changed, v0.8 retains v0.7's file-table content root; its
descriptor and DREGG statement digests change to commit the new version and timing
metadata. Version `0.9.0` adds the optional `turnaroundSets` contract and two complete
12-view, 30° pose rings while preserving every v0.8 pose id and asset in the archive.
The added bitmap bytes intentionally create new BLAKE3 and SHA-256 roots. Version
`0.9.1` declares the screen-right positive-angle convention, replaces the false seated
standing-000 and both ambiguous 60° views, and corrects the 90°/270° profile asset
assignments. Archived `0.9.0` retains the original mappings and bytes. No historical
digest is rewritten. Version `0.9.2` clarifies the convention as
`viewer-orbit-right`, standardizes every standing ring member under a
`standing-XXX` id, and replaces all 12 standing bitmaps with a locked four-paw pose
that turns with its gaze and body aligned. Archived `0.9.1` preserves the previous
contract and assets byte-for-byte. Version `0.9.3` preserves those drawings and
normalizes every standing bitmap to the mean visible height of the 90°/270° profile
anchors. Archived `0.9.2` preserves the pre-normalization bitmap bytes and digest.
Version `0.9.4` replaces only seated 0° with a deterministic square-canvas
normalization of the canonical original, preserves the legacy source pose for
compatibility, and records explicit approval of all 24 turnaround views. Archived
`0.9.3` preserves the preceding active pack and digest byte-for-byte.
Version `0.9.5` replaces only seated 0° with a head-on bitmap generated from seated
30° as the authoritative pose reference, normalizes it to the same scale and
baseline, and returns that one view to review. The other 23 turnaround views remain
approved. Archived `0.9.4` preserves the prior pack and approval record byte-for-byte.
Version `0.9.6` records approval of seated 0°, completing the 24-view turnaround,
and adds declarative timing for idle breathing plus all three walk directions. No
pose image bytes or identifiers change, so the v0.9.5 and v0.9.6 content roots match;
their descriptors and DREGG statements differ. Archived `0.9.5` remains loadable.
Version `1.0.0` adds the remaining 60 standalone animation pose files and twelve
declarative clips, promotes the runtime stage to `animated`, and marks the optional
vectorization gate `ready`. Existing pose, clip, adapter, proof-policy, and direction
identifiers remain unchanged. Archived `0.9.6` preserves the previous five-clip pack
and digest byte-for-byte.
Version `1.1.0` adds right-facing run, jump, fall, and land sets as lossless mirrors of
their approved left-facing counterparts. The Rust/WASM `bitmap-player-2d@0.3.0`
contract selects the complete airborne chain by horizontal facing, preserves rightward
sprint continuity, and exports the action animation graphs consumed by the full-machine editor.
The additive `bitmap-player-2d@0.4.0` runtime keeps those interfaces, adds controller
and visitor roles, registers interactions on `Player`, and exposes editable functional
reaction chains without mutating the immutable v1.1.0 character pack.
Archived `1.0.0` preserves the preceding 17-clip pack and digest byte-for-byte.

The additive `bitmap-player-2d@0.5.0` runtime opens `InteractionId` for dynamically
registered ObjectPack calls and adds bounded object registry/invocation exports. It does
not mutate `character-kit.starlight-cat@1.1.0`; the runtime artifact is shared by the
site rather than included in that immutable character pack.

The additive `bitmap-player-2d@0.6.0` runtime embeds and exposes the independently
rooted `behavior-profile@0.1.0`, makes `PositionState` and `TransitionState` observable,
and accepts a bounded compilation of each transition's source, destination, and bitmap
segments. The Behavior Studio edits a local draft, supports undo/redo, applies it to
Rust/WASM for testing, stores it locally on request, or exports JSON. CharacterPack
`character-kit.starlight-cat@1.1.0` remains immutable and keeps its original root.

The additive `bitmap-player-2d@0.7.0` runtime makes that topology genuinely
user-authored. Optional <code>enabled</code> flags preserve compatibility with 0.1
BehaviorProfiles while separating the pack's template catalog from the active machine.
Rust clears its behavior registry before compiling the selected edges, honors the
authored initial position, and rejects triggers for transitions the user did not add.
