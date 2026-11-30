import { blake3, CharacterPackError } from "./character-pack.js";

export function canonicalCollectionMembers(members) {
  return [...members]
    .sort((left, right) => left.id.localeCompare(right.id))
    .map(
      (member) =>
        `${member.id}\0${member.version}\0${member.packType}\0${member.contentRoot}\0${member.manifest}\n`
    )
    .join("");
}

export function validatePackCatalog(catalog) {
  if (
    catalog?.schema !== "portable-pack-catalog@0.1.0" ||
    !Array.isArray(catalog.packs) ||
    !Array.isArray(catalog.collections)
  ) {
    throw new CharacterPackError("The bundled pack catalog is invalid.", "CATALOG_INVALID");
  }
  const ids = new Set();
  for (const pack of catalog.packs) {
    if (
      typeof pack?.id !== "string" ||
      ids.has(pack.id) ||
      !["character", "object"].includes(pack.packType) ||
      typeof pack.manifest !== "string"
    ) {
      throw new CharacterPackError("A bundled pack entry is invalid.", "CATALOG_PACK_INVALID");
    }
    ids.add(pack.id);
  }
  return catalog;
}

export async function verifyPackCollection(collection) {
  if (
    collection?.schema !== "portable-pack-collection@0.1.0" ||
    !Array.isArray(collection.members) ||
    collection.members.length === 0 ||
    collection.integrity?.algorithm !== "blake3-256" ||
    collection.integrity?.canonicalization !== "pack-collection-members-v1"
  ) {
    throw new CharacterPackError("The pack collection is invalid.", "COLLECTION_INVALID");
  }
  const root = await blake3(canonicalCollectionMembers(collection.members));
  if (root !== collection.integrity.contentRoot) {
    throw new CharacterPackError(
      "The pack collection member table does not match its BLAKE3 root.",
      "COLLECTION_ROOT_INVALID"
    );
  }
  return { ...collection, verified: true };
}

export function assertCollectionMember(collection, manifest) {
  const member = collection?.members?.find((candidate) => candidate.id === manifest?.id);
  if (
    !member ||
    member.version !== manifest.version ||
    member.packType !== (manifest.packType ?? "character") ||
    member.contentRoot !== manifest.integrity?.contentRoot
  ) {
    throw new CharacterPackError(
      `${manifest?.id ?? "The selected pack"} does not match the collection commitment.`,
      "COLLECTION_MEMBER_MISMATCH"
    );
  }
  return member;
}

export async function loadBundledCatalog(url) {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new CharacterPackError("Unable to load the pack catalog.");
  return validatePackCatalog(await response.json());
}

export async function loadBundledCollection(url) {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new CharacterPackError("Unable to load the pack collection.");
  return verifyPackCollection(await response.json());
}
