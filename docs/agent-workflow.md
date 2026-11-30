# Optional agent assistance

The browser editor and Rust/WASM runtime work without a background agent. A useful
future Hermes adapter would propose a BehaviorProfile draft or pack edits, then run
the existing validators. No Hermes integration or autonomous publishing is included.

## Plan a character

> Read README.md, docs/character-builder.md, and the relevant schemas. Given my
> character brief, propose a distinct pack id, pose list, animation clips, positions,
> and terminal transitions. Identify which parts work with the current adapter and
> which need runtime changes. Do not modify immutable packs or invent art rights.

## Review a behavior draft

> Review this exported BehaviorProfile against its character manifest. Check pose
> and clip references, enabled transition topology, initial and terminal positions,
> reaction bounds, and level/permission gates. Run the profile verifier and relevant
> existing tests. Return concrete defects and a proposed patch for review; do not
> claim a DREGG proof from a content root.

## Prepare a new pack version

> Work in a new pack version with a distinct identity/version commitment. Preserve
> existing source assets and provenance. Update only the intended assets and
> metadata, regenerate commitments, verify the pack and collection, and show the
> resulting diff. Keep code licensing, artwork permission, and public publishing
> as explicit owner decisions.

An agent should exchange declarative JSON through a narrow adapter. Start with
manual file handoff; credentials, shell execution, and message delivery are not
needed to demonstrate useful behavior authoring assistance.
