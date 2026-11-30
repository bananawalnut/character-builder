import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  createAutomaticMachineLayout,
  createMachineGraph,
  validateMachineGraph
} from "../src/behavior-flowchart.js";

const profile = JSON.parse(
  await readFile(
    new URL("../profiles/starlight-cat/default.behavior.json", import.meta.url),
    "utf8"
  )
);

test("the full-machine graph contains every position and transition", () => {
  const graph = createMachineGraph(profile);

  assert.equal(graph.nodes.filter(({ kind }) => kind === "position").length, 2);
  assert.equal(graph.nodes.filter(({ kind }) => kind === "transition").length, 17);
  assert.equal(graph.edges.length, 34);
  assert.ok(graph.nodes.some(({ id }) => id === "position:standing"));
  assert.ok(graph.nodes.some(({ id }) => id === "transition:stand-up"));
});

test("each animation transition has an entry and terminal connector", () => {
  const graph = createMachineGraph(profile);

  for (const transition of profile.transitions) {
    const edges = graph.edges.filter(({ transitionId }) => transitionId === transition.id);
    assert.deepEqual(edges.map(({ kind }) => kind), ["entry", "terminal"]);
    assert.equal(edges[0].from, `position:${transition.fromPosition}`);
    assert.equal(edges[1].to, `position:${transition.toPosition}`);
  }
});

test("composite jump remains one machine transition with an internal clip chain", () => {
  const graph = createMachineGraph(profile);
  const jump = graph.nodes.find(({ id }) => id === "transition:jump-right");

  assert.equal(jump.kind, "transition");
  assert.deepEqual(
    jump.data.segments.map(({ role }) => role),
    ["rising", "falling", "landing"]
  );
  assert.equal(graph.nodes.some(({ id }) => id === "position:falling"), false);
});

test("machine validation and automatic layout cover the full graph", () => {
  const result = validateMachineGraph(profile);
  const layout = createAutomaticMachineLayout(profile);

  assert.equal(result.valid, true);
  assert.equal(result.positionCount, 2);
  assert.equal(result.transitionCount, 17);
  assert.equal(layout.size, 19);
});

test("the canvas represents the machine the user enabled, not the whole template catalog", () => {
  const authored = structuredClone(profile);
  for (const position of authored.positions) position.enabled = position.id === "standing";
  for (const transition of authored.transitions) transition.enabled = transition.id === "idle";
  const graph = createMachineGraph(authored);
  const result = validateMachineGraph(authored);

  assert.deepEqual(graph.nodes.map(({ id }) => id), ["position:standing", "transition:idle"]);
  assert.equal(graph.edges.length, 2);
  assert.equal(result.valid, true);
  assert.equal(result.positionCount, 1);
  assert.equal(result.transitionCount, 1);
});
