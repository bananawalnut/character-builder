import {
  instantiateRuntime,
  PLAYER_RUNTIME_CONTRACT,
  PLAYER_WASM_URL,
  SUPPORTED_PLAYER_RUNTIME_CONTRACTS
} from "./player-runtime.js";
import { packTypeOf, qualifiedInteractionId } from "./character-pack.js";

const HANDLE_BASE = 1000;

function minimumLevel(interaction) {
  const requirement = interaction.access?.all?.find(
    (candidate) =>
      candidate?.claim === "player.level" &&
      [">=", "gte"].includes(candidate?.operator)
  );
  return Math.max(0, Number(requirement?.value ?? 0));
}

function permissionsRequired(interaction) {
  return (interaction.access?.all ?? [])
    .filter((requirement) => typeof requirement?.permission === "string")
    .map((requirement) => requirement.permission);
}

function validateInput(schema, input) {
  const value = input ?? {};
  for (const required of schema?.required ?? []) {
    if (!(required in value)) return `Missing required input: ${required}`;
  }
  for (const [key, property] of Object.entries(schema?.properties ?? {})) {
    if (!(key in value)) continue;
    if (property.enum && !property.enum.includes(value[key])) {
      return `${key} must be one of ${property.enum.join(", ")}`;
    }
  }
  return null;
}

function actorContext(context = {}) {
  return {
    level: Math.max(0, Math.floor(Number(context.level ?? 0))),
    permissions: new Set(context.permissions ?? [])
  };
}

export class InteractableObjectRuntime extends EventTarget {
  static async create({ pack, mount, wasmSource = PLAYER_WASM_URL }) {
    if (packTypeOf(pack?.manifest) !== "object") {
      throw new TypeError("InteractableObjectRuntime requires an ObjectPack.");
    }
    const instance = await instantiateRuntime(wasmSource);
    return new this({ pack, mount, instance });
  }

  constructor({ pack, mount, instance }) {
    super();
    this.pack = pack;
    this.mountElement = mount;
    this.exports = instance.exports;
    this.contract = new TextDecoder().decode(
      new Uint8Array(
        this.exports.memory.buffer,
        this.exports.runtime_contract_ptr(),
        this.exports.runtime_contract_len()
      )
    );
    if (!SUPPORTED_PLAYER_RUNTIME_CONTRACTS.includes(this.contract)) {
      throw new Error(`Unsupported object WASM contract: ${this.contract}`);
    }
    if (
      !this.exports.runtime_object_clear ||
      !this.exports.runtime_object_register ||
      !this.exports.runtime_object_invoke
    ) {
      throw new Error(
        `Object packs require ${PLAYER_RUNTIME_CONTRACT}; loaded ${this.contract}.`
      );
    }
    this.state = structuredClone(pack.manifest.object?.initialState ?? {});
    this.events = [];
    this.objectUrls = [];
    this.currentVisualId = null;
    this.interactions = (pack.manifest.interactions ?? []).map((interaction, index) => ({
      ...structuredClone(interaction),
      qualifiedId: qualifiedInteractionId(pack.manifest, interaction.id),
      handle: HANDLE_BASE + index
    }));
    this.exports.runtime_object_clear();
    for (const interaction of this.interactions) {
      const code = this.exports.runtime_object_register(
        interaction.handle,
        Number(interaction.tier ?? 0),
        minimumLevel(interaction)
      );
      if (code !== 1) {
        throw new Error(`Unable to register ${interaction.qualifiedId}; runtime code ${code}.`);
      }
    }
  }

  async mount() {
    const visuals = this.pack.manifest.object?.visuals ?? [];
    const selected = visuals.find((visual) => visual.default) ?? visuals[0];
    await this.setVisual(selected?.id);
    return this;
  }

