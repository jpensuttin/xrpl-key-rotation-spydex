# xrpl-key-rotation

Signing-key rotation for XRP Ledger accounts: each key is retired right after it signs, and every key comes from the wallet's own seed or recovery phrase.

## Why

An attack on an elliptic curve, on a quantum computer or an ordinary one, works back from a public key to its private key. On the XRP Ledger a wallet's public key goes on the ledger with the first transaction it signs, and stays there for good. If such an attack ever takes hours per key, a key that's in the open for a few seconds before the ledger stops accepting it is worth nothing to it.

## How it works

- The XRP Ledger lets an account sign with a **regular key** in place of its master key, and lets it switch the master key off (`SetRegularKey`, `asfDisableMaster`). The address never changes.
- With rotation on, the master key is off and the account signs with a regular key. After each transaction it signs, that key signs one more: a `SetRegularKey` that hands the account to the next key. From then on the ledger refuses the old key.
- Every key is derived from the wallet's own seed or recovery phrase, so there's nothing new to back up. With the phrase alone, any implementation can find the key in use and sign.
- A regular key isn't an account: it needs no funding and no reserve. Each swap costs one ordinary transaction fee.

### Signing with rotation on

```mermaid
sequenceDiagram
    participant W as Wallet software
    participant L as XRP Ledger
    W->>L: account_info, on the open ledger
    L-->>W: Master key off, RegularKey holds the address of key i
    Note over W: Derives key i from the seed
    W->>L: Your transaction, signed by key i
    Note over W,L: Key i's public key is now in the open
    W->>L: SetRegularKey to key q, signed by key i
    Note right of W: q is the Sequence of this SetRegularKey
    L-->>W: Both validate, in Sequence order
    Note over L: From here on the ledger refuses key i
```

### The life of one key

```mermaid
stateDiagram-v2
    direction LR
    state "Set, only its address on the ledger" as Set
    state "In the open, it has signed" as Open
    state "Refused by the ledger" as Refused
    [*] --> Set: a SetRegularKey names it
    Set --> Open: it signs a transaction
    Open --> Refused: the next swap validates
    Refused --> [*]
```

A key is in the open for a few seconds: from its signature until the swap after it validates.

The full rules are in [SPEC.md](SPEC.md), and the mistakes to avoid are in [IMPLEMENTING.md](IMPLEMENTING.md).

## What's here

| Path | What it is |
| --- | --- |
| [`SPEC.md`](SPEC.md) | The specification: how the keys are derived, the order of transactions, finding the key in use, security considerations |
| [`IMPLEMENTING.md`](IMPLEMENTING.md) | What to watch out for when you build it, with the mistakes that matter most |
| [`vectors/`](vectors) | Test vectors any implementation can check itself against |
| [`js/`](js) | JavaScript (Node.js 18 or later): the keys, finding the key in use, the transactions, tests, and an example for the XRP Ledger devnet |
| [`python/`](python) | Python 3.9 or later, on xrpl-py: the keys, finding the key in use, the transactions, tests |

Neither library is published to npm or PyPI yet.

## A quick look (JavaScript)

```js
import { Wallet } from "xrpl";
import { rootFor, rotationKey, findRotationIndex, accountKeysOf } from "./js/src/index.js";

// The root: refused unless the secret opens this account.
const root = rootFor(secret, account);

// The key the ledger trusts now, from account_info alone.
const { regularKey, nextSequence } = accountKeysOf(accountData);
const index = findRotationIndex(root, account, regularKey, { nextSequence });

// A wallet that signs for the account with that key.
const key = rotationKey(root, account, index);
const signer = new Wallet(key.publicKey, key.privateKey, { masterAddress: account });
```

## Tests

```sh
cd js && npm install && npm test
cd python && python -m unittest discover -s tests -v
```

Both run against the same vectors.

## Status

- Version 1 of the method. It's the method behind the Key Rotation setting in [SPYDEX](https://spydex.net).
- The JavaScript and Python libraries give the same keys as each other, and the same keys as SPYDEX's app.
- It uses only `SetRegularKey` and `AccountSet`, and changes nothing about how the XRP Ledger works.
- Wallet apps that hold their users' seeds can implement it: the specification and the vectors are all they need.

## What it doesn't do

It doesn't protect against an attack that cracks a key within a ledger or two, a stolen seed or recovery phrase, or malware on the device that signs. It doesn't change the validators' keys or the ledger's consensus. While rotation is on, wallet software that doesn't implement this can't sign for the account; switching it off returns the account to normal.

## Security

To report a vulnerability, see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). Made by SPYDEX.
