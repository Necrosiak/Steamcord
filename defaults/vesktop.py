"""Vesktop (native Discord) manager: launch it headless with remote debugging,
connect via CDP, get past the first-launch screen, and inject our client. Used
instead of the Steam CEF BrowserView so the microphone works natively."""

import json
import os
import re
import shutil
from asyncio import sleep, create_subprocess_exec
from subprocess import DEVNULL, PIPE
from pathlib import Path
from aiohttp import ClientSession  # type: ignore

from decky import logger  # type: ignore

from tab_utils.cdp import Tab

import host
if host.WINDOWS:
    import vesktop_win

VESKTOP_CDP = f"http://127.0.0.1:{host.CDP_PORT}"
VESKTOP_APP = "dev.vencord.Vesktop"
EQUIBOP_APP = "org.equicord.equibop"
EQUIBOP_OLD_APP = "io.github.equicord.equibop"   # its name on Flathub until 2025 (#31)


# ── PATH: find system tools on ANY distro ───────────────────────────────────
# The backend is spawned by the SYSTEM plugin_loader service, so it inherits
# systemd's default PATH (/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:
# /sbin:/bin). On NixOS *nothing* lives there — pgrep, pw-dump, pactl, ffmpeg,
# gamescopectl and python3 are all under /run/current-system/sw/bin — so every
# helper died on a bare FileNotFoundError and the feature silently went away
# (issue #29: no screen-share preview, `[shareenv]`/`[screendiag]` errors in the
# log). The same holds for a Nix or Guix install on top of any other distro.
# These roots are APPENDED, never prepended: the distro's own binaries keep
# winning, and the whole thing is a no-op where the directories don't exist.
_EXTRA_PATH = (
    "/run/wrappers/bin",                        # NixOS setuid wrappers
    "/run/current-system/sw/bin",               # NixOS system profile
    "~/.nix-profile/bin",                       # Nix user profile (any distro)
    "/nix/var/nix/profiles/default/bin",        # Nix multi-user default profile
    "/var/guix/profiles/system/profile/bin",    # Guix system profile
    "~/.guix-profile/bin",                      # Guix user profile
    "~/.local/bin",
    "/usr/local/bin", "/usr/bin", "/bin",
    "/usr/local/sbin", "/usr/sbin", "/sbin",
)


def _ensure_path():
    """Append the roots above to PATH, once, at import. Runs before anything
    else in the backend (main.py execs this module at its own import time), so
    every later shutil.which() and subprocess spawn sees the full PATH."""
    try:
        cur = [d for d in os.environ.get("PATH", "").split(os.pathsep) if d]
        seen = set(cur)
        extra = []
        for d in _EXTRA_PATH:
            d = os.path.expanduser(d)
            if d not in seen and os.path.isdir(d):
                seen.add(d)
                extra.append(d)
        if extra:
            os.environ["PATH"] = os.pathsep.join(cur + extra)
    except Exception:
        pass          # never let PATH tuning break the import


_ensure_path()


# ── process lookup without procps ───────────────────────────────────────────
# `pgrep` is not installed by default on NixOS or Alpine and is not on the
# service PATH there either, so shelling out to it raised FileNotFoundError on
# every poll. Reading /proc is one syscall sweep, needs no package at all, and
# spares a fork on paths that run on every panel open (get_share_env).
def proc_pids(comm=None, cmdline=None):
    """PIDs matching `comm` (regex fullmatched against /proc/<pid>/comm, i.e.
    `pgrep -x`) and/or `cmdline` (regex searched in the full argv, `pgrep -f`).
    Our own PID is never returned."""
    # Windows has no /proc: only a name match is possible. A cmdline filter
    # cannot be honoured there, so it matches nothing (callers kill what this returns).
    if host.WINDOWS:
        return host.pids_named(comm) if comm and not cmdline else []
    comm_rx = re.compile(comm) if comm else None
    cmd_rx = re.compile(cmdline) if cmdline else None
    me = os.getpid()
    out = []
    try:
        entries = os.listdir("/proc")
    except OSError:
        return out
    for name in entries:
        if not name.isdigit():
            continue
        pid = int(name)
        if pid == me:
            continue
        try:
            if comm_rx is not None:
                with open(f"/proc/{pid}/comm", encoding="utf-8") as f:
                    # comm is truncated to 15 chars by the kernel; every name we
                    # match on (gamescope, kwin_wayland, vesktop) is shorter.
                    if not comm_rx.fullmatch(f.read().strip()):
                        continue
            if cmd_rx is not None:
                with open(f"/proc/{pid}/cmdline", "rb") as f:
                    argv = f.read().replace(b"\0", b" ").decode("utf-8", "replace")
                if not cmd_rx.search(argv):
                    continue
        except OSError:
            continue      # process exited mid-sweep, or a kernel thread
        out.append(pid)
    return out


def proc_running(comm=None, cmdline=None):
    return bool(proc_pids(comm=comm, cmdline=cmdline))


def desktop_session():
    """Un gamescope imbriqué dans un bureau n'est pas le mode Jeu de Steam."""
    if host.WINDOWS:
        return False
    # Tester les bureaux avant gamescope, qui peut tourner comme sous-fenêtre.
    if proc_running(comm="kwin_wayland|kwin_x11|gnome-shell|sway|Hyprland|"
                         "xfwm4|cinnamon|mutter|openbox|i3|bspwm|qtile|labwc|"
                         "wayfire|niri|weston|marco|xfce4-session|lxqt-session"):
        return True
    return not proc_running(comm="gamescope|gamescope-wl")


def proc_kill(cmdline, sig=None):
    """`pkill -f` without procps. Returns the number of processes signalled."""
    if host.WINDOWS:
        return 0
    import signal as _sig
    n = 0
    for pid in proc_pids(cmdline=cmdline):
        try:
            os.kill(pid, sig or _sig.SIGTERM)
            n += 1
        except OSError:
            pass
    return n


# ── stand-alone: Vesktop backend = flatpak OU binaire natif ──────────────────
# Bazzite/SteamOS : flatpak (historique). CachyOS/Arch & co n'ont pas forcément
# flatpak → on accepte aussi un Vesktop natif du PATH (paquet `vesktop`).
# Priorité : flatpak déjà installé (garde la session existante) > natif présent
# > flatpak installable silencieusement > rien (message clair côté QAM).
def _vesktop_bin():
    return shutil.which("vesktop") or shutil.which("vesktop-bin")


