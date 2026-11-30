const SPAWN_POINTS = Object.freeze([
  { left: 24, top: 67 },
  { left: 50, top: 70 },
  { left: 76, top: 66 },
  { left: 33, top: 42 },
  { left: 68, top: 40 },
  { left: 50, top: 54 }
]);

const OBJECT_SIZE = Object.freeze({
  "character-kit.cushion": 176,
  "character-kit.plate": 138,
  "character-kit.biscuit": 102
});

export function sceneObjectSpawnPoint(index) {
  const point = SPAWN_POINTS[index % SPAWN_POINTS.length];
  const lap = Math.floor(index / SPAWN_POINTS.length);
  const offset = Math.min(lap * 3, 12);
  return {
    left: Math.min(88, point.left + offset),
    top: Math.max(20, point.top - offset)
  };
}

export function objectVisualItems(pack) {
  return (pack.manifest.object?.visuals ?? []).map((visual) => ({
    key: `${pack.manifest.id}/${visual.id}`,
    packId: pack.manifest.id,
    packName: pack.manifest.name,
    visualId: visual.id,
    label: visual.label ?? pack.manifest.name,
    asset: visual.asset,
    size: OBJECT_SIZE[pack.manifest.id] ?? 120,
    pack
  }));
}

export function registeredSceneSource(item, instanceId) {
  return {
    id: instanceId,
    label: item.label,
    position: { x: 0, y: 0 },
    radius: 1,
    registration: `${item.pack.manifest.id}@${item.pack.manifest.version}`,
    registered: true,
    packId: item.pack.manifest.id,
    visualId: item.visualId
  };
}

function inside(rect, x, y) {
  return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
}

export class BitmapSceneObjectLayer {
  constructor({
    arena,
    mount,
    shelf,
    count,
    status,
    clearButton,
    player,
    packEntries,
    loadPack,
    onDropOnPlayer
  }) {
    this.arena = arena;
    this.mountElement = mount;
    this.shelfElement = shelf;
    this.countElement = count;
    this.statusElement = status;
    this.clearButton = clearButton;
    this.playerElement = player;
    this.packEntries = packEntries;
    this.loadPack = loadPack;
    this.onDropOnPlayer = onDropOnPlayer;
    this.abortController = new AbortController();
    this.items = new Map();
    this.instances = new Map();
    this.objectUrls = new Map();
    this.dragState = null;
    this.nextInstance = 1;
  }

  async mount() {
    const { signal } = this.abortController;
    this.statusElement.textContent = `Verifying ${this.packEntries.length} ObjectPacks…`;
    this.clearButton.addEventListener("click", () => this.clear(), { signal });

    const settled = await Promise.allSettled(
      this.packEntries.map(async (entry) => ({ entry, pack: await this.loadPack(entry) }))
    );
    for (const outcome of settled) {
      if (outcome.status !== "fulfilled") continue;
      for (const item of objectVisualItems(outcome.value.pack)) {
        const blob = outcome.value.pack.assets.get(item.asset);
        if (!blob) continue;
        const url = URL.createObjectURL(blob);
        this.objectUrls.set(item.key, url);
        this.items.set(item.key, { ...item, url });
      }
    }

    this.#renderShelf();
    const failed = settled.filter(({ status }) => status === "rejected").length;
    this.statusElement.textContent = failed
      ? `${this.items.size} props ready · ${failed} pack${failed === 1 ? "" : "s"} unavailable`
      : `${this.items.size} props · ${this.packEntries.length} ObjectPacks verified`;
    this.#renderCount();
    return this;
  }

