# Implementing it: what to watch out for

The rules are in [SPEC.md](SPEC.md). These are the mistakes that matter most, several of them found while building this into a live wallet app.

## 1. Never derive the keys from the master private key

It's the obvious design, and it defeats the point. The master key's public key is on the ledger for good, so its private key is exactly what an attack on the curve recovers. Anything computed from that private key falls with it: every rotation key, and any deterministic signature the wallet could make to seed them.

Derive from the seed or recovery phrase. The private key is made from the seed by a one-way function, so an attacker who recovers it is no closer to the seed, or to the keys.

```mermaid
flowchart LR
    subgraph seedRule["Keys from the seed: what this method does"]
        direction TB
        S1["Seed or recovery phrase"] --> P1["Master private key"]
        S1 --> K1["Rotation keys"]
        A1["Attack on the curve"] -->|recovers| P1
    end
    subgraph keyRule["Keys from the private key: never"]
        direction TB
        S2["Seed or recovery phrase"] --> P2["Master private key"]
        P2 --> K2["Rotation keys"]
        A2["Attack on the curve"] -->|recovers| P2
    end
```

On the left, nothing leads from the recovered key to the rotation keys. On the right, the attack reaches all of them.

SPYDEX's first build of this feature made exactly this mistake. It was found in review and replaced the same day, before any wallet had switched over.

## 2. Check the secret opens the account before the master key goes off

A root from a mistyped seed, or from a phrase read at the wrong derivation path, puts the account on keys nobody can derive again. With the master key off, that wallet is lost for good. Check that the secret derives the account's address before switching anything; `rootFor` in the JavaScript library refuses a secret that doesn't.

## 3. Prove a derived key signs, then switch the master key off, one step at a time

In switching on, key `s` signing the hand-over to key `s+1` is the proof that the derived keys sign for the account. Wait for each step to validate `tesSUCCESS` before sending the next, and never send the three together.

Send the transaction that switches the master key off on its own, never inside a Batch. The ledger takes it only with the master key's own signature, and a Batch's inner transactions carry none: on the devnet it doesn't take.

## 4. Every signature counts, on the ledger or off it

A key is in the open the moment it signs anything: a transaction, a signed transaction that's never submitted, a sign-in message, a co-signature on another account's Batch or multi-signed transaction. Rotate after each one, or don't sign those with a rotation key.

## 5. A swap that doesn't validate is owed

If the transaction before a swap expires, it leaves a gap in the account's Sequence, and the swap can't validate either. The key that signed is still the one in use, and its public key has been seen. Record that the swap is owed and send it before that key signs anything else. After a crash or a restart, assume the key in use may have signed, and rotate it first.

## 6. Nothing queues behind a key change

The XRP Ledger's transaction queue: "If a transaction affects how the sending address authorizes transactions, no other transactions from the same address can be queued behind it." When the network is busy, a swap can wait in the queue, and the account's next transaction is turned away until the swap is in. Send swaps with a fee the open ledger takes, or wait for one to validate before the next transaction. A swap the node turns away for now (a `tel` result) has not been applied: send it again.

## 7. One signer at a time; the ledger is the state

Two devices or browser tabs can pick up the same key and race. Hold a lock per account from the signature to the swap. Before signing, read the account from the open ledger: if its `RegularKey` isn't the key you expected, another device has rotated it, so find the key again. An index you remember is only a hint.

## 8. Never reuse an index, and never use Tickets for rotation

A key's index is the Sequence of the `SetRegularKey` that sets it, so indexes only go up and a key that was ever in the open is never set again. A ticketed transaction's Sequence is 0, which breaks that: send rotation transactions with a Sequence.

## 9. Hold keys only as long as you need them

Derive a key when it's needed, sign, and drop it. Nothing about the keys needs storing: the seed derives them, and the ledger says which one is in use.

## 10. Tell people what changes for them

While rotation is on, wallet apps that don't implement this can't sign for the account: they see the master key refused (`tefMASTER_DISABLED`). The seed or phrase stays the only backup. Switching rotation off returns the account to normal.

## 11. Never change the derivation under a rotating wallet

A rotating wallet's master key is off, so it signs with nothing but these keys. Code that derives them differently would leave it on keys it can't find. A new derivation needs a new domain string (a new version), and the old one stays for the wallets already on it.
