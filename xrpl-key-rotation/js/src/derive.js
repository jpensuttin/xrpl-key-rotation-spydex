/**
 * The keys of a rotating XRP Ledger wallet (xrpl-key-rotation v1).
 *
 * Key i (i = 1, 2, 3, …) is the secp256k1 family seed whose 16 bytes of
 * entropy are the first 16 bytes of
 *
 *     SHA-512( "xrpl-key-rotation-v1" NUL | n | root | AccountID | i )
 *
 *   n          one byte: the root's length (16 or 64)
 *   root       the secret the wallet was made from: a family seed's 16 bytes,
 *              or a recovery phrase's 64-byte BIP-39 seed (no passphrase)
 *   AccountID  the account's 20-byte AccountID (its address, decoded)
 *   i          a 32-bit big-endian unsigned integer
 *
 * The root is never a private key. The master key's public key stays on the
 * ledger for good, so its private key is exactly what an attack on the curve
 * recovers; a hash can't be run back from a private key to the seed it came
 * from, so a cracked master key reaches none of these keys. See SPEC.md.
 */
import { sha512 } from "@noble/hashes/sha512";
import { bytesToHex } from "@noble/hashes/utils";
import { HDKey } from "@scure/bip32";
import { mnemonicToSeedSync, validateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english";
import { decodeAccountID, decodeSeed, encodeSeed } from "ripple-address-codec";
import { deriveAddress, deriveKeypair } from "ripple-keypairs";

/** The domain the derivation is salted with: "xrpl-key-rotation-v1" and a NUL byte. */
export const DOMAIN = "xrpl-key-rotation-v1\u0000";
/** Key indexes start at 1. */
export const FIRST_INDEX = 1;
/** The largest index: a 32-bit unsigned integer, like the Sequence it comes from. */
export const MAX_INDEX = 0xffffffff;
/** The path a recovery phrase opens an XRP Ledger account at by default (BIP-44, coin type 144). */
export const XRPL_PHRASE_PATH = "m/44'/144'/0'/0/0";

const encoder = new TextEncoder();

function checkIndex(index) {
  if (!Number.isInteger(index) || index < FIRST_INDEX || index > MAX_INDEX) {
    throw new RangeError(`A rotation key's index is an integer from ${FIRST_INDEX} to ${MAX_INDEX}`);
  }
}

function u32(n) {
  return Uint8Array.of((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
}

function concat(parts) {
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

/** A phrase as BIP-39 reads it: words joined by single spaces, lower case, NFKD. */
function normalizePhrase(phrase) {
  return phrase.trim().split(/\s+/).join(" ").toLowerCase().normalize("NFKD");
}

/**
 * The root of a wallet made from a family seed (s…, either algorithm): the
 * seed's 16 bytes. Throws unless the seed opens `account`, so a mistyped seed
 * can never be made the root of somebody's keys.
 */
export function rootFromSeed(familySeed, account) {
  const seed = familySeed.trim();
  const decoded = decodeSeed(seed);
  const bytes = Uint8Array.from(decoded.bytes);
  if (bytes.length !== 16) throw new Error("A family seed holds 16 bytes");
  const opens = deriveAddress(deriveKeypair(seed).publicKey);
  if (opens !== account) throw new Error("This seed does not open that account");
  return bytes;
}

/**
 * The root of a wallet made from a recovery phrase: its 64-byte BIP-39 seed,
 * no passphrase. Throws unless the phrase is a valid BIP-39 English phrase
 * that opens `account` at `path` (secp256k1, the path xrpl.js uses by default).
 */
export function rootFromPhrase(phrase, account, { path = XRPL_PHRASE_PATH } = {}) {
  const sentence = normalizePhrase(phrase);
  if (!validateMnemonic(sentence, wordlist)) throw new Error("Not a valid BIP-39 English recovery phrase");
  const root = mnemonicToSeedSync(sentence);
  const node = HDKey.fromMasterSeed(root).derive(path);
  if (!node.publicKey) throw new Error("The phrase gave no key at that path");
  const opens = deriveAddress(bytesToHex(node.publicKey).toUpperCase());
  if (opens !== account) throw new Error(`This phrase does not open that account at ${path}`);
  return root;
}

/** The root of the wallet `secret` (a family seed or a recovery phrase) opens as `account`. */
export function rootFor(secret, account, options) {
  return /\s/.test(secret.trim()) ? rootFromPhrase(secret, account, options) : rootFromSeed(secret, account);
}

/** The 16 bytes of entropy key `index` of `account` is made from. */
export function rotationEntropy(root, account, index) {
  checkIndex(index);
  if (!(root instanceof Uint8Array) || (root.length !== 16 && root.length !== 64)) {
    throw new TypeError("A root is a family seed's 16 bytes or a BIP-39 seed's 64");
  }
  const accountId = decodeAccountID(account);
  return sha512(concat([encoder.encode(DOMAIN), Uint8Array.of(root.length), root, accountId, u32(index)])).slice(0, 16);
}

/**
 * Key `index` of `account`: its family seed, its key pair, and its own
 * address, which is what the account's `RegularKey` field holds while the
 * key is the one the ledger trusts. The address is not an account: it never
 * needs funding.
 */
export function rotationKey(root, account, index) {
  const seed = encodeSeed(rotationEntropy(root, account, index), "secp256k1");
  const { publicKey, privateKey } = deriveKeypair(seed);
  return { index, seed, publicKey, privateKey, address: deriveAddress(publicKey) };
}
