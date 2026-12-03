# xrpl-key-rotation, version 1

An XRP Ledger account can sign with a regular key in place of its master key, and it can switch its master key off. This specification gives every account a sequence of regular keys, derived from the secret the account was made from, and an order of transactions that hands the account from one key to the next right after each signature.

A key's public key is in the open only from the moment it signs until the transaction that replaces it validates, usually a few seconds. The account's address and its seed or recovery phrase never change.

The words MUST, MUST NOT, SHOULD and MAY are used as in RFC 2119.

## 1. The keys

### 1.1 The root

The root is the secret the account's master key comes from:

| The wallet was made from | Its root |
| --- | --- |
| A family seed (`s…`, Ed25519 or secp256k1) | The seed's 16 bytes |
| A recovery phrase (BIP-39) | Its 64-byte BIP-39 seed, with no passphrase: PBKDF2-HMAC-SHA512 of the NFKD-normalised phrase, salt `mnemonic`, 2048 rounds |

Secret numbers are a family seed's 16 bytes written as digits, so their root is that seed's.

An implementation MUST check that the secret opens the account before it switches the master key off: a family seed's own key pair, or for a phrase the key at `m/44'/144'/0'/0/0` (or the path the wallet uses), must give the account's address. A root that doesn't open the account would leave it on keys its owner can't derive again.

The root MUST NOT be a private key, or anything computed from one (a wallet's deterministic signature included). The master key's public key stays on the ledger for good, so its private key is exactly what an attack on the curve recovers. A hash can't be run back from a private key to the seed it came from, so a cracked master key reaches none of these keys.

### 1.2 Key i

```mermaid
flowchart LR
    Seed["Family seed, its 16 bytes"] --> Root["Root"]
    Phrase["Recovery phrase, its 64-byte BIP-39 seed"] --> Root
    Root --> Hash["SHA-512 of D, n, root, AccountID, i"]
    Hash --> Entropy["Its first 16 bytes"]
    Entropy --> KeySeed["A secp256k1 family seed"]
    KeySeed --> Pair["Key i's key pair"]
    Pair --> Address["Key i's address, which RegularKey holds"]
```

```
entropy_i = first 16 bytes of SHA-512( D | n | root | A | I )
```

| Part | Bytes | What it is |
| --- | --- | --- |
| `D` | 21 | The ASCII string `xrpl-key-rotation-v1` followed by one `0x00` byte |
| `n` | 1 | The root's length: `0x10` or `0x40` |
| `root` | 16 or 64 | The root (1.1) |
| `A` | 20 | The account's AccountID (its address, decoded) |
| `I` | 4 | `i`, an unsigned 32-bit integer, big-endian |

Key `i` is the secp256k1 key pair of the family seed whose entropy is `entropy_i`, by the XRP Ledger's own derivation from a family seed (what `deriveKeypair` in ripple-keypairs and `derive_keypair` in xrpl-py compute). Every key is secp256k1, whatever the master key's type. Its address, the AccountID of its public key, is what the account's `RegularKey` field holds while the key is in use. That address is not an account: it needs no funding.

`i` runs from 1 to 2^32 − 1. Because the account's AccountID is in the hash, two accounts never share keys, even when one phrase opens both.

### 1.3 Which index a key gets

A key's index is the `Sequence` of the `SetRegularKey` transaction that sets it. So:

- indexes only go up, since a Sequence is used once, and a key that was ever in the open is never set again;
- the key in use sits just below the account's next Sequence;
- switching rotation off and on again starts from the Sequence of that day, above every key used before.

Rotation transactions MUST be sent with a `Sequence`, never a `TicketSequence` (a ticketed transaction's Sequence is 0).

## 2. Switching it on, using it, switching it off

Every transaction below names the account as its `Account`. Each step MUST validate with `tesSUCCESS` before the next is sent.

```mermaid
sequenceDiagram
    participant W as Wallet software
    participant L as XRP Ledger
    Note over W,L: Switching it on
    W->>L: SetRegularKey to key s, signed by the master key
    L-->>W: tesSUCCESS
    W->>L: SetRegularKey to key s+1, signed by key s
    L-->>W: tesSUCCESS, a derived key signs for the account
    W->>L: AccountSet SetFlag asfDisableMaster, signed by the master key
    L-->>W: tesSUCCESS, the master key is off
    Note over W,L: Using it, after every transaction
    W->>L: A transaction, signed by key i
    W->>L: SetRegularKey to key q, signed by key i
    L-->>W: Both validate, and key i is refused from then on
    Note over W,L: Switching it off
    W->>L: AccountSet ClearFlag asfDisableMaster, signed by key i
    W->>L: SetRegularKey with no key, signed by key i
    L-->>W: The master key signs again
