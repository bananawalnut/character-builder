import { createCharacter } from "./character-runtime.js";
import {
  BitmapGameplayController,
  DemoInteractable,
  PLAYER_RUNTIME_CONTRACT,
  bitmapGameplayDefaults
} from "./player-runtime.js";
import { BitmapSceneObjectLayer } from "./bitmap-scene-objects.js";
import { BehaviorFlowchartEditor } from "./behavior-flowchart.js";

const KEY_ACTIONS = Object.freeze({
  KeyW: "move_forward",
  ArrowUp: "move_forward",
  KeyS: "move_backward",
  ArrowDown: "move_backward",
  KeyA: "strafe_left",
  ArrowLeft: "strafe_left",
  KeyD: "strafe_right",
  ArrowRight: "strafe_right"
});

const SETTING_FORMATTERS = Object.freeze({
  moveSpeed: (value) => `${Number(value).toFixed(1)} u/s`,
  sprintMultiplier: (value) => `${Number(value).toFixed(2)}×`,
  jumpVelocity: (value) => `${Number(value).toFixed(1)} u/s`,
  gravity: (value) => `${Number(value).toFixed(0)} u/s²`,
  characterScale: (value) => `${Number(value).toFixed(2)}×`
});
const BEHAVIOR_DRAFT_STORAGE_PREFIX = "character-kit.behavior-draft";

function required(root, selector) {
  const element = root.querySelector(selector);
  if (!element) throw new Error(`Bitmap game demo is missing ${selector}.`);
  return element;
}

function selectOption(value, label = value) {
  const element = document.createElement("option");
  element.value = value;
  element.textContent = label;
  return element;
}

function percentage(value, minimum, maximum, inset = 8) {
  const normalized = (value - minimum) / (maximum - minimum);
  return inset + Math.min(1, Math.max(0, normalized)) * (100 - inset * 2);
}

function eventBelongsToNestedControl(event, arena) {
  return (
    event.target !== arena &&
    event.target instanceof Element &&
    Boolean(event.target.closest("button, input, select, textarea, a, [contenteditable='true']"))
  );
}

export function pointWithinRect(x, y, rect) {
  return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
}

export class BitmapGameDemo {
  constructor({ pack, root, objectPackEntries = [], loadObjectPack = null }) {
    this.pack = pack;
    this.root = root;
    this.objectPackEntries = objectPackEntries;
    this.loadObjectPack = loadObjectPack;
    this.abortController = new AbortController();
    this.frameHandle = null;
    this.previousTime = null;
    this.runtime = null;
    this.controller = null;
    this.snapshot = null;
    this.selectedReactionInteraction = "character.click";
    this.selectedBehaviorTab = "positions";
    this.selectedPositionId = "standing";
    this.selectedTransitionId = "idle";
    this.selectedMachineKind = "transition";
    this.selectedBehaviorInteraction = "character.click";
    this.behaviorHistory = [];
    this.behaviorFuture = [];
    this.renderedBehaviorKey = null;
    this.renderedReactionKey = null;
    this.dragState = null;
    this.sceneObjectLayer = null;
    this.machineEditor = null;
    this.isIntersecting = true;
    this.documentVisible = !document.hidden;
    this.intersectionObserver = null;
    this.renderedEventKey = null;
    this.elements = {
      arena: required(root, "[data-game-ui='arena']"),
      player: required(root, "[data-game-ui='player']"),
      mount: required(root, "[data-game-ui='mount']"),
      sceneObjects: required(root, "[data-game-ui='scene-objects']"),
      objectShelf: required(root, "[data-game-ui='object-shelf']"),
      objectCount: required(root, "[data-game-ui='object-count']"),
      objectStatus: required(root, "[data-game-ui='object-status']"),
      objectHud: required(root, ".game-object-hud"),
      objectFeedback: required(root, ".game-object-feedback"),
      hud: required(root, ".game-hud"),
      target: required(root, "[data-game-ui='target']"),
      targetLabel: required(root, "[data-game-ui='target-label']"),
      prompt: required(root, "[data-game-ui='prompt']"),
      status: required(root, "[data-game-ui='status']"),
      motion: required(root, "[data-game-ui='motion']"),
      clip: required(root, "[data-game-ui='clip']"),
      position: required(root, "[data-game-ui='position']"),
      frame: required(root, "[data-game-ui='frame']"),
      schemaList: required(root, "[data-game-ui='schemas']"),
      registeredInteractions: required(root, "[data-game-ui='registered-interactions']"),
      eventLog: required(root, "[data-game-ui='event-log']"),
      reactionSchema: required(root, "[data-game-ui='reaction-schema']"),
      reactionInteraction: required(root, "[data-game-ui='reaction-interaction']"),
      reactionAnimation: required(root, "[data-game-ui='reaction-animation']"),
      reactionChain: required(root, "[data-game-ui='reaction-chain']"),
      reactionExpression: required(root, "[data-game-ui='reaction-expression']"),
      reactionAdd: required(root, "[data-reaction-command='add']"),
      reactionRun: required(root, "[data-reaction-command='run']"),
      reactionReset: required(root, "[data-reaction-command='reset']"),
      behaviorDraftState: required(root, "[data-game-ui='behavior-draft-state']"),
      behaviorProfileId: required(root, "[data-game-ui='behavior-profile-id']"),
      behaviorProfileRoot: required(root, "[data-game-ui='behavior-profile-root']"),
      behaviorPositionSelect: required(root, "[data-game-ui='behavior-position-select']"),
      behaviorPositionPosture: required(root, "[data-game-ui='behavior-position-posture']"),
      behaviorPositionHold: required(root, "[data-game-ui='behavior-position-hold']"),
      behaviorPositionVariants: required(root, "[data-game-ui='behavior-position-variants']"),
      behaviorCurrentPosition: required(root, "[data-game-ui='behavior-current-position']"),
      behaviorVariantGrid: required(root, "[data-game-ui='behavior-variant-grid']"),
      behaviorTransitionSelect: required(root, "[data-game-ui='behavior-transition-select']"),
      behaviorTransitionFromReadout: required(root, "[data-game-ui='behavior-transition-from-readout']"),
      behaviorTransitionToReadout: required(root, "[data-game-ui='behavior-transition-to-readout']"),
      behaviorTransitionModeReadout: required(root, "[data-game-ui='behavior-transition-mode-readout']"),
      behaviorTransitionClipsReadout: required(root, "[data-game-ui='behavior-transition-clips-readout']"),
      behaviorInteractionSelect: required(root, "[data-game-ui='behavior-interaction-select']"),
      behaviorInteractionId: required(root, "[data-game-ui='behavior-interaction-id']"),
      behaviorInteractionSource: required(root, "[data-game-ui='behavior-interaction-source']"),
      behaviorInteractionFrom: required(root, "[data-game-ui='behavior-interaction-from']"),
      behaviorInteractionTerminal: required(root, "[data-game-ui='behavior-interaction-terminal']"),
      behaviorFlowTitle: required(root, "[data-game-ui='behavior-flow-title']"),
      behaviorFlow: required(root, "[data-game-ui='behavior-flow']"),
      behaviorValidation: required(root, "[data-game-ui='behavior-validation']"),
      behaviorMachine: required(root, "#behavior-machine-editor"),
      focusButton: required(root, "[data-game-command='focus']"),
      sprintButton: required(root, "[data-game-command='sprint']"),
      resetButton: required(root, "[data-game-command='reset']"),
      interactButton: required(root, "[data-game-command='interact']"),
      jumpButton: required(root, "[data-game-command='jump']"),
      crouchButton: required(root, "[data-game-command='crouch']"),
      hudButton: required(root, "[data-game-command='hud']"),
      clearObjectsButton: required(root, "[data-game-command='clear-objects']")
    };
    this.elements.roleButtons = [...root.querySelectorAll("[data-game-role]")];
    this.elements.behaviorTabs = [...root.querySelectorAll("[data-behavior-tab]")];
    this.elements.behaviorPanels = [...root.querySelectorAll("[data-behavior-panel]")];
    this.elements.behaviorCommands = Object.fromEntries(
      [...root.querySelectorAll("[data-behavior-command]")].map((button) => [
        button.dataset.behaviorCommand,
        button
      ])
    );
    this.elements.controllerControls = [
      ...root.querySelectorAll("[data-game-action]"),
      this.elements.focusButton,
      this.elements.sprintButton,
      this.elements.interactButton,
      this.elements.jumpButton,
      this.elements.crouchButton
    ];
  }

