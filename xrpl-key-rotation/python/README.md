# xrpl-key-rotation for Python

The keys, finding the key in use, and the transactions of [xrpl-key-rotation](../SPEC.md), on [xrpl-py](https://github.com/XRPLF/xrpl-py) (tested with 4.0.0), for Python 3.9 or later.

```sh
pip install xrpl-py
python -m unittest discover -s tests -v
```

## The functions

| Function | What it does |
| --- | --- |
| `root_from_seed(seed, account)` | The root of a family seed (`s…`). Raises unless the seed opens `account` |
| `root_from_phrase(phrase)` | The root of a BIP-39 phrase (its 64-byte seed, no passphrase) |
| `rotation_entropy(root, account, index)` | Key `index`'s 16 bytes of entropy |
| `rotation_key(root, account, index)` | Key `index`: `RotationKey(index, seed, public_key, private_key, address)` |
| `signing_wallet(root, account, index)` | An xrpl-py `Wallet` that signs for `account` with key `index` |
| `find_rotation_index(root, account, regular_key, next_sequence=…, hint=…)` | The index of the key the account's `RegularKey` names, or `None` |
| `account_keys_of(account_data)` | `regular_key`, `master_disabled`, `next_sequence` from `account_info` |
| `set_regular_key_tx`, `disable_master_tx`, `enable_master_tx` | The transactions, as xrpl-py models |

`root_from_phrase` doesn't check the phrase's checksum, or that it opens the account (that needs a BIP-32 derivation xrpl-py doesn't provide). Check both with your wallet library before you switch any master key off; the JavaScript library does both itself.

The order to send the transactions in is in [SPEC.md](../SPEC.md), section 2.
