# xrpl-key-rotation for JavaScript

The keys, finding the key in use, and the transactions of [xrpl-key-rotation](../SPEC.md), for Node.js 18 or later.

```sh
npm install
npm test          # the shared vectors, and the rules around them
npm run vectors   # checks ../vectors/key-rotation-v1.json still matches the code
npm run devnet    # the whole cycle on the XRP Ledger devnet, with throwaway faucet wallets
```

## The functions

| Function | What it does |
| --- | --- |
| `rootFor(secret, account)` | The root of a family seed or a recovery phrase. Throws unless the secret opens `account` |
| `rootFromSeed(seed, account)` | The root of a family seed (`s…`) |
| `rootFromPhrase(phrase, account, { path })` | The root of a BIP-39 phrase; checks the checksum, and that the phrase opens `account` at `path` (`m/44'/144'/0'/0/0` by default) |
| `rotationEntropy(root, account, index)` | Key `index`'s 16 bytes of entropy |
| `rotationKey(root, account, index)` | Key `index`: `{ index, seed, publicKey, privateKey, address }` |
| `findRotationIndex(root, account, regularKey, { nextSequence, hint, steps })` | The index of the key the account's `RegularKey` names, or `null` |
| `accountKeysOf(accountData)` | `{ regularKey, masterDisabled, nextSequence }` from `account_info`'s `account_data` |
| `setRegularKeyTx(account, keyAddress)` | Hand the account to a key; `null` removes the regular key |
| `disableMasterTx(account)` | Switch the master key off (only the master key can sign it) |
| `enableMasterTx(account)` | Switch the master key back on (the key in use may sign it) |

To sign with a rotation key in xrpl.js:

```js
const key = rotationKey(root, account, index);
const signer = new Wallet(key.publicKey, key.privateKey, { masterAddress: account });
```

The transaction's `Account` stays the account; the signature is the rotation key's.

The order to send them in is in [SPEC.md](../SPEC.md), section 2, and [examples/devnet.js](examples/devnet.js) runs it end to end. Never run the example with a real wallet's secret.