  async mount() {
    this.root.dataset.state = "loading";
    this.elements.status.textContent = "Mounting verified bitmap runtime…";
    this.runtime = createCharacter(this.pack, this.elements.mount, {
      preloadAnimations: false
    });
    await this.runtime.mount();

    const target = new DemoInteractable({
      id: "signal-orb",
      label: "Signal orb",
      position: { x: 3.2, y: -1.2 },
      radius: 1.25,
      registration: "demo.signal-orb@0.1.0"
    });
    this.controller = await BitmapGameplayController.create({
      character: this.runtime,
      target,
      onChange: (snapshot) => this.#render(snapshot)
    });
    this.#restoreSavedBehaviorDraft();
    if (this.loadObjectPack && this.objectPackEntries.length > 0) {
      this.sceneObjectLayer = new BitmapSceneObjectLayer({
        arena: this.elements.arena,
        mount: this.elements.sceneObjects,
        shelf: this.elements.objectShelf,
        count: this.elements.objectCount,
        status: this.elements.objectStatus,
        clearButton: this.elements.clearObjectsButton,
        player: this.elements.player,
        packEntries: this.objectPackEntries,
        loadPack: this.loadObjectPack,
        onDropOnPlayer: (source) => this.#receiveSceneObjectDrop(source)
      });
      await this.sceneObjectLayer.mount();
    } else {
      this.elements.objectStatus.textContent = "No ObjectPacks are attached to this collection";
      this.elements.clearObjectsButton.disabled = true;
    }
    this.#renderSchemas();
    this.#renderRegisteredInteractions();
    this.#initializeReactionEditor();
    this.machineEditor = new BehaviorFlowchartEditor({
      root: this.elements.behaviorMachine,
      onSelect: ({ kind, id }) => {
        this.selectedMachineKind = kind;
        if (kind === "position") {
          this.selectedPositionId = id;
          this.elements.behaviorPositionSelect.value = id;
        } else {
          this.selectedTransitionId = id;
          this.elements.behaviorTransitionSelect.value = id;
        }
        this.#renderBehaviorStudio(this.controller.snapshot(), true);
      },
      onTransitionPatch: (id, patch) => {
        this.selectedMachineKind = "transition";
        this.selectedTransitionId = id;
        this.elements.behaviorTransitionSelect.value = id;
        this.#commitTransitionPatch(patch);
      },
      onAddPosition: (id) => this.#addMachinePosition(id),
      onAddTransition: (id) => this.#addMachineTransition(id),
      onRemove: (selection) => this.#removeMachineNode(selection),
      onSetInitial: (id) => this.#setMachineInitialPosition(id),
      onNewMachine: () => this.#createNewMachine(),
      onRestoreMachine: () => this.#restoreMachineTemplate(),
      onTest: (id) => this.#testTransition(id)
    }).mount({ signal: this.abortController.signal });
    this.#initializeBehaviorStudio();
    this.#bindControls();
    this.#positionTarget();
    this.root.dataset.state = "ready";
    this.elements.status.textContent =
      "Ready. Focus the arena, then use WASD or the on-screen controls.";
    this.#setupLoopObservers();
    this.#startLoop();
    return this;
  }

  #bindControls() {
    const { signal } = this.abortController;
    const arena = this.elements.arena;

    arena.addEventListener(
      "keydown",
      (event) => {
        if (this.snapshot?.sessionRole !== "controller") return;
        if (eventBelongsToNestedControl(event, arena)) return;
        const action = KEY_ACTIONS[event.code];
        if (action) {
          event.preventDefault();
          this.controller.setInput(action, true);
          if (!event.repeat) this.controller.update(50);
          return;
        }
        if (event.code === "ShiftLeft" || event.code === "ShiftRight") {
          event.preventDefault();
          this.controller.setSprint(true);
        } else if (event.code === "Space" && !event.repeat) {
          event.preventDefault();
          this.controller.jump();
        } else if (event.code === "KeyC" && !event.repeat) {
          event.preventDefault();
          this.controller.crouch();
        } else if (event.code === "KeyE" && !event.repeat) {
          event.preventDefault();
          this.controller.interact();
        } else if (event.code === "KeyH" && !event.repeat) {
          event.preventDefault();
          this.controller.toggleHud();
        } else if (event.code === "Escape") {
          arena.blur();
        }
      },
      { signal }
    );
    arena.addEventListener(
      "keyup",
      (event) => {
        if (eventBelongsToNestedControl(event, arena)) return;
        const action = KEY_ACTIONS[event.code];
        if (action) {
          event.preventDefault();
          this.controller.setInput(action, false);
        }
        if (event.code === "ShiftLeft" || event.code === "ShiftRight") {
          this.controller.setSprint(false);
        }
      },
      { signal }
    );
    arena.addEventListener(
      "blur",
      () => {
        for (const action of Object.values(KEY_ACTIONS)) {
          this.controller.setInput(action, false);
        }
        this.controller.setSprint(false);
      },
      { signal }
    );

