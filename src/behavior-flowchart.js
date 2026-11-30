const SCENE_WIDTH = 1260;
const SCENE_HEIGHT = 950;
const POSITION_SIZE = Object.freeze({ width: 220, height: 98 });
const TRANSITION_SIZE = Object.freeze({ width: 238, height: 88 });
const ZOOM_MIN = 0.7;
const ZOOM_MAX = 1.3;
const ZOOM_STEP = 0.1;

function required(root, selector) {
  const element = root.querySelector(selector);
  if (!element) throw new Error(`Behavior flowchart is missing ${selector}.`);
  return element;
}

function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

function option(value, label = value) {
  const element = document.createElement("option");
  element.value = value;
  element.textContent = label;
  return element;
}

function positionNodeId(positionId) {
  return `position:${positionId}`;
}

function transitionNodeId(transitionId) {
  return `transition:${transitionId}`;
}

export function createMachineGraph(profile) {
  const positions = (profile?.positions ?? []).filter(({ enabled }) => enabled !== false);
  const transitions = (profile?.transitions ?? []).filter(({ enabled }) => enabled !== false);
  const nodes = [
    ...positions.map((position) => ({
      id: positionNodeId(position.id),
      refId: position.id,
      kind: "position",
      label: position.label,
      data: position
    })),
    ...transitions.map((transition) => ({
      id: transitionNodeId(transition.id),
      refId: transition.id,
      kind: "transition",
      label: transition.label,
      data: transition
    }))
  ];
  const edges = transitions.flatMap((transition) => [
    {
      id: `${transition.id}:entry`,
      kind: "entry",
      transitionId: transition.id,
      from: positionNodeId(transition.fromPosition),
      to: transitionNodeId(transition.id)
    },
    {
      id: `${transition.id}:terminal`,
      kind: "terminal",
      transitionId: transition.id,
      from: transitionNodeId(transition.id),
      to: positionNodeId(transition.toPosition)
    }
  ]);
  return { nodes, edges };
}

export function validateMachineGraph(profile) {
  const errors = [];
  const activePositions = (profile?.positions ?? []).filter(({ enabled }) => enabled !== false);
  const activeTransitions = (profile?.transitions ?? []).filter(({ enabled }) => enabled !== false);
  const positionIds = new Set(activePositions.map(({ id }) => id));
  if (!positionIds.has(profile?.initialPosition)) {
    errors.push(`Initial position ${profile?.initialPosition ?? "—"} is not on the canvas.`);
  }
  for (const transition of activeTransitions) {
    if (!positionIds.has(transition.fromPosition)) {
      errors.push(`${transition.id} starts at undeclared position ${transition.fromPosition}.`);
    }
    if (!positionIds.has(transition.toPosition)) {
      errors.push(`${transition.id} ends at undeclared position ${transition.toPosition}.`);
    }
    if (transition.terminal?.positionId !== transition.toPosition) {
      errors.push(`${transition.id} terminal does not match its destination.`);
    }
    if (!Array.isArray(transition.segments) || transition.segments.length === 0) {
      errors.push(`${transition.id} has no animation segments.`);
    }
  }
  return {
    valid: errors.length === 0,
    errors,
    positionCount: positionIds.size,
    transitionCount: activeTransitions.length
  };
}

export function createAutomaticMachineLayout(profile) {
  const layout = new Map();
  const positions = (profile?.positions ?? []).filter(({ enabled }) => enabled !== false);
  const transitions = (profile?.transitions ?? []).filter(({ enabled }) => enabled !== false);
  const positionGap = SCENE_WIDTH / (positions.length + 1);
  positions.forEach((position, index) => {
    layout.set(positionNodeId(position.id), {
      x: Math.round(positionGap * (index + 1) - POSITION_SIZE.width / 2),
      y: 48
    });
  });

  const columns = 4;
  const xStart = 45;
  const xGap = 300;
  const yStart = 242;
  const yGap = 132;
  transitions.forEach((transition, index) => {
    layout.set(transitionNodeId(transition.id), {
      x: xStart + (index % columns) * xGap,
      y: yStart + Math.floor(index / columns) * yGap
    });
  });
  return layout;
}