def _flatpak_installed(app):
    return _flatpak_available() and any(
        (base / "app" / app).is_dir()
        for base in (Path.home() / ".local/share/flatpak", Path("/var/lib/flatpak")))


def _equibop_app():
    """The installed Equibop Flatpak, under its current or former name (#31)."""
    return next((a for a in (EQUIBOP_APP, EQUIBOP_OLD_APP) if _flatpak_installed(a)), None)


def client():
    """'vesktop' | 'equibop': the Discord client Steamcord runs.

    #31: Equibop is a Vesktop fork (same flags, same `Vencord` global, same
    folder layout), so someone who already has it does not need a second client.
    Vesktop always wins when present: an existing session never moves."""
    if host.WINDOWS or _flatpak_installed(VESKTOP_APP) or _vesktop_bin():
        return "vesktop"
    if _equibop_app() or shutil.which("equibop"):
        return "equibop"
    return "vesktop"


def _app_id():
    return (_equibop_app() or EQUIBOP_APP) if client() == "equibop" else VESKTOP_APP


def _native_bin():
    return shutil.which("equibop") if client() == "equibop" else _vesktop_bin()


def _flatpak_available():
    return shutil.which("flatpak") is not None


def _flatpak_vesktop_installed():
    return _flatpak_installed(_app_id())


def backend():
    """'flatpak' | 'native' | None (= aucun moyen d'avoir Vesktop)."""
    if host.WINDOWS:
        return "windows"  # Steamcord's own copy, see vesktop_win.py
    if _flatpak_available() and _flatpak_vesktop_installed():
        return "flatpak"
    if _native_bin():
        return "native"
    if _flatpak_available():
        return "flatpak"
    return None


# ── multi-sessions: one Discord (Vesktop) profile per Steam account ─────────
# flatpak : profiles INSIDE the Vesktop flatpak app dir so the sandbox can
# write them without extra --filesystem permissions (flatpak forces the XDG
# vars to the app dir, so an --env override does not work). natif : même
# mécanique sur ~/.config. The active profile is selected by atomically
# retargeting the `config/vesktop` symlink.
def _config_base():
    if backend() == "native":
        return Path.home() / ".config"
    return Path.home() / ".var/app" / _app_id() / "config"


def _profiles_dir():
    return _config_base() / "steamcord-profiles"


def _current_file():
    return _profiles_dir() / "current.json"

# Steam install roots across distros (Bazzite/SteamOS/Arch/Debian…)
_STEAM_ROOTS = ("~/.steam/steam", "~/.local/share/Steam", "~/.steam/root")


_STEAM_EPOCH = 76561197960265728


def steam_account_id():
    """AccountID (32-bit, as string) of the ACTIVE Steam session.

    Steam CHANGED both files it used to be read from (seen 2026-08-25):
    registry.vdf no longer publishes a numeric "ActiveUser", it publishes
    "AutoLoginUser" holding the account NAME; and loginusers.vdf no longer
    carries "MostRecent", replaced by "AutoLogin" + "Timestamp". Both original
    probes returned nothing, so every profile collapsed onto "default" — the
    multi-account Discord profiles silently stopped switching. The old keys are
    still tried first so an older Steam behaves exactly as before.
    Falls back to "default" so Vesktop still works without Steam.
    """
    if host.WINDOWS:
        return vesktop_win.steam_account_id()
    autologin_name = ""
    try:
        reg = (Path.home() / ".steam/registry.vdf").read_text(errors="ignore", encoding="utf-8")
        m = re.search(r'"ActiveUser"\s+"(\d+)"', reg)
        if m and m.group(1) != "0":
            return m.group(1)
        m = re.search(r'"AutoLoginUser"\s+"([^"]+)"', reg)
        if m:
            autologin_name = m.group(1)
    except OSError:
        pass
    for root in _STEAM_ROOTS:
        p = Path(os.path.expanduser(root)) / "config/loginusers.vdf"
        try:
            data = p.read_text(errors="ignore", encoding="utf-8")
        except OSError:
            continue
        by_name = by_flag = by_time = None
        newest = -1
        for m in re.finditer(r'"(\d{17})"\s*\{(.*?)\}', data, re.S):
            sid, block = m.groups()
            nm = re.search(r'"AccountName"\s+"([^"]*)"', block)
            if autologin_name and nm and nm.group(1) == autologin_name:
                by_name = by_name or sid
            if by_flag is None and (re.search(r'"MostRecent"\s+"1"', block)
                                    or re.search(r'"AutoLogin"\s+"1"', block)):
                by_flag = sid
            ts = re.search(r'"Timestamp"\s+"(\d+)"', block)
            if ts and int(ts.group(1)) > newest:
                newest, by_time = int(ts.group(1)), sid
        # Du plus sûr au moins sûr : le nom que Steam dit connecter, puis le
        # drapeau, puis la session la plus récemment ouverte.
        for sid in (by_name, by_flag, by_time):
            if sid:
                return str(int(sid) - _STEAM_EPOCH)
    return "default"


def _ensure_profile(account):
    """Prepare the profile of a Steam account and ROUTE Vesktop to it.
    flatpak forces XDG_CONFIG_HOME to the app dir (`--env=` cannot override
    the XDG vars — verified live), so the switch is the `config/vesktop`
    SYMLINK itself: it is atomically retargeted to the active account's
    profile while Vesktop is stopped. Manual `flatpak run` follows it too.
    The very first time multi-sessions runs, the existing default config (the
    currently logged-in Discord) is ADOPTED by the active account."""
    profiles = _profiles_dir()
    prof = profiles / account
    name = client()                   # Equibop reads config/equibop
    target = prof / name
    default = _config_base() / name
    had_profiles = profiles.is_dir() and any(
        p.is_dir() for p in profiles.iterdir())
    if not target.exists():
        prof.mkdir(parents=True, exist_ok=True)
        if not had_profiles and default.is_dir() and not default.is_symlink():
            shutil.move(str(default), str(target))
            logger.info(f"[multisession] existing Discord session adopted by "
                        f"Steam account {account}")
        else:
            target.mkdir(parents=True, exist_ok=True)
    if default.is_dir() and not default.is_symlink():
        # a manual run recreated a REAL default dir while profiles exist —
        # park it so the symlink can take its place (nothing is ever deleted)
        park = default.with_name(f"{name}.parked-{os.getpid()}")
        shutil.move(str(default), str(park))
        logger.info(f"[multisession] stray default config parked as {park.name}")
    # atomic retarget: build the new symlink beside, then rename over
    tmp = default.with_name(f"{name}.swap")
    try:
        tmp.unlink()
    except OSError:
        pass
    tmp.symlink_to(target)
    os.replace(tmp, default)
    return prof