    for (const button of this.root.querySelectorAll("[data-game-action]")) {
      const action = button.dataset.gameAction;
      const press = (event) => {
        event.preventDefault();
        button.setPointerCapture?.(event.pointerId);
        this.controller.setInput(action, true);
        this.controller.update(50);
      };
      const release = (event) => {
        event.preventDefault();
        this.controller.setInput(action, false);
      };
      button.addEventListener("pointerdown", press, { signal });
      button.addEventListener("pointerup", release, { signal });
      button.addEventListener("pointercancel", release, { signal });
      button.addEventListener("lostpointercapture", release, { signal });
      button.addEventListener(
        "keydown",
        (event) => {
          if ((event.key !== "Enter" && event.key !== " ") || event.repeat) return;
          event.preventDefault();
          event.stopPropagation();
          this.controller.setInput(action, true);
          this.controller.update(80);
          this.controller.setInput(action, false);
        },
        { signal }
      );
    }

    this.elements.focusButton.addEventListener(
      "click",
      () => {
        arena.focus();
        this.elements.status.textContent = "Arena focused. Keyboard controls are active.";
      },
      { signal }
    );
    this.elements.resetButton.addEventListener(
      "click",
      () => this.controller.reset(),
      { signal }
    );
    this.elements.sprintButton.addEventListener(
      "click",
      () => this.controller.setSprint(!this.controller.snapshot().sprinting),
      { signal }
    );
    this.elements.interactButton.addEventListener(
      "click",
      () => this.controller.interact(),
      { signal }
    );
    this.elements.jumpButton.addEventListener(
      "click",
      () => this.controller.jump(),
      { signal }
    );
    this.elements.crouchButton.addEventListener(
      "click",
      () => this.controller.crouch(),
      { signal }
    );
    this.elements.hudButton.addEventListener(
      "click",
      () => this.controller.toggleHud(),
      { signal }
    );

    for (const button of this.root.querySelectorAll("[data-game-clip]")) {
      const clipId = button.dataset.gameClip;
      button.disabled = !this.controller.availableAnimationIds.has(clipId);
      button.addEventListener(
        "click",
        () => this.controller.playAnimation(clipId),
        { signal }
      );
    }

    for (const input of this.root.querySelectorAll("[data-game-setting]")) {
      const key = input.dataset.gameSetting;
      const output = required(this.root, `[data-game-setting-output='${key}']`);
      input.value = String(this.controller.config[key]);
      output.textContent = SETTING_FORMATTERS[key](input.value);
      input.addEventListener(
        "input",
        () => {
          const value = this.controller.setConfig(key, input.value);
          output.textContent = SETTING_FORMATTERS[key](value);
        },
        { signal }
      );
    }

    for (const button of this.elements.roleButtons) {
      button.addEventListener(
        "click",
        () => this.#setSessionRole(button.dataset.gameRole),
        { signal }
      );
    }

    this.elements.player.addEventListener(
      "click",
      () => {
        if (this.snapshot?.sessionRole !== "visitor") return;
        this.controller.receiveInteraction({
          action: "character.click",
          actor: { kind: "visitor" }
        });
      },
      { signal }
    );
    this.elements.player.addEventListener(
      "keydown",
      (event) => {
        if (
          this.snapshot?.sessionRole !== "visitor" ||
          (event.key !== "Enter" && event.key !== " ")
        ) return;
        event.preventDefault();
        event.stopPropagation();
        this.controller.receiveInteraction({
          action: "character.click",
          actor: { kind: "visitor" }
        });
      },
      { signal }
    );

    this.elements.target.addEventListener(
      "pointerdown",
      (event) => this.#startObjectDrag(event),
      { signal }
    );
    this.elements.target.addEventListener(
      "click",
      (event) => {
        if (event.detail !== 0 || this.snapshot?.sessionRole !== "visitor") return;
        this.controller.receiveInteraction({
          action: "character.drop_registered",
          actor: { kind: "visitor" },
          source: this.controller.target
        });
      },
      { signal }
    );
    this.elements.target.addEventListener(
      "keydown",
      (event) => {
        if (
          this.snapshot?.sessionRole !== "visitor" ||
          (event.key !== "Enter" && event.key !== " ")
        ) return;
        event.preventDefault();
        event.stopPropagation();
        this.controller.receiveInteraction({
          action: "character.drop_registered",
          actor: { kind: "visitor" },
          source: this.controller.target
        });
      },
      { signal }
    );
    this.elements.target.addEventListener(
      "pointermove",
      (event) => this.#moveObjectDrag(event),
      { signal }
    );
    this.elements.target.addEventListener(
      "pointerup",
      (event) => this.#finishObjectDrag(event),
      { signal }
    );
    this.elements.target.addEventListener(
      "pointercancel",
      () => this.#cancelObjectDrag(),
      { signal }
    );