export class BehaviorFlowchartEditor {
  constructor({
    root,
    onSelect = () => {},
    onTransitionPatch = () => {},
    onAddPosition = () => {},
    onAddTransition = () => {},
    onRemove = () => {},
    onSetInitial = () => {},
    onNewMachine = () => {},
    onRestoreMachine = () => {},
    onTest = () => {}
  }) {
    this.root = root;
    this.onSelect = onSelect;
    this.onTransitionPatch = onTransitionPatch;
    this.onAddPosition = onAddPosition;
    this.onAddTransition = onAddTransition;
    this.onRemove = onRemove;
    this.onSetInitial = onSetInitial;
    this.onNewMachine = onNewMachine;
    this.onRestoreMachine = onRestoreMachine;
    this.onTest = onTest;
    this.profile = null;
    this.catalog = null;
    this.snapshot = null;
    this.graph = { nodes: [], edges: [] };
    this.layout = new Map();
    this.zoom = 1;
    this.selectedKind = "transition";
    this.selectedId = null;
    this.profileKey = null;
    this.drag = null;
    this.connection = null;
    this.elements = {
      viewport: required(root, "[data-machine-ui='viewport']"),
      scene: required(root, "[data-machine-ui='scene']"),
      edges: required(root, "[data-machine-ui='edges']"),
      nodes: required(root, "[data-machine-ui='nodes']"),
      schema: required(root, "[data-machine-ui='schema']"),
      count: required(root, "[data-machine-ui='count']"),
      validity: required(root, "[data-machine-ui='validity']"),
      zoom: required(root, "[data-machine-ui='zoom']"),
      validation: required(root, "[data-machine-ui='validation']"),
      selectionKind: required(root, "[data-machine-ui='selection-kind']"),
      selectionTitle: required(root, "[data-machine-ui='selection-title']"),
      selectionState: required(root, "[data-machine-ui='selection-state']"),
      positionPanel: required(root, "[data-machine-panel='position']"),
      transitionPanel: required(root, "[data-machine-panel='transition']"),
      positionPosture: required(root, "[data-machine-ui='position-posture']"),
      positionHold: required(root, "[data-machine-ui='position-hold']"),
      positionVariants: required(root, "[data-machine-ui='position-variants']"),
      positionRole: required(root, "[data-machine-ui='position-role']"),
      transitionFrom: required(root, "[data-machine-ui='transition-from']"),
      transitionTo: required(root, "[data-machine-ui='transition-to']"),
      transitionMode: required(root, "[data-machine-ui='transition-mode']"),
      transitionCompletion: required(root, "[data-machine-ui='transition-completion']"),
      transitionTrigger: required(root, "[data-machine-ui='transition-trigger']"),
      transitionAnimations: required(root, "[data-machine-ui='transition-animations']"),
      transitionInterrupt: required(root, "[data-machine-ui='transition-interrupt']"),
      transitionGuards: required(root, "[data-machine-ui='transition-guards']"),
      hint: required(root, "[data-machine-ui='hint']"),
      positionTemplate: required(root, "[data-machine-ui='position-template']"),
      transitionTemplate: required(root, "[data-machine-ui='transition-template']"),
      zoomOut: required(root, "[data-machine-command='zoom-out']"),
      zoomIn: required(root, "[data-machine-command='zoom-in']"),
      resetLayout: required(root, "[data-machine-command='reset-layout']"),
      addPosition: required(root, "[data-machine-command='add-position']"),
      addTransition: required(root, "[data-machine-command='add-transition']"),
      newMachine: required(root, "[data-machine-command='new-machine']"),
      removeSelected: required(root, "[data-machine-command='remove-selected']"),
      restoreMachine: required(root, "[data-machine-command='restore-machine']"),
      setInitial: required(root, "[data-machine-command='set-initial']"),
      connectSource: required(root, "[data-machine-command='connect-source']"),
      connectTerminal: required(root, "[data-machine-command='connect-terminal']"),
      testTransition: required(root, "[data-machine-command='test-transition']")
    };
  }