def _recorded_account():
    try:
        return json.loads(_current_file().read_text(encoding="utf-8")).get("account", "")
    except Exception:
        return ""


def _record_account(account):
    try:
        _profiles_dir().mkdir(parents=True, exist_ok=True)
        _current_file().write_text(json.dumps({"account": account}), encoding="utf-8")
    except OSError as e:
        logger.warning(f"[multisession] cannot record account: {e!r}")


def _user_env():
    """Env needed to reach the user systemd manager (`systemctl --user`).
    The plugin backend is spawned by the SYSTEM (root) plugin_loader service and
    INHERITS root's XDG_RUNTIME_DIR=/run/user/0 + DBUS pointing at the root bus,
    even after dropping to uid 1000. Trusting those (os.environ.get) makes every
    `systemctl --user` hit the wrong/forbidden bus → DISPLAY/XAUTHORITY come back
    empty → Vesktop launches with no graphical env → the CDP port never opens. So ALWAYS
    derive both from our real uid; the plugin always runs as the target user."""
    if host.WINDOWS:
        return dict(os.environ)
    uid = os.getuid()
    rt = f"/run/user/{uid}"
    dbus = f"unix:path={rt}/bus"
    env = {**os.environ, "XDG_RUNTIME_DIR": rt, "DBUS_SESSION_BUS_ADDRESS": dbus}
    # plugin_loader is a PyInstaller binary: it points LD_LIBRARY_PATH at its bundled
    # libs (an old libcrypto.so.3). Children inherit it, so system binaries (systemd-run,
    # systemctl, flatpak) load the wrong libcrypto and abort ("OPENSSL_3.4.0 not found").
    # Restore PyInstaller's saved original (or drop it) so they use the system libs.
    orig = env.pop("LD_LIBRARY_PATH_ORIG", None)
    if orig is not None:
        env["LD_LIBRARY_PATH"] = orig
    else:
        env.pop("LD_LIBRARY_PATH", None)
    env.pop("LD_PRELOAD", None)
    return env


async def _cdp_json(path):
    async with ClientSession() as s:
        async with s.get(VESKTOP_CDP + path, timeout=3) as r:
            return await r.json()


async def _port_is_up():
    try:
        await _cdp_json("/json/version")
        return True
    except Exception:
        return False


_foreign_logged = set()


def _owns_cdp_linux():
    """False only when the port is proven to belong to another program (#95:
    another plugin's browser on the same port must never receive our client).
    An owner we cannot inspect keeps the previous behaviour."""
    owners = host.listening_pids(host.CDP_PORT)
    if not owners:
        return True
    if owners & set(proc_pids(cmdline=_proc_pattern())):
        return True
    names = []
    for pid in sorted(owners):
        try:
            with open(f"/proc/{pid}/comm", encoding="utf-8") as f:
                names.append(f.read().strip())
        except OSError:
            names.append("?")
    key = tuple(sorted(owners))
    if key not in _foreign_logged:
        _foreign_logged.add(key)
        logger.warning(f"[cdp] port {host.CDP_PORT} is used by another program "
                       f"({', '.join(names)}), not Vesktop — not connecting to it")
    return False


async def is_up():
    if host.WINDOWS and not vesktop_win.owns_cdp():
        return False
    if not host.WINDOWS and not _owns_cdp_linux():
        return False
    return await _port_is_up()


# flatpak : vesktop.bin (dans le sandbox) ; natif : le chemin d'app contient
# « vesktop » (/usr/lib/vesktop/app.asar, /opt/Vesktop/…) — pattern insensible
# à la casse, assez précis pour ne pas matcher steamcord-vesktop (nom d'unité,
# absent des cmdlines).
def _proc_pattern():
    return "[Ee]quibop" if client() == "equibop" else "[Vv]esktop"


# Idem, mais SANS les processus enfants d'Electron. Chromium éclate l'app en
# `--type=zygote`, `--type=gpu-process`, `--type=renderer`, `--type=utility`… et
# leur argv contient « vesktop » lui aussi : un pkill -f large en signalait donc
# une douzaine (14 processus pour une seule fenêtre, mesuré le 20/09/2026).
# Tuer le zygote ou le GPU process sous les pieds du parent le fait sortir par
# « GPU process isn't usable. Goodbye. » → SIGTRAP. C'est exactement le crash en
# boucle de l'issue #49 (bureau CachyOS, Vesktop natif) : notre `initialize()`
# repassait toutes les 2 s et démembrait l'instance que l'utilisateur venait
# d'ouvrir. On ne signale donc que le processus PRINCIPAL — il emmène ses
# enfants avec lui. `(?s)` pour que le lookahead balaie tout l'argv.
def _main_proc_pattern():
    return r"(?s)\A(?!.*--type=).*" + _proc_pattern()


async def _running():
    """True if a Vesktop process exists, regardless of the debug port."""
    if host.WINDOWS:
        return vesktop_win.is_running()
    try:
        return proc_running(cmdline=_proc_pattern())
    except Exception:
        return False


async def installed():
    if host.WINDOWS:
        return vesktop_win.installed()
    b = backend()
    if b == "native":
        return True
    if b == "flatpak":
        return _flatpak_vesktop_installed()
    return False


