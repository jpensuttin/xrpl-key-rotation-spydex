/**
 * Writes vectors/key-rotation-v1.json: the keys of fixed THROWAWAY wallets,
 * for any implementation to test itself against.
 *
 *   node scripts/make-vectors.js           check the file still matches
 *   node scripts/make-vectors.js --write   write it (a change here is a change
 *                                          to every rotating wallet's keys)
 *
 * A seed wallet is the family seed of 16 bytes all equal to one value, of its
 * algorithm. A phrase wallet is the BIP-39 phrase of bytes all equal to one
 * value: "abandon … about" is BIP-39's own published test phrase.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { bytesToHex } from "@noble/hashes/utils";
import { HDKey } from "@scure/bip32";
import { entropyToMnemonic, mnemonicToSeedSync } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english";
import { encodeSeed } from "ripple-address-codec";
import { deriveAddress, deriveKeypair } from "ripple-keypairs";
import { DOMAIN, XRPL_PHRASE_PATH, rootFor, rotationEntropy, rotationKey } from "../src/index.js";

const FILE = fileURLToPath(new URL("../../vectors/key-rotation-v1.json", import.meta.url));
const INDEXES = [1, 2, 3, 1000, 49999];

const hex = (bytes) => bytesToHex(bytes).toUpperCase();
const filled = (length, byte) => new Uint8Array(length).fill(byte);

function seedWallet(name, byte, type) {
  const secret = encodeSeed(filled(16, byte), type);
  return { name, kind: "seed", secret, account: deriveAddress(deriveKeypair(secret).publicKey) };
}

function phraseWallet(name, byte, length) {
  const secret = entropyToMnemonic(filled(length, byte), wordlist);
  const node = HDKey.fromMasterSeed(mnemonicToSeedSync(secret)).derive(XRPL_PHRASE_PATH);
  return { name, kind: "phrase", secret, path: XRPL_PHRASE_PATH, account: deriveAddress(hex(node.publicKey)) };
}

const wallets = [
  seedWallet("ed25519 family seed", 0xb1, "ed25519"),
  seedWallet("secp256k1 family seed", 0xb3, "secp256k1"),
  seedWallet("second secp256k1 family seed", 0xb5, "secp256k1"),
  phraseWallet("12-word phrase (BIP-39's published test phrase)", 0x00, 16),
  phraseWallet("24-word phrase", 0xb9, 32),
];

const vectors = {
  about:
    "xrpl-key-rotation v1 test vectors: the rotation keys of fixed THROWAWAY wallets. Never send funds to any of these addresses. " +
    "For each wallet: its secret, the account it opens, the root (rootHex), and for each index the 16 bytes of entropy, the key's address " +
    "(what the account's RegularKey holds) and its public key. Written by js/scripts/make-vectors.js.",
  domain: DOMAIN,
  wallets: wallets.map((w) => {
    const root = rootFor(w.secret, w.account);
    return {
      ...w,
      rootHex: hex(root),
      keys: INDEXES.map((index) => {
        const k = rotationKey(root, w.account, index);
        return { index, entropyHex: hex(rotationEntropy(root, w.account, index)), address: k.address, publicKey: k.publicKey };
      }),
    };
  }),
};

const text = `${JSON.stringify(vectors, null, 2)}\n`;
if (process.argv.includes("--write")) {
  writeFileSync(FILE, text);
  console.log(`written: ${FILE}`);
} else {
  const same = readFileSync(FILE, "utf8").replace(/\r\n/g, "\n") === text;
  console.log(same ? "vectors match" : "VECTORS DIFFER: read why before --write");
  process.exit(same ? 0 : 1);
}
