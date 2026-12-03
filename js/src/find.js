/**
 * Which rotation key the ledger trusts now.
 *
 * The ledger holds only the account's `RegularKey`: the key's address, a hash
 * of its public key. It is matched against the keys the root derives:
 *
 *   1. around a hint (the index this device last used), NEAR either side;
 *   2. down from the account's next Sequence. A key's index is the Sequence
 *      of the SetRegularKey that set it, so the key in use sits just under
 *      the account's next Sequence, however many transactions it has made.
 *
 * Each key costs a few milliseconds to derive; a full scan is a few seconds,
 * paid only by a device that has never seen the wallet.
 */
import { FIRST_INDEX, MAX_INDEX, rotationKey } from "./derive.js";

/** How far either side of the hint is looked at before a scan. */
export const NEAR = 8;
/** How many keys a scan derives at most, down from the account's next Sequence. */
export const SCAN_STEPS = 512;

function around(hint) {
  if (!Number.isInteger(hint) || hint < FIRST_INDEX) return [];
  const out = [hint];
  for (let d = 1; d <= NEAR; d++) {
    if (hint + d <= MAX_INDEX) out.push(hint + d);
    if (hint - d >= FIRST_INDEX) out.push(hint - d);
  }
  return out;
}

/**
 * The index of the key `regularKey` (the account's `RegularKey` field) names,
 * or null: it is none of this root's keys, or it is further down than `steps`.
 *
 * @param {Uint8Array} root
 * @param {string} account
 * @param {string} regularKey
 * @param {{ nextSequence?: number, hint?: number, steps?: number }} [options]
 */
export function findRotationIndex(root, account, regularKey, { nextSequence, hint, steps = SCAN_STEPS } = {}) {
  const tried = new Set();
  for (const i of around(hint)) {
    tried.add(i);
    if (rotationKey(root, account, i).address === regularKey) return i;
  }
  const top = Number.isInteger(nextSequence) && nextSequence > FIRST_INDEX ? Math.min(nextSequence, MAX_INDEX) : null;
  for (let n = 0; n < steps; n++) {
    const i = top != null ? top - n : FIRST_INDEX + n;
    if (i < FIRST_INDEX || i > MAX_INDEX) break;
    if (tried.has(i)) continue;
    if (rotationKey(root, account, i).address === regularKey) return i;
  }
  return null;
}