async def install():
    if host.WINDOWS:
        return await vesktop_win.install()
    if backend() != "flatpak":
        # natif = déjà installé ; None = rien d'installable silencieusement
        # (flatpak lui-même demande root) → le QAM affiche la marche à suivre.
        if backend() is None:
            logger.warning("[standalone] ni flatpak ni Vesktop natif — installe "
                           "flatpak ou le paquet vesktop puis relance le plugin")
        return
    # Silent USER-level install — no polkit/root prompt, so it can run unattended when
    # the plugin first loads. Ensure a user flathub remote exists first.
    r = await create_subprocess_exec(
        "flatpak", "remote-add", "--user", "--if-not-exists", "flathub",
        "https://flathub.org/repo/flathub.flatpakrepo",
        stdout=DEVNULL, stderr=DEVNULL, env=_user_env(),
    )
    await r.wait()
    proc = await create_subprocess_exec(
        "flatpak", "install", "--user", "-y", "--noninteractive", "flathub", VESKTOP_APP,
        stdout=DEVNULL, stderr=DEVNULL, env=_user_env(),
    )
    await proc.wait()


VESKTOP_UNIT = "steamcord-vesktop"


async def _show_env():
    """Graphical env the user session manager has imported (DISPLAY, XAUTHORITY...).
    May be empty very early at boot, before the compositor exports it."""
    try:
        proc = await create_subprocess_exec(
            "systemctl", "--user", "show-environment",
            stdout=PIPE, stderr=DEVNULL, env=_user_env(),
        )
        out, _ = await proc.communicate()
        env = {}
        for line in out.decode().splitlines():
            if "=" in line:
                k, v = line.split("=", 1)
                env[k] = v
        return env
    except Exception:
        return {}


async def _unit_active(unit):
    try:
        proc = await create_subprocess_exec(
            "systemctl", "--user", "is-active", "--quiet", unit,
            stdout=DEVNULL, stderr=DEVNULL, env=_user_env(),
        )
        return (await proc.wait()) == 0
    except Exception:
        return False


def _any_display(runtime_dir):
    """True if SOME display Vesktop can render on exists. In pure gamemode the
    compositor is gamescope: wayland-0 n'apparaît JAMAIS (seulement gamescope-0 +
    XWayland X0/X1) — attendre wayland-0 brûlait les 120s complètes à CHAQUE boot
    console (2 min d'« Initialisation… » pour rien, prouvé au boot du 2026-07-02 :
    backend 16:01:31 → systemd-run 16:03:31, +120s pile). Electron retombe seul
    sur X11 quand WAYLAND_DISPLAY pointe dans le vide, donc n'importe laquelle de
    ces sockets suffit pour que Vesktop rende et ouvre le port CDP."""
    try:
        # N'IMPORTE quel wayland-* : un bureau qui n'expose que wayland-1 (cas de
        # l'issue #49) attendait sinon les 120 s complètes pour rien.
        if any(p.name.startswith("wayland-") and p.is_socket()
               for p in Path(runtime_dir).iterdir()):
            return True
    except Exception:
        pass
    try:
        if any(p.name.startswith("gamescope-") and p.is_socket()
               for p in Path(runtime_dir).iterdir()):
            return True
    except Exception:
        pass
    try:
        return any(Path("/tmp/.X11-unix").iterdir())
    except Exception:
        return False


async def _wait_for_display(runtime_dir, timeout=120):
    """Block until a usable display exists (see _any_display). Launching Vesktop
    with no display at all gives Electron nothing to render on so it never opens
    the CDP debug port — that was the infinite 'initialize() failed ... <CDP port>
    ConnectionRefused' loop at cold gamemode boot."""
    for _ in range(timeout):
        if _any_display(runtime_dir):
            return True
        await sleep(1)
    return _any_display(runtime_dir)


def _steam_display_env():
    """DISPLAY/XAUTHORITY sur lesquels Steam lui-même affiche, lus dans l'environ
    de son processus (~/.steampid).

    En mode jeu, le rendu de Vesktop est épinglé sur X11 (XWayland de gamescope)
    et on prenait le DISPLAY exporté au gestionnaire de session utilisateur,
    avec `:0` en repli. Sur Bazzite ce repli tombe juste par chance : le manager
    n'exporte rien non plus, mais Steam est sur :0 sans cookie. Sur les sessions
    gamescope montées autrement (issue #61, arch-deckify), rien n'est exporté
    et Steam peut être sur un autre écran ou exiger un cookie : Electron n'a
    alors aucun affichage, le port CDP ne s'ouvre jamais et le QAM reste sur
    « Initialisation ». L'écran de Steam, lui, est utilisable par définition."""
    # ~/.steampid peut manquer ou être périmé (issue #75, Anatase : steam.DISPLAY
    # vide → overlay lancé avec le DISPLAY de plugin_loader, :1, invisible) :
    # on retombe alors sur les processus « steam » de notre uid.
    pids = []
    try:
        pids.append(Path(os.path.expanduser("~/.steampid")).read_text(encoding="utf-8").strip())
    except Exception:
        pass
    pids += _steam_pids()
    for pid in pids:
        out = {}
        try:
            for item in Path(f"/proc/{pid}/environ").read_bytes().split(b"\0"):
                k, _, v = item.partition(b"=")
                if k in (b"DISPLAY", b"XAUTHORITY"):
                    out[k.decode()] = v.decode(errors="ignore")
        except Exception:
            continue
        if out.get("DISPLAY"):
            return out
    return {}


def _steam_pids():
    """PIDs of our uid's processes named exactly « steam », oldest first."""
    uid = os.getuid()
    found = []
    for p in Path("/proc").iterdir():
        if not p.name.isdigit():
            continue
        try:
            if p.stat().st_uid != uid or (p / "comm").read_text(encoding="utf-8").strip() != "steam":
                continue
            found.append((p.stat().st_mtime, p.name))
        except Exception:
            continue
    return [pid for _, pid in sorted(found)]


def _x11_sockets():
    try:
        return sorted(p.name for p in Path("/tmp/.X11-unix").iterdir())
    except Exception:
        return []


async def _unit_journal_tail(unit, lines=15):
    """Dernières lignes du journal de l'unité Vesktop : quand le port CDP ne
    s'ouvre pas, c'est là qu'Electron dit pourquoi (« Missing X server or
    $DISPLAY », « Authorization required »…) — et les rapports d'issue ne
    contiennent que le log de Steamcord."""
    try:
        proc = await create_subprocess_exec(
            "journalctl", "--user", "-u", unit, "-n", str(lines), "--no-pager", "-o", "cat",
            stdout=PIPE, stderr=DEVNULL, env=_user_env(),
        )
        out, _ = await proc.communicate()
        return [l for l in out.decode(errors="ignore").splitlines() if l.strip()]
    except Exception:
        return []


