# Public source scope and validation

This repository starts with an independently audited product snapshot. The private
recovery repository, its history, recovery tags/releases, forensic tools, prompts,
session data, and backup artifacts remain separate and private. No prior Git parent
or private tag is part of this repository's history.

The first public snapshot retains all 147 bundled PNG files, four pack manifests,
the collection and catalog, the example BehaviorProfile, historical schemas, Rust
sources, and the built WASM. Binary assets, manifests, profile, runtime sources,
and schemas match their authenticated source checksums. Host code and documentation
are a development derivative. Existing pack roots and provenance are preserved.
Embedded image metadata was inspected: dimensions, color-space/resolution values,
and a generic Screenshot comment were present; no private identity/path was found.

Validation before publication:

- Full existing `npm run check`: 93 JavaScript tests and 13 Rust tests passed; WASM
  release build, Cat/Cushion/Plate/Biscuit integrity, and behavior verification passed.
- The rebuilt WASM remains 81,516 bytes with SHA-256
  `c1ca4f7dc828c9b3df7f916df15ae9038ebe4989fe23b6a30a167cb3a8dc23c1`.
- Gitleaks found no secrets in the selected public tree. Personal paths/contact
  details and private recovery identifiers were separately checked.
- Live desktop Safari: pack verification, the 21-set/111-frame gallery, direct pose
  selection, valid behavior machine, and the seated Rust transition were observed.

The schemas retain known strict-conformance defects from their historical versions;
application checks are not a complete JSON Schema certification. Mobile, reduced-
motion, complete accessibility, import-result, and other browsers have not received
full acceptance testing for this public derivative. The arena retains its bundled
animation/action vocabulary. No DREGG receipt or creator signature is attached.

Publication rights are described in `RIGHTS.md`. No open-source or artwork reuse
license has been selected. This record is a scoped engineering report, not a legal
clearance, third-party security audit, or execution-correctness proof.