```

### 2.1 On

1. `SetRegularKey` with `RegularKey` = key `s`'s address, signed by the master key, where `s` is this transaction's own Sequence.
2. `SetRegularKey` with `RegularKey` = key `s+1`'s address, signed by key `s`. This proves a derived key signs for the account before the master key goes off, and retires key `s`.
3. `AccountSet` with `SetFlag` 4 (`asfDisableMaster`), signed by the master key. The ledger takes this flag from the master key alone, and only once the account has another way to sign.

The account is left on key `s+1`, which has signed nothing.

### 2.2 Use

After any transaction signed by key `i`, which put key `i`'s public key in the open, key `i` signs one more:

- `SetRegularKey` with `RegularKey` = key `q`'s address, where `q` is this transaction's own Sequence.

Once it validates, the ledger refuses key `i` (`tefBAD_AUTH`).

The swap SHOULD be sent as soon as the transaction before it has been submitted. It carries the next Sequence, so the ledger applies the two in order. If the swap doesn't validate (for instance, the transaction before it expired and left a gap), key `i` is still in use and its public key has been seen: the next use of the account MUST start with that swap.

### 2.3 Off

1. `AccountSet` with `ClearFlag` 4 (`asfDisableMaster`), signed by the key in use. A regular key may switch the master key back on.
2. `SetRegularKey` with no `RegularKey` field, which removes the regular key, signed by the same key.

The master key signs again, as in any wallet app, and the last rotation key can sign nothing.

### 2.4 Cost

Each step is one transaction with an ordinary fee. A regular key is not an account: it needs no funding and no reserve, and the account's owner count doesn't change. A rotating wallet pays one extra fee for each transaction it signs.

## 3. Finding the key in use

A device that has only the seed or phrase (a new phone, a restore) finds the key from the ledger:

```mermaid
sequenceDiagram
    participant D as A device with only the seed
    participant L as XRP Ledger
    D->>L: account_info
    L-->>D: Flags, RegularKey, Sequence
    loop From Sequence downward
        D->>D: Derive key i and compare its address with RegularKey
    end
    D->>L: Sign with the key found, then rotate
```

1. Read the account with `account_info`: its `RegularKey`, its `Flags` (`lsfDisableMaster` = `0x00100000`) and its `Sequence`, which is the next one.
2. If the master key is off and `RegularKey` is set, derive keys downward from that Sequence until one's address equals `RegularKey`. A device that remembers the last index it used MAY look near it first.
3. If none of the first few hundred keys match, the regular key isn't one of this root's: don't sign, because the account isn't on this method.

## 4. Security considerations

**What it defends against.** An attack that works back from a public key to its private key, on a quantum computer or an ordinary one, and takes longer than a rotation (a few seconds). The master key's public key stays on the ledger for good, but the master key is switched off, so a cracked master key signs nothing. Each rotation key is in the open only between its signature and the validation of its swap.

**What it doesn't defend against.** An attack faster than a ledger or two. A stolen seed or recovery phrase, which derives every key. Malware on the device that signs. The validators' own keys and the ledger's consensus.

**The window.** Until its swap validates, a used key still signs for the account. Implementations SHOULD send the swap at once and SHOULD NOT let a used key sign anything else.

**The secret stays the backup.** The seed or phrase is still the only thing to keep safe. With it, any implementation can find the key in use and sign, or switch rotation off.

**Other wallet software.** While rotation is on, only software that implements this specification can sign for the account; any other sees its master key refused (`tefMASTER_DISABLED`). Switching rotation off (2.3) returns the account to an ordinary wallet.

**Nothing new on the ledger.** The method uses only `SetRegularKey` and `AccountSet`, which every XRP Ledger server supports, and changes nothing about how the ledger validates transactions.

## 5. Test vectors

`vectors/key-rotation-v1.json` holds, for five throwaway wallets (an Ed25519 family seed, two secp256k1 family seeds, a 12-word and a 24-word phrase), the account each opens, its root, and keys 1, 2, 3, 1000 and 49999: each key's entropy, address and public key. Never send funds to any of these addresses.

## 6. Versions

This is version 1. The domain string `D` names the version: a later version would use a new one, so the keys of a wallet already rotating never change under it.

A memo has no effect on the keys. SPYDEX's app leads every rotation transaction with the memo `SPYDEX Key Rotation`, so its own notifications don't announce each swap. Other implementations MAY use a memo of their own, or none.