def _pick_wayland(session_env, runtime_dir, gamescope):
    """Quel WAYLAND_DISPLAY annoncer à Vesktop.

    Le socket de la session n'est PAS toujours wayland-0 : chez le rapporteur de
    l'issue #49 (bureau CachyOS) elle vivait sur wayland-1, et annoncer wayland-0
    donnait à Electron un socket inexistant — aucune fenêtre, le port CDP jamais
    ouvert, « Initialisation… » sans fin. Hors gamescope on prend donc celui que
    la session déclare, à condition qu'il existe VRAIMENT.

    En gamescope on garde wayland-0 tel quel : il n'existe pas non plus, mais
    c'est délibéré (le vrai socket est gamescope-0, et le rendu est épinglé sur
    X11 par --ozone-platform=x11 ; cf. le commentaire des --setenv).
    """
    if gamescope:
        return "wayland-0"
    wl = session_env.get("WAYLAND_DISPLAY") or ""
    if not wl:
        return "wayland-0"
    sock = Path(wl) if wl.startswith("/") else Path(runtime_dir) / wl
    try:
        return wl if sock.is_socket() else "wayland-0"
    except OSError:
        return "wayland-0"


# Lancements de suite où Vesktop s'est arrêté avant d'ouvrir son port.
_early_exits = 0


async def _wait_for_port(timeout=60):
    """Attend le port CDP après un lancement ; False s'il faut relancer.

    #136 : Vesktop sort tout de suite (code 1) quand l'écran n'est pas encore
    prêt — démarrage, passage mode Jeu ↔ bureau. On attendait quand même les
    60 s, donc « Initialisation… » pendant une minute pour rien. On rend la main
    dès qu'il n'y a plus ni unité ni processus : l'appelant relance avec un
    environnement relu. La patience double à chaque échec de suite (3, 6, 12 s…)
    pour ne pas marteler une machine où Vesktop ne démarre jamais."""
    global _early_exits
    patience = min(timeout, 3 * 2 ** min(_early_exits, 5))
    gone = 0
    for i in range(timeout):
        if await is_up():
            logger.info(f"[launchdiag] Vesktop CDP {host.CDP_PORT} up after ~{i}s")
            _early_exits = 0
            return True
        # Deux relevés de suite : systemd-run peut ne pas avoir encore créé l'unité.
        gone = 0 if (await _unit_active(VESKTOP_UNIT) or await _running()) else gone + 1
        if gone >= 2 and i + 1 >= patience:
            _early_exits += 1
            logger.warning(f"[launchdiag] Vesktop exited before opening CDP {host.CDP_PORT} "
                           f"(after ~{i + 1}s) — launching it again")
            return False
        await sleep(1)
    logger.warning(
        f"[launchdiag] Vesktop launched but CDP {host.CDP_PORT} never opened after {timeout}s "
        "(Electron likely got no usable display) — QAM will stay on 'Initializing'"
    )
    return False


async def _prepare_vencord():
    """Put Vencord's files in the active profile when they are missing (#155).
    Equibop downloads its own build, under other names."""
    if client() != "vesktop":
        return False
    from steamcord_lib import vencord_files
    return await vencord_files.prepare(_config_base() / "vesktop", logger)


