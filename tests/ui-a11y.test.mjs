import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const root = new URL("../", import.meta.url);
const [index, docs, styles, app, gameDemo, sceneObjects] = await Promise.all([
  readFile(new URL("index.html", root), "utf8"),
  readFile(new URL("docs.html", root), "utf8"),
  readFile(new URL("src/styles.css", root), "utf8"),
  readFile(new URL("src/app.js", root), "utf8"),
  readFile(new URL("src/bitmap-game-demo.js", root), "utf8"),
  readFile(new URL("src/bitmap-scene-objects.js", root), "utf8")
]);

test("long foundry surfaces expose navigation and summary-first disclosures", () => {
  assert.match(index, /class="skip-link" href="#foundry-workspace"/);
  assert.match(index, /class="task-nav"/);
  assert.match(index, /<details class="asset-list">/);
  assert.match(index, /<details class="animation-draft-disclosure">/);
  assert.match(index, /<details class="interface-disclosure">/);
});

test("the gameplay surface keeps native controls and scoped keyboard routing", () => {
  assert.doesNotMatch(index, /role="application"/);
  assert.match(index, /<button[\s\S]*class="game-target"/);
  assert.match(index, /<button[\s\S]*class="game-player"/);
  assert.match(gameDemo, /eventBelongsToNestedControl/);
  assert.match(gameDemo, /event\.detail !== 0/);
  assert.match(sceneObjects, /ArrowLeft:[\s\S]*ArrowRight:[\s\S]*ArrowUp:[\s\S]*ArrowDown:/);
  assert.match(sceneObjects, /event\.key === "Delete"/);
});

test("the Behavior Studio uses inspectable native controls and explicit terminal copy", () => {
  assert.match(index, /role="tablist"/);
  assert.match(index, /data-behavior-tab="positions"/);
  assert.match(index, /data-behavior-tab="actions"/);
  assert.match(index, /data-behavior-tab="interactions"/);
  assert.match(index, /data-behavior-tab="reactions"/);
  assert.match(index, /Terminal position/);
  assert.match(index, /Apply to preview/);
  assert.match(index, /Save local draft/);
  assert.match(gameDemo, /applyBehaviorDraft/);
});

test("the Behavior Studio exposes one complete editable animation state machine", () => {
  assert.match(index, /id="behavior-machine-editor"/);
  assert.match(index, /data-machine-ui="nodes"/);
  assert.match(index, /data-machine-ui="edges"/);
  assert.match(index, /data-machine-ui="transition-from"/);
  assert.match(index, /data-machine-ui="transition-to"/);
  assert.match(index, /Test transition in Rust/);
  assert.match(index, /data-machine-command="new-machine"/);
  assert.match(index, /data-machine-command="add-position"/);
  assert.match(index, /data-machine-command="add-transition"/);
  assert.match(index, /data-machine-command="connect-source"/);
  assert.match(index, /data-machine-command="connect-terminal"/);
  assert.match(index, /data-machine-command="set-initial"/);
  assert.match(gameDemo, /BehaviorFlowchartEditor/);
  assert.match(styles, /\.behavior-machine-node--position/);
});

test("motion and offscreen runtime work have explicit escape hatches", () => {
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(app, /scheduleGameDemo/);
  assert.match(gameDemo, /IntersectionObserver/);
  assert.match(gameDemo, /visibilitychange/);
});

test("integrity copy distinguishes manifest consistency from trust anchoring", () => {
  assert.match(app, /Files match manifest/);
  assert.match(index, /Expected-root source/);
  assert.match(docs, /trusted creator, wallet, registry, or chain/);
});
