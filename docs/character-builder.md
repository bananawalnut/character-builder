# Build another character

Character Kit separates declarative content from executable host behavior. Start
with a character you have rights to use and keep its assets, ObjectPacks, and
BehaviorProfile as separate versioned artifacts.

1. Create `packs/<your-character>/manifest.json` and assets following
   `schema/character-pack.schema.json`. The bundled Starlight Cat manifest is a
   complete working example, not a requirement to use its character identity.
   Give the new character a distinct id and version. Declare each PNG's dimensions,
   pose id, entrypoint, optional animation sets, and frame-sequence clips.
2. Generate file-table hashes, descriptor commitments, and the proof statement:
   `node scripts/prepare-pack.mjs packs/<your-character>`. This writes that pack's
   manifest. Do not run it over an existing immutable release to change its bytes.
3. Run `node scripts/verify-pack.mjs packs/<your-character>`, then import the folder
   with the builder's local import control. Imports stay on the device. For bitmap
   playback, declare the supported `web-bitmap@0.1.0` adapter and `sprite` render mode.
4. To bundle the pack, add it to `packs/catalog.json`. The host chooses the first
   character if the configured example is absent. `src/bundled-example.js` centralizes
   fallback pack and behavior-profile defaults; the bootstrap preview in `index.html`
   remains the Starlight Cat example until you deliberately replace it.
5. Author a separate BehaviorProfile using `schema/behavior-profile.schema.json`.
   The current arena supports a bounded position/transition/action vocabulary and
   expects compatible clip ids. Its Rust default is embedded from
   `profiles/starlight-cat/default.behavior.json`; changing the browser URL alone
   does not replace that compiled default. For a new arena default, update the
   `include_str!` in `runtime/player-wasm/src/behavior.rs` together with the host
   default, validate the profile against the new manifest, and rebuild WASM.
6. Run `npm run check`. Test the new character's transitions and interactions in the
   browser, including terminal positions, missing clips, object gates, and local
   save/export. Other packs can still be inspected without arena compatibility.

Use `node scripts/verify-behavior-profile.mjs <profile.json> <manifest.json>` for an
explicit profile/character pair. The verifier does not regenerate the behavior root;
use Behavior Studio's JSON export for its canonical commitment. Each ObjectPack can
be verified independently; collections commit member roots without owning their art.

The version-specific `prepare-*v*.mjs` and bitmap transformation scripts document
Starlight Cat production migrations. They may require private source drafts absent
from this repository. They are not a generic asset generator and are not required
for the public demo. A future neutral sample with independently authored art and a
small behavior vocabulary is the next useful portability test.
