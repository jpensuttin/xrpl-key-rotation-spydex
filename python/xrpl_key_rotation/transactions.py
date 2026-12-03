"""The transactions key rotation sends, as xrpl-py models, unprepared (fill Sequence, Fee and
LastLedgerSequence as for any transaction; send each with a Sequence, never a Ticket). The order of each step
is in SPEC.md, "Switching it on, using it, switching it off"."""
from __future__ import annotations

from typing import Any, Dict, Optional

from xrpl.models.transactions import AccountSet, AccountSetAsfFlag, SetRegularKey

LSF_DISABLE_MASTER = 0x00100000


def set_regular_key_tx(account: str, regular_key: Optional[str]) -> SetRegularKey:
    """Hand the account to `regular_key` (a rotation key's address), or remove its regular key with None."""
    return SetRegularKey(account=account, regular_key=regular_key)


def disable_master_tx(account: str) -> AccountSet:
    """Switch the master key off. Only the master key can sign this."""
    return AccountSet(account=account, set_flag=AccountSetAsfFlag.ASF_DISABLE_MASTER)


def enable_master_tx(account: str) -> AccountSet:
    """Switch the master key back on. The regular key in use may sign this."""
    return AccountSet(account=account, clear_flag=AccountSetAsfFlag.ASF_DISABLE_MASTER)


def account_keys_of(account_data: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    """What an account says about its keys (`account_data` from `account_info`)."""
    data = account_data or {}
    flags = int(data.get("Flags") or 0)
    sequence = data.get("Sequence")
    return {
        "regular_key": data.get("RegularKey") or None,
        "master_disabled": bool(flags & LSF_DISABLE_MASTER),
        "next_sequence": sequence if isinstance(sequence, int) else None,
    }
