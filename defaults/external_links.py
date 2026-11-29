"""Open explicitly clicked web links with the session user's default browser."""
import os
import re
import shutil
import subprocess
import sys
from urllib.parse import urlsplit


_DESKTOP_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*\.desktop$")


def default_browser(scheme, env=None):
    """Navigateur par défaut de l'utilisateur, ou None (#116).

    En mode Jeu, gamescope-mimeapps.list confie http/https à
    steam_http_loader : xdg-open renvoie alors le lien à Steam (son navigateur,
    souvent protégé par le code du contrôle parental), jamais au navigateur
    choisi. On lit donc l'association hors session gamescope, et on lance ce
    navigateur directement — mesuré le 29/11 : Firefox s'affiche bien en mode
    Jeu et prend le focus."""
    if not shutil.which("gtk-launch") or not shutil.which("xdg-mime"):
        return None
    query_env = dict(env or os.environ)
    query_env.pop("XDG_CURRENT_DESKTOP", None)
    query_env.pop("XDG_SESSION_DESKTOP", None)
    try:
        out = subprocess.run(["xdg-mime", "query", "default", "x-scheme-handler/" + scheme],
                             env=query_env, capture_output=True, text=True, timeout=5).stdout.strip()
    except (OSError, subprocess.SubprocessError):
        return None
    if not _DESKTOP_ID.match(out) or "steam" in out.lower():
        return None
    return out


def open_link(url, env=None):
    if not isinstance(url, str) or len(url) > 8192 or any(ord(c) < 32 for c in url):
        return False
    try:
        parsed = urlsplit(url)
        if parsed.scheme not in ("https", "http") or not parsed.hostname or parsed.username or parsed.password:
            return False
        # Validate malformed ports too; never pass a scheme or arbitrary command.
        parsed.port
        if sys.platform == "win32":
            os.startfile(url)
        else:
            browser = default_browser(parsed.scheme, env)
            cmd = ["gtk-launch", browser, url] if browser else ["xdg-open", url]
            proc = subprocess.Popen(cmd, stdin=subprocess.DEVNULL,
                                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                    start_new_session=True, env=env)
            try:
                return proc.wait(timeout=2) == 0
            except subprocess.TimeoutExpired:
                # Some browsers keep the opener alive for the lifetime of the window.
                return True
        return True
    except (OSError, ValueError):
        return False