async def launch():
    # Always derive from our real uid — never trust inherited XDG_RUNTIME_DIR/DBUS,
    # which point at root's bus when spawned by the system service (see _user_env).
    if host.WINDOWS:
        return await vesktop_win.launch(_port_is_up)
    runtime_dir = f"/run/user/{os.getuid()}"

    # Don't launch until the host display actually exists (see _wait_for_display).
    await _wait_for_display(runtime_dir)

    # The plugin backend is spawned by the SYSTEM plugin_loader service, so it does NOT
    # inherit the user's graphical session env. `systemd-run --user` runs the transient
    # unit under the user MANAGER, which inherits what the manager imported — but at a
    # cold gamemode boot that import is empty/late, so Vesktop launched without DISPLAY/
    # WAYLAND_DISPLAY never renders and the CDP port never opens. Fix: read the session env and
    # pass it to the unit EXPLICITLY via --setenv (env= on this call only affects the
    # systemd-run client, not the resulting unit). Target the host wayland-0 (what worked
    # in Big Picture) rather than gamescope's nested socket.
    session_env = await _show_env()
    display = session_env.get("DISPLAY", ":0")
    xauth = session_env.get("XAUTHORITY", "")
    dbus = session_env.get("DBUS_SESSION_BUS_ADDRESS", f"unix:path={runtime_dir}/bus")
    # systemd-run client only needs to reach the user manager:
    env = _user_env()

    # Quel compositeur ? (test remonté ici : la réponse sert AUSSI au choix du
    # socket Wayland juste en dessous, pas seulement aux --setenv plus bas.)
    # KWin testé en PREMIER (même logique que main.py:get_share_env) : les
    # sockets gamescope-* PERSISTENT dans XDG_RUNTIME_DIR après une session
    # gamemode, et un gamescope imbriqué par-jeu peut tourner sous KWin
    # (= bureau quand même) — le test socket seul força(it) wayland à tort
    # au bureau.
    gamescope = not desktop_session()

    wayland_display = _pick_wayland(session_env, runtime_dir, gamescope)

    # Mode jeu : l'écran X de Steam prime (voir _steam_display_env). Hors mode
    # jeu on ne touche à rien, le bureau exporte correctement son affichage.
    steam_env = _steam_display_env() if gamescope else {}
    if steam_env.get("DISPLAY"):
        display = steam_env["DISPLAY"]
        if steam_env.get("XAUTHORITY"):
            xauth = steam_env["XAUTHORITY"]

    # [launchdiag] Gamemode-specific stuck-on-Initializing diagnosis: capture exactly
    # which compositor sockets exist and what graphical env the manager exported. In
    # pure gamemode the root compositor is gamescope (not KWin), so wayland-0 may be
    # gamescope's socket — or absent — which would keep Vesktop from rendering and the CDP port
    # from ever opening. This logs even when the user is away in gamemode.
    try:
        socks = sorted(
            p.name for p in Path(runtime_dir).iterdir()
            if p.is_socket() and (p.name.startswith("wayland-") or p.name.startswith("gamescope-"))
        )
    except Exception as e:
        socks = [f"err {e!r}"]
    logger.info(
        f"[launchdiag] sockets={socks} env.WAYLAND_DISPLAY={session_env.get('WAYLAND_DISPLAY')!r} "
        f"env.DISPLAY={session_env.get('DISPLAY')!r} env.XAUTHORITY={'set' if xauth else 'empty'} "
        f"targeting WAYLAND_DISPLAY={wayland_display} (gamescope={gamescope}) "
        f"x11={_x11_sockets()} steam.DISPLAY={steam_env.get('DISPLAY')!r} "
        f"steam.XAUTHORITY={'set' if steam_env.get('XAUTHORITY') else 'empty'} "
        f"→ DISPLAY={display}"
    )

    # Multi-sessions: pick the Vesktop profile of the ACTIVE Steam account.
    # (The profile dir itself is prepared AFTER any old instance is stopped,
    # so the first-run adoption never moves a config Vesktop is writing to.)
    account = steam_account_id()

    # If OUR debug unit is already coming up, never kill it — just wait for the port.
    # Only a FOREIGN (non-debug) Vesktop needs killing: Electron is single-instance, so a
    # second `flatpak run` would only wake it and drop our flags. Blindly killing on every
    # retry is what previously prevented the loop from ever recovering on its own.
    if await _unit_active(VESKTOP_UNIT):
        if _recorded_account() != account:
            # The running instance belongs to ANOTHER Steam account's profile —
            # stop it and fall through to a relaunch on the right one.
            logger.info(f"[multisession] Steam account changed "
                        f"({_recorded_account() or '?'} → {account}) — "
                        f"switching Discord profile")
        else:
            # 15s suffit largement : Electron ouvre le port CDP ~2s après le start
            # (mesuré au boot). Au-delà = instance zombie (ex. gamescope mort sous
            # Vesktop à la bascule mode jeu↔bureau) — attendre 60s ne faisait que
            # rallonger la reconnexion de la QAM après chaque bascule.
            for _ in range(15):
                if await is_up():
                    return True
                await sleep(1)
            # Our unit is up but the port never opened (hung instance) — clear it
            # and relaunch.
        try:
            st = await create_subprocess_exec(
                "systemctl", "--user", "stop", VESKTOP_UNIT,
                stdout=DEVNULL, stderr=DEVNULL, env=env,
            )
            await st.wait()
        except Exception:
            pass
    # Stopping the unit is NOT enough: the sandboxed app (bwrap) can escape the
    # unit's cgroup, keep the CDP port open, and Electron is single-instance — a new
    # `flatpak run` would just wake the OLD instance (old profile) and exit.
    # Seen live on the first multisession switch (unit inactive, vesktop.bin
    # alive since boot). So always flatpak-kill any leftover before spawning.
    # (backend natif : pas de sandbox → pkill sur le pattern suffit.)
    if await _running():
        try:
            if backend() == "flatpak":
                killer = await create_subprocess_exec(
                    "flatpak", "kill", _app_id(), stdout=DEVNULL, stderr=DEVNULL, env=env,
                )
                await killer.wait()
            else:
                proc_kill(_main_proc_pattern())
            for _ in range(10):
                await sleep(1)
                if not await _running():
                    break
        except Exception:
            pass

    # Clear any leftover transient unit so we can reuse the fixed name.
    try:
        rf = await create_subprocess_exec(
            "systemctl", "--user", "reset-failed", VESKTOP_UNIT,
            stdout=DEVNULL, stderr=DEVNULL, env=env,
        )
        await rf.wait()
    except Exception:
        pass

    setenv = [
        f"--setenv=WAYLAND_DISPLAY={wayland_display}",
        f"--setenv=DISPLAY={display}",
        f"--setenv=XDG_RUNTIME_DIR={runtime_dir}",
        f"--setenv=DBUS_SESSION_BUS_ADDRESS={dbus}",
    ]
    if xauth:
        setenv.append(f"--setenv=XAUTHORITY={xauth}")
    # Session gamescope (mode jeu) : forcer XDG_SESSION_TYPE=wayland pour que le
    # WebRTC de Chromium prenne le chemin portail/PipeWire (IsRunningUnderWayland
    # exige XDG_SESSION_TYPE=wayland ET WAYLAND_DISPLAY). C'est ce qui route le
    # getDisplayMedia natif vers notre portal_shim.py → Go Live RÉEL en mode jeu.
    # Le rendu, lui, retombe sur X11 comme avant (WAYLAND_DISPLAY pointe dans le
    # vide sous gamescope pur — cf. _any_display). Pas de --setenv hors gamescope :
    # sur un bureau X11 classique, forcer "wayland" casserait la capture X11 native.
    extra_flags = []
    if gamescope:
        setenv.append("--setenv=XDG_SESSION_TYPE=wayland")
        # XDG_SESSION_TYPE=wayland fait choisir « wayland » à l'ozone AUTO
        # d'Electron → il tente WAYLAND_DISPLAY=wayland-0 (inexistant sous
        # gamescope pur, le socket est gamescope-0) et ne retombe PAS sur X11 :
        # aucune fenêtre, CDP jamais ouvert (vu en live 18/07). On épingle donc
        # le RENDU sur X11 (XWayland gamescope) ; la sélection du capturer
        # WebRTC (portail) lit les variables d'ENV, pas la plateforme ozone.
        extra_flags.append("--ozone-platform=x11")

    # Proxy (Settings ▸ Proxy). Chromium flags, plus our loopback bridge when
    # the proxy needs a login (Chromium has none) or is SOCKS — the bridge is
    # started here, before the app, so the very first request already has a
    # route. A broken setting must never stop Discord from launching.
    proxy_flags = []
    try:
        from discord_client import netproxy
        proxy_flags = await netproxy.chromium_flags_for_launch()
        if proxy_flags:
            logger.info(f"[proxy] launching Vesktop through {netproxy.describe()}")
    except Exception as e:
        logger.warning(f"[proxy] proxy flags unavailable, launching without: {e!r}")

    _ensure_profile(account)
    _record_account(account)
    await _prepare_vencord()
    # stand-alone : la commande dépend du backend — flatpak (Bazzite/SteamOS)
    # ou binaire natif (CachyOS/Arch…). Mêmes flags Electron dans les deux cas.
    b = backend()
    if client() == "equibop":
        logger.info("[standalone] Vesktop absent, Equibop found — using it (#31)")
    if b is None:
        logger.warning("[standalone] aucun backend Vesktop (ni flatpak ni natif) "
                       "— installe flatpak (ex: sudo pacman -S flatpak) ou le "
                       "paquet vesktop, puis relance le plugin")
        return False
    if b == "flatpak":
        cmd = ["flatpak", "run", _app_id()]
    else:
        cmd = [_native_bin()]

    # Extinction rapide (issue #7) : `flatpak run` enregistre Vesktop dans SON
    # PROPRE scope systemd (app-flatpak-dev.vencord.Vesktop-*.scope), HORS du
    # cgroup de notre unité (bwrap s'en échappe, cf. le flatpak-kill plus haut).
    # À l'arrêt système ce scope reçoit SIGTERM, qu'Electron/bwrap ignore →
    # systemd attend le TimeoutStopSec par défaut (~90 s) avant le SIGKILL vu
    # dans les logs de David → l'extinction PEND (rétroéclairage faible, ventilo
    # qui tourne longtemps). Fix : un ExecStop qui tue activement l'app (flatpak
    # kill / pkill) — le scope se vide et s'arrête aussitôt — + un TimeoutStopSec
    # court en filet. L'ExecStop hérite de l'Environment (--setenv) de l'unité,
    # donc flatpak kill atteint bien l'instance via le bus de session.
    stop_props = ["--property=TimeoutStopSec=8", "--property=KillMode=mixed"]
    if b == "flatpak":
        _fp = shutil.which("flatpak")
        if _fp:
            stop_props.append(f"--property=ExecStop={_fp} kill {_app_id()}")
    else:
        _pk = shutil.which("pkill")
        if _pk:
            stop_props.append(f"--property=ExecStop={_pk} -f {_proc_pattern()}")

    await create_subprocess_exec(
        "systemd-run", "--user", "--collect", f"--unit={VESKTOP_UNIT}",
        *stop_props,
        *setenv,
        *cmd,
        "--remote-debugging-address=127.0.0.1",
        f"--remote-debugging-port={host.CDP_PORT}",
        # #114 : plus de --remote-allow-origins=*. Le plugin se connecte depuis
        # Python (aiohttp, sans en-tête Origin), que Chromium accepte toujours ;
        # une page web, elle, envoie son Origin et se voit désormais refusée.
        # Issue #36 : la fenêtre Vesktop n'est JAMAIS affichée (--start-minimized,
        # tout l'UI visible est notre QAM). Garder les trois flags anti-throttling
        # d'origine forçait donc Chromium à peindre et composer un renderer que
        # personne ne regarde, en continu — mesuré à ~4,6 % d'un cœur en
        # permanence sur BC-250, batterie et ventilateur en pure perte sur un
        # portable. On ne garde que celui dont on dépend vraiment :
        # --disable-background-timer-throttling protège les timers JS, donc le
        # heartbeat de la gateway Discord (sans lui, Chromium clampe à 1/s puis
        # 1/min en « intensive throttling » après 5 min caché → déconnexions).
        # Les deux autres ne gouvernent QUE la priorité du process et la peinture
        # d'une fenêtre occultée : rien de ce que nous lisons (stores via CDP,
        # événements gateway, capture d'écran par le portail) ne dépend du rendu.
        "--disable-background-timer-throttling",
        # Login token persists, so we no longer need the window visible for the QR —
        # start it minimized so it runs invisibly in the background.
        "--start-minimized",
        # Issue #5 : sur les GPU avec décodeur vidéo matériel (Steam Deck/VCN…),
        # le décodage VAAPI d'Electron sort des frames VERTES pour les streams
        # entrants (bug Chromium/VAAPI connu) → visionnage Go Live/cam
        # inutilisable. On force le décodage LOGICIEL — c'est déjà le chemin
        # (validé) de la BC-250, dont le GPU n'a pas de VCN. L'ENCODAGE (envoi
        # de son propre partage) n'est pas touché.
        "--disable-accelerated-video-decode",
        "--disable-features=AcceleratedVideoDecodeLinuxGL,AcceleratedVideoDecodeLinuxZeroCopyGL",
        *proxy_flags,
        *extra_flags,
        stdout=DEVNULL, stderr=DEVNULL, env=env,
    )
    if await _wait_for_port():
        return True
    for line in await _unit_journal_tail(VESKTOP_UNIT):
        logger.warning(f"[launchdiag] vesktop: {line[:300]}")
    return False