  mount({ signal }) {
    this.elements.zoomOut.addEventListener("click", () => this.#setZoom(this.zoom - ZOOM_STEP), {
      signal
    });
    this.elements.zoomIn.addEventListener("click", () => this.#setZoom(this.zoom + ZOOM_STEP), {
      signal
    });
    this.elements.resetLayout.addEventListener("click", () => this.resetLayout(), { signal });
    this.elements.addPosition.addEventListener(
      "click",
      () => this.onAddPosition(this.elements.positionTemplate.value),
      { signal }
    );
    this.elements.addTransition.addEventListener(
      "click",
      () => this.onAddTransition(this.elements.transitionTemplate.value),
      { signal }
    );
    this.elements.newMachine.addEventListener("click", () => this.onNewMachine(), { signal });
    this.elements.restoreMachine.addEventListener(
      "click",
      () => this.onRestoreMachine(),
      { signal }
    );
    this.elements.removeSelected.addEventListener(
      "click",
      () => {
        if (this.selectedId) this.onRemove({ kind: this.selectedKind, id: this.selectedId });
      },
      { signal }
    );
    this.elements.setInitial.addEventListener(
      "click",
      () => {
        if (this.selectedKind === "position" && this.selectedId) this.onSetInitial(this.selectedId);
      },
      { signal }
    );
    this.elements.connectSource.addEventListener(
      "click",
      () => this.#beginConnection("fromPosition"),
      { signal }
    );
    this.elements.connectTerminal.addEventListener(
      "click",
      () => this.#beginConnection("toPosition"),
      { signal }
    );
    this.elements.testTransition.addEventListener(
      "click",
      () => {
        if (this.selectedKind === "transition" && this.selectedId) this.onTest(this.selectedId);
      },
      { signal }
    );

    const commit = (patchFactory) => {
      if (this.selectedKind !== "transition" || !this.selectedId) return;
      this.onTransitionPatch(this.selectedId, patchFactory());
    };
    this.elements.transitionFrom.addEventListener(
      "change",
      () => commit(() => ({ fromPosition: this.elements.transitionFrom.value })),
      { signal }
    );
    this.elements.transitionTo.addEventListener(
      "change",
      () =>
        commit(() => ({
          toPosition: this.elements.transitionTo.value,
          terminal: {
            ...this.#selectedTransition()?.terminal,
            positionId: this.elements.transitionTo.value
          }
        })),
      { signal }
    );
    this.elements.transitionMode.addEventListener(
      "change",
      () =>
        commit(() => ({
          mode: this.elements.transitionMode.value,
          completion: this.#completionForMode(this.elements.transitionMode.value)
        })),
      { signal }
    );
    this.elements.transitionCompletion.addEventListener(
      "change",
      () => commit(() => ({ completion: this.elements.transitionCompletion.value })),
      { signal }
    );
    this.#setZoom(1);
    return this;
  }

  render({
    behavior,
    catalog = behavior,
    snapshot,
    selectedKind = this.selectedKind,
    selectedId = this.selectedId
  }) {
    if (!behavior) return;
    this.profile = behavior;
    this.catalog = catalog;
    this.snapshot = snapshot;
    const nextProfileKey = JSON.stringify({
      initialPosition: behavior.initialPosition,
      positions: behavior.positions.map(({ id, label, enabled }) => [id, label, enabled]),
      transitions: behavior.transitions.map((transition) => [
        transition.id,
        transition.label,
        transition.enabled,
        transition.fromPosition,
        transition.toPosition,
        transition.mode,
        transition.completion,
        transition.segments
      ])
    });
    if (nextProfileKey !== this.profileKey) {
      this.profileKey = nextProfileKey;
      this.graph = createMachineGraph(behavior);
      const automatic = createAutomaticMachineLayout(behavior);
      for (const [id, point] of automatic) {
        if (!this.layout.has(id)) this.layout.set(id, point);
      }
      this.#renderNodes();
      this.#renderEdges();
    }

    const validSelection = this.graph.nodes.some(
      (node) => node.kind === selectedKind && node.refId === selectedId
    );
    if (validSelection) {
      this.selectedKind = selectedKind;
      this.selectedId = selectedId;
    } else {
      const firstTransition = behavior.transitions.find(({ enabled }) => enabled !== false);
      const firstPosition = behavior.positions.find(({ enabled }) => enabled !== false);
      this.selectedKind = firstTransition ? "transition" : "position";
      this.selectedId = firstTransition?.id ?? firstPosition?.id ?? null;
    }
    this.#renderPalette();
    this.#renderSummary();
    this.#renderSelection();
    this.#renderRuntimeState();
  }

  select(kind, id, { notify = false } = {}) {
    const exists = this.graph.nodes.some((node) => node.kind === kind && node.refId === id);
    if (!exists) return;
    if (this.connection && kind === "position") {
      const { transitionId, endpoint } = this.connection;
      const transition = this.profile.transitions.find((item) => item.id === transitionId);
      this.connection = null;
      this.root.dataset.connecting = "false";
      this.selectedKind = "transition";
      this.selectedId = transitionId;
      this.onTransitionPatch(
        transitionId,
        endpoint === "fromPosition"
          ? { fromPosition: id }
          : {
              toPosition: id,
              terminal: { ...transition.terminal, positionId: id }
            }
      );
      if (notify) this.onSelect({ kind: "transition", id: transitionId });
      return;
    }
    this.selectedKind = kind;
    this.selectedId = id;
    this.#renderSelection();
    this.#renderRuntimeState();
    if (notify) this.onSelect({ kind, id });
  }

  resetLayout() {
    if (!this.profile) return;
    this.layout = createAutomaticMachineLayout(this.profile);
    this.#positionNodes();
    this.#renderEdges();
    this.elements.validation.textContent =
      "Auto layout restored. Node placement is workspace-only and does not alter the BehaviorProfile root.";
  }

  #completionForMode(mode) {
    return mode === "sustained"
      ? "input.release"
      : mode === "composite"
        ? "sequence.complete"
        : mode === "ambient"
          ? "cancel"
          : "clip.complete";
  }

  #beginConnection(endpoint) {
    if (this.selectedKind !== "transition" || !this.selectedId) return;
    this.connection = { transitionId: this.selectedId, endpoint };
    this.root.dataset.connecting = "true";
    this.elements.hint.textContent = endpoint === "fromPosition"
      ? "Choose a position node to make it the source of this animation edge."
      : "Choose a position node to make it the terminal state of this animation edge.";
    this.elements.connectSource.dataset.active = String(endpoint === "fromPosition");
    this.elements.connectTerminal.dataset.active = String(endpoint === "toPosition");
  }

  #selectedPosition() {
    return this.profile?.positions.find(({ id }) => id === this.selectedId);
  }

  #selectedTransition() {
    return this.profile?.transitions.find(({ id }) => id === this.selectedId);
  }

  #setZoom(value) {
    this.zoom = Math.round(clamp(value, ZOOM_MIN, ZOOM_MAX) * 10) / 10;
    this.elements.scene.style.setProperty("--machine-zoom", String(this.zoom));
    this.elements.scene.style.width = `${SCENE_WIDTH * this.zoom}px`;
    this.elements.scene.style.height = `${SCENE_HEIGHT * this.zoom}px`;
    this.elements.nodes.style.transform = `scale(${this.zoom})`;
    this.elements.edges.style.transform = `scale(${this.zoom})`;
    this.elements.zoom.value = `${Math.round(this.zoom * 100)}%`;
    this.elements.zoom.textContent = `${Math.round(this.zoom * 100)}%`;
    this.elements.zoomOut.disabled = this.zoom <= ZOOM_MIN;
    this.elements.zoomIn.disabled = this.zoom >= ZOOM_MAX;
  }

  #renderPalette() {
    const activePositionIds = new Set(
      this.profile.positions.filter(({ enabled }) => enabled !== false).map(({ id }) => id)
    );
    const activeTransitionIds = new Set(
      this.profile.transitions.filter(({ enabled }) => enabled !== false).map(({ id }) => id)
    );
    const positionTemplates = (this.catalog?.positions ?? []).filter(
      ({ id }) => !activePositionIds.has(id)
    );
    const transitionTemplates = (this.catalog?.transitions ?? []).filter(
      ({ id }) => !activeTransitionIds.has(id)
    );
    this.elements.positionTemplate.replaceChildren(
      ...(positionTemplates.length
        ? positionTemplates.map((item) => option(item.id, item.label))
        : [option("", "All positions added")])
    );
    this.elements.transitionTemplate.replaceChildren(
      ...(transitionTemplates.length
        ? transitionTemplates.map((item) => option(item.id, item.label))
        : [option("", "All transitions added")])
    );
    this.elements.addPosition.disabled = positionTemplates.length === 0;
    this.elements.addTransition.disabled = transitionTemplates.length === 0;
    this.elements.removeSelected.disabled =
      !this.selectedId ||
      (this.selectedKind === "position" && this.selectedId === this.profile.initialPosition);
    this.elements.setInitial.disabled =
      this.selectedKind !== "position" || this.selectedId === this.profile.initialPosition;
  }

  #renderSummary() {
    const result = validateMachineGraph(this.profile);
    this.elements.schema.textContent = this.profile.schema;
    this.elements.count.textContent = `${result.positionCount} positions · ${result.transitionCount} transitions`;
    this.elements.validity.textContent = result.valid ? "Machine valid" : "Needs repair";
    this.elements.validity.dataset.state = result.valid ? "verified" : "pending";
    this.elements.validation.textContent = result.valid
      ? `${result.transitionCount} authored animation transition${result.transitionCount === 1 ? "" : "s"} end at a declared position.`
      : result.errors.join(" ");
  }

  #renderNodes() {
    const fragment = document.createDocumentFragment();
    for (const node of this.graph.nodes) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `behavior-machine-node behavior-machine-node--${node.kind}`;
      button.dataset.machineNodeKind = node.kind;
      button.dataset.machineNodeId = node.refId;
      button.setAttribute("aria-label", `${node.kind}: ${node.label}`);
      const eyebrow = document.createElement("span");
      const title = document.createElement("strong");
      const detail = document.createElement("small");
      eyebrow.textContent = node.kind === "position" ? "Position" : node.data.mode;
      title.textContent = node.label;
      detail.textContent = node.kind === "position"
        ? `${node.data.hold.clipId ?? node.data.hold.poseId} · ${node.data.variants.length} facings`
        : `${node.data.fromPosition} → ${node.data.toPosition} · ${node.data.trigger.runtimeId}`;
      button.append(eyebrow, title, detail);
      button.addEventListener("click", () => this.select(node.kind, node.refId, { notify: true }));
      button.addEventListener("pointerdown", (event) => this.#beginDrag(event, node.id));
      button.addEventListener("pointermove", (event) => this.#moveDrag(event));
      button.addEventListener("pointerup", (event) => this.#endDrag(event));
      button.addEventListener("pointercancel", (event) => this.#endDrag(event));
      button.addEventListener("keydown", (event) => this.#moveNodeWithKeyboard(event, node.id));
      fragment.append(button);
    }
    this.elements.nodes.replaceChildren(fragment);
    this.#positionNodes();
  }

  #positionNodes() {
    for (const node of this.elements.nodes.querySelectorAll("[data-machine-node-id]")) {
      const id = node.dataset.machineNodeKind === "position"
        ? positionNodeId(node.dataset.machineNodeId)
        : transitionNodeId(node.dataset.machineNodeId);
      const point = this.layout.get(id);
      if (!point) continue;
      node.style.left = `${point.x}px`;
      node.style.top = `${point.y}px`;
    }
  }

  #renderEdges() {
    this.elements.edges.setAttribute("viewBox", `0 0 ${SCENE_WIDTH} ${SCENE_HEIGHT}`);
    this.elements.edges.setAttribute("width", String(SCENE_WIDTH));
    this.elements.edges.setAttribute("height", String(SCENE_HEIGHT));
    const namespace = "http://www.w3.org/2000/svg";
    const defs = document.createElementNS(namespace, "defs");
    const marker = document.createElementNS(namespace, "marker");
    marker.id = "behavior-machine-arrow";
    marker.setAttribute("viewBox", "0 0 10 10");
    marker.setAttribute("refX", "9");
    marker.setAttribute("refY", "5");
    marker.setAttribute("markerWidth", "7");
    marker.setAttribute("markerHeight", "7");
    marker.setAttribute("orient", "auto-start-reverse");
    const arrow = document.createElementNS(namespace, "path");
    arrow.setAttribute("d", "M 0 0 L 10 5 L 0 10 z");
    marker.append(arrow);
    defs.append(marker);
    const paths = this.graph.edges.map((edge) => {
      const path = document.createElementNS(namespace, "path");
      path.dataset.machineEdgeId = edge.id;
      path.dataset.machineTransitionId = edge.transitionId;
      path.dataset.kind = edge.kind;
      path.setAttribute("marker-end", "url(#behavior-machine-arrow)");
      path.setAttribute("d", this.#edgePath(edge));
      return path;
    });
    this.elements.edges.replaceChildren(defs, ...paths);
  }

  #edgePath(edge) {
    const fromPoint = this.layout.get(edge.from) ?? { x: 0, y: 0 };
    const toPoint = this.layout.get(edge.to) ?? { x: 0, y: 0 };
    const fromIsPosition = edge.from.startsWith("position:");
    const toIsPosition = edge.to.startsWith("position:");
    const fromSize = fromIsPosition ? POSITION_SIZE : TRANSITION_SIZE;
    const toSize = toIsPosition ? POSITION_SIZE : TRANSITION_SIZE;
    const start = {
      x: fromPoint.x + fromSize.width * (edge.kind === "entry" ? 0.35 : 0.7),
      y: fromPoint.y + fromSize.height
    };
    const end = {
      x: toPoint.x + toSize.width * (edge.kind === "entry" ? 0.35 : 0.7),
      y: toPoint.y
    };
    const bend = Math.max(42, Math.abs(end.y - start.y) * 0.38);
    return `M ${start.x} ${start.y} C ${start.x} ${start.y + bend}, ${end.x} ${end.y - bend}, ${end.x} ${end.y}`;
  }

  #renderSelection() {
    if (!this.profile || !this.selectedId) return;
    const isPosition = this.selectedKind === "position";
    const position = isPosition ? this.#selectedPosition() : null;
    const transition = isPosition ? null : this.#selectedTransition();
    this.elements.positionPanel.hidden = !isPosition;
    this.elements.transitionPanel.hidden = isPosition;
    this.elements.selectionKind.textContent = isPosition ? "Character position" : "Animation transition";
    this.elements.selectionTitle.textContent = (position ?? transition)?.label ?? "Machine inspector";

    if (position) {
      this.elements.positionPosture.textContent = position.posture;
      this.elements.positionHold.textContent = position.hold.clipId ?? position.hold.poseId;
      this.elements.positionVariants.textContent = `${position.variants.length} × 30°`;
      const initialId = this.profile.initialPosition;
      this.elements.positionRole.textContent = position.id === initialId
        ? "Initial, settled runtime position"
        : "Settled runtime position";
      this.elements.hint.textContent =
        "Positions can hold indefinitely. Make this the initial node or connect an animation edge to it.";
    }
    if (transition) {
      const activePositions = this.profile.positions.filter(({ enabled }) => enabled !== false);
      const options = activePositions.map((item) => option(item.id, item.label));
      this.elements.transitionFrom.replaceChildren(...options);
      this.elements.transitionTo.replaceChildren(
        ...activePositions.map((item) => option(item.id, item.label))
      );
      this.elements.transitionFrom.value = transition.fromPosition;
      this.elements.transitionTo.value = transition.toPosition;
      this.elements.transitionMode.value = transition.mode;
      this.elements.transitionCompletion.value = transition.completion;
      this.elements.transitionTrigger.textContent = `${transition.trigger.kind}:${transition.trigger.runtimeId}`;
      this.elements.transitionAnimations.textContent = transition.segments
        .map(({ clipId, role }) => `${clipId} (${role})`)
        .join(" → ");
      this.elements.transitionInterrupt.textContent = transition.interrupt;
      this.elements.transitionGuards.textContent = transition.guards?.join(" + ") || "none";
      this.elements.hint.textContent =
        "Use the endpoint menus or pick source/terminal on the canvas. Apply compiles the authored machine into Rust/WASM.";
    }
    this.elements.connectSource.dataset.active = String(
      this.connection?.transitionId === this.selectedId && this.connection?.endpoint === "fromPosition"
    );
    this.elements.connectTerminal.dataset.active = String(
      this.connection?.transitionId === this.selectedId && this.connection?.endpoint === "toPosition"
    );
    this.#renderPalette();
  }

  #renderRuntimeState() {
    const activePosition = this.snapshot?.positionState;
    const activeTransition = this.snapshot?.activeTransition;
    for (const node of this.elements.nodes.querySelectorAll("[data-machine-node-id]")) {
      const kind = node.dataset.machineNodeKind;
      const id = node.dataset.machineNodeId;
      const selected = kind === this.selectedKind && id === this.selectedId;
      const active = kind === "position" ? id === activePosition : id === activeTransition;
      node.dataset.selected = String(selected);
      node.dataset.active = String(active);
      node.setAttribute("aria-pressed", String(selected));
    }
    for (const edge of this.elements.edges.querySelectorAll("[data-machine-transition-id]")) {
      edge.dataset.selected = String(edge.dataset.machineTransitionId === this.selectedId);
      edge.dataset.active = String(edge.dataset.machineTransitionId === activeTransition);
    }
    const selectedActive = this.selectedKind === "position"
      ? this.selectedId === activePosition
      : this.selectedId === activeTransition;
    const selectedInitial =
      this.selectedKind === "position" && this.selectedId === this.profile?.initialPosition;
    this.elements.selectionState.textContent = selectedActive
      ? "Runtime active"
      : selectedInitial
        ? "Initial position"
        : "Draft node";
    this.elements.selectionState.dataset.state = selectedActive ? "verified" : "ready";
    this.elements.testTransition.disabled = this.selectedKind !== "transition";
  }

  #beginDrag(event, nodeId) {
    if (event.button !== 0) return;
    const point = this.layout.get(nodeId);
    if (!point) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    this.drag = {
      pointerId: event.pointerId,
      nodeId,
      originX: point.x,
      originY: point.y,
      clientX: event.clientX,
      clientY: event.clientY
    };
    event.currentTarget.dataset.dragging = "true";
  }

  #moveDrag(event) {
    if (this.drag?.pointerId !== event.pointerId) return;
    const node = event.currentTarget;
    const size = this.drag.nodeId.startsWith("position:") ? POSITION_SIZE : TRANSITION_SIZE;
    const point = {
      x: clamp(
        this.drag.originX + (event.clientX - this.drag.clientX) / this.zoom,
        0,
        SCENE_WIDTH - size.width
      ),
      y: clamp(
        this.drag.originY + (event.clientY - this.drag.clientY) / this.zoom,
        0,
        SCENE_HEIGHT - size.height
      )
    };
    this.layout.set(this.drag.nodeId, point);
    node.style.left = `${point.x}px`;
    node.style.top = `${point.y}px`;
    for (const edge of this.graph.edges.filter(
      (candidate) => candidate.from === this.drag.nodeId || candidate.to === this.drag.nodeId
    )) {
      this.elements.edges
        .querySelector(`[data-machine-edge-id='${CSS.escape(edge.id)}']`)
        ?.setAttribute("d", this.#edgePath(edge));
    }
  }

  #endDrag(event) {
    if (this.drag?.pointerId !== event.pointerId) return;
    event.currentTarget.dataset.dragging = "false";
    this.drag = null;
  }

  #moveNodeWithKeyboard(event, nodeId) {
    const deltas = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1]
    };
    const delta = deltas[event.key];
    if (!delta) return;
    event.preventDefault();
    const current = this.layout.get(nodeId);
    if (!current) return;
    const size = nodeId.startsWith("position:") ? POSITION_SIZE : TRANSITION_SIZE;
    const distance = event.shiftKey ? 30 : 10;
    this.layout.set(nodeId, {
      x: clamp(current.x + delta[0] * distance, 0, SCENE_WIDTH - size.width),
      y: clamp(current.y + delta[1] * distance, 0, SCENE_HEIGHT - size.height)
    });
    this.#positionNodes();
    this.#renderEdges();
  }
}
