"""Which name of a person is shown in direct messages and calls (#148).

Discord shows, in order: the nickname you gave a friend or the one of the
current server, the display name, then the account name. The setting can put the
account name back everywhere.
"""


def person_name(user, account_names=False):
    """user: dict with username and, when known, global_name/globalName and nick."""
    account = str(user.get("username") or "")
    if account_names and account:
        return account
    return str(user.get("nick") or user.get("global_name") or user.get("globalName") or account)


def name_channels(channels, account_names=False):
    """One-to-one conversations take the name of the other person. A group keeps
    its own name; without one, it shows its members, as in Discord."""
    out = []
    for ch in channels:
        people = ch.get("recipients") or []
        if people and (ch.get("unnamed") if ch.get("type") == 3 else len(people) == 1):
            names = ", ".join(filter(None, (person_name(p, account_names) for p in people)))
            ch = {**ch, "name": names or ch.get("name")}
        out.append(ch)
    return out
