"""The keys of a rotating XRP Ledger wallet (xrpl-key-rotation v1).

Key i (i = 1, 2, 3, ...) is the secp256k1 family seed whose 16 bytes of entropy are the first 16 bytes of

    SHA-512( "xrpl-key-rotation-v1" NUL | n | root | AccountID | i )

    n          one byte: the root's length (16 or 64)
    root       the secret the wallet was made from: a family seed's 16 bytes, or a recovery phrase's
               64-byte BIP-39 seed (no passphrase)
    AccountID  the account's 20-byte AccountID (its address, decoded)
    i          a 32-bit big-endian unsigned integer

The root is never a private key: see SPEC.md.
"""
from __future__ import annotations

import hashlib
import unicodedata
from dataclasses import dataclass

from xrpl.constants import CryptoAlgorithm
from xrpl.core.addresscodec import decode_classic_address, decode_seed, encode_seed
from xrpl.core.keypairs import derive_classic_address, derive_keypair
from xrpl.wallet import Wallet

DOMAIN = b"xrpl-key-rotation-v1\x00"
FIRST_INDEX = 1
MAX_INDEX = 0xFFFFFFFF


@dataclass(frozen=True)
class RotationKey:
    index: int
    seed: str
    public_key: str
    private_key: str
    # The key's own address: what the account's RegularKey field holds while this key is in use. Not an
    # account: it never needs funding.
    address: str


def root_from_seed(family_seed: str, account: str) -> bytes:
    """The root of a wallet made from a family seed (s..., either algorithm): its 16 bytes. Raises unless the
    seed opens `account`, so a mistyped seed is never made the root of somebody's keys."""
    seed = family_seed.strip()
    entropy, algorithm = decode_seed(seed)
    if len(entropy) != 16:
        raise ValueError("a family seed holds 16 bytes")
    public_key, _private_key = derive_keypair(seed, algorithm=algorithm)
    if derive_classic_address(public_key) != account:
        raise ValueError("this seed does not open that account")
    return bytes(entropy)


def root_from_phrase(phrase: str) -> bytes:
    """The root of a wallet made from a recovery phrase: its 64-byte BIP-39 seed, no passphrase.

    This module does not check the phrase's BIP-39 checksum, nor that it opens the account (that needs a
    BIP-32 derivation, at m/44'/144'/0'/0/0 by default): check both with your wallet library before you
    switch any master key off. The JavaScript library does both itself (rootFromPhrase)."""
    sentence = unicodedata.normalize("NFKD", " ".join(phrase.split()).lower())
    return hashlib.pbkdf2_hmac("sha512", sentence.encode("utf-8"), b"mnemonic", 2048, 64)


def rotation_entropy(root: bytes, account: str, index: int) -> bytes:
    """The 16 bytes of entropy key `index` of `account` is made from."""
    if not isinstance(index, int) or isinstance(index, bool) or not FIRST_INDEX <= index <= MAX_INDEX:
        raise ValueError(f"a rotation key's index is an integer from {FIRST_INDEX} to {MAX_INDEX}")
    if not isinstance(root, (bytes, bytearray)) or len(root) not in (16, 64):
        raise ValueError("a root is a family seed's 16 bytes or a BIP-39 seed's 64")
    payload = DOMAIN + bytes([len(root)]) + bytes(root) + decode_classic_address(account) + index.to_bytes(4, "big")
    return hashlib.sha512(payload).digest()[:16]


def rotation_key(root: bytes, account: str, index: int) -> RotationKey:
    """Key `index` of `account`: its family seed, its key pair and its own address."""
    seed = encode_seed(rotation_entropy(root, account, index), CryptoAlgorithm.SECP256K1)
    public_key, private_key = derive_keypair(seed, algorithm=CryptoAlgorithm.SECP256K1)
    return RotationKey(index, seed, public_key, private_key, derive_classic_address(public_key))


def signing_wallet(root: bytes, account: str, index: int) -> Wallet:
    """A wallet that signs FOR `account` with key `index` (the transaction's Account stays the account)."""
    key = rotation_key(root, account, index)
    return Wallet(key.public_key, key.private_key, master_address=account, algorithm=CryptoAlgorithm.SECP256K1)
