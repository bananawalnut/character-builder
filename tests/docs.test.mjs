import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import { test } from "node:test";

const root = new URL("../", import.meta.url);
const docs = await readFile(new URL("docs.html", root), "utf8");
const index = await readFile(new URL("index.html", root), "utf8");
const objectSource = await readFile(
  new URL("runtime/player-wasm/src/object.rs", root),
  "utf8"
);

test("the foundry and technical specification link to each other", () => {
  assert.match(index, /href="\.\/docs\.html"/);
  assert.match(docs, /href="\.\/index\.html"/);
});

test("the specification discloses realization and composition direction", () => {
  assert.match(
    docs,
    /dashed hollow triangle points to an implemented trait/
  );
  assert.match(docs, /filled diamond sits on the composing owner/);
  assert.match(docs, /InteractableObject independently implement IInteractable/);
  assert.doesNotMatch(docs, /InteractableObject\s+(?:extends|inherits)/i);
});

test("the documented object hierarchy agrees with the Rust implementation", () => {
  assert.match(objectSource, /impl IInteractable for InteractableObject/);
  assert.match(docs, /ObjectPack[\s\S]*configures → InteractableObjectRuntime/);
  assert.match(docs, /WASM object registry[\s\S]*owns → InteractableObject/);
  assert.match(index, />DemoInteractable<\/text>/);
});

test("the behavior hierarchy makes positions terminal and Rust-owned", () => {
  assert.match(docs, /BehaviorProfile composes CharacterPosition and AnimationTransition/);
  assert.match(docs, /AnimationTransition references a source position and a terminal/);
  assert.match(docs, /BitmapGameplayController composes BehaviorRegistry/);
  assert.match(docs, /jump-right[\s\S]*terminal: Standing/);
  assert.match(index, /content-addressed behavior contract/);
  assert.match(index, /terminal\.positionId: PositionId/);
});

test("every normative source linked by the specification exists", async () => {
  const sourceSection = docs.match(/<div class="source-links">([\s\S]*?)<\/div>/)?.[1] ?? "";
  const paths = [...sourceSection.matchAll(/href="\.\/([^"#]+)"/g)].map(
    ([, path]) => path
  );
  assert.ok(paths.length >= 8);
  await Promise.all(paths.map((path) => access(new URL(path, root))));
});
