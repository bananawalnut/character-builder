import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  assertCollectionMember,
  validatePackCatalog,
  verifyPackCollection
} from "../src/pack-catalog.js";

test("the bundled catalog toggles one character and three independent objects", async () => {
  const catalog = validatePackCatalog(
    JSON.parse(
      await readFile(new URL("../packs/catalog.json", import.meta.url), "utf8")
    )
  );

  assert.deepEqual(
    catalog.packs.map(({ id, packType }) => [id, packType]),
    [
      ["character-kit.starlight-cat", "character"],
      ["character-kit.cushion", "object"],
      ["character-kit.plate", "object"],
      ["character-kit.biscuit", "object"]
    ]
  );
});

test("the optional cat collection commits exact roots without owning member packs", async () => {
  const collection = await verifyPackCollection(
    JSON.parse(
      await readFile(
        new URL("../packs/starlight-cat/collection.json", import.meta.url),
        "utf8"
      )
    )
  );

  assert.equal(collection.verified, true);
  assert.equal(collection.members.length, 4);
  assert.equal(collection.members.filter(({ packType }) => packType === "object").length, 3);

  const cushionMember = collection.members.find(
    ({ id }) => id === "character-kit.cushion"
  );
  assert.equal(
    assertCollectionMember(collection, {
      id: cushionMember.id,
      version: cushionMember.version,
      packType: cushionMember.packType,
      integrity: { contentRoot: cushionMember.contentRoot }
    }),
    cushionMember
  );
  assert.throws(
    () =>
      assertCollectionMember(collection, {
        id: cushionMember.id,
        version: cushionMember.version,
        packType: cushionMember.packType,
        integrity: { contentRoot: "0".repeat(64) }
      }),
    /does not match the collection commitment/
  );
});
