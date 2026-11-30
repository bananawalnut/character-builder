# ObjectPack and multi-pack implementation plan

Status: implemented and verified on 2026-08-07.

## Constraints

- Keep `character-kit.starlight-cat@1.1.0` and its content root unchanged.
- Let an ObjectPack load, verify, install, and travel independently.
- Let a collection reference character and object packs without merging their bytes or ownership.
- Keep every pack declarative; executable gameplay stays in the shared Rust/WASM runtime.
- Disclose namespaced interaction contracts, including schemas, tiers, level gates,
  permission gates, and declarative effects.
- Preserve the supplied cobalt-and-ivory object drawings as transparent bitmap assets.
- Include Cushion, Plate, and Biscuit; exclude the window.

## Implementation sequence

1. Add an optional `packType` discriminator. Omission continues to mean `character`
   for legacy manifests.
2. Add the `2d-object` / `object-sprite` contract and validate `object.visuals[]` plus
   `interactions[]`.
3. Replace the fixed Rust interaction enum boundary with an open numeric
   `InteractionId`, then add the bounded `InteractableObject` registry and WASM ABI.
4. Add the browser `InteractableObjectRuntime` to disclose and invoke namespaced
   contracts through the Rust registry.
5. Add a catalog for toggling packs and an optional collection descriptor whose BLAKE3
   root commits exact member ids, versions, pack types, roots, and manifest locations.
6. Extract each requested drawing onto transparent alpha, create independent manifests,
   and keep both supplied biscuit shapes as visual variants of one Biscuit identity.
7. Extend the UI with verified pack tabs, visual variants, actor level/permission
   context, input editors, callable interactions, and the real object hierarchy in UML.
8. Verify Rust, WASM, object manifests, the unchanged cat manifest, the collection root,
   JavaScript integration, and live browser behavior.

## Compatibility and migration

`CharacterPack@1.x` remains readable because every new field is additive. Object packs
must explicitly declare `packType: "object"`; legacy character packs may omit the field.
The Starlight Cat collection is optional. Removing it leaves all four member packs
loadable by their own manifests and roots.
