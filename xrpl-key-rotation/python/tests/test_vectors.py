"""The Python library against the shared test vectors (vectors/key-rotation-v1.json).

    cd python && python -m unittest discover -s tests -v
"""
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from xrpl_key_rotation import (  # noqa: E402
    DOMAIN,
    account_keys_of,
    find_rotation_index,
    root_from_phrase,
    root_from_seed,
    rotation_entropy,
    rotation_key,
    signing_wallet,
)

VECTORS = json.loads((Path(__file__).resolve().parents[2] / "vectors" / "key-rotation-v1.json").read_text("utf-8"))


def root_of(w):
    return root_from_seed(w["secret"], w["account"]) if w["kind"] == "seed" else root_from_phrase(w["secret"])


class Vectors(unittest.TestCase):
    def test_this_version(self):
        self.assertEqual(VECTORS["domain"].encode("utf-8"), DOMAIN)
        self.assertEqual(len(VECTORS["wallets"]), 5)

    def test_every_root_and_key(self):
        for w in VECTORS["wallets"]:
            with self.subTest(wallet=w["name"]):
                root = root_of(w)
                self.assertEqual(root.hex().upper(), w["rootHex"])
                for k in w["keys"]:
                    self.assertEqual(rotation_entropy(root, w["account"], k["index"]).hex().upper(), k["entropyHex"])
                    key = rotation_key(root, w["account"], k["index"])
                    self.assertEqual(key.address, k["address"])
                    self.assertEqual(key.public_key, k["publicKey"])

    def test_a_signing_wallet_signs_for_the_account(self):
        w = VECTORS["wallets"][1]
        wallet = signing_wallet(root_of(w), w["account"], 3)
        self.assertEqual(wallet.address, w["account"])
        self.assertEqual(wallet.public_key, w["keys"][2]["publicKey"])

    def test_a_seed_that_does_not_open_the_account_is_refused(self):
        a, b = VECTORS["wallets"][0], VECTORS["wallets"][1]
        with self.assertRaises(ValueError):
            root_from_seed(a["secret"], b["account"])

    def test_a_phrase_reads_the_same_however_it_was_typed(self):
        p = next(w for w in VECTORS["wallets"] if w["kind"] == "phrase")
        messy = "  " + "   ".join(p["secret"].upper().split()) + "\n"
        self.assertEqual(root_from_phrase(messy).hex().upper(), p["rootHex"])

    def test_an_index_outside_the_range_is_refused(self):
        w = VECTORS["wallets"][0]
        root = root_of(w)
        for bad in (0, -1, 2 ** 32, True):
            with self.assertRaises(ValueError):
                rotation_key(root, w["account"], bad)
        rotation_key(root, w["account"], 2 ** 32 - 1)

    def test_find(self):
        w = VECTORS["wallets"][1]
        root = root_of(w)
        regular_key = rotation_key(root, w["account"], 41).address
        self.assertEqual(find_rotation_index(root, w["account"], regular_key, hint=38), 41)
        self.assertEqual(find_rotation_index(root, w["account"], regular_key, next_sequence=44), 41)
        self.assertIsNone(find_rotation_index(root, w["account"], regular_key, next_sequence=44, steps=2))

    def test_account_keys(self):
        keys = account_keys_of({"Flags": 0x00100000, "RegularKey": "rKey", "Sequence": 12})
        self.assertEqual(keys, {"regular_key": "rKey", "master_disabled": True, "next_sequence": 12})
        self.assertEqual(account_keys_of(None), {"regular_key": None, "master_disabled": False, "next_sequence": None})


if __name__ == "__main__":
    unittest.main()