async def _get_page():
    """Return the CDP target dict for Vesktop's main page (Discord or first-launch)."""
    tabs = await _cdp_json("/json")
    return next((t for t in tabs if t.get("type") == "page"), None)


# stand-alone : nombre d'installs Vesktop tentées SANS succès (flatpak dispo
# mais hors-ligne/flathub bloqué/disque plein). ≥3 → le QAM bascule sur l'écran
# d'aide au lieu d'« Initializing » éternel ; remis à 0 dès qu'une install passe.
install_failures = 0


async def get_discord_tab(client_js) -> Tab:
    """Ensure Vesktop is running and logged-into-able, inject our client, return the Tab."""
    global install_failures
    if not await is_up():
        if not await installed():
            await install()
        if not await installed():
            # stand-alone : rien pour faire tourner Vesktop (pas de flatpak, pas
            # de binaire natif, ou install flatpak qui échoue) → remonter une
            # erreur claire plutôt que de marteler le port CDP.
            if backend() in ("flatpak", "windows"):
                install_failures += 1
            raise RuntimeError("no Vesktop backend (flatpak or native) available")
        install_failures = 0
        await launch()
    elif not host.WINDOWS and await _prepare_vencord():
        # Running without Vencord = stuck on its "failed to start" window (#155).
        if await kill_for_recovery("[vencord]"):
            await launch()

    # Wait for a page target and get past the first-launch setup screen
    while True:
        page = await _get_page()
        if page:
            tab = Tab(page)
            await tab.open_websocket()
            await tab.enable()
            url = page.get("url", "")
            logger.info(f"[launchdiag] Vesktop page url={url!r}")
            if "first-launch" in url:
                # Accept defaults and proceed to Discord
                await tab.evaluate("(()=>{const b=document.getElementById('submit');if(b)b.click();})()")
                await tab.close_websocket()
                await sleep(4)
                continue
            # Inject our client (Vesktop already ships Vencord — no Vencord fetch needed).
            # Runs on every navigation (login → app) so the QR mirror works on the login page.
            # Tell the client it's running under Vesktop (native mic) BEFORE it runs, so it
            # never installs the CEF-only getUserMedia/visibility overrides that would break
            # Vesktop's native microphone.
            # PAS runImmediately : sinon le script tourne 2× (immédiat + au reload) →
            # 2 WS + 2 intercepteurs sur le même document → events traités en double
            # (le toggle mute s'annulait, etc.). Le reload juste après suffit → 1 exécution.
            source = "window.STEAMCORD_IS_VESKTOP = true;\n" + client_js
            await tab._send_devtools_cmd({
                "method": "Page.addScriptToEvaluateOnNewDocument",
                "params": {"source": source},
            }, False)
            # Remis tout seul à chaque réouverture de la connexion (#154).
            tab.startup_script = source
            await tab._send_devtools_cmd({"method": "Page.reload", "params": {}}, False)
            return tab
        await sleep(1)