  async setVisual(visualId) {
    const visuals = this.pack.manifest.object?.visuals ?? [];
    const selected = visuals.find((visual) => visual.id === visualId) ?? visuals[0];
    const asset = selected && this.pack.assets.get(selected.asset);
    if (!selected || !asset) throw new Error("ObjectPack preview visual is unavailable.");
    for (const existing of this.objectUrls) URL.revokeObjectURL(existing);
    this.objectUrls = [];
    const url = URL.createObjectURL(asset);
    this.objectUrls.push(url);
    const image = document.createElement("img");
    image.className = "runtime-object-bitmap";
    image.src = url;
    image.alt = `${this.pack.manifest.name}, ${selected.label ?? selected.id}`;
    image.width = Number(selected.dimensions?.width ?? 1024);
    image.height = Number(selected.dimensions?.height ?? 1024);
    image.decoding = "async";
    this.mountElement.replaceChildren(image);
    await image.decode().catch(() => {});
    this.currentVisualId = selected.id;
    this.dispatchEvent(new CustomEvent("visualchange", { detail: { visual: selected.id } }));
    return selected;
  }

  describeInteractions(context = {}) {
    const actor = actorContext(context);
    return this.interactions
      .filter((interaction) => interaction.disclosure !== "hidden-until-discovered")
      .map((interaction) => {
        const levelRequired = minimumLevel(interaction);
        const missingPermissions = permissionsRequired(interaction).filter(
          (permission) => !actor.permissions.has(permission)
        );
        const requirements = [];
        if (actor.level < levelRequired) {
          requirements.push({
            type: "level",
            current: actor.level,
            required: levelRequired
          });
        }
        for (const permission of missingPermissions) {
          requirements.push({ type: "permission", permission });
        }
        return {
          ...structuredClone(interaction),
          status: requirements.length === 0 ? "available" : "locked",
          requirements
        };
      });
  }

  invokeInteraction(id, input = {}, context = {}) {
    const interaction = this.interactions.find(
      (candidate) => candidate.id === id || candidate.qualifiedId === id
    );
    if (!interaction) {
      return { success: false, code: 6, message: `Unknown interaction: ${id}` };
    }
    const offer = this.describeInteractions(context).find(
      (candidate) => candidate.id === interaction.id
    );
    if (!offer || offer.status !== "available") {
      return {
        success: false,
        code: 10,
        message: `${interaction.label} is locked.`,
        requirements: offer?.requirements ?? []
      };
    }
    const inputError = validateInput(interaction.input, input);
    if (inputError) return { success: false, code: 2, message: inputError };

    const actor = actorContext(context);
    const code = this.exports.runtime_object_invoke(interaction.handle, actor.level);
    if (code !== 1) {
      return { success: false, code, message: `Runtime rejected ${interaction.label}.` };
    }

    const events = [];
    for (const effect of interaction.effects ?? []) {
      if (effect.type === "set_state" && typeof effect.path === "string") {
        this.state[effect.path] = effect.value ?? true;
      }
      if (effect.type === "emit" && typeof effect.event === "string") {
        events.push({ type: effect.event, interaction: interaction.qualifiedId });
      }
    }
    this.events.unshift(...events);
    const detail = {
      success: true,
      code,
      interaction: interaction.qualifiedId,
      message: `${interaction.label} accepted by Rust/WASM.`,
      events,
      state: structuredClone(this.state)
    };
    this.dispatchEvent(new CustomEvent("interaction", { detail }));
    return detail;
  }

  snapshot(context = {}) {
    return {
      contract: this.contract,
      pack: `${this.pack.manifest.id}@${this.pack.manifest.version}`,
      interactionSchema: this.pack.manifest.object?.interactionSchema,
      visual: this.currentVisualId,
      interactions: this.describeInteractions(context),
      state: structuredClone(this.state),
      events: this.events.map((event) => ({ ...event }))
    };
  }

  dispose() {
    for (const url of this.objectUrls) URL.revokeObjectURL(url);
    this.objectUrls = [];
    this.mountElement?.replaceChildren();
  }
}
