/**
 * The transactions key rotation sends, unprepared: fill in Sequence, Fee and
 * LastLedgerSequence as you fill any transaction (xrpl.js `client.autofill`).
 * Send each with a Sequence, never a Ticket: a key's index is the Sequence of
 * the SetRegularKey that sets it.
 *
 *   on   1. SetRegularKey to key s, signed by the MASTER key (s = its own Sequence)
 *        2. SetRegularKey to key s+1, signed by key s: proves a derived key signs
 *           for the account, and retires key s
 *        3. AccountSet SetFlag asfDisableMaster, signed by the MASTER key (the
 *           ledger takes this from the master key alone)
 *        each one validated tesSUCCESS before the next is sent.
 *   use  after each transaction signed by key i: SetRegularKey to key q, where q
 *        is this SetRegularKey's own Sequence, signed by key i.
 *   off  1. AccountSet ClearFlag asfDisableMaster, signed by the key in use
 *        2. SetRegularKey with no RegularKey (removes it), signed by the same key
 */

/** AccountSet's flag: the master key may not sign. */
export const ASF_DISABLE_MASTER = 4;
/** The AccountRoot flag that says the master key is off. */
export const LSF_DISABLE_MASTER = 0x00100000;

/** Hand the account to `regularKey` (a rotation key's address), or remove its regular key with null. */
export function setRegularKeyTx(account, regularKey) {
  return regularKey
    ? { TransactionType: "SetRegularKey", Account: account, RegularKey: regularKey }
    : { TransactionType: "SetRegularKey", Account: account };
}

/** Switch the master key off. Only the master key can sign this. */
export function disableMasterTx(account) {
  return { TransactionType: "AccountSet", Account: account, SetFlag: ASF_DISABLE_MASTER };
}

/** Switch the master key back on. The regular key in use may sign this. */
export function enableMasterTx(account) {
  return { TransactionType: "AccountSet", Account: account, ClearFlag: ASF_DISABLE_MASTER };
}

/** What an account says about its keys (`account_data` from `account_info`). */
export function accountKeysOf(accountData) {
  const d = accountData && typeof accountData === "object" ? accountData : {};
  const flags = typeof d.Flags === "number" ? d.Flags : 0;
  return {
    regularKey: typeof d.RegularKey === "string" && d.RegularKey ? d.RegularKey : null,
    masterDisabled: (flags & LSF_DISABLE_MASTER) !== 0,
    nextSequence: typeof d.Sequence === "number" ? d.Sequence : null,
  };
}
