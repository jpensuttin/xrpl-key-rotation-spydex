import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { bytesToHex } from "@noble/hashes/utils";
import { DOMAIN, findRotationIndex, rootFor, rootFromPhrase, rootFromSeed, rotationEntropy, rotationKey } from "../src/index.js";

const vectors = JSON.parse(readFileSync(new URL("../../vectors/key-rotation-v1.json", import.meta.url), "utf8"));
const hex = (bytes) => bytesToHex(bytes).toUpperCase();

test("the vectors are this version's", () => {
  assert.equal(vectors.domain, DOMAIN);
  assert.equal(vectors.wallets.length, 5);
});

for (const w of vectors.wallets) {
  test(`${w.name}: the root, then every key`, () => {
    const root = rootFor(w.secret, w.account);
    assert.equal(hex(root), w.rootHex);
    for (const k of w.keys) {
      assert.equal(hex(rotationEntropy(root, w.account, k.index)), k.entropyHex, `entropy of key ${k.index}`);
      const key = rotationKey(root, w.account, k.index);
      assert.equal(key.address, k.address, `address of key ${k.index}`);
      assert.equal(key.publicKey, k.publicKey, `public key of key ${k.index}`);
    }
  });
}

test("every key is secp256k1, whatever the wallet's own algorithm", () => {
  for (const w of vectors.wallets) for (const k of w.keys) assert.match(k.publicKey, /^0[23][0-9A-F]{64}$/);
});

test("keys differ from index to index, wallet to wallet", () => {
  const all = vectors.wallets.flatMap((w) => w.keys.map((k) => k.address));
  assert.equal(new Set(all).size, all.length);
});

test("a key is bound to its account: the same root under another account gives other keys", () => {
  const [a, b] = vectors.wallets;
  const root = rootFor(a.secret, a.account);
  assert.notEqual(rotationKey(root, b.account, 1).address, rotationKey(root, a.account, 1).address);
});

test("a secret that does not open the account is refused, never derived from", () => {
  const [seedA, seedB, , phrase] = vectors.wallets;
  assert.throws(() => rootFromSeed(seedA.secret, seedB.account), /does not open/);
  assert.throws(() => rootFromPhrase(phrase.secret, seedA.account), /does not open/);
  const words = phrase.secret.split(" ");
  words[3] = words[3] === "zoo" ? "abandon" : "zoo";
  /* A changed word breaks the checksum, or (1 time in 16) keeps it and opens another account: refused either way. */
  assert.throws(() => rootFromPhrase(words.join(" "), phrase.account), /BIP-39|does not open/);
});

test("a phrase reads the same however it was typed", () => {
  const p = vectors.wallets.find((w) => w.kind === "phrase");
  const messy = `  ${p.secret.toUpperCase().split(" ").join("   ")}\n`;
  assert.equal(hex(rootFromPhrase(messy, p.account)), p.rootHex);
});

test("an index outside 1 to 2^32 - 1 is refused", () => {
  const w = vectors.wallets[0];
  const root = rootFor(w.secret, w.account);
  for (const bad of [0, -1, 1.5, 2 ** 32]) assert.throws(() => rotationKey(root, w.account, bad), RangeError);
  assert.doesNotThrow(() => rotationKey(root, w.account, 2 ** 32 - 1));
});

test("find: near the hint, down from the next Sequence, or nothing", () => {
  const w = vectors.wallets[1];
  const root = rootFor(w.secret, w.account);
  const inUse = 41;
  const regularKey = rotationKey(root, w.account, inUse).address;
  assert.equal(findRotationIndex(root, w.account, regularKey, { hint: 38 }), inUse);
  assert.equal(findRotationIndex(root, w.account, regularKey, { nextSequence: 44 }), inUse);
  assert.equal(findRotationIndex(root, w.account, regularKey, { nextSequence: 44, steps: 2 }), null);
  assert.equal(findRotationIndex(root, w.account, vectors.wallets[2].account, { nextSequence: 44, steps: 16 }), null);
});
