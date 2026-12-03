"""Which rotation key the ledger trusts now: the account's RegularKey (the key's address) matched against the
keys the root derives, near a hint, then down from the account's next Sequence (a key's index is the Sequence
of the SetRegularKey that set it). See SPEC.md, "Finding the key in use"."""
from __future__ import annotations

from typing import Optional

from .derive import FIRST_INDEX, MAX_INDEX, rotation_key

NEAR = 8
SCAN_STEPS = 512


def _around(hint: Optional[int]) -> list:
    if not isinstance(hint, int) or isinstance(hint, bool) or hint < FIRST_INDEX:
        return []
    out = [hint]
    for d in range(1, NEAR + 1):
        if hint + d <= MAX_INDEX:
            out.append(hint + d)
        if hint - d >= FIRST_INDEX:
            out.append(hint - d)
    return out


def find_rotation_index(root: bytes, account: str, regular_key: str, *, next_sequence: Optional[int] = None,
                        hint: Optional[int] = None, steps: int = SCAN_STEPS) -> Optional[int]:
    """The index of the key `regular_key` names, or None: none of this root's keys, or further down than
    `steps`."""
    tried = set()
    for i in _around(hint):
        tried.add(i)
        if rotation_key(root, account, i).address == regular_key:
            return i
    top = min(next_sequence, MAX_INDEX) if isinstance(next_sequence, int) and next_sequence > FIRST_INDEX else None
    for n in range(max(0, steps)):
        i = top - n if top is not None else FIRST_INDEX + n
        if i < FIRST_INDEX or i > MAX_INDEX:
            break
        if i in tried:
            continue
        if rotation_key(root, account, i).address == regular_key:
            return i
    return None