async def kill_for_recovery(tag="[recover]", relaunch=True):
    """Tue Vesktop pour qu'il soit relancé PROPREMENT par le plugin.

    ⛔ Ne JAMAIS passer par `systemctl --user restart steamcord-vesktop` : ça
    court-circuite `launch()`, donc l'injection du client JS. Vesktop revient
    sans `STEAMCORD_WS` et le QAM ne pilote plus rien — vécu le 01/09, le user ne
    pouvait même plus quitter le vocal. Ici on se contente de TUER : la boucle de
    surveillance de `main.py` voit « Discord has died », rappelle `initialize()`,
    qui relance ET réinjecte.

    Même logique que le nettoyage d'avant-lancement de `launch()` : arrêter
    l'unité ne suffit pas, l'app sandboxée peut échapper au cgroup et Electron
    est mono-instance.
    """
    if host.WINDOWS:
        if not vesktop_win.is_running():
            return False
        stopped = await vesktop_win.stop(tag)
        if stopped:
            logger.info(f"{tag} Vesktop arrêté" + (" — le plugin va le relancer et réinjecter" if relaunch else " — arrêt volontaire"))
        return stopped
    env = _user_env()
    if not await _running():
        return False
    try:
        if backend() == "flatpak":
            killer = await create_subprocess_exec(
                "flatpak", "kill", _app_id(), stdout=DEVNULL, stderr=DEVNULL, env=env,
            )
            await killer.wait()
        else:
            proc_kill(_main_proc_pattern())
        for _ in range(10):
            await sleep(1)
            if not await _running():
                break
    except Exception as e:
        logger.warning(f"{tag} arrêt de Vesktop KO: {e!r}")
        return False
    logger.info(f"{tag} Vesktop arrêté" + (" — le plugin va le relancer et réinjecter" if relaunch else " — arrêt volontaire"))
    return True


async def stop_managed():
    """Explicit user stop. Caller must pause recovery before entering here."""
    if host.WINDOWS:
        if not await vesktop_win.stop("[runtime-stop]"):
            raise RuntimeError("Vesktop did not stop")
        return
    process = await create_subprocess_exec(
        "systemctl", "--user", "stop", VESKTOP_UNIT,
        stdout=DEVNULL, stderr=DEVNULL, env=_user_env())
    await process.wait()
    # A sandboxed child can survive outside the transient unit's cgroup.
    await kill_for_recovery(tag="[runtime-stop]", relaunch=False)
    if await _running():
        raise RuntimeError("Vesktop did not stop")


def release_portal_sessions(tag="[portal]"):
    """SIGUSR1 au portal_shim → close_all(), qui émet Session.Closed pour chacune.

    Pourquoi ça existe (mesuré le 01/09/2026) : Chromium n'appelle JAMAIS
    `Session.Close` sur nos sessions ScreenCast. Chaque Go Live en créait donc
    trois, relâchées seulement à la fin de la session gamescope — relevé chez le
    user : **9 créées, 0 fermées**. Chaque session orpheline retient des tampons
    du node gamescope ; le pool se vide et le partage finit par se figer chez les
    spectateurs (59 échecs `out of buffers`/s mesurés, retombés à 0 après un
    SIGUSR1). On l'appelle donc à l'arrêt de NOTRE partage, sans attendre.

    On vise un PID lu dans un pidfile, JAMAIS `pkill -f portal_shim.py` : ce
    motif matche aussi un shell ou un éditeur dont la ligne de commande cite le
    fichier, et l'action par défaut de SIGUSR1 est de TUER. Le pidfile pouvant
    être périmé (PID recyclé par le noyau), on relit /proc/<pid>/cmdline pour
    confirmer que c'est bien notre shim avant de signaler.
    """
    if host.WINDOWS:
        return False  # no ScreenCast portal shim on Windows
    import signal
    rt = os.environ.get("XDG_RUNTIME_DIR") or f"/run/user/{os.getuid()}"
    pidfile = os.path.join(rt, "steamcord-portal-shim.pid")
    try:
        with open(pidfile, encoding="utf-8") as f:
            pid = int(f.read().strip())
    except Exception:
        return False                # pas de shim (mode bureau) : rien à libérer
    try:
        with open(f"/proc/{pid}/cmdline", "rb") as f:
            cmdline = f.read().decode("utf-8", "replace")
    except OSError:
        logger.info(f"{tag} pidfile shim périmé (processus absent)")
        return False
    if "portal_shim.py" not in cmdline:
        logger.warning(f"{tag} PID {pid} n'est pas portal_shim.py — pas de signal")
        return False
    try:
        os.kill(pid, signal.SIGUSR1)
        logger.info(f"{tag} SIGUSR1 -> portal_shim ({pid}) : sessions portail relâchées")
        return True
    except OSError as e:
        logger.warning(f"{tag} SIGUSR1 portal_shim KO: {e!r}")
        return False