  #renderShelf() {
    this.shelfElement.replaceChildren(
      ...[...this.items.values()].map((item) => {
        const button = document.createElement("button");
        const image = document.createElement("img");
        const label = document.createElement("span");
        button.type = "button";
        button.dataset.sceneObjectItem = item.key;
        button.dataset.objectName = item.label;
        button.setAttribute("aria-label", `Add ${item.label} to the bitmap scene`);
        image.src = item.url;
        image.alt = "";
        image.width = 1254;
        image.height = 1254;
        label.textContent = item.label;
        label.setAttribute("aria-hidden", "true");
        button.append(image, label);
        button.addEventListener("click", () => this.spawn(item.key), {
          signal: this.abortController.signal
        });
        return button;
      })
    );
  }

  spawn(itemKey) {
    const item = this.items.get(itemKey);
    if (!item) return null;
    if (this.instances.size >= 24) {
      this.#setStatus("Scene limit reached · clear an object to continue");
      return null;
    }

    const instanceId = `${item.packId}:${this.nextInstance++}`;
    const position = sceneObjectSpawnPoint(this.instances.size);
    const element = document.createElement("button");
    const image = document.createElement("img");
    const label = document.createElement("span");
    const source = registeredSceneSource(item, instanceId);

    element.type = "button";
    element.className = "game-scene-object";
    element.dataset.sceneObjectInstance = instanceId;
    element.dataset.dragging = "false";
    element.setAttribute(
      "aria-label",
      `${item.label}, scene object. Use arrow keys to move, Enter to use on the cat, or Delete to remove.`
    );
    element.setAttribute("aria-grabbed", "false");
    element.style.left = `${position.left}%`;
    element.style.top = `${position.top}%`;
    element.style.setProperty("--scene-object-size", `${item.size}px`);
    image.src = item.url;
    image.alt = "";
    image.width = 1254;
    image.height = 1254;
    label.textContent = item.label;
    label.setAttribute("aria-hidden", "true");
    element.append(image, label);

    const instance = { id: instanceId, item, source, element };
    this.instances.set(instanceId, instance);
    this.mountElement.append(element);
    this.#bindInstance(instance);
    this.#setStatus(`${item.label} added · drag it or use the arrow keys to move it`);
    this.#renderCount();
    return instance;
  }

  #bindInstance(instance) {
    const { element } = instance;
    const { signal } = this.abortController;
    element.addEventListener(
      "pointerdown",
      (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.dragState = { pointerId: event.pointerId, instance };
        element.setPointerCapture?.(event.pointerId);
        element.dataset.dragging = "true";
        element.setAttribute("aria-grabbed", "true");
      },
      { signal }
    );
    element.addEventListener(
      "keydown",
      (event) => {
        const offsets = {
          ArrowLeft: [-4, 0],
          ArrowRight: [4, 0],
          ArrowUp: [0, -4],
          ArrowDown: [0, 4]
        };
        if (offsets[event.key]) {
          event.preventDefault();
          event.stopPropagation();
          const [deltaX, deltaY] = offsets[event.key];
          const left = Math.min(96, Math.max(4, parseFloat(element.style.left) + deltaX));
          const top = Math.min(94, Math.max(10, parseFloat(element.style.top) + deltaY));
          element.style.left = `${left}%`;
          element.style.top = `${top}%`;
          instance.source.position = { x: left, y: top };
          this.#setStatus(`${instance.item.label} moved to ${left}%, ${top}%`);
          return;
        }
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          event.stopPropagation();
          const outcome = this.onDropOnPlayer?.(instance.source);
          this.#setStatus(
            outcome?.success
              ? `${instance.item.label} registered interaction accepted`
              : outcome?.message ?? `${instance.item.label} interaction requested`
          );
          return;
        }
        if (event.key === "Delete" || event.key === "Backspace") {
          event.preventDefault();
          event.stopPropagation();
          this.remove(instance.id);
        }
      },
      { signal }
    );
    element.addEventListener(
      "pointermove",
      (event) => {
        if (
          this.dragState?.pointerId !== event.pointerId ||
          this.dragState.instance !== instance
        ) return;
        const bounds = this.arena.getBoundingClientRect();
        const left = Math.min(
          96,
          Math.max(4, ((event.clientX - bounds.left) / bounds.width) * 100)
        );
        const top = Math.min(
          94,
          Math.max(10, ((event.clientY - bounds.top) / bounds.height) * 100)
        );
        element.style.left = `${left}%`;
        element.style.top = `${top}%`;
        instance.source.position = { x: left, y: top };
      },
      { signal }
    );
    element.addEventListener(
      "pointerup",
      (event) => this.#finishDrag(instance, event),
      { signal }
    );
    element.addEventListener(
      "pointercancel",
      () => this.#cancelDrag(instance),
      { signal }
    );
  }

  #finishDrag(instance, event) {
    if (
      this.dragState?.pointerId !== event.pointerId ||
      this.dragState.instance !== instance
    ) return;
    const droppedOnPlayer = inside(
      this.playerElement.getBoundingClientRect(),
      event.clientX,
      event.clientY
    );
    this.#cancelDrag(instance);
    if (!droppedOnPlayer) {
      this.#setStatus(`${instance.item.label} repositioned`);
      return;
    }
    const outcome = this.onDropOnPlayer?.(instance.source);
    this.#setStatus(
      outcome?.success
        ? `${instance.item.label} registered drop accepted`
        : outcome?.message ?? `${instance.item.label} placed on the character`
    );
  }

  #cancelDrag(instance) {
    if (this.dragState?.instance === instance) this.dragState = null;
    instance.element.dataset.dragging = "false";
    instance.element.setAttribute("aria-grabbed", "false");
  }

  clear() {
    this.dragState = null;
    for (const instance of this.instances.values()) instance.element.remove();
    this.instances.clear();
    this.statusElement.textContent = "Scene objects cleared";
    this.#renderCount();
  }

  remove(instanceId) {
    const instance = this.instances.get(instanceId);
    if (!instance) return false;
    instance.element.remove();
    this.instances.delete(instanceId);
    this.#setStatus(`${instance.item.label} removed`);
    this.#renderCount();
    return true;
  }

  #setStatus(message) {
    this.statusElement.textContent = message;
    const feedback = this.countElement.closest(".game-object-feedback");
    if (feedback) feedback.dataset.empty = "false";
  }

  #renderCount() {
    this.countElement.textContent = `${this.instances.size} placed`;
    this.clearButton.disabled = this.instances.size === 0;
    const feedback = this.countElement.closest(".game-object-feedback");
    if (feedback) feedback.dataset.empty = String(this.instances.size === 0);
  }

  dispose() {
    this.abortController.abort();
    this.clear();
    for (const url of this.objectUrls.values()) URL.revokeObjectURL(url);
    this.objectUrls.clear();
    this.items.clear();
    this.shelfElement.replaceChildren();
  }
}
