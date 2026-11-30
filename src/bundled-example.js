// Host defaults for the first example; pack identities remain immutable.
export const BUNDLED_EXAMPLE = Object.freeze({
  packId: "character-kit.starlight-cat",
  manifestUrl: "./packs/starlight-cat/manifest.json",
  behaviorProfileUrl: new URL("../profiles/starlight-cat/default.behavior.json", import.meta.url)
});