    this.elements.reactionInteraction.addEventListener(
      "change",
      () => {
        this.selectedReactionInteraction = this.elements.reactionInteraction.value;
        this.selectedBehaviorInteraction = this.selectedReactionInteraction;
        this.elements.behaviorInteractionSelect.value = this.selectedBehaviorInteraction;
        this.#renderReactionEditor(this.controller.snapshot(), true);
        this.#renderBehaviorStudio(this.controller.snapshot(), true);
      },
      { signal }
    );
    this.elements.reactionAdd.addEventListener(
      "click",
      () => {
        const chain = this.#selectedReactionChain();
        this.#recordBehaviorHistory();
        this.controller.setReactionChain(this.selectedReactionInteraction, [
          ...chain,
          this.elements.reactionAnimation.value
        ]);
      },
      { signal }
    );
    this.elements.reactionRun.addEventListener(
      "click",
      () => this.#runSelectedReaction(),
      { signal }
    );
    this.elements.reactionReset.addEventListener(
      "click",
      () => {
        this.#recordBehaviorHistory();
        this.controller.restoreBehaviorProfile();
        this.#refreshBehaviorChoices();
      },
      { signal }
    );
  }

  #setSessionRole(role) {
    if (role === this.snapshot?.sessionRole) return;
    if (this.snapshot?.sessionRole === "controller") {
      for (const action of new Set(Object.values(KEY_ACTIONS))) {
        this.controller.setInput(action, false);
      }
      this.controller.setSprint(false);
    }
    this.#cancelObjectDrag();
    this.controller.setSessionRole(role);
  }

  #startObjectDrag(event) {
    if (this.snapshot?.sessionRole !== "visitor") return;
    event.preventDefault();
    this.dragState = { pointerId: event.pointerId };
    this.elements.target.setPointerCapture?.(event.pointerId);
    this.elements.target.dataset.dragging = "true";
    this.elements.target.setAttribute("aria-grabbed", "true");
  }

  #moveObjectDrag(event) {
    if (this.dragState?.pointerId !== event.pointerId) return;
    const bounds = this.elements.arena.getBoundingClientRect();
    const left = Math.min(100, Math.max(0, ((event.clientX - bounds.left) / bounds.width) * 100));
    const top = Math.min(100, Math.max(0, ((event.clientY - bounds.top) / bounds.height) * 100));
    this.elements.target.style.left = `${left}%`;
    this.elements.target.style.top = `${top}%`;
  }

  #finishObjectDrag(event) {
    if (this.dragState?.pointerId !== event.pointerId) return;
    const playerBounds = this.elements.player.getBoundingClientRect();
    const droppedOnCharacter = pointWithinRect(event.clientX, event.clientY, playerBounds);
    this.#cancelObjectDrag();
    if (droppedOnCharacter) {
      this.controller.receiveInteraction({
        action: "character.drop_registered",
        actor: { kind: "visitor" },
        source: this.controller.target
      });
    }
  }

  #receiveSceneObjectDrop(source) {
    if (this.snapshot?.sessionRole !== "visitor") {
      return {
        success: false,
        message: "Object placed · enter as Another player to dispatch a registered drop"
      };
    }
    return this.controller.receiveInteraction({
      action: "character.drop_registered",
      actor: { kind: "visitor" },
      source
    });
  }

  #cancelObjectDrag() {
    this.dragState = null;
    this.elements.target.dataset.dragging = "false";
    this.elements.target.setAttribute("aria-grabbed", "false");
    if (this.controller) this.#positionTarget();
  }

  #positionTarget() {
    const bounds = bitmapGameplayDefaults.bounds;
    const target = this.controller.target;
    this.elements.target.style.left = `${percentage(
      target.position.x,
      bounds.minX,
      bounds.maxX
    )}%`;
    this.elements.target.style.top = `${percentage(
      target.position.y,
      bounds.minY,
      bounds.maxY
    )}%`;
    this.elements.targetLabel.textContent = target.label;
  }

  #renderSchemas() {
    const schemas = this.controller.player.get_interactions();
    this.elements.schemaList.replaceChildren(
      ...schemas.map((interaction) => {
        const item = document.createElement("li");
        const name = document.createElement("code");
        const description = document.createElement("span");
        name.textContent = interaction.name;
        description.textContent = interaction.description;
        item.append(name, description);
        return item;
      })
    );
  }

  #renderRegisteredInteractions() {
    const schemas = this.controller.player.get_registered_interactions();
    this.elements.registeredInteractions.replaceChildren(
      ...schemas.map((interaction) => {
        const item = document.createElement("li");
        const name = document.createElement("code");
        const description = document.createElement("span");
        name.textContent = interaction.id;
        description.textContent = interaction.source.registrationRequired
          ? `${interaction.description} Registered source required.`
          : interaction.description;
        item.append(name, description);
        return item;
      })
    );
  }

  #behaviorStorageKey() {
    return `${BEHAVIOR_DRAFT_STORAGE_PREFIX}:${this.pack.manifest.id}`;
  }

  #restoreSavedBehaviorDraft() {
    try {
      const stored = localStorage.getItem(this.#behaviorStorageKey());
      if (!stored) return;
      const profile = JSON.parse(stored);
      const dependency = profile.dependencies?.find(
        ({ packId }) => packId === this.pack.manifest.id
      );
      if (
        dependency?.version === this.pack.manifest.version &&
        dependency?.contentRoot === this.pack.manifest.integrity.contentRoot
      ) {
        this.controller.replaceBehaviorDraft(profile, { dirty: true });
      }
    } catch (error) {
      this.elements.status.textContent = `Saved behavior draft ignored: ${error.message}`;
    }
  }

  #initializeBehaviorStudio() {
    const snapshot = this.controller.snapshot();
    const behavior = snapshot.behavior;
    if (!behavior) {
      this.elements.behaviorValidation.textContent =
        "This runtime does not expose a position-aware behavior profile.";
      for (const button of Object.values(this.elements.behaviorCommands)) button.disabled = true;
      return;
    }
    const { signal } = this.abortController;
    const option = (value, label = value) => {
      const element = document.createElement("option");
      element.value = value;
      element.textContent = label;
      return element;
    };

    this.elements.behaviorPositionSelect.replaceChildren(
      ...behavior.positions.map((position) => option(position.id, position.label))
    );
    this.elements.behaviorTransitionSelect.replaceChildren(
      ...behavior.transitions.map((transition) => option(transition.id, transition.label))
    );
    this.elements.behaviorInteractionSelect.replaceChildren(
      ...behavior.reactions.map((reaction) =>
        option(reaction.runtimeId, reaction.runtimeId)
      )
    );

    for (const tab of this.elements.behaviorTabs) {
      tab.addEventListener(
        "click",
        () => this.#selectBehaviorTab(tab.dataset.behaviorTab),
        { signal }
      );
    }
    this.elements.behaviorPositionSelect.addEventListener(
      "change",
      () => {
        this.selectedPositionId = this.elements.behaviorPositionSelect.value;
        this.selectedMachineKind = "position";
        this.#renderBehaviorStudio(this.controller.snapshot(), true);
        this.machineEditor?.select("position", this.selectedPositionId);
      },
      { signal }
    );
    this.elements.behaviorTransitionSelect.addEventListener(
      "change",
      () => {
        this.selectedTransitionId = this.elements.behaviorTransitionSelect.value;
        this.selectedMachineKind = "transition";
        this.#renderBehaviorStudio(this.controller.snapshot(), true);
        this.machineEditor?.select("transition", this.selectedTransitionId);
      },
      { signal }
    );
    this.elements.behaviorInteractionSelect.addEventListener(
      "change",
      () => {
        this.selectedBehaviorInteraction = this.elements.behaviorInteractionSelect.value;
        this.selectedReactionInteraction = this.selectedBehaviorInteraction;
        this.elements.reactionInteraction.value = this.selectedReactionInteraction;
        this.#renderBehaviorStudio(this.controller.snapshot(), true);
        this.#renderReactionEditor(this.controller.snapshot(), true);
      },
      { signal }
    );

    this.elements.behaviorCommands["test-interaction"].addEventListener(
      "click",
      () => this.#testBehaviorInteraction(),
      { signal }
    );
    this.elements.behaviorCommands.apply.addEventListener(
      "click",
      async () => {
        const outcome = await this.controller.applyBehaviorDraft();
        this.elements.status.textContent = outcome.message;
      },
      { signal }
    );
    this.elements.behaviorCommands.test.addEventListener(
      "click",
      () => this.#testSelectedBehavior(),
      { signal }
    );
    this.elements.behaviorCommands.reset.addEventListener(
      "click",
      () => {
        this.#recordBehaviorHistory();
        this.controller.restoreBehaviorProfile();
        this.behaviorFuture = [];
        localStorage.removeItem(this.#behaviorStorageKey());
        this.#refreshBehaviorChoices();
      },
      { signal }
    );
    this.elements.behaviorCommands.undo.addEventListener(
      "click",
      () => this.#undoBehaviorDraft(),
      { signal }
    );
    this.elements.behaviorCommands.redo.addEventListener(
      "click",
      () => this.#redoBehaviorDraft(),
      { signal }
    );
    this.elements.behaviorCommands.save.addEventListener(
      "click",
      async () => {
        const outcome = await this.controller.applyBehaviorDraft();
        localStorage.setItem(
          this.#behaviorStorageKey(),
          JSON.stringify(this.controller.exportBehaviorDraft())
        );
        this.elements.status.textContent = `${outcome.message} Saved on this device.`;
      },
      { signal }
    );
    this.elements.behaviorCommands.export.addEventListener(
      "click",
      async () => {
        await this.controller.applyBehaviorDraft();
        const profile = this.controller.exportBehaviorDraft();
        const url = URL.createObjectURL(
          new Blob([`${JSON.stringify(profile, null, 2)}\n`], { type: "application/json" })
        );
        const link = document.createElement("a");
        link.href = url;
        link.download = `${profile.id.split("/").at(-1)}-${profile.version}.behavior.json`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 0);
      },
      { signal }
    );

    this.#refreshBehaviorChoices();
    this.#selectBehaviorTab(this.selectedBehaviorTab);
    this.#renderBehaviorStudio(snapshot, true);
  }

  #selectBehaviorTab(id) {
    this.selectedBehaviorTab = id;
    for (const tab of this.elements.behaviorTabs) {
      const selected = tab.dataset.behaviorTab === id;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
    }
    for (const panel of this.elements.behaviorPanels) {
      panel.hidden = panel.dataset.behaviorPanel !== id;
    }
  }

  #selectedTransition(snapshot = this.controller.snapshot()) {
    return snapshot.behavior?.transitions.find(
      ({ id, enabled }) => id === this.selectedTransitionId && enabled !== false
    );
  }

  #mutateBehaviorDraft(mutate, successMessage) {
    const next = this.controller.exportBehaviorDraft();
    if (!next) return false;
    this.#recordBehaviorHistory();
    try {
      mutate(next);
      const outcome = this.controller.replaceBehaviorDraft(next, { dirty: true });
      if (outcome.success) {
        this.controller.log("behavior.edit", successMessage);
        this.controller.notify(true);
      }
      this.elements.status.textContent = outcome.success ? successMessage : outcome.message;
      if (!outcome.success) this.behaviorHistory.pop();
      this.#refreshBehaviorChoices();
      return outcome.success;
    } catch (error) {
      this.behaviorHistory.pop();
      this.elements.status.textContent = error.message;
      this.#renderBehaviorHistoryState();
      return false;
    }
  }

  #addMachinePosition(positionId) {
    const template = this.controller.behaviorProfile?.positions.find(({ id }) => id === positionId);
    if (!template) return;
    const changed = this.#mutateBehaviorDraft((profile) => {
      const position = profile.positions.find(({ id }) => id === positionId);
      if (position) position.enabled = true;
      else profile.positions.push(structuredClone(template));
    }, `${template.label} added to the authored machine.`);
    if (changed) {
      this.selectedMachineKind = "position";
      this.selectedPositionId = positionId;
      this.#refreshBehaviorChoices();
    }
  }

  #addMachineTransition(transitionId) {
    const template = this.controller.behaviorProfile?.transitions.find(({ id }) => id === transitionId);
    if (!template) return;
    const changed = this.#mutateBehaviorDraft((profile) => {
      for (const positionId of [template.fromPosition, template.toPosition]) {
        const position = profile.positions.find(({ id }) => id === positionId);
        if (position) position.enabled = true;
      }
      const transition = profile.transitions.find(({ id }) => id === transitionId);
      if (transition) transition.enabled = true;
      else profile.transitions.push(structuredClone(template));
    }, `${template.label} added; its source and terminal positions are connected.`);
    if (changed) {
      this.selectedMachineKind = "transition";
      this.selectedTransitionId = transitionId;
      this.#refreshBehaviorChoices();
    }
  }

  #removeMachineNode({ kind, id }) {
    const behavior = this.controller.snapshot().behavior;
    if (!behavior) return;
    if (kind === "position") {
      if (behavior.initialPosition === id) {
        this.elements.status.textContent = "Choose another initial position before removing this node.";
        return;
      }
      const usedBy = behavior.transitions.find(
        ({ enabled, fromPosition, toPosition }) =>
          enabled !== false && (fromPosition === id || toPosition === id)
      );
      if (usedBy) {
        this.elements.status.textContent = `Remove or reconnect ${usedBy.label} before removing this position.`;
        return;
      }
    } else {
      const activeTransitions = behavior.transitions.filter(({ enabled }) => enabled !== false);
      if (activeTransitions.length <= 1) {
        this.elements.status.textContent = "A machine needs at least one animation transition.";
        return;
      }
    }
    this.#mutateBehaviorDraft((profile) => {
      const collection = kind === "position" ? profile.positions : profile.transitions;
      const record = collection.find((item) => item.id === id);
      record.enabled = false;
    }, `${kind === "position" ? "Position" : "Transition"} removed from the authored machine.`);
  }

  #setMachineInitialPosition(positionId) {
    const changed = this.#mutateBehaviorDraft((profile) => {
      profile.initialPosition = positionId;
    }, `${positionId} is now the machine's initial position.`);
    if (changed) {
      this.selectedMachineKind = "position";
      this.selectedPositionId = positionId;
      this.#refreshBehaviorChoices();
    }
  }

  #createNewMachine() {
    const changed = this.#mutateBehaviorDraft((profile) => {
      profile.initialPosition = "standing";
      for (const position of profile.positions) position.enabled = position.id === "standing";
      for (const transition of profile.transitions) transition.enabled = transition.id === "idle";
    }, "New machine created with Standing and Idle. Add nodes and edges from the palette.");
    if (changed) {
      this.selectedMachineKind = "transition";
      this.selectedPositionId = "standing";
      this.selectedTransitionId = "idle";
      this.machineEditor?.resetLayout();
      this.#refreshBehaviorChoices();
    }
  }

  #restoreMachineTemplate() {
    this.#recordBehaviorHistory();
    this.controller.restoreBehaviorProfile();
    this.selectedMachineKind = "transition";
    this.selectedPositionId = "standing";
    this.selectedTransitionId = "idle";
    this.machineEditor?.resetLayout();
    this.#refreshBehaviorChoices();
    this.controller.log(
      "behavior.template",
      "Verified default machine loaded as the editable draft template."
    );
    this.controller.notify(true);
  }

  #recordBehaviorHistory() {
    const profile = this.controller.exportBehaviorDraft();
    if (!profile) return;
    this.behaviorHistory.push(profile);
    this.behaviorHistory = this.behaviorHistory.slice(-30);
    this.behaviorFuture = [];
    this.#renderBehaviorHistoryState();
  }

  #undoBehaviorDraft() {
    const previous = this.behaviorHistory.pop();
    if (!previous) return;
    this.behaviorFuture.push(this.controller.exportBehaviorDraft());
    this.controller.replaceBehaviorDraft(previous, { dirty: true });
    this.#refreshBehaviorChoices();
    this.#renderBehaviorHistoryState();
  }

  #redoBehaviorDraft() {
    const next = this.behaviorFuture.pop();
    if (!next) return;
    this.behaviorHistory.push(this.controller.exportBehaviorDraft());
    this.controller.replaceBehaviorDraft(next, { dirty: true });
    this.#refreshBehaviorChoices();
    this.#renderBehaviorHistoryState();
  }

  #renderBehaviorHistoryState() {
    this.elements.behaviorCommands.undo.disabled = this.behaviorHistory.length === 0;
    this.elements.behaviorCommands.redo.disabled = this.behaviorFuture.length === 0;
  }

  #commitTransitionPatch(patch) {
    this.#recordBehaviorHistory();
    const outcome = this.controller.updateTransitionDraft(this.selectedTransitionId, patch);
    if (!outcome.success) this.behaviorHistory.pop();
    this.elements.status.textContent = outcome.message;
    this.#refreshBehaviorChoices();
    this.#renderBehaviorHistoryState();
  }

  #refreshBehaviorChoices() {
    const behavior = this.controller.snapshot().behavior;
    if (!behavior) return;
    const positions = behavior.positions.filter(({ enabled }) => enabled !== false);
    const transitions = behavior.transitions.filter(({ enabled }) => enabled !== false);
    if (!positions.some(({ id }) => id === this.selectedPositionId)) {
      this.selectedPositionId = positions[0].id;
    }
    if (!transitions.some(({ id }) => id === this.selectedTransitionId)) {
      this.selectedTransitionId = transitions[0].id;
    }
    this.elements.behaviorPositionSelect.replaceChildren(
      ...positions.map(({ id, label }) => selectOption(id, label))
    );
    this.elements.behaviorTransitionSelect.replaceChildren(
      ...transitions.map(({ id, label }) => selectOption(id, label))
    );
    this.elements.behaviorPositionSelect.value = this.selectedPositionId;
    this.elements.behaviorTransitionSelect.value = this.selectedTransitionId;
    this.#renderBehaviorStudio(this.controller.snapshot(), true);
  }

  #testBehaviorInteraction() {
    if (this.snapshot?.sessionRole !== "visitor") {
      this.elements.status.textContent = "Choose ‘Interact with cat’ before testing a visitor interaction.";
      return;
    }
    this.selectedReactionInteraction = this.selectedBehaviorInteraction;
    this.#runSelectedReaction();
  }

  #testSelectedBehavior() {
    if (this.selectedBehaviorTab === "interactions" || this.selectedBehaviorTab === "reactions") {
      this.#testBehaviorInteraction();
      return;
    }
    if (this.selectedBehaviorTab === "positions") {
      const position = this.snapshot?.behavior?.positions.find(
        ({ id }) => id === this.selectedPositionId
      );
      if (position?.hold.clipId) this.controller.playAnimation(position.hold.clipId);
      else if (position?.hold.poseId) this.runtime.setPose(position.hold.poseId);
      return;
    }
    this.#testTransition(this.selectedTransitionId);
  }

  #testTransition(transitionId) {
    this.selectedTransitionId = transitionId;
    this.elements.behaviorTransitionSelect.value = transitionId;
    const transition = this.#selectedTransition();
    if (!transition) return;
    if (transition.fromPosition !== this.snapshot.positionState) {
      this.elements.status.textContent = `${transition.label} requires ${transition.fromPosition}; current position is ${this.snapshot.positionState}.`;
      return;
    }
    if (["sit-down", "stand-up"].includes(transition.id)) this.controller.crouch();
    else if (transition.id.startsWith("jump")) this.controller.jump();
    else this.controller.playTransition(transition.id);
  }

  #renderBehaviorStudio(snapshot, force = false) {
    const behavior = snapshot?.behavior;
    if (!behavior) return;
    const position = behavior.positions.find(({ id }) => id === this.selectedPositionId) ?? behavior.positions[0];
    const transition = this.#selectedTransition(snapshot) ?? behavior.transitions[0];
    const reaction = behavior.reactions.find(
      ({ runtimeId }) => runtimeId === this.selectedBehaviorInteraction
    ) ?? behavior.reactions[0];
    const renderKey = JSON.stringify({
      tab: this.selectedBehaviorTab,
      machineKind: this.selectedMachineKind,
      position: position.id,
      transition,
      reaction,
      positionState: snapshot.positionState,
      activeTransition: snapshot.activeTransition,
      animation: snapshot.animation,
      sessionRole: snapshot.sessionRole,
      draftRoot: behavior.draftRoot,
      dirty: behavior.dirty,
      applied: behavior.applied,
      history: this.behaviorHistory.length,
      future: this.behaviorFuture.length
    });
    if (!force && renderKey === this.renderedBehaviorKey) return;
    this.renderedBehaviorKey = renderKey;

    this.elements.behaviorProfileId.textContent = `${behavior.id}@${behavior.version}`;
    this.elements.behaviorProfileRoot.textContent = behavior.draftRoot ?? "calculating…";
    this.elements.behaviorDraftState.textContent = behavior.dirty
      ? behavior.applied
        ? "Draft applied"
        : "Unapplied draft"
      : "Verified default";
    this.elements.behaviorDraftState.dataset.state = behavior.dirty ? "pending" : "verified";
    this.elements.behaviorPositionPosture.textContent = position.posture;
    this.elements.behaviorPositionHold.textContent = position.hold.clipId ?? position.hold.poseId;
    this.elements.behaviorPositionVariants.textContent = `${position.variants.length} × 30°`;
    this.elements.behaviorCurrentPosition.textContent = snapshot.positionState;
    this.elements.behaviorVariantGrid.replaceChildren(
      ...position.variants.map((variant) => {
        const item = document.createElement("span");
        const pose = document.createElement("code");
        item.append(`${variant.facingDegrees}°`, pose);
        pose.textContent = variant.poseId;
        return item;
      })
    );

    this.elements.behaviorTransitionFromReadout.textContent = transition.fromPosition;
    this.elements.behaviorTransitionToReadout.textContent = transition.toPosition;
    this.elements.behaviorTransitionModeReadout.textContent = transition.mode;
    this.elements.behaviorTransitionClipsReadout.textContent = transition.segments
      .map(({ clipId }) => clipId)
      .join(" → ");

    this.elements.behaviorInteractionSelect.value = reaction.runtimeId;
    this.elements.behaviorInteractionId.textContent = reaction.interactionId;
    const contract = this.controller.registeredInteractions.find(
      ({ id }) => id === reaction.runtimeId
    );
    this.elements.behaviorInteractionSource.textContent = contract?.source?.registrationRequired
      ? "Registered interactable required"
      : "Player; registration not required";
    this.elements.behaviorInteractionFrom.textContent = reaction.fromPosition;
    this.elements.behaviorInteractionTerminal.textContent = reaction.terminal.positionId;

    this.elements.behaviorFlowTitle.textContent = transition.label;
    const flowItems = [
      { type: "position", label: transition.fromPosition, detail: "from" },
      ...transition.segments.map(({ clipId, role }) => ({
        type: "segment",
        label: clipId,
        detail: role
      })),
      { type: "position", label: transition.toPosition, detail: "terminal" }
    ];
    this.elements.behaviorFlow.replaceChildren(
      ...flowItems.flatMap((item, index) => {
        const result = [];
        if (index > 0) {
          const arrow = document.createElement("span");
          arrow.className = "behavior-flow__arrow";
          arrow.textContent = "→";
          arrow.setAttribute("aria-hidden", "true");
          result.push(arrow);
        }
        const node = document.createElement("div");
        node.className = `behavior-flow__${item.type}`;
        node.dataset.active = String(
          item.type === "position"
            ? item.label === snapshot.positionState
            : item.label === snapshot.animation
        );
        const detail = document.createElement("small");
        detail.textContent = item.detail;
        node.append(item.label, detail);
        result.push(node);
        return result;
      })
    );
    this.elements.behaviorValidation.textContent =
      `${transition.fromPosition} → ${transition.toPosition} · ${transition.segments.length} segment${transition.segments.length === 1 ? "" : "s"} · terminal position required and valid.`;
    this.elements.behaviorCommands["test-interaction"].disabled = snapshot.sessionRole !== "visitor";
    this.machineEditor?.render({
      behavior,
      catalog: this.controller.behaviorProfile,
      snapshot,
      selectedKind: this.selectedMachineKind,
      selectedId: this.selectedMachineKind === "position"
        ? this.selectedPositionId
        : this.selectedTransitionId
    });
    this.#renderBehaviorHistoryState();
  }

  #initializeReactionEditor() {
    this.elements.reactionSchema.textContent = this.controller.reactionSchema ?? "unsupported";
    this.elements.reactionInteraction.replaceChildren(
      ...this.controller.registeredInteractions.map((interaction) => {
        const option = document.createElement("option");
        option.value = interaction.id;
        option.textContent = interaction.label;
        return option;
      })
    );
    this.selectedReactionInteraction =
      this.elements.reactionInteraction.value || this.selectedReactionInteraction;
    this.elements.reactionAnimation.replaceChildren(
      ...[...this.controller.animationMetadata.values()].map((clip) => {
        const option = document.createElement("option");
        option.value = clip.id;
        option.textContent = clip.label ?? clip.id;
        return option;
      })
    );
    this.elements.reactionAnimation.value = this.controller.availableAnimationIds.has("happy")
      ? "happy"
      : this.elements.reactionAnimation.value;
    this.#renderReactionEditor(this.controller.snapshot(), true);
  }

  #selectedReactionChain(snapshot = this.controller.snapshot()) {
    return (
      snapshot.reactionChains.find(
        ({ interaction }) => interaction === this.selectedReactionInteraction
      )?.steps ?? []
    );
  }

  #runSelectedReaction() {
    const source = this.selectedReactionInteraction === "character.drop_registered"
      ? this.controller.target
      : undefined;
    this.controller.receiveInteraction({
      action: this.selectedReactionInteraction,
      actor: { kind: "visitor" },
      source
    });
  }

  #renderReactionEditor(snapshot, force = false) {
    if (!snapshot?.reactionChains) return;
    const chain = this.#selectedReactionChain(snapshot);
    const active = snapshot.activeReaction?.interaction === this.selectedReactionInteraction
      ? snapshot.activeReaction.step
      : 0;
    const renderKey = `${this.selectedReactionInteraction}:${chain.join(",")}:${active}:${snapshot.sessionRole}`;
    if (!force && renderKey === this.renderedReactionKey) return;
    this.renderedReactionKey = renderKey;

    this.elements.reactionChain.replaceChildren(
      ...chain.map((clipId, index) => {
        const item = document.createElement("li");
        item.dataset.active = String(active === index + 1);
        const order = document.createElement("span");
        const clip = document.createElement("code");
        const actions = document.createElement("div");
        order.textContent = String(index + 1).padStart(2, "0");
        clip.textContent = clipId;
        for (const [label, operation, disabled] of [
          ["↑", "up", index === 0],
          ["↓", "down", index === chain.length - 1],
          ["×", "remove", false]
        ]) {
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = label;
          button.disabled = disabled;
          button.setAttribute("aria-label", `${operation} ${clipId}`);
          button.addEventListener(
            "click",
            () => {
              this.#recordBehaviorHistory();
              const next = [...chain];
              if (operation === "remove") next.splice(index, 1);
              if (operation === "up") [next[index - 1], next[index]] = [next[index], next[index - 1]];
              if (operation === "down") [next[index], next[index + 1]] = [next[index + 1], next[index]];
              this.controller.setReactionChain(this.selectedReactionInteraction, next);
            },
            { signal: this.abortController.signal }
          );
          actions.append(button);
        }
        item.append(order, clip, actions);
        return item;
      })
    );
    if (chain.length === 0) {
      const empty = document.createElement("li");
      empty.className = "game-reaction-editor__empty";
      empty.textContent = "No response programmed. Append an animation to begin.";
      this.elements.reactionChain.append(empty);
    }
    this.elements.reactionExpression.textContent = chain.reduce(
      (expression, clipId) => `${expression}.then("${clipId}")`,
      `on("${this.selectedReactionInteraction}")`
    );
    this.elements.reactionRun.disabled = snapshot.sessionRole !== "visitor" || chain.length === 0;
  }

  #render(snapshot) {
    this.snapshot = snapshot;
    const bounds = bitmapGameplayDefaults.bounds;
    const { x, y } = snapshot.pose.position;
    const scale = snapshot.config.characterScale;

    this.elements.player.style.left = `${percentage(x, bounds.minX, bounds.maxX)}%`;
    this.elements.player.style.top = `${percentage(y, bounds.minY, bounds.maxY)}%`;
    this.elements.player.style.setProperty("--game-player-scale", String(scale));
    this.elements.player.style.setProperty(
      "--game-player-jump",
      `${snapshot.elevation * 34}px`
    );
    this.elements.player.dataset.facing = snapshot.facing;
    this.elements.player.dataset.motion = snapshot.motionState;
    this.elements.target.dataset.near = String(snapshot.nearTarget);
    this.root.dataset.hudVisible = String(snapshot.hudVisible);
    this.root.dataset.sessionRole = snapshot.sessionRole;
    this.elements.player.tabIndex = snapshot.sessionRole === "visitor" ? 0 : -1;
    for (const button of this.elements.roleButtons) {
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.gameRole === snapshot.sessionRole)
      );
    }
    for (const control of this.elements.controllerControls) {
      control.disabled = snapshot.sessionRole !== "controller";
    }
    for (const hud of [
      this.elements.hud,
      this.elements.objectHud,
      this.elements.objectFeedback
    ]) {
      hud.inert = !snapshot.hudVisible;
      hud.setAttribute("aria-hidden", String(!snapshot.hudVisible));
    }

    const runtimeSnapshot = this.runtime.snapshot();
    this.elements.motion.textContent = snapshot.motionState;
    this.elements.clip.textContent = snapshot.animation ?? "static pose";
    this.elements.position.textContent = `${x.toFixed(2)}, ${y.toFixed(2)} · ↑${snapshot.elevation.toFixed(2)}`;
    this.elements.frame.textContent =
      runtimeSnapshot.frame && runtimeSnapshot.frameCount
        ? `${runtimeSnapshot.frame} / ${runtimeSnapshot.frameCount}`
        : "—";
    this.elements.prompt.textContent = snapshot.sessionRole === "visitor"
      ? "First-person interaction mode"
      : snapshot.nearTarget
        ? `E · Inspect ${snapshot.target.label}`
        : `Find ${snapshot.target.label}`;
    this.elements.prompt.dataset.active = String(
      snapshot.sessionRole === "visitor" || snapshot.nearTarget
    );
    this.elements.interactButton.disabled =
      snapshot.sessionRole !== "controller" || !snapshot.nearTarget;
    this.elements.sprintButton.setAttribute("aria-pressed", String(snapshot.sprinting));
    this.elements.hudButton.setAttribute("aria-pressed", String(snapshot.hudVisible));
    if (this.elements.status.textContent !== snapshot.lastInteraction) {
      this.elements.status.textContent = snapshot.lastInteraction;
    }
    if (this.controller) {
      this.#renderBehaviorStudio(snapshot);
      this.#renderReactionEditor(snapshot);
    }

    const eventKey = snapshot.eventLog
      .map((entry) => `${entry.action}:${entry.message}`)
      .join("|");
    if (eventKey === this.renderedEventKey) return;
    this.renderedEventKey = eventKey;
    this.elements.eventLog.replaceChildren(
      ...(snapshot.eventLog.length
        ? snapshot.eventLog.map((entry) => {
            const item = document.createElement("li");
            const action = document.createElement("code");
            const message = document.createElement("span");
            action.textContent = entry.action;
            message.textContent = entry.message;
            item.append(action, message);
            return item;
          })
        : [
            Object.assign(document.createElement("li"), {
              textContent: "No commands dispatched yet."
            })
          ])
    );
  }

  #setupLoopObservers() {
    const { signal } = this.abortController;
    document.addEventListener(
      "visibilitychange",
      () => {
        this.documentVisible = !document.hidden;
        this.#updateLoopActivity();
      },
      { signal }
    );
    if (!("IntersectionObserver" in window)) return;
    this.intersectionObserver = new IntersectionObserver((entries) => {
      this.isIntersecting = entries.some((entry) => entry.isIntersecting);
      this.#updateLoopActivity();
    });
    this.intersectionObserver.observe(this.root);
  }

  #updateLoopActivity() {
    if (this.isIntersecting && this.documentVisible) {
      this.#startLoop();
    } else {
      this.#stopLoop();
    }
  }

  #startLoop() {
    if (this.frameHandle !== null || !this.isIntersecting || !this.documentVisible) return;
    this.previousTime = null;
    const tick = (time) => {
      if (!this.isIntersecting || !this.documentVisible) {
        this.frameHandle = null;
        return;
      }
      if (this.previousTime === null) this.previousTime = time;
      const delta = time - this.previousTime;
      this.previousTime = time;
      this.controller.update(delta);
      this.frameHandle = requestAnimationFrame(tick);
    };
    this.frameHandle = requestAnimationFrame(tick);
  }

  #stopLoop() {
    if (this.frameHandle !== null) cancelAnimationFrame(this.frameHandle);
    this.frameHandle = null;
    this.previousTime = null;
  }

  dispose() {
    this.abortController.abort();
    this.#stopLoop();
    this.intersectionObserver?.disconnect();
    this.intersectionObserver = null;
    this.sceneObjectLayer?.dispose();
    this.sceneObjectLayer = null;
    this.runtime?.dispose();
    this.runtime = null;
    this.controller = null;
    this.root.dataset.state = "disposed";
  }
}

export { PLAYER_RUNTIME_CONTRACT };
