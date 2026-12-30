"""Save the plugin's logs to one text file that can be attached to an issue
(Steamcord #156). What identifies someone is removed first: links, sign-in and
stream keys, addresses, account ids, the names the caller knows, the user folder."""
import glob
import os
import platform
import re
import socket
import time

FILES = 3                       # the latest starts of the plugin
MAX_BYTES = 1_500_000           # of each file, its end
HIDDEN = "[hidden]"

_SECRET = r"token|secret|password|passwd|pwd|authorization|cookie|api[_-]?key|stream[_-]?key|key|ticket|session[_-]?id|ufrag|nonce"
_RULES = (
    # notification titles of older Steamcord versions: people and channels
    (re.compile(r"\b(title=)(?:'(?:[^'\\\n]|\\.)*'|\"(?:[^\"\\\n]|\\.)*\")"), rf"\1{HIDDEN}"),
    # links: only the site is kept (a path or a query can hold a key)
    (re.compile(r"\b([a-z][a-z0-9+.-]{1,12})://(?:[^\s/@\"'<>]*@)?([\w.-]+|\[[^\]\s]*\])[^\s\"'<>)\]}]*", re.I),
     lambda m: f"{m[1]}://{m[2]}/…"),
    (re.compile(r"\b(Bearer|OAuth|Basic)\s+[\w.~+/=-]{6,}", re.I), rf"\1 {HIDDEN}"),
    (re.compile(rf"([\"']?[\w-]*(?:{_SECRET})[\"']?\s*[=:]\s*)(\"[^\"]*\"|'[^']*'|[^\s,;}}\"']+)", re.I), rf"\1{HIDDEN}"),
    (re.compile(r"\bfingerprint:\S+ [0-9A-F:]{20,}", re.I), f"fingerprint:{HIDDEN}"),
    (re.compile(r"\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+"), "[mail]"),
    (re.compile(r"\b[0-9a-f]{2}(?:[:_-][0-9a-f]{2}){5}\b", re.I), "[mac]"),
    (re.compile(r"\b(?!127\.|0\.0\.0\.0)(?:\d{1,3}\.){3}\d{1,3}\b"), "[ip]"),
    (re.compile(r"(?<![\w:])(?=[0-9a-f:]*(?:[a-f]|::))(?:[0-9a-f]{0,4}:){3,7}[0-9a-f]{0,4}(?![\w:])", re.I), "[ip]"),
    (re.compile(r"(?<!\d)\d{17,20}(?!\d)"), "[id]"),
    # anything long that mixes letters and digits looks like a key
    (re.compile(r"(?<![\w-])(?=[\w-]*\d)(?=[\w-]*[A-Za-z])[\w-]{24,}(?![\w-])"), HIDDEN),
    (re.compile(r"((?:/var)?/home/|/Users/|[A-Za-z]:\\+Users\\+)[^/\\\s\"']+"), r"\1user"),
)


def clean(text, names=()):
    """`names`: what the plugin knows and the rules cannot guess (accounts, people, keys)."""
    known = sorted({n.strip() for n in names if isinstance(n, str) and len(n.strip()) >= 3}, key=len, reverse=True)
    if known:
        text = re.sub(r"(?<!\w)(?:" + "|".join(map(re.escape, known)) + r")(?!\w)", HIDDEN, text, flags=re.I)
    for rule, by in _RULES:
        text = rule.sub(by, text)
    return text


def _tail(path):
    with open(path, "rb") as f:
        size = f.seek(0, 2)
        f.seek(max(0, size - MAX_BYTES))
        text = f.read().decode("utf-8", "replace")
    return "[start of the file left out]\n" + text.split("\n", 1)[-1] if size > MAX_BYTES else text


def _system():
    try:
        distro = platform.freedesktop_os_release()
        name = f"{distro.get('ID', '?')} {distro.get('VERSION_ID', '')}".strip()
    except (OSError, AttributeError):
        name = platform.system()
    return f"{name}, kernel {platform.release()}"


def save(plugin, version, log_dir, folder, names=()):
    """Write the file and return its path. Raises FileNotFoundError without any log."""
    logs = sorted(glob.glob(os.path.join(glob.escape(log_dir), "*.log")), key=os.path.getmtime)[-FILES:]
    if not logs:
        raise FileNotFoundError(log_dir)
    names = [*names, socket.gethostname()]
    parts = [f"{plugin} {version}\n{_system()}\nLatest {len(logs)} log file(s), oldest first. "
             "Links, keys, addresses and known names were removed: please check before sharing.\n"]
    parts += [f"\n===== {os.path.basename(path)} =====\n{clean(_tail(path), names)}" for path in logs]
    os.makedirs(folder, exist_ok=True)
    stem = os.path.join(folder, f"{plugin}-logs-{time.strftime('%Y-%m-%d_%H-%M-%S')}")
    path, n = stem + ".txt", 2
    while True:
        try:
            with open(path, "x", encoding="utf-8") as f:
                f.write("".join(parts))
            return path
        except FileExistsError:
            path, n = f"{stem}-{n}.txt", n + 1
