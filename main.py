from aiohttp.web import (  # type: ignore
    Application,
    get,
    WebSocketResponse,
    AppRunner,
    TCPSite,
    Response,
)
from asyncio import sleep, create_task, create_subprocess_exec, wait_for
import signal
import aiohttp_cors  # type: ignore
from json import dumps
from pathlib import Path
import tempfile
from subprocess import PIPE, DEVNULL

import sys
import time
import os
import secrets as _secrets
import hmac as _hmac

# #114 : clé tirée à chaque démarrage du backend. Seul le client injecté dans
# Discord la connaît : une page web ouverte dans un navigateur de la même
# machine ne peut plus se brancher sur nos WebSockets locaux (contrôle de
# Discord sur 65123, capture d'écran sur 65124).
LOCAL_KEY = _secrets.token_urlsafe(24)


def local_key_ok(request):
    return _hmac.compare_digest(str(request.query.get("k", "")), LOCAL_KEY)

from decky import logger, DECKY_PLUGIN_DIR, emit  # type: ignore
from logging import INFO

# defaults/ EN PREMIER : le deploy local ne synchronise QUE defaults/, la copie
# racine (extraite du zip de release) reste figée. Sans cette priorité, un fix
# dans discord_client/ ou tab_utils/ ne prenait effet qu'à la release suivante —
# même piège que updater.py/vesktop.py (chargés explicitement plus bas), mais
# invisible : les notifs perdues venaient du VIEUX _rpc_notification racine.
sys.path.insert(0, str(Path(DECKY_PLUGIN_DIR) / "defaults"))
sys.path.append(DECKY_PLUGIN_DIR)
# Decky met déjà py_modules sur le chemin ; explicite pour les essais hors Decky.
if str(Path(DECKY_PLUGIN_DIR) / "py_modules") not in sys.path:
    sys.path.append(str(Path(DECKY_PLUGIN_DIR) / "py_modules"))

# Linux (Gaming Mode) or Windows (Big Picture with the official Decky build).
import host


def linux_only(unavailable):
    """Callables of features that need PipeWire, gamescope, evdev or KWin. On
    Windows the panel hides their controls (src/host.ts); this answers any call
    that still arrives (an old panel, a stale timer) with the same shape the
    method returns when the feature is unavailable, without running Linux tools."""
    def wrap(fn):
        if not host.WINDOWS:
            return fn

        async def unavailable_on_windows(cls, *args, **kwargs):
            return unavailable
        unavailable_on_windows.__name__ = fn.__name__
        unavailable_on_windows.__doc__ = fn.__doc__
        return unavailable_on_windows
    return wrap

from tab_utils.tab import (
    create_discord_tab,
    setup_discord_tab,
    boot_discord,
    setOSK,
)
from tab_utils.cdp import Tab, get_tab
from discord_client.event_handler import EventHandler

# Decky enregistre son PROPRE module `updater` dans sys.modules, donc un simple
# `import updater` renvoie CELUI-LÀ (qui n'a pas is_autoupdate_enabled) au lieu du
# updater.py du plugin → l'auto-update a silencieusement cassé après une MAJ Decky
# ("module 'decky_loader.updater' has no attribute 'is_autoupdate_enabled'"). On
# charge notre fichier explicitement par chemin (nom unique) pour éviter la collision.
import importlib.util as _ilu
# Charger depuis defaults/ (toujours synchronisé par le deploy + présent dans le zip)
# plutôt que la copie racine ; nom de module unique pour éviter la collision Decky.
_upath = Path(DECKY_PLUGIN_DIR) / "defaults" / "updater.py"
if not _upath.exists():
    _upath = Path(DECKY_PLUGIN_DIR) / "updater.py"
_uspec = _ilu.spec_from_file_location("sc_updater", str(_upath))
updater = _ilu.module_from_spec(_uspec)
_uspec.loader.exec_module(updater)
# Version du code réellement chargé. package.json peut être plus récent : la
# mise à jour automatique écrit les fichiers mais ne peut pas recharger ce
# backend (le loader est à root). Le numéro lu sur le disque annonçait alors la
# nouvelle version pendant que l'ancien code tournait (#88, #102).
RUNNING_VERSION = updater.get_current_version()

# vesktop.py a le MÊME problème que updater.py : le deploy synchronise defaults/
# mais PAS la copie racine → `import vesktop` chargeait une version figée au
# 2026-06-28 (avec runImmediately, sans launchdiag). On charge defaults/vesktop.py
# et on l'enregistre dans sys.modules AVANT tout `import vesktop` : sys.modules
# gagne toujours sur la résolution par sys.path.
_vpath = Path(DECKY_PLUGIN_DIR) / "defaults" / "vesktop.py"
if not _vpath.exists():
    _vpath = Path(DECKY_PLUGIN_DIR) / "vesktop.py"
_vspec = _ilu.spec_from_file_location("vesktop", str(_vpath))
_vmod = _ilu.module_from_spec(_vspec)
sys.modules["vesktop"] = _vmod
_vspec.loader.exec_module(_vmod)

from discord_client.runtime import DiscordRuntime
discord_runtime = DiscordRuntime()

logger.setLevel(INFO)


def sys_python():
    """Python SYSTÈME (pour les bindings gi/Gst, absents du python du plugin).
    /usr/bin/python n'existe pas sur Debian/Ubuntu (sauf python-is-python3) →
    résoudre python3 du PATH d'abord."""
    import shutil as _sh
    return _sh.which("python3") or _sh.which("python") or "/usr/bin/python"


async def stream_watcher(stream, is_err=False, prefix="[gst]"):
    async for line in stream:
        line = line.decode("utf-8").rstrip()
        if not line.strip():
            continue
        # Surface GStreamer/WebRTC subprocess output in the journal (was logger.debug,
        # invisible at INFO level — made screenshare failures impossible to diagnose).
        if is_err:
            logger.warning(prefix + " " + line)
        else:
            logger.info(prefix + " " + line)


# Optional system tools, and the feature each one buys. Nothing here is fatal —
# the plugin runs without all of them — but when a feature quietly does nothing
# on an unusual distro, this log line is what tells you why (issue #29: a NixOS
# user could only see raw FileNotFoundErrors and had to guess).
_OPTIONAL_TOOLS = {
    "pw-dump": "PipeWire node discovery (screen share, game audio)",
    "pactl": "game audio sharing (virtual sinks)",
    "ffmpeg": "screen-share preview fallback",
    "gamescopectl": "screen-share preview fallback in Game Mode",
    "flatpak": "installing/running Vesktop as a flatpak",
}


def _log_tool_report():
    import shutil as _sh
    missing = {t: why for t, why in _OPTIONAL_TOOLS.items() if not _sh.which(t)}
    if not missing:
        return
    logger.info("[deps] optional tools not found on PATH — "
                + "; ".join(f"{t} ({why})" for t, why in missing.items())
                + " — see docs/OS-NOTES.md")


def _desktop_session():
    """Session Bureau, y compris GNOME, Sway et les WM sans KWin (#104)."""
    if host.WINDOWS:
        return False
    try:
        import vesktop
        return vesktop.desktop_session()
    except Exception:
        return False


async def initialize():
    return await discord_runtime.run_start(_initialize_discord)


async def _initialize_discord():
    # NATIVE approach: drive Vesktop (a real Electron Discord, mic works) over CDP
    # instead of a hidden Steam CEF BrowserView (where the mic is impossible).
    import vesktop
    # #66 : « Ne pas lancer Vesktop en mode Bureau » → on attend le retour en
    # mode Jeu au lieu de lancer (ceux qui ont un autre Discord sur le bureau).
    # #99 : cette attente était muette — le QAM affichait « Initialisation… »
    # sans fin, et l'interrupteur n'est visible qu'une fois Discord chargé. Sur
    # une distribution sans mode Jeu (EndeavourOS…), impossible d'en sortir
    # sans éditer le fichier de réglages. L'état `waiting_game_mode` permet au
    # QAM de l'expliquer et de proposer de couper l'option.
    waited = False
    try:
        while Plugin._vesktop_desktop_off() and _desktop_session():
            if not waited:
                logger.info("[desktop-off] mode Bureau : Vesktop pas lancé avant le retour en mode Jeu")
                waited = True
                Plugin._set_waiting_game_mode(True)
            await sleep(5)
    finally:
        if waited:
            Plugin._set_waiting_game_mode(False)
    if not host.WINDOWS:
        _log_tool_report()
    # defaults/ d'abord : même piège que discord_client/tab_utils — la copie
    # racine vient du zip de release et n'est PAS resynchronisée par le deploy
    # local (le client injecté restait figé → pas d'enrichissement __sc_dm).
    _cjs = Path(DECKY_PLUGIN_DIR) / "defaults" / "steamcord_client.js"
    if not _cjs.exists():
        _cjs = Path(DECKY_PLUGIN_DIR) / "steamcord_client.js"
    client_js = open(_cjs, "r", encoding="utf-8").read()
    # webrtc_client.js surcharge getDisplayMedia → capture d'écran GStreamer pour
    # le partage d'écran (Go Live). DOIT être injecté sous Vesktop aussi, sinon le
    # partage d'écran « ne donne rien » (getDisplayMedia natif inutilisable headless).
    try:
        _wjs = Path(DECKY_PLUGIN_DIR) / "defaults" / "webrtc_client.js"
        if not _wjs.exists():
            _wjs = Path(DECKY_PLUGIN_DIR) / "webrtc_client.js"
        webrtc_js = open(_wjs, "r", encoding="utf-8").read()
    except Exception:
        webrtc_js = ""
    host_js = (f'window.STEAMCORD_HOST = "{host.NAME}";\n'
               f'window.STEAMCORD_WS_KEY = "{LOCAL_KEY}";\n')
    tab = await vesktop.get_discord_tab(host_js + webrtc_js + "\n" + client_js)

    Plugin.discord_tab = tab

    create_task(watchdog(tab))
    create_task(_ensure_handshake(tab))
    return tab


# The injected client only emits LOADED / CONNECTION_OPEN once, on its first
# DOMContentLoaded. If the backend (re-)initializes AFTER that point — watchdog
# recovery (re-initialize()), a soft websocket reconnect, or simply Vesktop having
# survived a plugin_loader restart — the handshake is never re-delivered, so
# evt_handler.loaded stays False and the QAM is stuck on "Initializing…" forever
# even though Vesktop/CDP/the Discord tab all work. Actively re-request the
# handshake from the already-injected client until the backend sees itself loaded.
_REHANDSHAKE_JS = """
(() => {
  try {
    var w = window.STEAMCORD_WS;
    if (!w || w.readyState !== 1) return;
    if (!(window.Vencord && Vencord.Webpack && Vencord.Webpack.Common
          && Vencord.Webpack.Common.UserStore)) return;
    w.send(JSON.stringify({ type: "LOADED", result: true }));
    var u = Vencord.Webpack.Common.UserStore.getCurrentUser();
    if (u) w.send(JSON.stringify({ type: "CONNECTION_OPEN", user: u }));
  } catch (e) {}
})()
"""


# Client absent du document ALORS QUE la page a fini de charger. Vécu 27/09 19:29
# (et probable #56) : Vesktop fraîchement relancé, sa navigation initiale vers
# /app démarre ~100 ms AVANT notre addScriptToEvaluateOnNewDocument → ce document-là
# n'a jamais le script, et le Page.reload envoyé derrière est avalé par la
# navigation en cours → page sans STEAMCORD_WS pour toujours, QAM figé sur
# « Initialisation… ». STEAMCORD_IS_VESKTOP est posé en tête du script injecté :
# son absence = document jamais injecté (pas de risque de double exécution).
# #136 : réseau pas encore prêt au démarrage → Chromium affiche SA page d'erreur.
# Notre script y tourne aussi (mesuré), donc elle passait pour Discord et n'était
# jamais rechargée : « Initialisation… » jusqu'à une relance à la main.
_CLIENT_MISSING_JS = """
(() => location.protocol === "chrome-error:" ? "offline"
  : (document.readyState === "complete" && !window.STEAMCORD_IS_VESKTOP) ? "missing" : "ok")()
"""


async def _ensure_handshake(tab: Tab):
    # Poll for up to ~30s: as soon as the backend is loaded we're done; otherwise
    # nudge the client to re-emit the handshake. Idempotent (LOADED just re-sets the
    # flag, CONNECTION_OPEN refreshes the current user). Bounded so the QR/login flow
    # (never "loaded" until the user scans) doesn't loop forever.
    reloads = 0
    tries = 30
    offline = 0
    while tries > 0:
        if not discord_runtime.enabled or Plugin.discord_tab is not tab:
            return
        tries -= 1
        if Plugin.evt_handler.loaded:
            return
        try:
            res = await tab.evaluate(_CLIENT_MISSING_JS, wait=True)
            val = (((res or {}).get("result") or {}).get("result") or {}).get("value")
            if val == "offline":
                # Sans limite : le réseau peut revenir bien plus tard (Wi-Fi, VPN).
                if not offline:
                    logger.warning("[launchdiag] Discord injoignable (page d'erreur réseau) → "
                                   "rechargement jusqu'au retour du réseau")
                offline += 1
                tries = 30
                await tab._send_devtools_cmd({"method": "Page.reload", "params": {}}, False)
                await sleep(min(30, 3 * offline))
                continue
            if offline:
                logger.info(f"[launchdiag] Discord de nouveau joignable après {offline} rechargement(s)")
                offline = 0
            if val == "missing" and reloads < 2:
                reloads += 1
                tries = 30
                logger.warning(f"[launchdiag] client absent du document chargé → rechargement ({reloads}/2)")
                await tab._send_devtools_cmd({"method": "Page.reload", "params": {}}, False)
                await sleep(3)
                continue
            await tab.evaluate(_REHANDSHAKE_JS)
        except Exception:
            pass
        await sleep(1)


async def _client_lost(tab: Tab):
    """La page est-elle sans notre client (« missing ») ou sur la page d'erreur
    réseau (« offline ») ? #154. Dans le doute (page occupée, réponse d'une autre
    tâche en cours de lecture) : non, on redemandera au tour suivant."""
    try:
        res = await wait_for(tab.evaluate(_CLIENT_MISSING_JS, wait=True), 5)
        return (((res or {}).get("result") or {}).get("result") or {}).get("value") in ("missing", "offline")
    except Exception:
        return False


async def watchdog(tab: Tab):
    import vesktop
    probes = lost = 0
    recovery = None
    while True:
        await discord_runtime.wait_enabled()
        # `tab.websocket.closed` stays False on a half-broken CDP transport (the
        # "Cannot write to closing transport" case seen when Vesktop dies but the
        # socket lingers in a closing state). And probing the CDP endpoint
        # (vesktop.is_up) n'attrape PAS un restart RAPIDE de Vesktop : le nouveau
        # process ré-expose le port CDP avant la sonde suivante → is_up() reste True
        # alors que NOTRE onglet est mort → jamais ré-injecté → QAM bloqué sur
        # « Initialisation… » (vécu 19/07 après un systemctl restart). On sonde
        # donc l'ONGLET lui-même : un evaluate trivial avec timeout — s'il ne
        # répond plus, l'onglet est mort quel que soit l'état de l'endpoint.
        from asyncio import wait_for
        while not tab.websocket.closed:
            await sleep(3)
            await discord_runtime.wait_enabled()
            try:
                await wait_for(tab.evaluate("1"), 5)
            except Exception:
                logger.info("Discord tab stopped answering (Vesktop restarted or CDP bounced) — treating it as dead.")
                break
            # #154 : un onglet qui répond peut avoir perdu notre client (page
            # rechargée après une veille) ou être resté sur la page d'erreur
            # réseau. Deux constats de suite (~20 s) avant d'agir.
            probes += 1
            if probes % 3 or (recovery is not None and not recovery.done()):
                continue
            lost = lost + 1 if await _client_lost(tab) else 0
            if lost < 2:
                continue
            lost = 0
            logger.warning("[launchdiag] client Steamcord absent de la page Discord → récupération")
            Plugin.evt_handler.reset_stream_state()
            Plugin.evt_handler.loaded = False
            Plugin.evt_handler.state_changed_event.set()
            recovery = create_task(_ensure_handshake(tab))

        await discord_runtime.wait_enabled()
        logger.info("Discord tab websocket is no longer open. Trying to reconnect...")

        try:
            # Only a soft reconnect makes sense if Vesktop is actually alive.
            if await vesktop.is_up():
                # Refermer AVANT de rouvrir : open_websocket() écrase
                # self.client par une ClientSession neuve, et l'ancienne
                # partait à la poubelle sans être fermée — aiohttp le signale
                # ensuite par un « Unclosed client session » en ERROR. Le
                # journal de bastiHST90 (#44) en comptait sept en une soirée,
                # dont la plupart sans rapport avec les notifications : c'est
                # cette boucle-ci, une fuite par reconnexion de Vesktop.
                try:
                    await tab.close_websocket()
                except Exception:
                    pass
                # ensure_open : le keepalive audio a pu rouvrir entre-temps.
                await tab.ensure_open()
                logger.info("Reconnected")
            else:
                break

        except:
            break

    logger.info("Discord has died. Re-initializing...")
    # La page repart de zéro : tout Go Live connu avant la mort est caduc, et la
    # nouvelle page ne pourra JAMAIS en émettre le STREAM_STOP (son ensemble de
    # streams démarre vide). Sans cet oubli, le QAM restait bloqué sur « Arrêter
    # le Go Live » pour un stream qui n'existait plus (31/08).
    try:
        Plugin.evt_handler.reset_stream_state()
    except Exception as e:
        logger.warning(f"reset_stream_state: {e!r}")
    # L'onglet mort est remplacé par initialize() : refermer sa session aiohttp,
    # sinon elle part au ramasse-miettes et aiohttp journalise « Unclosed client
    # session » à chaque relance de Discord (mesuré le 14/11).
    try:
        await wait_for(tab.close_websocket(), 5)
    except Exception:
        pass

    while True:
        try:
            await discord_runtime.wait_enabled()
            await initialize()
            break

        except:
            await sleep(1)


def _suspended_ms():
    """Temps total passé en veille depuis le démarrage, en ms (#140).
    CLOCK_BOOTTIME compte la veille, CLOCK_MONOTONIC non : leur écart ne
    grandit que pendant une mise en veille. 0 là où BOOTTIME n'existe pas."""
    try:
        return int((time.clock_gettime(time.CLOCK_BOOTTIME)
                    - time.clock_gettime(time.CLOCK_MONOTONIC)) * 1000)
    except (AttributeError, OSError):
        return 0


def _running_executables(cap=400):
    """Exécutables en cours, du plus récemment démarré au plus ancien (#41).

    Steam ne connaît que ce QU'IL a lancé : quand Heroic (ou tout autre lanceur)
    démarre un jeu, `Router.MainRunningApp` reste « Heroic » et le jeu enfant est
    invisible. La base `/applications/detectable` de Discord, elle, liste aussi
    les EXÉCUTABLES de chaque jeu — c'est ainsi que le client Discord officiel
    les détecte. On remonte donc les binaires vivants et le client fait le
    rapprochement (il a déjà la base en mémoire).

    On renvoie AUSSI les arguments en .exe : sous Proton/Wine le processus porte
    le nom d'un lanceur Unix, et c'est l'argument qui nomme le jeu.
    L'heure de démarrage vient de /proc/<pid>/stat champ 22 ; elle sert à
    préférer le dernier lancé — donc le jeu plutôt que le lanceur qui l'a ouvert.
    """
    if host.WINDOWS:
        return host.running_programs(cap)
    seen = {}
    try:
        pids = [d for d in os.listdir("/proc") if d.isdigit()]
    except OSError:
        return []
    for pid in pids:
        try:
            with open(f"/proc/{pid}/stat", "rb") as f:
                stat = f.read().decode("utf-8", "replace")
            # comm peut contenir espaces ET parenthèses : couper au DERNIER ')'.
            start = int(stat[stat.rindex(")") + 2:].split()[19])
        except (OSError, ValueError, IndexError):
            continue
        names = []
        try:
            with open(f"/proc/{pid}/cmdline", "rb") as f:
                parts = [a for a in f.read().decode("utf-8", "replace").split("\0") if a]
            if parts:
                names.append(os.path.basename(parts[0]))
                # Le DERNIER argument .exe est le binaire réellement lancé ; ceux
                # d'avant sont des wrappers (proton, wine, steam-launch...).
                exes = [os.path.basename(a) for a in parts if a.lower().endswith(".exe")]
                if exes:
                    names.append(exes[-1])
        except OSError:
            pass
        # Ligne de commande vide = thread NOYAU (kworker, ksoftirqd...). Ils ne
        # peuvent correspondre à aucun jeu et représentaient les deux tiers de la
        # liste : on les écarte plutôt que de les envoyer au client.
        if not names:
            continue
        for n in names:
            if n and (n not in seen or start > seen[n]):
                seen[n] = start
    ordered = sorted(seen.items(), key=lambda kv: kv[1], reverse=True)
    return [n for n, _ in ordered[:cap]]


# ── Envoi de clips vidéo vers Discord (#40) ──────────────────────────────────
# Demandé par @Havok027, qui sortait ses clips vers son téléphone pour les
# reposter. Steam n'aide pas : ses enregistrements vivent en FRAGMENTS
# (gamerecordings/timelines/*.m4s), illisibles tels quels — c'est le clip
# EXPORTÉ par Steam qu'on peut envoyer. On ratisse donc les dossiers où
# atterrissent les vidéos, sans supposer une langue d'interface.
VIDEO_EXTS = (".mp4", ".mkv", ".webm", ".mov", ".m4v")
# Discord ne LIT en ligne que ces conteneurs. Un .mkv se téléverse très bien
# mais arrive en pièce jointe à télécharger, ce qui rate tout l'intérêt d'un
# clip. On remuxe donc les autres vers mp4 avant l'envoi (voir _playable_copy).
DISCORD_PLAYABLE = (".mp4", ".webm", ".mov")
# Discord refuse au-delà de 10 Mio pour un compte sans Nitro. On liste quand
# même les fichiers plus gros : mieux vaut les montrer grisés avec leur taille
# que laisser l'utilisateur croire qu'ils n'existent pas.
DISCORD_UPLOAD_LIMIT = 10 * 1024 * 1024


def _video_dirs():
    home = os.path.expanduser("~")
    out = []
    for rel in ("Videos", "Vidéos", "Vídeos", "Filme", "Video",
                "Downloads", "Téléchargements", "Descargas",
                "Desktop", "Bureau"):
        d = os.path.join(home, rel)
        if os.path.isdir(d):
            out.append(d)
    # Clips exportés par Steam (le dossier n'existe que si on en a exporté).
    import glob
    out += [d for pattern in host.steam_clip_dirs() for d in glob.glob(pattern) if os.path.isdir(d)]
    return out


def _media_env():
    """Env pour ffmpeg/ffprobe, débarrassé de celui de plugin_loader.

    MÊME PIÈGE QUE #38, et je suis retombé dedans : plugin_loader est un binaire
    PyInstaller, il pointe LD_LIBRARY_PATH sur ses libs embarquées, et tout
    enfant en hérite. ffmpeg chargeait alors le libssl du bundle et mourait sur
    « OPENSSL_3.2.0 not found » — donc « impossible d'envoyer ce clip » alors que
    la logique était juste. Les tests isolés ne peuvent PAS l'attraper : ils
    tournent hors de cet environnement.
    """
    import vesktop as _vesktop
    return _vesktop._user_env()


def _send_filename(entry, prepared):
    """Nom lisible pour la pièce jointe Discord.

    Le fichier préparé s'appelle `steamcord-clip_2584270_20260825_073545.mp4.small.mp4`
    — nom interne, double extension : ça part chez le destinataire, autant que
    ce soit présentable. Un clip Steam devient `clip-20260825-073545.mp4`, un
    fichier ordinaire garde SON nom avec la bonne extension finale.
    """
    ext = os.path.splitext(prepared)[1] or ".mp4"
    if os.path.isdir(entry):
        parts = os.path.basename(entry).split("_")      # clip_<appid>_<date>_<heure>
        stamp = "-".join(parts[2:]) if len(parts) >= 4 else parts[-1]
        return f"clip-{stamp}{ext}"
    return os.path.splitext(os.path.basename(entry))[0] + ext


async def _run_ffmpeg(args, timeout=900):
    proc = await create_subprocess_exec("ffmpeg", "-y", "-loglevel", "error", *args,
                                        stdout=DEVNULL, stderr=PIPE, env=_media_env())
    _, err = await wait_for(proc.communicate(), timeout=timeout)
    return proc.returncode, (err or b"").decode("utf-8", "replace")


async def _assemble_steam_clip(clip_dir, out):
    """Reconstruit un mp4 lisible depuis les fragments DASH d'un clip Steam.

    Les fragments se recollent par simple concaténation d'octets — `init` puis
    les `chunk` DANS L'ORDRE NUMÉRIQUE, ce que ne donne PAS un tri lexical dès
    qu'on passe la centaine de fragments. On obtient un flux par piste, qu'on
    mux ensuite sans réencoder.
    """
    import glob, re
    frag = _clip_fragment_dir(clip_dir)
    if not frag:
        return None
    def num(p):
        m = re.search(r"(\d+)\.m4s$", p)
        return int(m.group(1)) if m else 0
    tmp = []
    for idx in (0, 1):
        init = os.path.join(frag, f"init-stream{idx}.m4s")
        chunks = sorted(glob.glob(os.path.join(frag, f"chunk-stream{idx}-*.m4s")), key=num)
        if not os.path.isfile(init) or not chunks:
            continue
        part = out + f".s{idx}.mp4"
        try:
            with open(part, "wb") as w:
                for src in [init] + chunks:
                    with open(src, "rb") as r:
                        while True:
                            b = r.read(1 << 20)
                            if not b:
                                break
                            w.write(b)
        except OSError as e:
            logger.warning(f"assemblage clip: {e!r}")
            return None
        tmp.append(part)
    if not tmp:
        return None
    # Les deux pistes ne commencent PAS forcément à la même seconde : Steam
    # attache l'audio quand il est prêt, et l'écart est inscrit dans le
    # `baseMediaDecodeTime` du premier fragment. Or ffmpeg ramène CHAQUE entrée
    # à zéro, indépendamment des autres : muxées telles quelles, les deux pistes
    # sont réalignées de force et l'écart est perdu — mesuré sur un clip d'ici,
    # 35 ms rendus à l'audio. Quelques images, personne ne le voit ; le jour où
    # Steam attache l'audio des secondes plus tard, le clip envoyé est désynchronisé
    # de bout en bout. On remet donc chaque piste à sa place, relativement à la
    # plus précoce.
    starts = [await _media_start(t) for t in tmp]
    base = min(starts)
    args = []
    for t, start in zip(tmp, starts):
        offset = start - base
        if offset >= 0.001:
            args += ["-itsoffset", f"{offset:.6f}"]
        args += ["-i", t]
    rc, err = await _run_ffmpeg(args + ["-c", "copy", "-movflags", "+faststart", out])
    for t in tmp:
        try:
            os.unlink(t)
        except OSError:
            pass
    if rc == 0 and os.path.isfile(out) and os.path.getsize(out) > 0:
        return out
    logger.warning(f"mux du clip Steam impossible : {err[:200]}")
    return None


async def _media_start(path):
    """Début de la piste en secondes, 0.0 si ffprobe ne dit rien d'exploitable."""
    proc = await create_subprocess_exec(
        "ffprobe", "-v", "error", "-show_entries", "stream=start_time",
        "-of", "csv=p=0", path, stdout=PIPE, stderr=DEVNULL, env=_media_env())
    out, _ = await wait_for(proc.communicate(), timeout=30)
    try:
        return float((out or b"").decode().strip().splitlines()[0].strip().rstrip(","))
    except (ValueError, IndexError):
        return 0.0


async def _media_duration(path):
    proc = await create_subprocess_exec(
        "ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "csv=p=0", path, stdout=PIPE, stderr=DEVNULL, env=_media_env())
    out, _ = await wait_for(proc.communicate(), timeout=30)
    try:
        return float((out or b"").decode().strip())
    except ValueError:
        return 0.0


async def _shrink_to_limit(path, out):
    """Réencode pour tenir sous la limite Discord, ou None si déraisonnable.

    Un clip Steam de 25 s en 1080p pèse ~32 Mio : plus de trois fois la limite.
    Sans cette étape la fonctionnalité ne sert à rien pour de VRAIS clips — ce
    que le fichier de test, une vidéo déjà légère, avait masqué.
    On vise 90 % de la limite pour garder de la marge sur l'entête et l'audio.
    """
    dur = await _media_duration(path)
    if dur <= 0:
        return None
    # Au-delà, l'encodage logiciel (le BC-250 n'a aucun encodeur matériel)
    # prendrait des minutes, et le débit tomberait si bas que l'image serait
    # inregardable. Mieux vaut le dire que produire une bouillie.
    if dur > 600:
        logger.warning(f"clip trop long pour être compressé ({dur:.0f}s)")
        return None
    total_kbps = DISCORD_UPLOAD_LIMIT * 8 / dur / 1000 * 0.90
    video_kbps = int(total_kbps - 128)
    if video_kbps < 400:
        logger.warning(f"débit cible trop bas ({video_kbps} kbps) — compression abandonnée")
        return None
    rc, err = await _run_ffmpeg([
        "-i", path, "-c:v", "libx264", "-preset", "veryfast",
        "-b:v", f"{video_kbps}k", "-maxrate", f"{video_kbps}k",
        "-bufsize", f"{video_kbps * 2}k",
        "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", out])
    if rc == 0 and os.path.isfile(out) and os.path.getsize(out) > 0:
        return out
    logger.warning(f"compression impossible : {err[:200]}")
    return None


async def _playable_copy(path):
    """Rend un chemin lisible EN LIGNE par Discord, ou None si rien à faire.

    Le remuxage (`-c copy`) ne réencode rien : il déplace les mêmes pistes dans
    un conteneur mp4, donc c'est quasi instantané et sans perte — mais il échoue
    si les codecs n'entrent pas dans du mp4 (VP9/Opus d'un enregistrement OBS,
    par exemple). Dans ce cas on renvoie None et l'original part tel quel :
    une pièce jointe à télécharger vaut mieux que pas de clip du tout.
    """
    ext = os.path.splitext(path)[1].lower()
    if ext in DISCORD_PLAYABLE:
        return None
    out = os.path.join(tempfile.gettempdir(),
                       "steamcord-clip-" + os.path.splitext(os.path.basename(path))[0] + ".mp4")
    try:
        rc, err = await _run_ffmpeg(
            ["-i", path, "-c", "copy", "-movflags", "+faststart", out], timeout=120)
        if rc == 0 and os.path.isfile(out) and os.path.getsize(out) > 0:
            return out
        logger.warning("remux mp4 impossible (%s) : %s", os.path.basename(path), err[:200])
    except Exception as e:
        logger.warning(f"remux mp4 impossible: {e!r}")
    try:
        if os.path.exists(out):
            os.unlink(out)
    except OSError:
        pass
    return None


def _steam_clips():
    """[(dossier, appid, taille, mtime)] des clips enregistrés par Steam.

    Un clip Steam n'est PAS un fichier : c'est un dossier `clip_<appid>_<date>/`
    contenant une miniature, une timeline et des fragments DASH
    (`init-stream0.m4s` + `chunk-stream0-*.m4s` pour l'image, `stream1` pour le
    son). Rien n'y est lisible tel quel — d'où l'assemblage dans
    `_assemble_steam_clip`. La v1.27.0 ne listait que de vrais fichiers vidéo,
    donc un clip fraîchement enregistré n'apparaissait nulle part.
    """
    import glob
    out = []
    patterns = [os.path.join(p, "clip_*") for p in host.steam_clip_dirs()]
    for d in (match for pattern in patterns for match in glob.glob(pattern)):
        if not os.path.isdir(d):
            continue
        frags = glob.glob(os.path.join(d, "video", "*", "*.m4s"))
        if not frags:
            continue
        total = 0
        for f in frags:
            try:
                total += os.path.getsize(f)
            except OSError:
                pass
        appid = ""
        base = os.path.basename(d).split("_")
        if len(base) >= 2 and base[1].isdigit():
            appid = base[1]
        try:
            mtime = os.path.getmtime(d)
        except OSError:
            continue
        out.append((d, appid, total, mtime))
    return out


def _clip_fragment_dir(clip_dir):
    """Le sous-dossier `video/fg_*` qui porte réellement les fragments."""
    import glob
    for d in sorted(glob.glob(os.path.join(clip_dir, "video", "*"))):
        if os.path.isdir(d) and glob.glob(os.path.join(d, "init-stream*.m4s")):
            return d
    return None


def _list_videos(cap=40):
    """[(chemin, nom, taille, mtime)] des vidéos, de la plus récente à la plus
    ancienne. Profondeur 2 : assez pour un sous-dossier par jeu, pas assez pour
    parcourir tout un disque de 4 To."""
    found = []
    for root in _video_dirs():
        for dirpath, dirnames, filenames in os.walk(root):
            depth = dirpath[len(root):].count(os.sep)
            if depth >= 2:
                dirnames[:] = []
            for fn in filenames:
                if not fn.lower().endswith(VIDEO_EXTS):
                    continue
                full = os.path.join(dirpath, fn)
                try:
                    st = os.stat(full)
                except OSError:
                    continue
                found.append((full, fn, st.st_size, st.st_mtime))
    found.sort(key=lambda t: t[3], reverse=True)
    return found[:cap]


# Nombre de vérifications de release et délai entre deux. La vérif part quelques
# secondes après le backend, c'est-à-dire souvent AVANT que le réseau soit
# joignable : les journaux de la machine de test montrent trois démarrages sur
# quatre qui meurent sur « Temporary failure in name resolution ». Rien ne
# réessayait, donc le plugin restait sur sa version jusqu'au démarrage
# suivant — qui échouait de la même façon.
UPDATE_CHECK_TRIES = 10
UPDATE_CHECK_DELAY_S = 30


async def _recheck(updater):
    """`updater.check()`, réessayé tant que c'est le réseau qui manque."""
    from asyncio import sleep as _sleep
    info = await updater.check()
    for _ in range(UPDATE_CHECK_TRIES - 1):
        if not info.get("error"):
            break
        await _sleep(UPDATE_CHECK_DELAY_S)
        info = await updater.check()
    return info


def _decky_loader_identity():
    """(pid, start time) of the Decky Loader process this backend runs under, or
    None (not on Linux, or not started by Decky)."""
    import os
    pid = os.getppid()
    for _ in range(8):
        if pid <= 1:
            return None
        try:
            with open(f"/proc/{pid}/cmdline", "rb") as f:
                cmdline = f.read()
            with open(f"/proc/{pid}/stat") as f:
                fields = f.read().rsplit(")", 1)[1].split()
        except (OSError, IndexError):
            return None
        if cmdline.startswith(b"Decky Loader"):
            return pid, fields[19]
        pid = int(fields[1])
    return None


async def _exit_with_decky_loader(log, interval=15):
    """A restart of plugin_loader leaves the old plugin backends running on
    their own (measured 02/11/2026: eight orphans, one growing to 4.5 GB).
    Leave as soon as the Decky Loader that started this backend is gone."""
    import asyncio
    import os
    identity = _decky_loader_identity()
    if identity is None:
        return
    pid, started = identity
    while True:
        await asyncio.sleep(interval)
        try:
            with open(f"/proc/{pid}/stat") as f:
                alive = f.read().rsplit(")", 1)[1].split()[19] == started
        except (OSError, IndexError):
            alive = False
        if not alive:
            log("Decky Loader is gone: stopping this orphaned plugin backend")
            os._exit(0)


class Plugin:
    server = Application()
    cors = aiohttp_cors.setup(
        server,
        defaults={
            origin: aiohttp_cors.ResourceOptions(
                expose_headers=("Content-Type", "Content-Length", "Content-Range"),
                allow_headers=("Range",), allow_methods=("GET",), allow_credentials=False
            ) for origin in ("https://discord.com", "https://canary.discord.com", "https://ptb.discord.com")
        },
    )
    evt_handler = EventHandler()
    last_ws: WebSocketResponse = None
    discord_tab = None
    # Routage audio par-application (PipeWire) : None = auto (suit le système).
    _audio_out = None
    _audio_in = None
    # Réglages micro voulus par l'user (noise/echo/AGC). Persistés côté plugin
    # et ré-assertés à chaque login du client : la persistance interne de
    # Discord se perd sur certains setups → retour aux défauts (issue #14).
    _mic_prefs = {}
    _AUDIO_CFG = host.settings_file("steamcord-audio.json")
    # ── Partage audio du jeu (voir section "Partage AUDIO du jeu") ──
    _ga_active = False
    # Traitement audio (Krisp/bruit/écho/gain) mis en pause pendant le partage du
    # son du jeu — dict des réglages du user, ou None si on n'y touche pas.
    _ga_mic_saved = None
    _ga_modules = []          # ids des modules pactl chargés (ordre de chargement)
    _ga_loop_mod = {}         # branche ("voice"/"game") -> id du module loopback
    _ga_real_sink = None      # vraie sortie à restaurer au stop
    _ga_real_source = None    # source par défaut à restaurer au stop
    _ga_vol = {"voice": 100, "game": 60}
    # Équilibre Jeu ↔ Discord de CE QUE L'ON ENTEND (0 = tout jeu, 50 = les deux à
    # 100 %, 100 = tout Discord). Voir _apply_chat_mix.
    _chat_mix = 50
    _chat_mix_enabled = True
    _chat_mix_lock = None
    _mix_touched = {}          # sink-inputs dont on a changé le volume
    # #96 : par APPLICATION, le volume qu'on a appliqué et celui d'origine.
    # WirePlumber mémorise le dernier volume d'une application et le redonne à
    # son PROCHAIN flux : sans cette mémoire, Steamcord prenait ce volume déjà
    # réduit pour une nouvelle référence et le réduisait encore (100→50→25→12→6 %
    # pour Edge chez arsaban), et rien ne le remettait après l'appel.
    _mix_apps = None           # {clé appli: {"applied", "original", "restore"}}
    _MIX_APPS_CFG = host.settings_file("steamcord-chatmix-apps.json")


    @classmethod
    async def _initialize_until_up(cls):
        # CEF (SharedJSContext) can disconnect/reload during startup, which throws
        # mid-evaluate and would otherwise kill _main permanently (watchdog never
        # starts). Retry until the Discord tab is successfully created.
        while True:
            try:
                await initialize()
                break
            except Exception as e:
                # stand-alone : sans backend Vesktop (ni flatpak ni natif), inutile
                # de marteler toutes les 2 s — on re-teste calmement (self-heal dès
                # que le user installe flatpak ou le paquet vesktop).
                import vesktop
                if vesktop.backend() is None or vesktop.install_failures > 0:
                    # aucun backend, OU flatpak dispo mais l'install Vesktop échoue
                    # (hors-ligne/flathub bloqué) — marteler toutes les 2 s ne sert
                    # à rien, on re-teste calmement (self-heal au retour du réseau).
                    logger.warning("initialize(): no usable Vesktop backend "
                                   f"(install_failures={vesktop.install_failures}) "
                                   "— retrying in 15s")
                    await sleep(15)
                else:
                    # Message court : le repr d'une erreur de décodage emporte tout
                    # le script injecté (~250 Ko), et toutes les 2 s il gonflait le
                    # journal de centaines de Mo (relevé sur Windows par
                    # @SilvertongueRED).
                    msg = repr(e)
                    if len(msg) > 400:
                        msg = msg[:400] + "…"
                    logger.warning(f"initialize() failed ({msg}); retrying in 2s")
                    await sleep(2)
        logger.info("Discord initialized")

    @classmethod
    async def _start_linux_helpers(cls):
        """GStreamer relay (gst_webrtc.py) and ScreenCast portal (portal_shim.py)."""
        # Use the SYSTEM GStreamer (1.26+). The original Deckcord bundled GStreamer in
        # bin/, but this fork never shipped it — pointing at a nonexistent bin/ broke the
        # subprocess silently. Inherit the user environment so PATH/HOME/typelibs
        # resolve, and only override what's needed for hw encode + pipewire/pulse access.
        # Le plugin GStreamer `nice` (ICE, requis par webrtcbin) n'est PAS dans l'image
        # Bazzite de base → webrtcbin échouait à construire le pipeline VP8 ("missing
        # plug-in") et getDisplayMedia se bloquait. On embarque libgstnice.so et on
        # l'ajoute au GST_PLUGIN_PATH (pas d'install système / pas de reboot).
        # Decky APLATIT defaults/ dans la racine du plugin à l'installation : le
        # dossier vendoré arrive en <plugin>/gst-plugins, et <plugin>/defaults/
        # n'existe PAS dans une install réelle (il n'existe que sur un deploy dev).
        # Ne viser que defaults/ pointait donc GST_PLUGIN_PATH sur un dossier
        # inexistant → libgstnice.so jamais chargé → webrtcbin sans ICE → « could
        # not link queueN to send … missing a plug-in » et getDesktopSource qui
        # expire (#42). On passe les DEUX chemins, ceux qui existent.
        gst_plugins_dir = os.pathsep.join(
            str(_p)
            for _p in (
                Path(DECKY_PLUGIN_DIR) / "gst-plugins",
                Path(DECKY_PLUGIN_DIR) / "defaults" / "gst-plugins",
            )
            if _p.is_dir()
        )
        # #38 : partir de _user_env() et NON de os.environ. plugin_loader est un
        # binaire PyInstaller : il exporte LD_LIBRARY_PATH/LD_PRELOAD vers ses libs
        # embarquées (/tmp/_MEI...). Le GStreamer SYSTÈME lancé ici héritait de ces
        # variables et chargeait le libcrypto du bundle → « OPENSSL_3.4.0 not found »,
        # donc pas de pipeline et un Go Live sans image (invisible sur Bazzite, dont
        # les libs système sont compatibles ; fatal sur SteamOS). _user_env() fait
        # déjà ce nettoyage — le shim s'en servait, ce lancement-ci l'avait manqué.
        # Il dérive aussi XDG_RUNTIME_DIR/DBUS du vrai uid, ce que os.environ.get
        # ne garantissait pas (le backend hérite du /run/user/0 de plugin_loader).
        import vesktop as _vesktop
        gst_env = {
            **_vesktop._user_env(),
            "GST_VAAPI_ALL_DRIVERS": "1",
            "LIBVA_DRIVER_NAME": "radeonsi",
            "GST_PLUGIN_PATH": gst_plugins_dir + os.pathsep + os.environ.get("GST_PLUGIN_PATH", ""),
            "STEAMCORD_WS_KEY": LOCAL_KEY,
        }
        # Réutilisé par le feeder webcam virtuelle (gst_camera.py).
        cls._gst_env = gst_env
        # Auto-install des dépendances du partage d'écran (self-contained sur toute
        # BC-250 fraîche) AVANT de lancer gst_webrtc.py.
        await cls._ensure_screenshare_deps()
        # Tuer un gst_webrtc.py orphelin (restart de plugin_loader ne tue pas toujours
        # l'enfant → port 65124 "address already in use"). Puis laisser le port se libérer.
        try:
            import vesktop
            vesktop.proc_kill("gst_webrtc.py")
            await sleep(1)
        except Exception:
            pass
        cls.webrtc_server = await create_subprocess_exec(
            sys_python(),
            str(Path(DECKY_PLUGIN_DIR) / "gst_webrtc.py"),
            env=gst_env,
            stdout=PIPE,
            stderr=PIPE,
        )
        create_task(stream_watcher(cls.webrtc_server.stdout))
        create_task(stream_watcher(cls.webrtc_server.stderr, True))
        # Portail ScreenCast pour gamescope (portal_shim.py) : rend le Go Live
        # NATIF fonctionnel en mode jeu (getDisplayMedia → notre portail → node
        # PipeWire gamescope), sans caméra virtuelle ni relais WebRTC local.
        # Tourne sous le python SYSTÈME (pas de gi requis — dbus_next est
        # vendoré dans py_modules, passé via PYTHONPATH).
        try:
            vesktop.proc_kill("portal_shim.py")
        except Exception:
            pass
        _shim = Path(DECKY_PLUGIN_DIR) / "portal_shim.py"
        if not _shim.exists():
            _shim = Path(DECKY_PLUGIN_DIR) / "defaults" / "portal_shim.py"
        shim_env = {
            **vesktop._user_env(),
            "PYTHONPATH": str(Path(DECKY_PLUGIN_DIR) / "py_modules"),
        }
        cls.portal_shim = await create_subprocess_exec(
            sys_python(), str(_shim), env=shim_env, stdout=PIPE, stderr=PIPE,
        )
        create_task(stream_watcher(cls.portal_shim.stdout, prefix="[portal]"))
        create_task(stream_watcher(cls.portal_shim.stderr, True, prefix="[portal]"))

    @classmethod
    async def _main(cls):
        logger.info("Starting Steamcord backend")
        create_task(_exit_with_decky_loader(logger.warning))
        # Settings ▸ Proxy : le pont local démarre AVANT tout le reste, sinon la
        # première vérification de mise à jour, le QR login et le téléchargement
        # de Vesktop partent en direct pendant que Discord, lui, passera par le
        # proxy. Ne bloque jamais le démarrage (réglage invalide, proxy coupé).
        try:
            from discord_client import netproxy
            cfg = netproxy.load()
            if netproxy.is_active(cfg):
                await netproxy.ensure_bridge(cfg)
                logger.info(f"[proxy] actif: {netproxy.describe(cfg)}")
        except Exception as e:
            logger.warning(f"[proxy] démarrage du pont impossible: {e!r}")
        # Fenêtre d'overlay orpheline : après un rechargement du backend
        # (mise à jour, déploiement) l'ancien overlay.py survit, mais
        # _overlay_proc repart à None → plus aucune écriture de l'état, et
        # l'overlay reste affiché avec un roster figé (mesuré 06/10 : fenêtre
        # de 08:17, état gelé à 08:19, un membre arrivé ensuite jamais montré).
        # Les interrupteurs d'overlay repartent éteints : rien ne doit rester.
        try:
            import vesktop, signal as _sig
            # Filtre strict : un python qui exécute overlay.py avec SES
            # arguments. Le seul motif « game_overlay/overlay.py » tuait aussi
            # tout terminal ou éditeur dont la commande le contient (vécu 06/10).
            pids = vesktop.proc_pids(comm=r"python3?(\.\d+)?",
                                     cmdline=r"game_overlay/overlay\.py --state-dir")
            for pid in pids:
                try:
                    os.kill(pid, _sig.SIGTERM)
                except OSError:
                    pass
            if pids:
                logger.info("[overlay] fenêtre orpheline d'avant le rechargement fermée")
        except Exception as e:
            logger.warning(f"[overlay] nettoyage orphelin: {e!r}")
        # Discord coupé par l'interrupteur On/Off (#82) : il le reste après un
        # redémarrage. initialize() attendrait la reprise, donc il part en
        # tâche de fond pour que le reste du backend démarre quand même.
        if cls._voice_env_cfg().get("discord_off") is True:
            logger.info("[runtime] Discord left off by the user — not starting Vesktop")
            await discord_runtime.pause()
            cls.evt_handler.discord_enabled = False
            try:
                import vesktop
                await wait_for(vesktop.stop_managed(), 15)
            except Exception as e:
                logger.warning(f"[runtime] stopping Vesktop at startup: {e!r}")
            create_task(cls._initialize_until_up())
        else:
            await cls._initialize_until_up()

        cls.server.add_routes(
            [
                get("/openkb", cls._openkb),
                get("/voice_render", cls._voice_render),
                get("/voice_hide", cls._voice_hide),
                get("/socket", cls._websocket_handler),
                get("/clip", cls._serve_clip),
                get("/pov_feed", cls._pov_feed),
            ]
        )
        cls.evt_handler.on_pov_chunk = cls._on_pov_chunk
        for r in list(cls.server.router.routes()):
            if r.resource.canonical == "/clip":
                cls.cors.add(r)

        cls.runner = AppRunner(cls.server, access_log=None)
        await cls.runner.setup()
        logger.info("Starting server.")
        await TCPSite(cls.runner, "127.0.0.1", 65123).start()

        # Same failure mode as initialize() above: while the Steam UI is still
        # (re)starting, CEF answers /json but SharedJSContext is not in the tab
        # list yet — a one-shot lookup here killed _main (QAM showed the raw
        # Python exception).
        while True:
            try:
                cls.shared_js_tab = await get_tab("SharedJSContext")
                break
            except ValueError:
                logger.warning("SharedJSContext tab not up yet — retrying in 3s")
                await sleep(3)
        await cls.shared_js_tab.open_websocket()
        create_task(cls._notification_dispatcher())

        if host.WINDOWS:
            logger.info("[host] Windows: GStreamer relay, ScreenCast portal and PipeWire helpers not started")
        else:
            await cls._start_linux_helpers()
        create_task(cls._remote_auth_watcher())
        create_task(cls._autoupdate_check())
        cls._load_audio_cfg()
        cls.evt_handler.on_logged_in = cls._on_logged_in
        cls.evt_handler.account_names = (await cls.get_open_view())["names"] == "account"
        cls.evt_handler.on_own_stream_stop = cls._golive_ended
        cls.evt_handler.on_golive_wait = cls._golive_wait_toast
        create_task(cls.apply_stream_prefs())
        create_task(cls._account_watcher())
        if not host.WINDOWS:
            create_task(cls._audio_keepalive())
            create_task(cls._audio_routing_watcher())
            create_task(cls._chat_mix_event_watcher())
            create_task(cls._screen_diag())
            create_task(cls._ga_boot_cleanup())
            # Lecteur clavier/souris du raccourci vocal — no-op tant qu'aucun binding
            # clavier/souris n'existe (aucun fd ouvert, donc rien à payer).
            create_task(cls._input_refresh())
            create_task(cls._input_watchdog())
            create_task(cls._desktop_off_watch())

        async for state in cls.evt_handler.yield_new_state():
            await emit("state", state)
            # Overlays in-game : miroir du state (roster/parole) + réalignement
            # des relais POV — seulement quand la fenêtre overlay tourne.
            await cls._sync_overlay_state(state)

    @classmethod
    async def _account_watcher(cls):
        """Multi-sessions : un profil Discord (Vesktop) par compte Steam. Quand
        le compte Steam actif change (changement d'utilisateur sur la console),
        vesktop.launch() détecte le désaccord de profil, arrête l'unité et
        relance sur le bon profil ; le watchdog ré-injecte ensuite le client
        tout seul dès que le CDP rebondit."""
        import vesktop
        last = vesktop.steam_account_id()
        # Premier démarrage multi-sessions : l'instance qui tourne n'a aucun
        # profil enregistré. On l'adopte/relance TOUT DE SUITE, pendant que le
        # compte Steam actif est forcément celui de la session Discord actuelle
        # — adopter plus tard risquerait d'attribuer la session du proprio au
        # compte d'un autre (ex. la copine se connecte la première).
        try:
            if (vesktop._recorded_account() != last
                    and await vesktop._unit_active(vesktop.VESKTOP_UNIT)):
                logger.info(f"[multisession] instance sans profil → adoption "
                            f"par le compte {last} + relance")
                await discord_runtime.run_start(vesktop.launch)
        except Exception as e:
            logger.warning(f"[multisession] adoption initiale: {e!r}")
        while True:
            # 5 s : deux petits fichiers lus, coût négligeable — et la détection
            # est la seule part compressible du temps de bascule (le reste =
            # redémarrage Vesktop + chargement Discord, ~15-30 s incompressibles).
            await sleep(5)
            await discord_runtime.wait_enabled()
            try:
                acc = vesktop.steam_account_id()
                if acc != last:
                    logger.info(f"[multisession] compte Steam actif {last} → {acc}")
                    last = acc
                    # Purger l'état Discord AVANT la relance : le nouveau profil
                    # appartient à quelqu'un d'autre. Sans ça, logged_in restait
                    # True → le LOADED du profil vierge ne démarrait jamais le QR
                    # et le QAM affichait encore l'ancien compte (vu en live).
                    # _logout relance aussi remote_auth (QR) ; si le nouveau
                    # profil est déjà loggé, CONNECTION_OPEN reprendra la main.
                    await cls.evt_handler._logout({})
                    cls.evt_handler.state_changed_event.set()
                    await discord_runtime.run_start(vesktop.launch)
            except Exception as e:
                logger.warning(f"[multisession] account watcher: {e!r}")

    @classmethod
    async def _audio_keepalive(cls):
        # ROOT CAUSE of "I can't hear anyone": Chromium's autoplay policy keeps
        # AudioContexts suspended in the hidden Discord BrowserView because it never
        # receives a user gesture. A page-side resume() doesn't count. Resuming via a
        # CDP eval with userGesture=True simulates a real activation and unblocks the
        # audio output (a "Chromium / Playback" sink-input then appears on the default
        # sink, which follows headphones/HDMI automatically). Re-assert periodically
        # because Discord spins up new contexts when (re)joining a voice call.
        js = """(() => {
          try {
            let resumed = 0, states = [];
            const me = window.__scCompat?.store('MediaEngineStore')?.getMediaEngine?.();
            const ctxs = [];
            if (me?.audioContext) ctxs.push(me.audioContext);
            if (window.__sc_extra_ctx) ctxs.push(window.__sc_extra_ctx);
            for (const c of ctxs) {
              states.push(c.state);
              if (c.state === 'suspended') { c.resume(); resumed++; }
            }
            return 'resumed=' + resumed + ' states=' + JSON.stringify(states);
          } catch (e) { return 'err:' + e.message; }
        })()"""
        while True:
            await discord_runtime.wait_enabled()
            try:
                tab = getattr(cls, "discord_tab", None)
                if tab is not None:
                    await tab.ensure_open()
                    res = await tab.evaluate(js, wait=True, user_gesture=True)
                    val = (((res or {}).get("result") or {}).get("result") or {}).get("value")
                    if val and "resumed=0" not in val:
                        logger.info(f"[audio] keepalive: {val}")
            except Exception as e:
                logger.debug(f"[audio] keepalive error: {e}")
            await sleep(4)

    @classmethod
    async def _remote_auth_watcher(cls):
        # Remote auth is now handled entirely in steamcord_client.js
        # This task is kept as a no-op for compatibility
        while True:
            await sleep(3600)

    @classmethod
    async def _toast(cls, title, body, urgent=False):
        """`urgent` : affiché même pendant un live (mode streamer). Réservé aux
        avis sur le partage en cours, sans rien de privé : retenus jusqu'à la
        fin, ils arrivaient trop tard pour servir (#144)."""
        try:
            # On passe par le dispatcher du frontend (notify.ts) : il fabrique un
            # persona factice à partir du titre, donc la notif s'affiche au nom
            # « Steamcord » avec le logo Discord, comme les notifs de messages.
            # Sans ça on retombait sur DisplayClientNotification avec le SteamID
            # de l'utilisateur COURANT → la notif portait son pseudo et son
            # avatar Steam, comme s'il se l'était envoyée (retour user).
            payload = dumps({"title": title, "body": body, "kind": "plugin", "urgent": urgent})
            payload = payload.replace("\\", "\\\\").replace("'", "\\'")
            await cls.shared_js_tab.ensure_open()
            await cls.shared_js_tab.evaluate(
                "(()=>{const p=JSON.parse('" + payload + "');"
                "const S=window.STEAMCORD;"
                "if(S&&S.dispatchNotification){S.dispatchNotification(p);return;}"
                # Repli si le frontend n'est pas encore monté : ancien chemin brut
                # (API native Steam ; le toaster Decky, lui, crée des notifs sans
                # `notification_type` qui ne popent pas ET font planter le panneau
                # de notifs Steam sur ce build).
                "const o={title:p.title,body:p.body,state:'active'};"
                "const A=window.App;o.steamid=A&&A.GetCurrentUser&&A.GetCurrentUser()?A.GetCurrentUser().strSteamID:'';"
                "window.SteamClient&&window.SteamClient.ClientNotifications&&"
                "window.SteamClient.ClientNotifications.DisplayClientNotification(1,JSON.stringify(o),function(){});})()"
            )
        except Exception as e:
            logger.debug(f"toast failed: {e}")

    @classmethod
    async def _autoupdate_check(cls):
        # Vérification non bloquante au démarrage. Une maj disponible est TOUJOURS
        # notifiée (avant, le toast n'existait que si l'auto-update était off, or
        # il était on par défaut → l'utilisateur n'était jamais prévenu, il voyait
        # juste une install se déclencher ou échouer).
        try:
            info = await _recheck(updater)
            if not info.get("update_available"):
                return
            # Toasts en ANGLAIS : même règle que le script v4l2 — ils partent
            # chez tous les users, quelle que soit la langue du QAM.
            await cls._toast(
                "Steamcord",
                f"Update {info['latest']} available — install it from the Quick Access Menu",
            )
            if not updater.is_autoupdate_enabled():
                logger.info(
                    f"[updater] {info['latest']} available (have {info['current']}); "
                    "autoupdate off — notifying only"
                )
                return
            logger.info(
                f"[updater] {info['latest']} available (have {info['current']}); auto-applying"
            )
            # ⛔ On NE délègue PLUS à `utilities/install_plugin`. C'est la route
            # du Store Decky : elle décompresse, puis déclare l'install à
            # plugins.deckbrew.xyz — qui ne connaît pas nos plugins, puisqu'on a
            # choisi de ne pas y être. 404, et la suite ne s'exécute pas :
            # fichiers écrits, plugin JAMAIS rechargé, et une modale « Mise à
            # jour en cours » figée en travers de l'interface Steam. Mesuré le
            # 13/09 sur BC250-Toolkit, journal du loader à l'appui.
            #
            # On applique donc nous-mêmes. Le dossier du plugin est à root, mais
            # les fichiers dedans nous appartiennent (sauf plugin.json) :
            # l'updater trie ce qu'il peut écrire AVANT de commencer, au lieu de
            # s'arrêter au milieu en laissant un plugin à moitié à jour.
            #
            # apply() renvoie un dict {"ok": bool, "error"?} — un simple `if` était
            # toujours vrai (dict non vide), donc un échec toastait « installée » et
            # redémarrait le loader pour rien.
            res = await updater.apply(info["url"])
            if res.get("ok"):
                if updater.restart_loader():
                    await cls._toast("Steamcord", "Update installed — reloading…")
                    await sleep(2)
                    return
                # Le redémarrage est REFUSÉ à tout plugin non root (mesuré le
                # 22/09). L'ancien toast annonçait un rechargement qui n'arrivait
                # jamais ; la mise à jour est bien posée sur le disque, mais elle
                # ne prendra effet qu'au prochain démarrage de Steam. On le dit.
                logger.info(
                    f"[updater] {info['latest']} written to disk; loader restart "
                    "refused (plugin is not root) — the panel asks the loader to reload"
                )
                # Le panneau, lui, peut demander ce rechargement au loader : il
                # le fait dès qu'il est chargé (get_reload_pending), ou tout de
                # suite s'il l'est déjà.
                await emit("reload_pending", {"version": info["latest"]})
                await cls._toast("Steamcord", f"Update {info['latest']} installed — reloading…")
                return
            # Les DEUX chemins ont échoué. Le toast disait « Update failed: <errno> »
            # et s'arrêtait là : l'utilisateur n'avait aucun moyen de savoir que la
            # seule issue est une install manuelle, et l'échec ne se reproduisait
            # plus avant le prochain démarrage. Les logs de ZyreonX (#42) montrent
            # trois sessions de suite passées en 1.30.0 pour cette raison exacte,
            # pendant qu'on lui demandait de tester une 1.31.
            logger.warning(
                f"[updater] les deux chemins ont échoué ({res.get('error', '?')}) — "
                "install manuelle requise (Developer Mode → Install plugin from URL)"
            )
            await cls._toast(
                "Steamcord",
                f"Update to {info['latest']} could not be applied automatically. "
                "Install it from Decky → Developer → Install plugin from URL.",
            )
        except Exception as e:
            logger.warning(f"[updater] auto-check error: {e}")

    @classmethod
    async def check_update(cls):
        return await updater.check()

    @classmethod
    async def get_version(cls):
        return updater.get_current_version()

    @classmethod
    async def get_reload_pending(cls):
        """Fichiers d'une autre version que le code chargé : le panneau demande
        au loader (root) de recharger le plugin, ce que ce backend ne peut pas."""
        installed = updater.get_current_version()
        return {"running": RUNNING_VERSION, "installed": installed,
                "pending": installed != "0.0.0" and installed != RUNNING_VERSION}

    @classmethod
    async def apply_update(cls, url):
        res = await updater.apply(url)
        # Écrire les fichiers ne suffit pas, encore faut-il RECHARGER — et on ne
        # redémarre plus plugin_loader d'ici. D'abord parce que ce backend n'en a
        # pas le droit (voir restart_loader : bibliothèques du bundle PyInstaller
        # puis polkit), ensuite parce que ce serait démesuré : ça relance TOUS les
        # plugins. Le frontend, lui, peut demander au loader de recharger CE
        # plugin seul. On ne toaste donc plus « reloading… », ce qui était faux.
        return res

    @classmethod
    async def get_autoupdate(cls):
        return updater.is_autoupdate_enabled()

    @classmethod
    async def set_autoupdate(cls, enabled):
        return updater.set_autoupdate_enabled(enabled)

    @classmethod
    async def _openkb(cls, request):
        if not local_key_ok(request):
            return Response(status=403, text="forbidden")
        await cls.shared_js_tab.ensure_open()
        await setOSK(cls.shared_js_tab, True)
        logger.info("Setting discord visibility to true")
        return Response(text="OK")

    # Déclaré au niveau CLASSE : l'onglet n'est affecté qu'à l'initialisation, or
    # le client appelle /voice_render dès qu'il ouvre sa connexion vocale — c'est-
    # à-dire potentiellement AVANT. On tombait alors sur « type object 'Plugin' has
    # no attribute 'shared_js_tab' » (vu le 31/08 chez le user), et comme cet appel
    # est ce qui dé-occulte la BrowserView, son échec laisse Chromium geler la
    # négociation WebRTC : la voix peut rester bloquée en DTLS_CONNECTING.
    shared_js_tab = None

    @classmethod
    async def _await_shared_tab(cls, tries=40, delay=0.25):
        """L'onglet SharedJSContext dès qu'il existe, ou None au bout de
        `tries * delay` secondes. Compté en tours : `time` n'est pas importé
        dans ce module et ce n'est pas la place pour l'y ajouter."""
        for _ in range(tries):
            if cls.shared_js_tab is not None:
                return cls.shared_js_tab
            await sleep(delay)
        return cls.shared_js_tab

    @classmethod
    async def _voice_render(cls, request):
        if not local_key_ok(request):
            return Response(status=403, text="forbidden")
        # Chromium freezes WebRTC in the occluded (hidden) BrowserView, so the voice
        # connection stalls forever at DTLS_CONNECTING. Rendering the view (even 1×1)
        # un-backgrounds the renderer so the handshake completes. The JS calls this
        # while the voice connection is establishing, then /voice_hide once connected.
        try:
            if await cls._await_shared_tab() is None:
                logger.warning("voice_render: SharedJSContext toujours absent "
                               "après 10s — BrowserView non dé-occultée")
                return Response(text="OK")
            from tab_utils.steam_view import set_voice_view
            cls._steam_view_supported = await set_voice_view(cls.shared_js_tab, True)
        except Exception as e:
            logger.warning(f"voice_render failed: {e}")
        return Response(text="OK")

    @classmethod
    async def _voice_hide(cls, request):
        if not local_key_ok(request):
            return Response(status=403, text="forbidden")
        try:
            if cls.shared_js_tab is None:
                return Response(text="OK")
            from tab_utils.steam_view import set_voice_view
            cls._steam_view_supported = await set_voice_view(cls.shared_js_tab, False)
        except Exception as e:
            logger.warning(f"voice_hide failed: {e}")
        return Response(text="OK")

    @classmethod
    async def _websocket_handler(cls, request):
        if not local_key_ok(request):
            logger.warning("[ws] connexion refusée : clé locale absente ou fausse")
            from aiohttp.web import Response as _Resp
            return _Resp(status=403)
        logger.info("Received websocket connection!")
        # #114 : plus de taille illimitée. 64 Mio couvrent largement les plus
        # gros messages du client (captures et fragments vidéo en base64).
        ws = WebSocketResponse(max_msg_size=64 * 1024 * 1024)
        await ws.prepare(request)
        # Re-pousser le Rich Presence (issue #11) au client fraîchement (re)connecté
        # — petit délai le temps que son écouteur de messages et les stores Flux
        # soient posés. Fire-and-forget : un échec ne doit pas tuer la connexion.
        if cls._rpc_game and cls._rpc_pref():
            async def _replay_rpc():
                await sleep(2)
                try:
                    await cls.evt_handler.send_client(
                        await cls._rpc_payload())
                except Exception:
                    pass
            create_task(_replay_rpc())

        # Le patch qui tait le son de message de Discord vit DANS la page : un
        # Vesktop relancé (bascule bureau↔gamemode, recovery) revient sans lui.
        # On le repose à chaque connexion, avec le même délai que le RPC le temps
        # que l'écouteur du client soit en place.
        async def _replay_notif_sound():
            await sleep(2)
            await cls._push_notif_sound()
        create_task(_replay_notif_sound())
        await cls.evt_handler.main(ws)
        return ws

    @classmethod
    async def _notification_dispatcher(cls):
        async for notification in cls.evt_handler.yield_notification():
            if (notification.get("kind") in ("stream_start", "camera_start")
                    and cls._load_overlay_settings()["voice"].get("video_notifications", True) is False):
                continue
            logger.info("Dispatching notification")
            payload = dumps(
                {
                    "title": notification["title"],
                    "body": notification["body"],
                    "kind": notification.get("kind", ""),
                    "icon": notification.get("icon", ""),
                    "channel_id": notification.get("channel_id", ""),
                    "channel_name": notification.get("channel_name", ""),
                    "message_id": notification.get("message_id", ""),
                    # #137 : sans l'auteur du partage, le frontend ne pose pas
                    # d'action de clic sur « a commencé un stream ».
                    "user_id": notification.get("user_id", ""),
                }
            )
            # payload (json.dumps ASCII) est une expression JS valide telle quelle.
            # SURTOUT PAS JSON.parse('{payload}') : une apostrophe dans le message
            # (« j'arrive ») cassait l'éval → notification silencieusement perdue.
            js = f"window.STEAMCORD.dispatchNotification({payload});"
            # Après un restart de Steam, le transport CDP peut être mort sans que
            # ws.closed le dise (« Cannot write to closing transport ») : retry en
            # rouvrant le tab, et la boucle NE MEURT JAMAIS — une notif ratée ne
            # doit pas tuer toutes les suivantes (c'est exactement ce qui arrivait).
            for attempt in range(3):
                try:
                    if attempt == 0:
                        await cls.shared_js_tab.ensure_open()
                    else:
                        # Refermer l'ancien AVANT de le remplacer : open_websocket()
                        # crée une aiohttp ClientSession, et l'abandonner telle
                        # quelle laissait aiohttp journaliser « Unclosed client
                        # session » en ERROR une seconde après chaque échec —
                        # une fuite de connexion à chaque reconnexion (#44).
                        old_tab = cls.shared_js_tab
                        if old_tab is not None:
                            try:
                                await old_tab.close_websocket()
                            except Exception:
                                pass
                        cls.shared_js_tab = await get_tab("SharedJSContext")
                        await cls.shared_js_tab.open_websocket()
                    await cls.shared_js_tab.evaluate(js)
                    break
                except Exception as e:
                    # Une socket MORTE ne guérit pas en attendant : le journal de
                    # bastiHST90 (#44) montre que la 1re notification après une
                    # longue inactivité échoue TOUJOURS sur « Cannot write to
                    # closing transport », puis passe à la tentative suivante,
                    # et que les notifications rapprochées ne échouent jamais.
                    # C'est notre websocket CDP qui s'éteint faute d'usage.
                    # Attendre une seconde ne servait qu'à retarder la notif.
                    dead = isinstance(e, (ConnectionResetError, ConnectionError)) \
                        or "closing transport" in str(e) or "closed" in str(e).lower()
                    logger.warning(f"notification dispatch attempt {attempt + 1}/3 failed: {e!r}"
                                   + (" — socket morte, reconnexion immédiate" if dead else ""))
                    if not dead:
                        await sleep(1)

    # ── Vue à l'ouverture (#43) ───────────────────────────────────────────────
    # Le frontend la range dans le localStorage de Steam. moi952 la voit revenir
    # à Vocal + Serveurs après un redémarrage — non reproduit ici (le stockage
    # survit), mais ce stockage peut être vidé sans que le plugin le sache. Copie
    # de secours dans un fichier : le frontend s'en sert si sa clé a disparu.
    _VIEW_CFG = host.settings_file("steamcord-view.json")
    _VIEW_TOPS = ("voice", "text")
    _VIEW_SRCS = ("servers", "dms")
    # Ce que l'icône Steamcord ouvre : le panneau, ou la vue agrandie (20/09).
    _VIEW_BIGS = ("qam", "big")
    # Entrée « Steamcord » du menu Steam (#86). Sa copie fichier fait foi : en
    # mode Jeu, Steam peut s'arrêter sans écrire son localStorage sur le disque,
    # et l'interrupteur revenait alors à son ancienne valeur au redémarrage.
    _VIEW_MENUS = ("on", "off")
    # Nom des gens dans les MP et les appels (#148) : nom affiché ou identifiant.
    _VIEW_NAMES = ("display", "account")
    # Plancher de l'opacité du voile (#52) : en dessous, l'UI Steam et le jeu
    # transparaissent au point de rendre la vue illisible.
    _VEIL_MIN = 60

    @classmethod
    async def get_open_view(cls):
        from json import load as _load
        try:
            with open(cls._VIEW_CFG, encoding="utf-8") as f:
                cfg = _load(f)
            if not isinstance(cfg, dict):
                cfg = {}
        except Exception:
            cfg = {}
        veil = cfg.get("veil")
        return {
            "top": cfg.get("top") if cfg.get("top") in cls._VIEW_TOPS else None,
            "src": cfg.get("src") if cfg.get("src") in cls._VIEW_SRCS else None,
            "big": cfg.get("big") if cfg.get("big") in cls._VIEW_BIGS else None,
            "menu": cfg.get("menu") if cfg.get("menu") in cls._VIEW_MENUS else None,
            "names": cfg.get("names") if cfg.get("names") in cls._VIEW_NAMES else None,
            # Opacité du voile en pourcent (#52). Bornée ici aussi : ce fichier
            # est éditable à la main, et un 0 y ferait disparaître le fond.
            "veil": veil if isinstance(veil, int) and cls._VEIL_MIN <= veil <= 100 else None,
        }

    @classmethod
    async def set_open_view(cls, top=None, src=None, big=None, veil=None, menu=None, names=None):
        """Chaque valeur se pose seule : le front envoie celle qui change."""
        from json import dump as _dump
        cfg = {k: v for k, v in (await cls.get_open_view()).items() if v is not None}
        for key, val, allowed in (("top", top, cls._VIEW_TOPS), ("src", src, cls._VIEW_SRCS),
                                  ("big", big, cls._VIEW_BIGS), ("menu", menu, cls._VIEW_MENUS),
                                  ("names", names, cls._VIEW_NAMES)):
            if val is None:
                continue
            if val not in allowed:
                return {"ok": False, "error": f"valeur inconnue: {val}"}
            cfg[key] = val
        if veil is not None:
            try:
                veil = int(veil)
            except (TypeError, ValueError):
                return {"ok": False, "error": f"valeur inconnue: {veil}"}
            if not cls._VEIL_MIN <= veil <= 100:
                return {"ok": False, "error": f"opacité hors bornes: {veil}"}
            cfg["veil"] = veil
        tmp = cls._VIEW_CFG + ".tmp"
        try:
            os.makedirs(os.path.dirname(cls._VIEW_CFG), exist_ok=True)
            with open(tmp, "w", encoding="utf-8") as f:
                _dump(cfg, f)
            os.replace(tmp, cls._VIEW_CFG)
        except Exception as e:
            logger.warning(f"save {cls._VIEW_CFG} failed: {e!r}")
            return {"ok": False, "error": str(e)}
        if names is not None:
            # Listes et appel en cours à jour tout de suite, sans réouverture.
            cls.evt_handler.account_names = names == "account"
            cls.evt_handler.state_changed_event.set()
            await emit("dm_channels_changed", {})
            await emit("conversation_shortcuts_changed", {})
        return {"ok": True, **cfg}

    # ── Notifications en jeu (#25) ────────────────────────────────────────────
    # Havok027 : « Would it be possible to leave active or disabled to receive
    # notifications while playing? Or select whatever receives notification? »
    # Le filtrage se fait CÔTÉ FRONTEND (index.tsx) et pas ici : c'est le contexte
    # Steam qui sait si un jeu tourne au premier plan, le backend n'en a aucune
    # idée. Ici on ne fait que persister le choix.
    _NOTIFY_CFG = host.settings_file("steamcord-notify.json")
    _notify_settings = None

    # "all" : tout passe (comportement historique)
    # "priority" : seulement MP, appels entrants et avis du plugin
    # "off" : rien du tout
    # Deux contextes indépendants : `in_game` (#25) s'applique tant qu'un jeu est
    # au premier plan, `idle` le reste du temps. bastiHST90 (#44) avait coupé les
    # notifications et en recevait quand même : le seul réglage existant ne valait
    # QUE pendant une partie, ce que son titre disait sans que ça se devine.
    _NOTIFY_MODES = ("all", "priority", "off")

    # ── Son des notifications de message (retour user 20/09) ─────────────────
    # Un message Discord sonnait DEUX fois : Vesktop joue le son `message1` de
    # Discord, et le toast Steam que nous émettons sonne à son tour. Les deux
    # côtés se coupent séparément, d'où un seul réglage à quatre valeurs :
    #   "discord" (défaut) : Vesktop sonne, notre toast Steam est muet ;
    #   "steam"            : le son de message de Vesktop est coupé, le toast sonne ;
    #   "both"             : comportement d'avant ce réglage (les deux) ;
    #   "none"             : aucun des deux (la notif reste visible).
    # Ne concerne QUE les messages : appels, partages d'écran et avis du plugin
    # gardent leur son des deux côtés.
    _NOTIFY_SOUNDS = ("discord", "steam", "both", "none")

    @classmethod
    def _load_notify_settings(cls):
        from json import load as _load
        if cls._notify_settings is None:
            try:
                with open(cls._NOTIFY_CFG, encoding="utf-8") as f:
                    cls._notify_settings = _load(f)
            except Exception:
                cls._notify_settings = {}
        for key in ("in_game", "idle"):
            if cls._notify_settings.get(key) not in cls._NOTIFY_MODES:
                cls._notify_settings[key] = "all"
        if cls._notify_settings.get("sound") not in cls._NOTIFY_SOUNDS:
            cls._notify_settings["sound"] = "discord"
        return cls._notify_settings

    @classmethod
    async def get_notify_prefs(cls):
        return cls._load_notify_settings()

    @classmethod
    async def set_notify_prefs(cls, in_game=None, idle=None, sound=None):
        """Chaque réglage se pose seul : un front à jour envoie celui qui change,
        un front plus ancien n'envoie que `in_game` et ne doit pas écraser `idle`."""
        from json import dump as _dump
        cfg = cls._load_notify_settings()
        for key, val, allowed in (("in_game", in_game, cls._NOTIFY_MODES),
                                  ("idle", idle, cls._NOTIFY_MODES),
                                  ("sound", sound, cls._NOTIFY_SOUNDS)):
            if val is None:
                continue
            if val not in allowed:
                return {"ok": False, "error": f"mode inconnu: {val}"}
            cfg[key] = val
        try:
            os.makedirs(os.path.dirname(cls._NOTIFY_CFG), exist_ok=True)
            with open(cls._NOTIFY_CFG, "w", encoding="utf-8") as f:
                _dump(cfg, f)
        except Exception as e:
            logger.warning(f"save {cls._NOTIFY_CFG} failed: {e!r}")
            return {"ok": False, "error": str(e)}
        if sound is not None:
            await cls._push_notif_sound()
        return {"ok": True, **cfg}

    @classmethod
    async def _push_notif_sound(cls):
        """Dit au client injecté s'il doit taire le son de message de Discord.
        Best-effort : Vesktop peut être en train de (re)démarrer, et un réglage
        de confort ne doit jamais faire échouer l'appel qui le pose. Le client
        est re-notifié à chaque (re)connexion (`_websocket_handler`), sinon un
        Vesktop relancé revient avec son son."""
        mute = cls._notif_sound_pref() in ("steam", "none")
        try:
            await cls.evt_handler.send_client({"type": "$set_notif_sound", "mute": mute})
        except Exception as e:
            logger.info(f"$set_notif_sound non transmis (client absent ?): {e!r}")

    @classmethod
    def _notif_sound_pref(cls):
        return cls._load_notify_settings()["sound"]

    # ── enregistrer une pièce jointe (issue #43) ─────────────────────────────
    # moi952 : « si je reçois un message avec une pièce jointe, je ne peux pas la
    # télécharger ». Ce n'était pas une limite technique, juste jamais écrit : le
    # QAM savait afficher une image, pas la garder.
    #
    # On ne récupère QUE depuis le CDN Discord : cet endpoint est appelable par
    # n'importe quel JS du contexte Steam, il ne doit pas devenir un
    # téléchargeur d'URL arbitraires écrivant dans le dossier de l'utilisateur.
    _ATTACHMENT_HOSTS = ("cdn.discordapp.com", "media.discordapp.net")
    # Une pièce jointe Discord monte à 100 Mio pour un abonné Nitro ; au-delà ce
    # n'est plus une pièce jointe, c'est une erreur ou autre chose.
    _ATTACHMENT_MAX_BYTES = 128 * 1024 * 1024

    @classmethod
    def _downloads_dir(cls):
        """Le dossier Téléchargements de l'utilisateur, quel que soit son nom
        (xdg-user-dirs le localise), avec ~/Downloads en repli."""
        if host.WINDOWS:
            return host.downloads_dir()
        import subprocess
        try:
            r = subprocess.run(["xdg-user-dir", "DOWNLOAD"], capture_output=True,
                               text=True, timeout=5)
            path = r.stdout.strip()
            if r.returncode == 0 and path and path != os.path.expanduser("~"):
                return path
        except Exception:
            pass
        return os.path.expanduser("~/Downloads")

    @staticmethod
    def _ca_ssl_context():
        """Le Python embarqué de plugin_loader (PyInstaller) n'embarque AUCUN
        bundle CA : toute requête TLS échoue en CERTIFICATE_VERIFY_FAILED, y
        compris vers le CDN de Discord (constaté le 06/09 au premier
        enregistrement de pièce jointe). Même recette que l'updater : on désigne
        explicitement le magasin du système. On ne désactive JAMAIS la
        vérification — le but est de récupérer un fichier, pas de l'accepter de
        n'importe qui."""
        import ssl
        # Ordre : le chemin Fedora/Bazzite historique n'existe PAS sur cette
        # image (vérifié le 06/09) — c'est le second qui répond. On garde les
        # quatre : ce backend tourne aussi sur SteamOS, Arch et Debian.
        for ca in ("/etc/pki/tls/certs/ca-bundle.crt",
                   "/etc/ssl/certs/ca-certificates.crt",
                   "/etc/pki/ca-trust/extracted/pem/tls-ca-bundle.pem",
                   "/etc/ssl/cert.pem"):
            if os.path.exists(ca):
                try:
                    return ssl.create_default_context(cafile=ca)
                except Exception:
                    pass
        try:
            return ssl.create_default_context()
        except Exception:
            return None

    @classmethod
    async def save_attachment(cls, url, filename=""):
        from urllib.parse import urlparse, unquote
        from aiohttp import ClientSession, TCPConnector  # type: ignore

        parsed = urlparse(str(url))
        if parsed.scheme != "https" or parsed.hostname not in cls._ATTACHMENT_HOSTS:
            logger.warning(f"[attach] refus d'une URL hors CDN Discord: {parsed.hostname!r}")
            return {"ok": False, "code": "attach_bad_url"}

        # Le nom vient de la pièce jointe ou du chemin de l'URL, jamais d'un
        # chemin fourni tel quel : basename + retrait des séparateurs empêchent
        # d'écrire ailleurs que dans le dossier de destination.
        name = os.path.basename(unquote(filename or parsed.path)) or "discord-attachment"
        name = name.replace("/", "_").replace("\\", "_").lstrip(".") or "discord-attachment"
        dest_dir = cls._downloads_dir()
        try:
            os.makedirs(dest_dir, exist_ok=True)
        except OSError as e:
            logger.warning(f"[attach] {dest_dir} non créé: {e!r}")
            return {"ok": False, "code": "attach_write_failed"}

        # Ne JAMAIS écraser : deux captures Discord partagent souvent le même nom.
        stem, ext = os.path.splitext(name)
        path = os.path.join(dest_dir, name)
        n = 2
        while os.path.exists(path):
            path = os.path.join(dest_dir, f"{stem} ({n}){ext}")
            n += 1

        tmp = path + ".part"
        try:
            connector = TCPConnector(ssl=cls._ca_ssl_context())
            # Settings ▸ Proxy : le CDN de Discord peut être bloqué comme le
            # reste (le pont local absorbe le login SOCKS5/HTTP).
            proxy = None
            try:
                from discord_client import netproxy
                proxy = netproxy.aiohttp_proxy(bridge=netproxy.bridge_url())
            except Exception as e:
                logger.warning(f"[attach] proxy indisponible: {e!r}")
            async with ClientSession(connector=connector) as sess:
                async with sess.get(url, timeout=120, proxy=proxy) as resp:
                    if resp.status != 200:
                        logger.warning(f"[attach] HTTP {resp.status} sur {name}")
                        return {"ok": False, "code": "attach_http", "cmd": str(resp.status)}
                    written = 0
                    with open(tmp, "wb") as f:
                        async for chunk in resp.content.iter_chunked(64 * 1024):
                            written += len(chunk)
                            if written > cls._ATTACHMENT_MAX_BYTES:
                                raise ValueError("pièce jointe trop grosse")
                            f.write(chunk)
            os.replace(tmp, path)
        except Exception as e:
            logger.warning(f"[attach] {name} non enregistré: {e!r}")
            try:
                os.remove(tmp)
            except OSError:
                pass
            code = "attach_tls" if "SSL" in repr(e) or "Certificate" in repr(e) else "attach_write_failed"
            return {"ok": False, "code": code}

        logger.info(f"[attach] enregistré → {path}")
        return {"ok": True, "path": path, "name": os.path.basename(path)}

    # ── qualité du partage d'écran (issue #33) ──────────────────────────────
    # « It would be cool to insert the sharing options to configure the stream
    # resolution » (Havok027). Le levier existe déjà, il n'était simplement pas
    # exposé : Vesktop garde une `screenshareQuality` dans son VesktopState, et
    # le patch screenShareFixes de Vencord l'applique comme contrainte sur la
    # piste vidéo au moment du partage. C'est le BON endroit pour ce réglage —
    # c'est l'encodeur de Discord qui obéit, sans transcodage de notre côté,
    # donc sans un cycle CPU de plus sur une machine qui encode déjà en logiciel.
    #
    # Piège : sur discord.com, `window.localStorage` est SUPPRIMÉ par Discord
    # (protection anti-vol de jeton). Y accéder directement jette, et le préréglage
    # 1080p60 que le client injecté croyait poser ne l'était pas toujours. On passe
    # donc par le localStorage d'une iframe de même origine, comme Vencord.
    _STREAM_CFG = host.settings_file("steamcord-stream.json")
    _stream_settings = None

    # "source" = ne rien contraindre, on laisse Vesktop/Discord décider.
    _STREAM_RES = ("source", "720", "1080", "1440")
    _STREAM_FPS = ("source", "15", "30", "60")

    @classmethod
    def _load_stream_settings(cls):
        from json import load as _load
        if cls._stream_settings is None:
            try:
                with open(cls._STREAM_CFG, encoding="utf-8") as f:
                    cls._stream_settings = _load(f)
            except Exception:
                cls._stream_settings = {}
        if not isinstance(cls._stream_settings, dict):
            cls._stream_settings = {}
        if cls._stream_settings.get("resolution") not in cls._STREAM_RES:
            cls._stream_settings["resolution"] = "720"
        if cls._stream_settings.get("frameRate") not in cls._STREAM_FPS:
            cls._stream_settings["frameRate"] = "30"
        return cls._stream_settings

    @classmethod
    async def apply_stream_prefs(cls):
        """Pousse le réglage dans Vesktop. Sans effet sur un partage EN COURS :
        la contrainte est lue à l'acquisition de la piste.

        Passe par le canal WebSocket du client injecté, PAS par une évaluation
        CDP directe : le socket CDP est partagé, et un evaluate lancé pendant la
        poignée de main de démarrage le faisait échouer sur « Concurrent call to
        receive() ». Le canal $steamcord_request, lui, sérialise les requêtes.
        """
        cfg = cls._load_stream_settings()
        # Au démarrage le client n'est pas encore injecté : le hook on_logged_in
        # n'est branché qu'après le premier CONNECTION_OPEN. Sans cette attente,
        # la préférence était ignorée au boot et ne reprenait qu'au login suivant.
        for _ in range(30):
            api = getattr(getattr(cls, "evt_handler", None), "api", None)
            if api is not None and getattr(api, "ws", None) is not None \
                    and not api.ws.closed:
                try:
                    res = await api.set_stream_quality(cfg["resolution"],
                                                       cfg["frameRate"])
                    logger.info(f"[stream] qualité appliquée: {res}")
                    return res
                except Exception as e:
                    logger.warning(f"[stream] application échouée: {e!r}")
                    return None
            await sleep(1)
        logger.warning("[stream] client Discord absent — qualité non appliquée")
        return None

    @classmethod
    async def get_stream_prefs(cls):
        return cls._load_stream_settings()

    @classmethod
    async def set_stream_prefs(cls, resolution=None, frameRate=None):
        from json import dump as _dump
        cfg = dict(cls._load_stream_settings())
        if resolution is not None:
            if resolution not in cls._STREAM_RES:
                return {"ok": False, "error": f"résolution inconnue: {resolution}"}
            cfg["resolution"] = resolution
        if frameRate is not None:
            if frameRate not in cls._STREAM_FPS:
                return {"ok": False, "error": f"cadence inconnue: {frameRate}"}
            cfg["frameRate"] = frameRate
        try:
            os.makedirs(os.path.dirname(cls._STREAM_CFG), exist_ok=True)
            with open(cls._STREAM_CFG, "w", encoding="utf-8") as f:
                _dump(cfg, f)
        except Exception as e:
            logger.warning(f"save {cls._STREAM_CFG} failed: {e!r}")
            return {"ok": False, "error": str(e)}
        cls._stream_settings = cfg
        await cls.apply_stream_prefs()
        return {"ok": True, **cfg}

    # ── Proxy (Settings ▸ Proxy) ────────────────────────────────────────────
    # Discord est bloqué dans plusieurs pays : le QAM doit pouvoir désigner le
    # proxy sans VPN système. Le backend ne fait que lire/écrire une config et
    # tenir le pont local (netproxy.py) — l'application réelle se fait au
    # lancement de Vesktop, d'où `apply_proxy` pour redémarrer Discord.
    @classmethod
    async def get_proxy(cls):
        try:
            from discord_client import netproxy
            cfg = netproxy.load()
            return {**netproxy.public(cfg), "active": netproxy.is_active(cfg),
                    "bridge": bool(netproxy.bridge_url())}
        except Exception as e:
            logger.warning(f"[proxy] lecture impossible: {e!r}")
            return {"enabled": False, "scheme": "socks5", "host": "", "port": 1080,
                    "username": "", "has_password": False, "bypass": "",
                    "active": False, "bridge": False, "error": "proxy_err_read"}

    @classmethod
    async def set_proxy(cls, enabled=None, scheme=None, host=None, port=None,
                        username=None, password=None, bypass=None):
        try:
            from discord_client import netproxy
            before = netproxy.load()
            result = netproxy.save({
                "enabled": enabled, "scheme": scheme, "host": host, "port": port,
                "username": username, "password": password, "bypass": bypass,
            })
            if not result.get("ok"):
                return result
            cfg = result["config"]
            try:
                if netproxy.is_active(cfg):
                    await netproxy.ensure_bridge(cfg)
                else:
                    await netproxy.stop_bridge()
            except Exception as e:
                logger.warning(f"[proxy] pont local: {e!r}")
            changed = {k: before[k] for k in netproxy.USER_FIELDS} != {
                k: cfg[k] for k in netproxy.USER_FIELDS}
            running = False
            try:
                import vesktop
                running = await vesktop.is_up()
            except Exception:
                pass
            logger.info(f"[proxy] réglage enregistré: {netproxy.describe(cfg)}"
                        + (" (redémarrage de Discord requis)" if changed and running else ""))
            return {"ok": True, "config": netproxy.public(cfg),
                    "restart_required": bool(changed and running)}
        except Exception as e:
            logger.warning(f"[proxy] enregistrement impossible: {e!r}")
            return {"ok": False, "error": "proxy_err_save"}

    @classmethod
    async def test_proxy(cls):
        try:
            from discord_client import netproxy
            return await netproxy.test()
        except Exception as e:
            logger.warning(f"[proxy] test impossible: {e!r}")
            return {"ok": False, "error": "proxy_err_unreachable"}

    @classmethod
    async def apply_proxy(cls):
        """Redémarre Vesktop pour que le proxy prenne effet. Ne fait rien s'il
        ne tourne pas : le prochain lancement lira la config."""
        try:
            import vesktop
            from discord_client import netproxy
            cfg = netproxy.load()
            if netproxy.is_active(cfg):
                await netproxy.ensure_bridge(cfg)
            else:
                await netproxy.stop_bridge()
            if not await vesktop.is_up():
                return {"ok": True, "restarted": False}
            stopped = await vesktop.kill_for_recovery("[proxy]")
            # Le watchdog relance et réinjecte le client dès que l'onglet meurt.
            return {"ok": bool(stopped), "restarted": bool(stopped)}
        except Exception as e:
            logger.warning(f"[proxy] redémarrage impossible: {e!r}")
            return {"ok": False, "restarted": False, "error": "proxy_err_restart"}

    @classmethod
    async def connect_ws(cls):
        await cls.shared_js_tab.ensure_open()
        await cls.shared_js_tab.evaluate(f"window.STEAMCORD.connectWs()")

    @classmethod
    async def open_external_link(cls, url):
        import asyncio
        from steamcord_lib import external_links
        env = None
        if not host.WINDOWS:
            import vesktop
            env = vesktop._user_env()
            session = await vesktop._show_env()
            for key in ("DISPLAY", "XAUTHORITY", "WAYLAND_DISPLAY", "XDG_CURRENT_DESKTOP", "XDG_SESSION_TYPE", "XDG_DATA_DIRS"):
                if session.get(key):
                    env[key] = session[key]
            env.update(vesktop._steam_display_env())
        return await asyncio.to_thread(external_links.open_link, url, env)

    @classmethod
    async def get_state(cls):
        return cls.evt_handler.build_state_dict()

    @classmethod
    async def get_discord_runtime(cls):
        return {"enabled": discord_runtime.enabled}

    @classmethod
    async def set_discord_runtime(cls, enabled: bool):
        async with discord_runtime.transition_lock:
            return await cls._set_discord_runtime(enabled)

    @classmethod
    async def _set_discord_runtime(cls, enabled: bool):
        if not isinstance(enabled, bool):
            return {"ok": False, "error": "expected boolean"}
        cls._save_voice_env({"discord_off": not enabled})
        if enabled:
            discord_runtime.resume()
            cls.evt_handler.discord_enabled = True
            cls.evt_handler.state_changed_event.set()
            await cls._emit_runtime_state()
            return {"ok": True, "enabled": True}
        # Gate/cancel startup BEFORE stopping the process: no watchdog relaunch.
        await discord_runtime.pause()
        cls.evt_handler.discord_enabled = False
        cls.evt_handler.state_changed_event.set()
        await cls._emit_runtime_state()
        try:
            for stop in (cls.stop_game_audio, cls.stop_voice_overlay, cls.stop_pov_overlay):
                try:
                    await wait_for(stop(remember=False) if stop in (cls.stop_voice_overlay, cls.stop_pov_overlay) else stop(), 5)
                except Exception:
                    logger.warning("[runtime] media cleanup failed; stopping Discord anyway")
            import vesktop
            await wait_for(vesktop.stop_managed(), 15)
            tab = cls.discord_tab
            cls.discord_tab = None
            if tab is not None:
                await wait_for(tab.close_websocket(), 5)
            # Do not call _logout: it starts remote authentication again.
            handler = cls.evt_handler
            handler.remote_auth.stop()
            handler.loaded = False
            handler.logged_in = False
            handler.vc_channel_id = None
            handler.vc_members = {}
            handler.streaming_users.clear()
            handler.state_changed_event.set()
            return {"ok": True, "enabled": False}
        except Exception as e:
            logger.warning(f"[runtime] Discord stop failed ({e!r}); recovery remains paused")
            return {"ok": False, "enabled": False, "error": "discord-stop-failed"}

    @classmethod
    async def _emit_runtime_state(cls):
        try:
            await wait_for(emit("state", cls.evt_handler.build_state_dict()), 3)
        except Exception:
            logger.warning("[runtime] state broadcast unavailable; control reply carries runtime state")

    @classmethod
    async def login_with_token(cls, token: str):
        from tab_utils.cdp import get_tab
        tab = await get_tab("discord")
        if tab is None:
            return False
        await tab.open_websocket()
        result = await tab.evaluate(f"window.steamcordLoginWithToken({repr(token)})")
        await tab.close_websocket()
        return result in ("ok", "reload")

    @classmethod
    async def toggle_mute(cls):
        logger.info("Toggling mute")
        return await cls.evt_handler.toggle_mute(act=True)

    @classmethod
    async def toggle_deafen(cls):
        logger.info("Toggling deafen")
        return await cls.evt_handler.toggle_deafen(act=True)

    @classmethod
    async def disconnect_vc(cls):
        logger.info("Disconnecting vc")
        # Quitter le vocal termine aussi le partage du son du jeu : il n'a plus
        # d'objet, et surtout il laisserait le traitement audio coupé (Krisp,
        # bruit, gain) sur le micro du user pour toutes ses conversations
        # suivantes. Demande explicite : à l'arrêt du partage OU de la conv, on
        # rétablit.
        if cls._ga_active:
            await cls.stop_game_audio()
        return await cls.evt_handler.disconnect_vc()

    # ── Push-to-talk : agrégation PAR SOURCE ──
    # $ptt est un booléen SANS source. Avec un seul producteur (la manette, côté
    # frontend) ça suffisait. Dès qu'un second producteur existe (clavier/souris,
    # lus par input_watch dans CE processus), le dernier qui parle gagne : manette
    # tenue + touche tenue, on relâche la TOUCHE → set_ptt(False) coupait le micro
    # alors que la manette est toujours enfoncée. On garde donc l'état par source et
    # on n'émet vers le client que sur un front de l'AGRÉGAT (OU logique) — « une
    # source quelconque tenue = micro ouvert », ce qui est aussi le comportement
    # attendu (manette en portable, clavier en station d'accueil).
    _ptt_sources = {}
    _ptt_active = False

    @classmethod
    async def _ptt_sync(cls):
        want = any(cls._ptt_sources.values())
        if want == cls._ptt_active:
            return
        cls._ptt_active = want
        await cls.evt_handler.send_client({"type": "$ptt", "value": want})

    @classmethod
    async def set_ptt(cls, value, source="controller"):
        # `source` par défaut = "controller" : les appels existants du frontend
        # (call("set_ptt", true)) restent valides sans changement.
        cls._ptt_sources[source] = bool(value)
        await cls._ptt_sync()

    @classmethod
    async def _ptt_release_all(cls):
        """Relâche toutes les sources (changement de config, arrêt du lecteur)."""
        if not cls._ptt_sources:
            return
        cls._ptt_sources = {}
        await cls._ptt_sync()

    @classmethod
    async def enable_ptt(cls, enabled):
        await cls.evt_handler.send_client({"type": "$setptt", "enabled": enabled})

    # Rich Presence (issue #11) : mémorisé pour re-pousser à chaque (re)connexion
    # du client (Vesktop redémarre à la bascule Bureau↔gamemode et une activité
    # LOCAL_ACTIVITY_UPDATE ne survit pas au reload). started_at ne change que
    # quand le JEU change → le « temps de jeu écoulé » ne repart pas de zéro à
    # chaque reconnexion.
    _rpc_game = None
    _rpc_since = None
    # #140 : temps passé en veille depuis le début du jeu. La date de début
    # envoyée à Discord avance d'autant, pour que le chrono reprenne là où il
    # était à la mise en veille au lieu de compter la nuit entière.
    _rpc_slept0 = 0
    _rpc_paused_ms = 0
    # Préférence « afficher le jeu en cours sur Discord » (QAM → Config).
    # Persistée en JSON comme steamcord-input.json ; None = pas encore chargée.
    _RPC_CFG = host.settings_file("steamcord-rpc.json")
    _rpc_enabled = None

    @classmethod
    def _rpc_pref(cls):
        if cls._rpc_enabled is None:
            cls._rpc_cfg()
        return cls._rpc_enabled

    # #41 : la base de Discord ne distingue pas toujours deux jeux qui partagent
    # un exécutable — toute la série Need for Speed classique utilise speed.exe,
    # et Discord ne connaît qu'un seul « Most Wanted ». Aucune heuristique ne
    # peut trancher ça : on rend donc la main à l'utilisateur, avec un
    # interrupteur pour couper la détection et un champ pour imposer un titre.
    _rpc_detect = None
    _rpc_override = None

    @classmethod
    def _rpc_cfg(cls):
        """Charge le JSON complet une fois, et remplit les trois préférences."""
        from json import load
        cfg = {}
        try:
            with open(cls._RPC_CFG, encoding="utf-8") as f:
                cfg = load(f) or {}
        except Exception:
            cfg = {}
        if cls._rpc_enabled is None:
            cls._rpc_enabled = bool(cfg.get("enabled", True))
        if cls._rpc_detect is None:
            cls._rpc_detect = bool(cfg.get("detect_launcher_games", True))
        if cls._rpc_override is None:
            cls._rpc_override = str(cfg.get("override", "") or "")
        return cfg

    @classmethod
    def _rpc_cfg_save(cls):
        """Réécrit le fichier ENTIER : `dump({"enabled": ...})` seul effaçait les
        autres clés à chaque bascule de l'interrupteur."""
        from json import dump
        try:
            os.makedirs(os.path.dirname(cls._RPC_CFG), exist_ok=True)
            with open(cls._RPC_CFG, "w", encoding="utf-8") as f:
                dump({"enabled": cls._rpc_pref(),
                      "detect_launcher_games": cls._rpc_detect_pref(),
                      "override": cls._rpc_override_pref()}, f)
        except Exception as e:
            logger.warning(f"save rpc cfg failed: {e!r}")

    @classmethod
    def _rpc_detect_pref(cls):
        if cls._rpc_detect is None:
            cls._rpc_cfg()
        return cls._rpc_detect

    @classmethod
    def _rpc_override_pref(cls):
        if cls._rpc_override is None:
            cls._rpc_cfg()
        return cls._rpc_override

    @classmethod
    async def get_rpc_detect(cls):
        return cls._rpc_detect_pref()

    @classmethod
    async def set_rpc_detect(cls, enabled):
        cls._rpc_detect = bool(enabled)
        cls._rpc_cfg_save()
        await cls.set_rpc(cls._rpc_game)
        return True

    @classmethod
    async def get_rpc_override(cls):
        return cls._rpc_override_pref()

    @classmethod
    async def set_rpc_override(cls, name):
        cls._rpc_override = str(name or "").strip()
        cls._rpc_cfg_save()
        await cls.set_rpc(cls._rpc_game)
        return True

    @classmethod
    async def get_rpc_enabled(cls):
        return cls._rpc_pref()

    @classmethod
    async def set_rpc_enabled(cls, enabled):
        cls._rpc_enabled = bool(enabled)
        cls._rpc_cfg_save()
        # Application immédiate : OFF efface l'activité affichée, ON rejoue le
        # jeu courant (toujours mémorisé, même préférence coupée).
        try:
            await cls.evt_handler.send_client(
                await cls._rpc_payload())
        except Exception:
            pass
        cls._rpc_rescan_arm()
        return True

    # ── #51 : inhibiteur d'économiseur d'écran pendant le visionnage ────────
    # Le front (keepAwake.ts) met le délai de l'économiseur de SteamOS à 0 le
    # temps du visionnage d'un stream. On garde ici la préférence de
    # l'utilisateur ET les valeurs d'origine : si Steam meurt en plein stream,
    # le front les remet telles quelles au prochain chargement du plugin.
    _KA_CFG = host.settings_file("steamcord-keepawake.json")
    _ka_cache = None

    @staticmethod
    def _ka_delays(values):
        """Ne garde que des délais en secondes plausibles : un 0 ou un non-nombre
        ne vaut pas la peine d'être restauré (0 = économiseur déjà coupé)."""
        if not isinstance(values, dict):
            return {}
        return {str(k): int(v) for k, v in values.items()
                if isinstance(v, (int, float)) and not isinstance(v, bool) and v > 0}

    @classmethod
    def _ka_cfg(cls):
        from json import load
        if cls._ka_cache is None:
            try:
                with open(cls._KA_CFG, encoding="utf-8") as f:
                    cfg = load(f) or {}
            except Exception:
                cfg = {}
            cls._ka_cache = {"enabled": bool(cfg.get("enabled", True)),
                             "pending": cls._ka_delays(cfg.get("pending"))}
        return cls._ka_cache

    @classmethod
    def _ka_save(cls):
        from json import dump
        try:
            os.makedirs(os.path.dirname(cls._KA_CFG), exist_ok=True)
            with open(cls._KA_CFG, "w", encoding="utf-8") as f:
                dump(cls._ka_cfg(), f)
        except Exception as e:
            logger.warning(f"save keepawake cfg failed: {e!r}")

    @classmethod
    async def get_keepawake_prefs(cls):
        return cls._ka_cfg()

    @classmethod
    async def set_keepawake_enabled(cls, enabled):
        cls._ka_cfg()["enabled"] = bool(enabled)
        cls._ka_save()
        return True

    @classmethod
    async def set_keepawake_pending(cls, values=None):
        cls._ka_cfg()["pending"] = cls._ka_delays(values)
        cls._ka_save()
        return True

    _rpc_cloud_status = None

    @classmethod
    async def get_cloud_game_status(cls):
        return cls._rpc_cloud_status or {"game": None, "reason": "not_gfn", "source": None}

    @classmethod
    async def get_game_diagnostics(cls):
        from discord_client.cloud_game import is_geforce_launcher
        # Refresh the probe without sending or changing Discord activity. Never
        # include game/window titles, executable paths or the manual title.
        payload = await cls._rpc_payload()
        status = await cls.get_cloud_game_status()
        data = cls._diagnostic_system()
        data.update({
            "activity_enabled": bool(cls._rpc_pref()),
            "launcher_detection_enabled": bool(cls._rpc_detect_pref()),
            "manual_title_set": bool(cls._rpc_override_pref()),
            "steam_application": ("geforce_now" if is_geforce_launcher(payload.get("game"))
                                  else "other" if payload.get("game") else "none"),
            "geforce_now": {
                "reason": status.get("reason") if status.get("reason") in {
                    "not_gfn", "disabled", "not_running", "unavailable", "detected", "ambiguous", "no_game"
                } else "unavailable",
                "source": status.get("source") if status.get("source") in {"windows-title", "x11-title"} else None,
                "game_detected": bool(status.get("game")),
                # Counts only, never titles: X11 windows seen, GeForce NOW
                # windows among them, and what kind of title each one had.
                **{k: status[k] for k in ("windows", "gfn_windows")
                   if isinstance(status.get(k), int) and not isinstance(status.get(k), bool)},
                **({"title_kinds": {k: v for k, v in status["title_kinds"].items()
                                    if k in {"game", "branding", "page", "invalid", "unknown"} and isinstance(v, int)}}
                   if isinstance(status.get("title_kinds"), dict) else {}),
                # Masked format of unknown titles (#88): no letters or digits of the title.
                **({"unknown_shapes": [x[:150] for x in status["unknown_shapes"][:3] if isinstance(x, str)]}
                   if isinstance(status.get("unknown_shapes"), list) and status["unknown_shapes"] else {}),
            },
            "session": (await cls.get_share_env()).get("env"),
        })
        logger.info("[game-diagnostic] %s", dumps(data))
        return data

    @classmethod
    async def _rpc_payload(cls):
        from discord_client.cloud_game import is_geforce_launcher, detect_geforce_game
        from asyncio import to_thread
        game = cls._rpc_game if cls._rpc_pref() else None
        detect = cls._rpc_detect_pref()
        override = cls._rpc_override_pref()
        report = {"game": None, "reason": "not_gfn", "source": None}
        if game and is_geforce_launcher(game):
            if not detect or override:
                report["reason"] = "disabled"
            else:
                try:
                    env, gamescope = None, False
                    if not host.WINDOWS:
                        import vesktop
                        env = dict(vesktop._user_env())
                        if _desktop_session():
                            env.update(await vesktop._show_env())
                        else:
                            env.update(vesktop._steam_display_env())
                            gamescope = True
                    report = await to_thread(detect_geforce_game, game, env, gamescope)
                except Exception:
                    report = {"game": None, "reason": "unavailable", "source": None}
        # A Steam game or preference may have changed while querying X11.
        if (game != (cls._rpc_game if cls._rpc_pref() else None)
                or detect != cls._rpc_detect_pref() or override != cls._rpc_override_pref()):
            game = cls._rpc_game if cls._rpc_pref() else None
            detect, override = cls._rpc_detect_pref(), cls._rpc_override_pref()
            report = {"game": None, "reason": "not_gfn", "source": None}
        cls._rpc_cloud_status = report
        paused = cls._rpc_paused() if game else 0
        return {"type": "$rpc", "game": game,
                "started_at": cls._rpc_since + paused if game and cls._rpc_since else None,
                "paused_ms": paused,
                "procs": _running_executables() if game and detect and not override and not is_geforce_launcher(game) else [],
                "detect": detect, "override": override, "cloud_game": report.get("game")}

    @classmethod
    def _rpc_paused(cls):
        """#140 : temps de veille cumulé depuis le début du jeu, en ms.
        Ne bouge que par paliers d'au moins 2 s, pour que les envois
        périodiques ne redispatchent pas l'activité sur un simple arrondi."""
        slept = max(0, _suspended_ms() - (cls._rpc_slept0 or 0))
        if slept - (cls._rpc_paused_ms or 0) >= 2000:
            cls._rpc_paused_ms = slept
        return cls._rpc_paused_ms or 0

    @classmethod
    async def set_rpc(cls, game):
        logger.info("Setting RPC")
        if game != cls._rpc_game:
            from time import time as _now
            cls._rpc_game = game
            cls._rpc_since = int(_now() * 1000) if game else None
            cls._rpc_slept0 = _suspended_ms()
            cls._rpc_paused_ms = 0
        if not cls._rpc_pref():
            return
        # #41 : on joint les exécutables vivants pour que le client puisse
        # reconnaître le jeu qu'un LANCEUR a ouvert (Heroic, Lutris...), que
        # Steam ne nous nomme jamais. Inutile quand rien ne tourne.
        await cls.evt_handler.send_client(
            await cls._rpc_payload())
        cls._rpc_rescan_arm()

    # Steam ne notifie QUE ses propres applications : lancer un jeu DEPUIS Heroic
    # ne produit aucun événement, donc la liste de processus envoyée avec le $rpc
    # est une photo prise avant que le jeu existe (#41). On la rafraîchit tant
    # qu'une application tourne ; le client ignore les envois qui ne changent
    # rien, donc ceci ne provoque aucun trafic Discord inutile.
    _rpc_rescan_task = None
    RPC_RESCAN_PERIOD = 20

    @classmethod
    def _rpc_rescan_arm(cls):
        task = getattr(cls, "_rpc_rescan_task", None)
        if not cls._rpc_game or not cls._rpc_pref():
            if task is not None:
                task.cancel()
                cls._rpc_rescan_task = None
            return
        if task is not None and not task.done():
            return

        async def _loop():
            try:
                while cls._rpc_game and cls._rpc_pref():
                    await sleep(cls.RPC_RESCAN_PERIOD)
                    if not (cls._rpc_game and cls._rpc_pref()):
                        break
                    try:
                        await cls.evt_handler.send_client(
                            await cls._rpc_payload())
                    except Exception:
                        # Client absent/reconnexion : réessai au tour suivant.
                        pass
            finally:
                # L'annulation se propage d'elle-même ; on ne veut ici que
                # libérer la référence pour qu'un prochain arm() reparte.
                from asyncio import current_task
                if cls._rpc_rescan_task is current_task():
                    cls._rpc_rescan_task = None

        cls._rpc_rescan_task = create_task(_loop())

    @classmethod
    async def set_user_volume(cls, user_id, volume, context="default"):
        await cls.evt_handler.send_client({"type": "$set_user_volume", "id": user_id, "volume": volume, "context": context})

    @classmethod
    async def get_user_volume(cls, user_id, context="default"):
        # Vérité moteur (MediaEngineStore.getLocalVolume) : le QAM relit le
        # volume au montage au lieu de retomber sur 100 % (issue #5). Un vieux
        # client déjà en page ne connaît pas $get_user_volume → toute réponse
        # non numérique retombe sur 100 (le défaut visuel d'avant).
        r = await cls.evt_handler.api.get_user_volume(user_id, context)
        return r if isinstance(r, (int, float)) and not isinstance(r, bool) else 100

    @classmethod
    async def set_discord_status(cls, status):
        # status: "online" | "idle" | "dnd" | "invisible"
        if status not in ("online", "idle", "dnd", "invisible"):
            raise ValueError("Invalid Discord status")
        return await cls.evt_handler.api._store_access_request("$set_status", status=status)

    @classmethod
    async def get_discord_status(cls):
        return await cls.evt_handler.api._store_access_request("$get_status")

    @classmethod
    async def get_conversation_shortcuts(cls):
        from discord_client.dm_preferences import load_pins
        rows = await cls.evt_handler.api._store_access_request(
            "$conversation_shortcuts", action="list", dm_pins=load_pins(cls.evt_handler.me.id),
            account=str(cls.evt_handler.me.id))
        if isinstance(rows, list) and getattr(cls.evt_handler, "account_names", False):
            rows = [{**r, "name": r.get("account_name") or r.get("name")} for r in rows]
        return rows

    @classmethod
    async def visit_conversation(cls, channel_id):
        await cls.evt_handler.api._store_access_request(
            "$conversation_shortcuts", id=channel_id, action="visit", account=str(cls.evt_handler.me.id))
        await emit("conversation_shortcuts_changed", {})
        return True

    @classmethod
    async def pin_conversation(cls, channel_id, pinned, dm):
        if dm:
            return await cls.set_dm_pinned(channel_id, pinned)
        await cls.evt_handler.api._store_access_request(
            "$conversation_shortcuts", id=channel_id, action="pin", pinned=bool(pinned), account=str(cls.evt_handler.me.id))
        await emit("conversation_shortcuts_changed", {})
        return True

    @classmethod
    async def get_last_channels(cls):
        return await cls.evt_handler.api.get_last_channels()

    # Jeton → chemin, rempli par list_videos(). On ne prend JAMAIS un chemin
    # fourni par le client : sans ça, /clip?path=… lirait n'importe quel fichier
    # du disque via une requête locale. Le client ne manipule que des jetons.
    # 3 tours de 15 s : un blocage passager ne dérange plus personne, un vrai
    # wedge (définitif) alerte au bout de ~45 s.
    PW_WEDGE_ALERT_AFTER = 3
    _pw_wedge_misses = 0

    _clip_tokens = {}
    _clip_index = {}
    # Copies mp4 temporaires, effacées au déchargement du plugin.
    _clip_tmp = set()

    @classmethod
    async def list_videos(cls):
        out = []
        cls._clip_index = {}
        # Clips Steam d'abord : c'est ce que les gens viennent d'enregistrer.
        for d, appid, size, mtime in _steam_clips():
            tok = cls._clip_tokens.setdefault(d, _secrets.token_urlsafe(24))
            cls._clip_index[tok] = d
            out.append({"token": tok, "name": os.path.basename(d), "size": size,
                        "mtime": int(mtime), "kind": "steam", "appid": appid,
                        # Steam dépose lui-même une vignette dans le dossier du
                        # clip : rien à extraire, il suffit de la réduire.
                        "has_thumb": os.path.isfile(os.path.join(d, "thumbnail.jpg")),
                        # Un clip Steam dépasse presque toujours la limite : il
                        # sera assemblé puis compressé, pas refusé.
                        "will_convert": True})
        for full, name, size, mtime in _list_videos():
            tok = cls._clip_tokens.setdefault(full, _secrets.token_urlsafe(24))
            cls._clip_index[tok] = full
            out.append({"token": tok, "name": name, "size": size,
                        "mtime": int(mtime), "kind": "file", "appid": "",
                        # Une vidéo ordinaire n'a pas de vignette fournie ; on
                        # n'en extrait pas (une passe ffmpeg par fichier à
                        # l'ouverture du sélecteur), la tuile reste neutre.
                        "has_thumb": False,
                        "will_convert": size > DISCORD_UPLOAD_LIMIT
                                        or not name.lower().endswith(DISCORD_PLAYABLE)})
        out.sort(key=lambda e: e["mtime"], reverse=True)
        return out

    # Vignettes déjà réduites, indexées par jeton. Un clip ne change pas : une
    # fois la miniature fabriquée elle reste valable jusqu'au déchargement.
    _clip_thumbs: dict = {}

    @classmethod
    async def clip_thumb(cls, token):
        """Vignette d'un clip Steam, en data URI prête à poser dans un <img>.

        Demandée PAR TUILE depuis l'interface plutôt que jointe à la liste :
        l'originale de Steam fait 1920x1080 pour ~290 Kio, et les empiler dans
        la réponse de `list_videos` ferait transiter plusieurs Mio en base64 sur
        la websocket qui sert aussi la voix. Réduite à 320 px, une vignette pèse
        une vingtaine de Kio.

        Réduction par ffmpeg et non par Pillow : ffmpeg est déjà une dépendance
        déclarée du plugin, avec son environnement nettoyé, alors que
        python3-pillow n'est pas garanti sur SteamOS.
        """
        cached = cls._clip_thumbs.get(token)
        if cached is not None:
            return cached
        entry = cls._clip_index.get(token)
        if not entry or not os.path.isdir(entry):
            return ""
        src = os.path.join(entry, "thumbnail.jpg")
        if not os.path.isfile(src):
            return ""
        out = os.path.join(tempfile.gettempdir(), f"steamcord-thumb-{token}.jpg")
        if not os.path.isfile(out):
            rc, err = await _run_ffmpeg(
                ["-i", src, "-vf", "scale=320:-1", "-q:v", "6", out],
                timeout=20)
            if rc != 0 or not os.path.isfile(out):
                logger.warning(f"vignette illisible pour le clip {token}: {err.strip()}")
                cls._clip_thumbs[token] = ""
                return ""
        try:
            import base64
            data = "data:image/jpeg;base64," + base64.b64encode(
                open(out, "rb").read()).decode("ascii")
        except OSError as e:
            logger.warning(f"vignette illisible ({e}) pour le clip {token}")
            data = ""
        cls._clip_thumbs[token] = data
        return data

    @classmethod
    async def _serve_clip(cls, request):
        if not local_key_ok(request):
            return Response(status=403, text="forbidden")
        from aiohttp.web import FileResponse
        tok = request.query.get("t", "")
        path = cls._clip_index.get(tok)
        if not path or not os.path.isfile(path):
            return Response(status=404, text="unknown clip")
        return FileResponse(path)

    @classmethod
    async def send_video(cls, channel_id, token):
        """Fait tirer le fichier par le client plutôt que de le pousser.

        Les captures d'écran transitent en base64 par la websocket ; une vidéo
        de plusieurs dizaines de Mio y gonflerait d'un tiers et bloquerait la
        boucle qui sert aussi la voix. Le client va le chercher en HTTP local et
        le remet à CloudUpload, qui sait déjà téléverser vers le CDN Discord.
        """
        entry = cls._clip_index.get(token)
        if not entry:
            return False
        # Discord ne lit en ligne ni le .mkv ni le .m4v : sans ce remuxage le
        # clip arrive en pièce jointe à télécharger, ce qui rate le but. On
        # substitue la copie mp4 DANS L'INDEX, pour que la route serve bien
        # celle-ci — le client, lui, ne manipule toujours qu'un jeton.
        send_path = entry
        # ① Clip Steam : recoller les fragments, sinon il n'y a aucun fichier.
        if os.path.isdir(entry):
            asm = os.path.join(tempfile.gettempdir(),
                               "steamcord-" + os.path.basename(entry) + ".mp4")
            built = await _assemble_steam_clip(entry, asm)
            if not built:
                logger.warning(f"clip Steam illisible : {entry}")
                return False
            cls._clip_tmp.add(built)
            send_path = built
            logger.info(f"clip Steam assemblé : {os.path.basename(built)} "
                        f"({os.path.getsize(built) / 1048576:.1f} Mio)")
        else:
            # ② Fichier ordinaire dans un conteneur que Discord ne lit pas.
            remuxed = await _playable_copy(entry)
            if remuxed:
                cls._clip_tmp.add(remuxed)
                send_path = remuxed
                logger.info(f"clip remuxé en mp4 : {os.path.basename(remuxed)}")
        # ③ Trop lourd : compresser plutôt que refuser. Un clip Steam de 25 s
        # pèse ~32 Mio, soit trois fois la limite — sans ceci la fonctionnalité
        # ne servirait qu'aux petites vidéos déjà prêtes.
        if os.path.getsize(send_path) > DISCORD_UPLOAD_LIMIT:
            small = send_path + ".small.mp4"
            done = await _shrink_to_limit(send_path, small)
            if not done:
                logger.warning("clip trop lourd et non compressible")
                return False
            cls._clip_tmp.add(done)
            send_path = done
            logger.info(f"clip compressé : {os.path.getsize(done) / 1048576:.1f} Mio")
        cls._clip_index[token] = send_path
        send_name = _send_filename(entry, send_path)
        await cls.evt_handler.send_client(
            {"type": "$clip", "channel_id": channel_id,
             "url": f"http://127.0.0.1:65123/clip?t={token}&k={LOCAL_KEY}",
             "filename": send_name})
        return True

    @classmethod
    async def post_screenshot(cls, channel_id, data):
        logger.info("Posting screenshot to " + channel_id)
        r = await cls.evt_handler.api.post_screenshot(channel_id, data)

        if r:
            return True

        await cls._toast("Steamcord", "Error while posting screenshot")

    # #141 : plusieurs photos dans un seul message — on téléverse chacune, puis
    # on publie le tout.
    @classmethod
    async def upload_screenshot(cls, channel_id, data):
        return await cls.evt_handler.api.upload_screenshot(channel_id, data, "screenshot.jpg")

    @classmethod
    async def post_files(cls, channel_id, files):
        logger.info(f"Posting {len(files)} screenshots to {channel_id}")
        return bool(await cls.evt_handler.api.post_files(channel_id, files))

    @classmethod
    async def get_screen_bounds(cls):
        return await cls.evt_handler.api.get_screen_bounds()

    # ── CAPTCHA de la page de login (#37) ──────────────────────────────────
    # Discord plante parfois un hCaptcha SUR sa page de login quand il n'aime
    # pas l'IP. Tant qu'il n'est pas résolu, aucun ticket de remote-auth n'est
    # émis : le QR se régénère toutes les ~30 s, sans fin et sans un mot.
    #
    # On ne peut PAS simplement montrer la fenêtre Vesktop pour le résoudre.
    # Mesuré sur BC-250 en mode Jeu : la fenêtre est démappée (--start-minimized)
    # et la re-mapper à la main ne change RIEN à l'écran — gamescope ne peint que
    # la fenêtre que Steam a désignée (GAMESCOPECTRL_BASELAYER_APPID), et une
    # capture avant/après est identique au md5 près. La poser en overlay externe
    # (l'atome de mangoapp, cf. game_overlay/overlay.py) l'affiche mais SANS
    # focus ni entrées : increvable pour un HUD, inutile pour cliquer.
    #
    # Le seul chemin qui marche en mode Jeu est donc de miroiter la page dans
    # notre propre UI et de lui renvoyer les clics par CDP. Page.captureScreenshot
    # rend même fenêtre démappée (vérifié : document.visibilityState reste
    # "visible"), donc l'image est vivante et à jour.
    # MÊME règle que findCaptcha() dans steamcord_client.js — les deux doivent
    # rester d'accord, sinon le panneau annonce un défi que le miroir ne cadre
    # pas (ou l'inverse). Plancher de hauteur BAS (la case « je ne suis pas un
    # robot » fait ~302×76) et test de visibilité (l'iframe du défi en grille
    # existe en visibility:hidden avant d'être ouverte).
    _CAPTCHA_RECT_JS = """(() => {
      let best = null;
      for (const f of document.querySelectorAll("iframe")) {
        if (!/hcaptcha\\.com|recaptcha|arkoselabs\\.com|funcaptcha/i.test(f.src || "")) continue;
        const r = f.getBoundingClientRect();
        if (r.width < 80 || r.height < 40) continue;
        const cs = getComputedStyle(f);
        if (cs.visibility === "hidden" || cs.display === "none") continue;
        if (parseFloat(cs.opacity || "1") < 0.1) continue;
        if (!best || r.width * r.height > best.w * best.h)
          best = { x: r.left, y: r.top, w: r.width, h: r.height };
      }
      return JSON.stringify(best || null);
    })()"""

    @classmethod
    async def captcha_session(cls, on: bool):
        """Ouvre/ferme la session de résolution. Emulation.setFocusEmulationEnabled
        fait croire à la page qu'elle a le focus : sans ça `document.hasFocus()`
        est faux (la fenêtre est démappée), et hCaptcha refuse d'ouvrir son défi.
        Posé seulement le temps de la résolution — le laisser en permanence
        changerait la détection d'inactivité de Discord."""
        tab = getattr(cls, "discord_tab", None)
        if tab is None:
            return False
        try:
            await tab.ensure_open()
            await tab._send_devtools_cmd({
                "method": "Emulation.setFocusEmulationEnabled",
                "params": {"enabled": bool(on)},
            }, False)
            return True
        except Exception as e:
            logger.warning(f"[captcha] session({on}) failed: {e!r}")
            return False

    @classmethod
    async def captcha_frame(cls, full: bool = False):
        # A stuck CDP screenshot used to leave the frontend on "Mirroring…"
        # forever because its next poll was only scheduled after this RPC.
        import asyncio
        try:
            return await wait_for(cls._captcha_frame(full), 12)
        except asyncio.TimeoutError:
            logger.warning("[captcha] frame timed out; mirror can retry")
            return None

    @classmethod
    async def _captcha_frame(cls, full: bool = False):
        """Une image du défi — ou de toute la page de login si `full` — avec le
        rectangle de PAGE qu'elle couvre, pour que le frontend retraduise ses
        clics en coordonnées de page."""
        from json import loads
        tab = getattr(cls, "discord_tab", None)
        if tab is None:
            return None
        try:
            await tab.ensure_open()
            vw, vh = 1280, 720
            try:
                res = await tab.evaluate(
                    "JSON.stringify([innerWidth, innerHeight])", wait=True)
                val = (((res or {}).get("result") or {}).get("result") or {}).get("value")
                if val:
                    vw, vh = loads(val)
            except Exception:
                pass

            rect = None
            if not full:
                res = await tab.evaluate(cls._CAPTCHA_RECT_JS, wait=True)
                val = (((res or {}).get("result") or {}).get("result") or {}).get("value")
                if val and val != "null":
                    rect = loads(val)

            if rect:
                # Marge : la case « je ne suis pas un robot » et le bouton de
                # validation du défi débordent légèrement de l'iframe.
                m = 12
                x = max(0, rect["x"] - m)
                y = max(0, rect["y"] - m)
                w = min(vw - x, rect["w"] + 2 * m)
                h = min(vh - y, rect["h"] + 2 * m)
                scale = 1.0
            else:
                # Pas (encore) de défi visible : on miroite la page entière, ce
                # qui couvre aussi l'interstitiel « Wait! Are you human? » servi
                # AVANT que l'iframe du défi n'existe.
                x, y, w, h = 0, 0, vw, vh
                scale = 0.75

            shot = await tab._send_devtools_cmd({
                "method": "Page.captureScreenshot",
                "params": {
                    "format": "jpeg",
                    "quality": 70,
                    "clip": {"x": x, "y": y, "width": w, "height": h, "scale": scale},
                },
            }, True)
            data = (((shot or {}).get("result") or {}).get("data"))
            if not data:
                return None
            return {
                "img": "data:image/jpeg;base64," + data,
                # Rectangle de PAGE couvert par l'image (coordonnées CSS).
                "x": x, "y": y, "w": w, "h": h,
                "challenge": rect is not None,
            }
        except Exception as e:
            logger.warning(f"[captcha] frame failed: {e!r}")
            return None

    @classmethod
    async def captcha_click(cls, x: float, y: float):
        """Clic à (x, y) en pixels CSS de la page de login."""
        tab = getattr(cls, "discord_tab", None)
        if tab is None:
            return False
        try:
            await tab.ensure_open()
            # Un mouseMoved AVANT le clic : un appui qui surgit sans le moindre
            # déplacement de pointeur est une signature de robot évidente, et
            # hCaptcha regarde exactement ça.
            base = {"x": float(x), "y": float(y), "button": "left"}
            await tab._send_devtools_cmd({
                "method": "Input.dispatchMouseEvent",
                "params": dict(base, type="mouseMoved", buttons=0),
            }, False)
            await sleep(0.05)
            await tab._send_devtools_cmd({
                "method": "Input.dispatchMouseEvent",
                "params": dict(base, type="mousePressed", buttons=1, clickCount=1),
            }, False)
            await sleep(0.04)
            await tab._send_devtools_cmd({
                "method": "Input.dispatchMouseEvent",
                "params": dict(base, type="mouseReleased", buttons=0, clickCount=1),
            }, False)
            return True
        except Exception as e:
            logger.warning(f"[captcha] click failed: {e!r}")
            return False

    # Réordonner/masquer des serveurs (issue #18) : préférences 100% LOCALES à
    # Steamcord, PAS le tri natif Discord. Vérifié en vrai (redémarrage complet
    # de Vesktop) : GUILD_MOVE_BY_ID (le mécanisme du glisser-déposer natif)
    # met à jour l'arbre en mémoire du client MAIS ne persiste JAMAIS côté
    # compte — l'ordre revenait comme avant après reload. Portage sur nos
    # propres fichiers = vraiment permanent, et on n'a pas besoin de
    # reproduire la synchro settings-proto de Discord (protobuf, fragile).
    _GUILD_ORDER_CFG = host.settings_file("steamcord-guild-order.json")
    _HIDDEN_GUILDS_CFG = host.settings_file("steamcord-hidden-guilds.json")
    _guild_order = None
    _hidden_guilds = None

    @staticmethod
    def _load_json_list(path, key):
        from json import load
        try:
            with open(path, encoding="utf-8") as f:
                return list(load(f).get(key, []))
        except Exception:
            return []

    @staticmethod
    def _save_json_list(path, key, values):
        from json import dump
        try:
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, "w", encoding="utf-8") as f:
                dump({key: values}, f)
        except Exception as e:
            logger.warning(f"save {path} failed: {e!r}")

    @classmethod
    def _guild_order_list(cls):
        if cls._guild_order is None:
            cls._guild_order = cls._load_json_list(cls._GUILD_ORDER_CFG, "order")
        return cls._guild_order

    @classmethod
    def _hidden_guilds_set(cls):
        if cls._hidden_guilds is None:
            cls._hidden_guilds = set(cls._load_json_list(cls._HIDDEN_GUILDS_CFG, "ids"))
        return cls._hidden_guilds

    @classmethod
    async def set_guild_order(cls, ordered_ids):
        cls._guild_order = [str(g) for g in ordered_ids] if isinstance(ordered_ids, list) else []
        cls._save_json_list(cls._GUILD_ORDER_CFG, "order", cls._guild_order)
        return True

    @classmethod
    async def set_guild_hidden(cls, guild_id, hidden):
        ids = cls._hidden_guilds_set()
        if hidden:
            ids.add(str(guild_id))
        else:
            ids.discard(str(guild_id))
        cls._save_json_list(cls._HIDDEN_GUILDS_CFG, "ids", sorted(ids))
        return True

    @classmethod
    def _apply_guild_prefs(cls, guilds, include_hidden):
        # Ordre + masquage PARTAGÉS entre l'onglet vocal et l'onglet textuel
        # (mêmes fichiers de prefs) : cacher/déplacer un serveur agit sur les
        # deux listes d'un coup — ce sont les mêmes serveurs.
        # Un serveur PAS dans `order` (nouveau, jamais réordonné, ou qu'on a
        # quitté depuis) atterrit après ceux explicitement ordonnés, dans son
        # ordre naturel Discord — jamais perdu, jamais planté par une entrée
        # périmée (le dict `present` filtre silencieusement les ids qui ne
        # correspondent plus à un serveur actuel).
        hidden = cls._hidden_guilds_set()
        order = cls._guild_order_list()
        # `clean` et PAS `guilds` pour la suite : le filtre isinstance n'était
        # appliqué qu'à `present`, si bien qu'une entrée non-dict traversait
        # quand même `rest` et la boucle de marquage → `AttributeError: 'str'
        # object has no attribute 'get'` remontée BRUTE dans le QAM. Une seule
        # liste assainie, utilisée partout (#28).
        clean = [g for g in guilds if isinstance(g, dict) and g.get("id")]
        present = {g["id"]: g for g in clean}
        ordered = [present[gid] for gid in order if gid in present]
        ordered_ids = {g["id"] for g in ordered}
        rest = [g for g in clean if g["id"] not in ordered_ids]
        merged = ordered + rest
        for g in merged:
            g["hidden"] = g.get("id") in hidden
        return merged if include_hidden else [g for g in merged if not g["hidden"]]

    @classmethod
    async def get_guilds_vc(cls, include_hidden=False):
        # Tout ce qui s'échappe d'ici part TEL QUEL dans le QAM — c'est ce que
        # voyait le rapporteur de #28 (« error: python exception »), sans la
        # moindre trace exploitable dans les logs. On journalise la pile et on
        # renvoie un code stable que le frontend sait traduire. Les codes déjà
        # connus du frontend (`discord_reconnecting`, `stores_not_ready`) sont
        # relayés intacts : eux ont une traduction et un réessai dédiés.
        try:
            guilds = await cls.evt_handler.api.get_guilds_vc()
        except Exception as e:
            msg = str(e)
            if "discord_reconnecting" in msg or "stores_not_ready" in msg:
                raise
            logger.exception("get_guilds_vc failed")
            raise Exception("guilds_failed") from None
        if not isinstance(guilds, list):
            return guilds
        try:
            return cls._apply_guild_prefs(guilds, include_hidden)
        except Exception:
            # Les préférences (ordre/masquage) ne valent pas de perdre la liste :
            # en cas de pépin on rend les serveurs bruts plutôt que rien.
            logger.exception("guild prefs failed — falling back to raw list")
            return [g for g in guilds if isinstance(g, dict) and g.get("id")]

    @classmethod
    async def join_vc(cls, channel_id, guild_id):
        return await cls.evt_handler.api.join_vc(channel_id, guild_id)

    @classmethod
    async def get_dm_channels(cls):
        from discord_client.dm_preferences import load_pins, order_channels
        channels = await cls.evt_handler.api.get_dm_channels()
        if not isinstance(channels, list):
            return channels
        from steamcord_lib.names import name_channels
        channels = name_channels(channels, getattr(cls.evt_handler, "account_names", False))
        return order_channels(channels, load_pins(cls.evt_handler.me.id))

    @classmethod
    async def set_dm_pinned(cls, channel_id, pinned):
        from discord_client.dm_preferences import set_pin
        set_pin(cls.evt_handler.me.id, channel_id, bool(pinned))
        await emit("dm_channels_changed", {})
        return True

    @classmethod
    async def move_dm_pin(cls, channel_id, direction):
        from discord_client.dm_preferences import move_pin
        move_pin(cls.evt_handler.me.id, channel_id, direction)
        await emit("dm_channels_changed", {})
        return True

    # ── Amis (vue agrandie) ──────────────────────────────────────────────────
    @classmethod
    async def get_friends(cls):
        return await cls.evt_handler.api.get_friends()

    # ── Comptes multiples (#111) ──
    @classmethod
    async def get_accounts(cls):
        return await cls.evt_handler.api.accounts_list()

    @classmethod
    async def switch_account(cls, user_id):
        return await cls.evt_handler.api.accounts_switch(str(user_id))

    @classmethod
    async def remove_account(cls, user_id):
        return await cls.evt_handler.api.accounts_remove(str(user_id))

    @classmethod
    async def add_account(cls, action):
        # open → fenêtre native « Ajouter un compte » ; poll → QR/état ; close.
        if action not in ("open", "poll", "close"):
            raise ValueError("bad_action")
        return await cls.evt_handler.api.accounts_add(action)

    @classmethod
    async def open_dm(cls, user_id):
        """Conversation privée avec un utilisateur, créée si besoin."""
        return await cls.evt_handler.api.open_dm(str(user_id))

    @classmethod
    async def friend_request(cls, username):
        name = str(username or "").strip()
        if not name:
            return {"ok": False, "message": "empty"}
        return await cls.evt_handler.api.friend_request(name[:64])

    @classmethod
    async def get_guild_members(cls, guild_id, start=0):
        """Membres d'un serveur par plages de 100, groupés comme dans Discord."""
        return await cls.evt_handler.api.get_guild_members(str(guild_id), int(start or 0))

    @classmethod
    async def get_profile(cls, user_id):
        """Profil d'une personne : bio, bannière, serveurs et amis en commun."""
        return await cls.evt_handler.api.get_profile(str(user_id))

    @classmethod
    async def close_dm(cls, channel_id):
        return await cls.evt_handler.api.close_dm(str(channel_id))

    @classmethod
    async def friend_block(cls, user_id):
        return await cls.evt_handler.api.friend_block(str(user_id))

    @classmethod
    async def friend_add(cls, user_id):
        """Demande d'ami envoyée par identifiant (depuis la liste des membres)."""
        return await cls.evt_handler.api.friend_add(str(user_id))

    @classmethod
    async def friend_accept(cls, user_id):
        return await cls.evt_handler.api.friend_accept(str(user_id))

    @classmethod
    async def friend_remove(cls, user_id):
        """Refuse une demande reçue ou annule une demande envoyée."""
        return await cls.evt_handler.api.friend_remove(str(user_id))

    @classmethod
    async def dm_call(cls, channel_id, join_existing=False):
        return await cls.evt_handler.api.dm_call(channel_id, join_existing)

    @classmethod
    async def call_ringing(cls, channel_id):
        return await cls.evt_handler.api.call_ringing(channel_id)

    @classmethod
    async def decline_call(cls, channel_id):
        return await cls.evt_handler.api.decline_call(channel_id)

    @classmethod
    async def get_text_channels(cls, include_hidden=False):
        guilds = await cls.evt_handler.api.get_text_channels()
        if not isinstance(guilds, list):
            return guilds
        # Mêmes prefs ordre/masquage que l'onglet vocal (les MP ne sont pas
        # concernés — liste séparée, get_dm_channels).
        return cls._apply_guild_prefs(guilds, include_hidden)

    @staticmethod
    def _thread_tags(tags):
        if not isinstance(tags, (list, tuple)):
            return []
        return [str(t) for t in tags if str(t).isdigit()][:10]

    @classmethod
    async def get_threads(cls, channel_id, offset=0, name="", tags=None):
        # Fils d'un salon texte ou publications d'un forum (#100), par pages
        # (`offset` = `next` de la page précédente), filtrables par titre et
        # par tags. Lecture et envoi passent ensuite par get_messages /
        # send_message avec l'id du fil.
        try:
            offset = max(0, int(offset or 0))
        except (TypeError, ValueError):
            offset = 0
        name = str(name or "").strip()[:100]
        return await cls.evt_handler.api.get_threads(str(channel_id), offset, name, cls._thread_tags(tags))

    @classmethod
    async def create_thread(cls, channel_id, name, content="", tags=None):
        # Nouveau fil ou nouvelle publication de forum. Les règles (titre,
        # message obligatoire en forum, tag imposé, droits) sont vérifiées
        # côté client Discord, qui connaît le salon.
        return await cls.evt_handler.api.create_thread(
            str(channel_id), str(name or "").strip(), str(content or "").strip(), cls._thread_tags(tags))

    # ── Événements programmés (demande user 06/09) ───────────────────────────
    # Lecture + participation, rien d'autre : pas de création ni de modification.
    # En mode jeu ce qui a de la valeur, c'est de voir ce qui arrive et de s'y
    # joindre sans lâcher la manette ; recréer l'éditeur d'événements de Discord
    # dans un panneau de 340 px n'en aurait aucune.
    @classmethod
    async def get_events(cls):
        return await cls.evt_handler.api.get_events()

    @classmethod
    async def get_event_users(cls, guild_id, event_id):
        return await cls.evt_handler.api.get_event_users(guild_id, event_id)

    @classmethod
    async def set_event_interest(cls, guild_id, event_id, interested):
        return await cls.evt_handler.api.set_event_interest(guild_id, event_id, interested)

    @classmethod
    async def get_messages(cls, channel_id, before=None):
        return await cls.evt_handler.api.get_messages(channel_id, before)

    @classmethod
    async def send_message(cls, channel_id, content, reply_to=None):
        # Même traitement que les actions sur un message : un envoi refusé est
        # l'échec le plus visible du plugin, il ne peut pas se contenter du
        # « Python Exception » que Decky substitue au vrai motif.
        result = await cls._msg_action(
            "send_message",
            cls.evt_handler.api.send_message(channel_id, content, reply_to))
        if result is True or (isinstance(result, dict) and result.get("ok")):
            async def remember():
                try:
                    await cls.visit_conversation(channel_id)
                except Exception:
                    logger.debug("Conversation history unavailable after successful send")
            create_task(remember())  # History must never delay a confirmed send.
        return result

    @classmethod
    async def send_typing(cls, channel_id):
        return await cls.evt_handler.api.send_typing(channel_id)

    @classmethod
    async def watch_channel(cls, channel_id=None):
        return await cls.evt_handler.api.watch_channel(channel_id)

    @classmethod
    async def set_fullscreen_channel(cls, channel_id=""):
        # Salon actuellement ouvert dans le chat PLEIN ÉCRAN — le backend coupe
        # les notifs de MESSAGE de ce seul salon tant qu'il est ouvert (David
        # #21). Distinct de watch_channel (le QAM le pose aussi, mais le QAM ne
        # doit PAS couper les notifs). "" = aucun (fermé).
        cls.evt_handler.fullscreen_channel = str(channel_id or "")
        return {"ok": True}

    @classmethod
    async def _msg_action(cls, label, coro):
        """Exécute une action sur un message en RAMENANT le motif d'un échec.

        Une exception qui traverse Decky perd son texte en route : le loader la
        rend au frontend sous la forme d'un « Python Exception » générique, et
        elle n'apparaît dans aucun log de plugin. C'est précisément le
        brouillard du #21 — vérifié en simulant un refus d'édition, où l'erreur
        rouge s'affichait sans le moindre motif, ici comme dans les logs.
        Le motif est donc tracé côté plugin ET renvoyé comme VALEUR de retour,
        seul canal que la couche Decky ne réécrit pas.
        """
        try:
            return await coro
        except Exception as e:
            reason = str(e) or e.__class__.__name__
            logger.warning(f"[msg] {label} refused: {reason}")
            return {"ok": False, "error": reason}

    @classmethod
    async def edit_message(cls, channel_id, message_id, content):
        return await cls._msg_action(
            "edit_message",
            cls.evt_handler.api.edit_message(channel_id, message_id, content))

    @classmethod
    async def set_global_name(cls, name):
        """Nom affiché Discord (global_name). Vide = retour à l'identifiant.

        Le panneau montrait jusqu'ici l'identifiant de connexion (username), que
        l'utilisateur ne reconnaît pas comme « son » pseudo.
        """
        name = str(name or "").strip()[:32]  # limite Discord : 32 caractères
        try:
            res = await cls.evt_handler.api.set_global_name(name or None)
        except Exception as e:
            logger.warning(f"set_global_name failed: {e!r}")
            return {"ok": False, "error": str(e)}
        if isinstance(res, dict) and res.get("ok"):
            cls.evt_handler.me.global_name = res.get("global_name") or ""
            cls.evt_handler.state_changed_event.set()  # en-tête du QAM à jour tout de suite
            return {"ok": True, "global_name": cls.evt_handler.me.global_name}
        logger.warning(f"set_global_name refused: {res!r}")
        return {"ok": False, "error": str(res.get("error") if isinstance(res, dict) else res)}

    @classmethod
    async def delete_message(cls, channel_id, message_id):
        return await cls._msg_action(
            "delete_message",
            cls.evt_handler.api.delete_message(channel_id, message_id))

    @classmethod
    async def add_reaction(cls, channel_id, message_id, emoji):
        return await cls._msg_action(
            "add_reaction",
            cls.evt_handler.api.add_reaction(channel_id, message_id, emoji))

    @classmethod
    async def remove_reaction(cls, channel_id, message_id, emoji):
        return await cls._msg_action(
            "remove_reaction",
            cls.evt_handler.api.remove_reaction(channel_id, message_id, emoji))

    @classmethod
    async def get_soundboard_sounds(cls):
        return await cls.evt_handler.api.get_soundboard_sounds()

    @classmethod
    async def play_soundboard_sound(cls, sound_id, source_guild_id=None):
        return await cls.evt_handler.api.play_soundboard_sound(sound_id, source_guild_id)

    @classmethod
    async def get_stream_mute(cls, user_id):
        if not isinstance(user_id, str) or not user_id.isascii() or not user_id.isdigit() or len(user_id) > 24:
            raise ValueError("Invalid stream user")
        return await cls.evt_handler.api._store_access_request("$get_stream_mute", id=user_id)

    @classmethod
    async def set_stream_mute(cls, user_id, muted):
        if (not isinstance(user_id, str) or not user_id.isascii() or not user_id.isdigit()
                or len(user_id) > 24 or not isinstance(muted, bool)):
            raise ValueError("Invalid stream mute request")
        return await cls.evt_handler.api._store_access_request("$set_stream_mute", id=user_id, muted=muted)

    @classmethod
    async def get_local_mute(cls, user_id):
        r = await cls.evt_handler.api.get_local_mute(user_id)
        # Le client (ancien, déjà en page) renvoie `false` coercé en `{}` via
        # `result || {}` → le frontend ferait `!!{}` = true = muet à tort. Seul un
        # vrai `True` = réellement muté localement. On normalise ici → fix immédiat
        # sans dépendre d'une ré-injection du client.
        return r is True

    @classmethod
    async def toggle_local_mute(cls, user_id):
        return await cls.evt_handler.api.toggle_local_mute(user_id)

    @classmethod
    async def set_local_mute(cls, user_id, muted):
        return await cls.evt_handler.api.set_local_mute(user_id, muted)

    @classmethod
    async def save_logs(cls):
        """#156 : les derniers journaux dans Téléchargements, sans rien de privé.
        Marche aussi quand Discord ne démarre pas."""
        import asyncio
        import decky  # type: ignore
        from steamcord_lib import log_export
        names = []
        handler = getattr(cls, "evt_handler", None)
        if handler is not None:
            for user in (handler.me, *handler.vc_members.values()):
                names += [user.name, user.global_name, user.nick]
            names += [handler.api._channel_name, handler.api._guild_name]
            if handler.logged_in:
                try:
                    listed = await asyncio.wait_for(handler.api.accounts_list(), 3)
                    for account in (listed or {}).get("accounts") or []:
                        names += [v for k, v in account.items() if "name" in k.lower()]
                except Exception as e:
                    logger.warning(f"[logs] comptes non lus : {type(e).__name__}")
        try:
            path = await asyncio.to_thread(log_export.save, "Steamcord", RUNNING_VERSION,
                                           decky.DECKY_PLUGIN_LOG_DIR, cls._downloads_dir(), names)
        except Exception as e:
            logger.warning(f"[logs] non enregistrés : {e!r}")
            return {"ok": False}
        return {"ok": True, "path": path}

    @classmethod
    def _diagnostic_system(cls):
        import platform
        data = {"host": host.NAME, "kernel": platform.release(), "steamcord_version": RUNNING_VERSION}
        installed = updater.get_current_version()
        if installed != RUNNING_VERSION:
            data["installed_version"] = installed
        if host.WINDOWS:
            release, version, _, _ = platform.win32_ver()
            data["windows"] = {"release": release, "version": version or platform.version()}
        else:
            try:
                distro = platform.freedesktop_os_release()
                data["distribution"] = {k: distro[k] for k in ("ID", "VERSION_ID") if k in distro}
            except (OSError, AttributeError):
                pass
        return data

    @classmethod
    async def get_video_diagnostics(cls):
        report = await cls.evt_handler.api._store_access_request("$get_video_diagnostics")
        data = cls._diagnostic_system()
        integrations = await cls.evt_handler.api._store_access_request("$get_integration_diagnostics")
        data.update(video=report, integrations=integrations, steam_view=getattr(cls, "_steam_view_supported", None), session=(await cls.get_share_env()).get("env"))
        logger.info("[video-diagnostic] %s", dumps(data))
        return data

    @classmethod
    async def get_audio_processing(cls):
        r = await cls.evt_handler.api.get_audio_processing()
        # Client indisponible (reconnexion…) : montrer au moins les prefs
        # persistées plutôt que des défauts trompeurs (issue #14).
        if (not isinstance(r, dict) or r.get("error")) and cls._mic_prefs:
            return {"noise": cls._mic_prefs.get("noise", "krisp"),
                    "echoCancellation": cls._mic_prefs.get("echoCancellation", True),
                    "automaticGainControl": cls._mic_prefs.get("automaticGainControl", True)}
        return r

    @classmethod
    async def set_noise_reduction(cls, mode):
        cls._mic_prefs["noise"] = mode
        cls._save_audio_cfg()
        return await cls.evt_handler.api.set_noise_reduction(mode)

    @classmethod
    async def set_echo_cancellation(cls, enabled):
        cls._mic_prefs["echoCancellation"] = bool(enabled)
        cls._save_audio_cfg()
        return await cls.evt_handler.api.set_echo_cancellation(enabled)

    @classmethod
    async def set_automatic_gain_control(cls, enabled):
        cls._mic_prefs["automaticGainControl"] = bool(enabled)
        cls._save_audio_cfg()
        return await cls.evt_handler.api.set_automatic_gain_control(enabled)

    @classmethod
    async def _on_logged_in(cls):
        """Ré-assertions à chaque login du client Discord. Le plugin est la
        source de vérité : ni les réglages micro (#14) ni la qualité de partage
        (#33) ne doivent pouvoir « revenir » aux défauts après un redémarrage."""
        await cls._apply_mic_prefs()
        await cls.apply_stream_prefs()

    @classmethod
    async def _apply_mic_prefs(cls):
        """Ré-asserte les réglages micro persistés (appelé à chaque login du
        client Discord) : le plugin est la source de vérité, les défauts ne
        peuvent plus « revenir » après un restart (issue #14)."""
        if cls._ga_active:
            # Partage du son du jeu en cours : ré-asserter les réglages du user
            # rallumerait Krisp SUR LE JEU. On réaffirme l'absence de traitement.
            logger.info("[gameaudio] partage actif → traitement audio maintenu coupé")
            try:
                await cls._ga_push_processing(cls._GA_NO_PROCESSING)
            except Exception as e:
                logger.warning(f"[gameaudio] maintien du silence de traitement KO: {e!r}")
            return
        prefs = dict(cls._mic_prefs)
        if not prefs:
            return
        try:
            if "noise" in prefs:
                await cls.evt_handler.api.set_noise_reduction(prefs["noise"])
            if "echoCancellation" in prefs:
                await cls.evt_handler.api.set_echo_cancellation(bool(prefs["echoCancellation"]))
            if "automaticGainControl" in prefs:
                await cls.evt_handler.api.set_automatic_gain_control(bool(prefs["automaticGainControl"]))
            logger.info(f"mic prefs re-asserted: {prefs}")
        except Exception as e:
            logger.warning(f"mic prefs reassert failed: {e!r}")

    @classmethod
    async def _screen_diag(cls):
        # Diagnostic capture d'écran : log périodiquement si on est en mode JEU
        # (gamescope) et quels nodes vidéo PipeWire existent. Tourne dans plugin_loader
        # (survit aux changements de mode) → capture l'état mode jeu même offline.
        from json import loads
        import vesktop
        while True:
            try:
                # -x avec les deux noms : le comm du compositeur est `gamescope-wl`
                # sur Bazzite (gamescope tout court sur SteamOS) — avec le seul
                # `gamescope`, ce log disait False alors qu'on était en mode jeu.
                in_game = vesktop.proc_running(comm="gamescope(-wl)?")
                vids = []
                try:
                    p = await create_subprocess_exec("pw-dump", stdout=PIPE, stderr=DEVNULL, env=vesktop._user_env())
                    # Timeout court : cette boucle tourne toutes les 15s, un
                    # PipeWire wedgé empilerait un pw-dump pendu par tour (6
                    # observés le 19/07). Le timeout sert aussi de DÉTECTEUR :
                    # on prévient l'utilisateur une fois (seul remède connu =
                    # redémarrer la session gamescope, le node écran ne survit
                    # pas à un restart de pipewire seul).
                    try:
                        out, _ = await wait_for(p.communicate(), 5)
                    except Exception:
                        try:
                            p.kill()
                        except ProcessLookupError:
                            pass
                        # Un VRAI wedge est définitif : pw-dump ne revient jamais.
                        # Un sondage isolé qui expire, lui, se rétablit au tour
                        # suivant — vu 5 fois le 25/08, tout est reparti en 15 s
                        # à chaque fois. Alerter au premier échec revenait donc à
                        # conseiller de redémarrer la console pour un incident
                        # déjà résolu. On exige 3 tours consécutifs (~45 s de
                        # silence) avant de déranger l'utilisateur.
                        misses = getattr(cls, "_pw_wedge_misses", 0) + 1
                        cls._pw_wedge_misses = misses
                        logger.warning(f"[screendiag] pw-dump muet après 5s "
                                       f"({misses}/{cls.PW_WEDGE_ALERT_AFTER}) — PipeWire ne répond plus")
                        # Ce n'est PAS PipeWire qui meurt : c'est un client
                        # pw-dump pendu qui bloque tous les suivants. Mesuré le
                        # 31/08 : `pactl` répondait normalement, `pw-dump` et
                        # `pw-cli` étaient muets, et tuer l'unique pw-dump pendu
                        # a tout rétabli sur-le-champ. On le purge donc au 2e
                        # échec au lieu d'aller conseiller un redémarrage de
                        # console — remède que je croyais obligatoire et qui ne
                        # l'est pas.
                        if misses >= 2:
                            try:
                                await (await create_subprocess_exec(
                                    "pkill", "-x", "pw-dump",
                                    stdout=DEVNULL, stderr=DEVNULL)).wait()
                                logger.info("[screendiag] clients pw-dump pendus purgés")
                            except Exception as e:
                                logger.warning(f"[screendiag] purge pw-dump: {e!r}")
                        if misses >= cls.PW_WEDGE_ALERT_AFTER and not getattr(cls, "_pw_wedge_toasted", False):
                            cls._pw_wedge_toasted = True
                            await cls._toast("Steamcord",
                                             "Screen capture stopped responding. Recovery was "
                                             "attempted automatically — try Go Live again.", urgent=True)
                        await sleep(15)
                        continue
                    if getattr(cls, "_pw_wedge_misses", 0):
                        logger.info(f"[screendiag] PipeWire répond de nouveau "
                                    f"(après {cls._pw_wedge_misses} sondage(s) muet(s))")
                    cls._pw_wedge_misses = 0
                    cls._pw_wedge_toasted = False
                    objs = loads(out.decode() or "[]")
                    nodes = {}
                    for n in objs:
                        if not str(n.get("type", "")).endswith("Node"):
                            continue
                        pr = (n.get("info", {}) or {}).get("props", {}) or {}
                        mc = str(pr.get("media.class", "")); nm = str(pr.get("node.name", ""))
                        nodes[n.get("id")] = (nm, mc)
                        if "Video" in mc or "gamescope" in (nm + mc).lower() or "screen" in nm.lower():
                            vids.append(f"{n.get('id')}:{nm}:{mc}")
                    await cls._watch_ghost_capture(objs, nodes)
                    await cls._warn_steam_recording(nodes, objs)
                except Exception as e:
                    vids = [f"pw-dump err {e!r}"]
                # Seulement quand ÇA CHANGE (#44 : bastiHST90 a trouvé son journal
                # noyé sous cette ligne, 4 par minute et jamais deux différentes).
                # Ce qu'on veut lire dans un log joint à un rapport, ce sont les
                # transitions — le node qui apparaît, gamescope qui s'en va —, pas
                # la preuve répétée que rien n'a bougé.
                line = f"[screendiag] gamescope={in_game} video_nodes={vids}"
                if line != cls._screendiag_last:
                    cls._screendiag_last = line
                    logger.info(line)
            except Exception as e:
                logger.warning(f"[screendiag] {e!r}")
            await sleep(15)

    # Dernière ligne d'état écrite par screendiag, pour ne journaliser que les
    # changements (voir la boucle ci-dessus).
    _screendiag_last = ""

    # #69 : l'enregistrement de jeu de Steam lit AUSSI l'écran gamescope (node
    # « steam » en Stream/Input/Video, vu dans les logs de justEhCupcake à
    # 06:35:50). Deux lecteurs sur le node gamescope = l'un n'a plus d'images
    # (même mécanisme que l'aperçu QAM retiré en septembre) → le partage fige.
    # On ne peut pas l'empêcher depuis Steamcord : on prévient, une fois par
    # partage, et seulement quand les deux tournent EN MÊME TEMPS.
    # #91 (BeanieBoy981, 07/11) : même cause, autre symptôme — l'image partagée
    # découpée en quatre copies ; corrigé chez lui en coupant l'enregistrement.
    _steam_rec_warned = False
    _steam_rec_seen = ""

    @staticmethod
    def _gamescope_format(objs):
        """Format vidéo négocié sur le node gamescope (BGRx, NV12…) ou None."""
        for o in objs or []:
            if not str(o.get("type", "")).endswith("Node"):
                continue
            info = o.get("info") or {}
            if (info.get("props") or {}).get("node.name") != "gamescope":
                continue
            for f in (info.get("params") or {}).get("Format") or []:
                if isinstance(f, dict) and f.get("format"):
                    return str(f["format"])
        return None

    @staticmethod
    def _is_client_node(name):
        """Node PipeWire de notre Discord : Vesktop, ou Equibop à sa place (#31)."""
        return any(k in str(name).lower() for k in ("vesktop", "equibop"))

    @classmethod
    async def _warn_steam_recording(cls, nodes, objs=None):
        vids = [nm for nm, mc in nodes.values() if mc == "Stream/Input/Video"]
        capturing = any(cls._is_client_node(nm) for nm in vids)
        steam_rec = any(nm == "steam" for nm in vids)
        fmt = cls._gamescope_format(objs)
        # #144 : en NV12, Chromium peut abandonner sa capture entre deux sondages
        # (15 s) : le node vesktop n'est alors jamais vu et l'alerte restait
        # muette, pendant que Discord diffusait le son sans image. Discord dit
        # s'il partage : on s'y fie, mais seulement si NV12 est constaté.
        try:
            live = bool(cls.evt_handler.me.is_live)
        except Exception:
            live = False
        sharing = capturing or live
        # #144 : partage et enregistrement ensemble, mais pas d'alerte → le journal
        # doit dire pourquoi (format, capture vue ou non), à chaque changement.
        seen = (f"partage + enregistrement Steam : format={fmt} capture={capturing} "
                f"discord_live={live}") if steam_rec and sharing else ""
        if seen != cls._steam_rec_seen:
            cls._steam_rec_seen = seen
            if seen:
                logger.info(f"[screendiag] {seen}")
        # Mesuré 06/10 : le partage ne casse QUE si l'enregistrement Steam a
        # imposé NV12 avant lui (Chromium n'en tire rien). En BGRx (partage
        # démarré d'abord), les deux cohabitent → pas d'alerte.
        if steam_rec and sharing and fmt not in (None, "NV12"):
            return
        if steam_rec and not capturing and fmt != "NV12":
            return
        if not (sharing and steam_rec):
            if not sharing:
                cls._steam_rec_warned = False      # prochain partage : on reprévient
            return
        if cls._steam_rec_warned:
            return
        cls._steam_rec_warned = True
        logger.warning("[screendiag] enregistrement de jeu Steam actif pendant le partage "
                       "d'écran → deux lecteurs sur le node gamescope, le partage peut figer "
                       "ou être découpé en copies (#69, #91)")
        # Conseil SANS couper l'enregistrement en pleine partie : le faire a
        # planté Steam le 06/10 (« Driver deadlock in hardware accelerated
        # desktop capture » → fatal assert, 1 coupure sur 3). D'où l'abandon de
        # la pause automatique testée le même jour.
        await cls._toast("Steamcord",
                         "Steam's game recording started before your screen share, which can "
                         "freeze it or split the image into copies. Next time, start the share "
                         "before the recording, or turn off background recording before "
                         "launching the game.", urgent=True)

    # Nombre de tours de screendiag (15 s chacun) pendant lesquels un
    # consommateur fantôme doit persister avant qu'on redémarre Vesktop.
    GHOST_TICKS_BEFORE_RECOVERY = 3

    @staticmethod
    def _release_shim_sessions():
        """SIGUSR1 → portal_shim.close_all(), même règle que gst_webrtc : PID lu
        dans le pidfile et revérifié dans /proc (SIGUSR1 tue par défaut)."""
        import os, signal as _sig
        import vesktop as _v
        rt = _v._user_env().get("XDG_RUNTIME_DIR") or "/run/user/1000"
        try:
            with open(os.path.join(rt, "steamcord-portal-shim.pid"), encoding="utf-8") as f:
                pid = int(f.read().strip())
            with open(f"/proc/{pid}/cmdline", "rb") as f:
                if b"portal_shim.py" not in f.read():
                    return
            os.kill(pid, _sig.SIGUSR1)
        except Exception as e:
            logger.info(f"[screendiag] sessions portail non relâchées: {e!r}")

    @classmethod
    async def _watch_ghost_capture(cls, objs, nodes):
        """Détecte un flux de capture Vesktop ORPHELIN sur le node gamescope.

        Quand un `getDisplayMedia` n'aboutit pas (modale jamais validée, portail
        muet), Chromium garde son flux PipeWire sur le node gamescope POUR
        TOUJOURS. Ce consommateur fantôme fait ensuite échouer *tout* Go Live
        suivant : le portail natif comme le relais GStreamer butent sur
        `assertion 'gst_caps_is_fixed (pwsrc->caps)' failed` en tentant d'être le
        2e consommateur. Mesuré chez le user le 01/09 — plus aucun partage
        possible jusqu'à ce qu'on redémarre Vesktop à la main.
        `SIGUSR1` au portal_shim NE LE LIBÈRE PAS : le blocage est dans Chromium.

        On exige un LIEN gamescope → vesktop, pas seulement l'existence d'un node
        vesktop : regarder le partage de quelqu'un d'autre crée aussi des nodes
        vidéo, et les tuer serait une régression. Et on exige
        GHOST_TICKS_BEFORE_RECOVERY tours consécutifs (~45 s) : pendant une
        acquisition normale le consommateur apparaît ~4 s avant que `is_live` ne
        passe à vrai, ce qui serait un faux positif garanti à un seul tour.
        """
        live = False
        try:
            live = bool(cls.evt_handler.me.is_live)
        except Exception:
            live = True          # doute → on ne touche à rien
        ghost = False
        if not live:
            src = {i for i, (nm, mc) in nodes.items() if "gamescope" in nm.lower()}
            for o in objs:
                if not str(o.get("type", "")).endswith("Link"):
                    continue
                info = o.get("info", {}) or {}
                out_id = info.get("output-node-id")
                in_id = info.get("input-node-id")
                if out_id in src and cls._is_client_node(nodes.get(in_id, ("", ""))[0]):
                    ghost = True
                    break
        if not ghost:
            cls._ghost_ticks = 0
            return
        cls._ghost_ticks = getattr(cls, "_ghost_ticks", 0) + 1
        logger.warning(f"[screendiag] capture Vesktop orpheline sur le node gamescope "
                       f"({cls._ghost_ticks}/{cls.GHOST_TICKS_BEFORE_RECOVERY}) — "
                       f"aucun partage actif")
        if cls._ghost_ticks < cls.GHOST_TICKS_BEFORE_RECOVERY:
            return
        # DERNIÈRE VÉRIFICATION avant un geste destructeur : demander à DISCORD,
        # pas à notre propre cache. `is_live` peut se désynchroniser — vu le
        # 31/08, le QAM restait bloqué sur « Arrêter le Go Live » pour un stream
        # qui n'existait plus. Si la désynchro part dans l'autre sens (is_live
        # faux alors que la personne partage vraiment), redémarrer Vesktop lui
        # tuerait son partage EN COURS : une régression bien pire que le bug
        # qu'on répare. Dans le doute — client absent, requête en échec — on
        # s'abstient et on réessaiera au prochain tour.
        try:
            api = getattr(cls.evt_handler, "api", None)
            if api is None:
                raise RuntimeError("client Discord absent")
            st = await wait_for(api.get_active_stream(), 10)
            if st and st.get("active"):
                logger.info(f"[screendiag] Discord signale un partage actif "
                            f"(state={st.get('state')}) — pas de redémarrage, "
                            f"notre is_live était désynchronisé")
                cls._ghost_ticks = 0
                return
        except Exception as e:
            logger.warning(f"[screendiag] état du partage illisible ({e!r}) — "
                           f"on s'abstient de redémarrer Vesktop")
            cls._ghost_ticks = 0
            return
        cls._ghost_ticks = 0
        # EN APPEL : ne jamais tuer Vesktop — ça éjecte l'utilisateur du vocal
        # (vécu 27/09 20:02, ~30 s après l'arrêt d'un Go Live). Avec la capture
        # directe (#57), Chromium garde parfois le capteur 15 à 30 s de plus puis
        # le lâche seul, et un Go Live relancé entre-temps RÉUTILISE ce capteur
        # (mesuré 20:00:20) : « plus aucun Go Live possible » n'est plus vrai.
        # On se contente de fermer les sessions portail, sans rien couper.
        if getattr(cls.evt_handler, "vc_channel_id", None) is not None:
            cls._release_shim_sessions()
            logger.warning("[screendiag] capture orpheline mais appel en cours → "
                           "sessions portail fermées, Vesktop PAS redémarré")
            return
        logger.warning("[screendiag] redémarrage de Vesktop pour libérer la capture "
                       "orpheline (sinon plus aucun Go Live n'est possible)")
        import vesktop as _v
        if await _v.kill_for_recovery("[screendiag]"):
            await cls._toast("Steamcord",
                             "Screen capture was stuck and has been released. "
                             "Discord is reconnecting — Go Live works again.", urgent=True)

    @classmethod
    async def logout_discord(cls):
        # Déconnexion totale de Discord (invalide le token + retour login/QR).
        await cls.evt_handler.send_client({"type": "$logout"})

    # ── Sélection des périphériques audio (sortie/entrée) pour Discord ──────────
    # Discord/Vesktop ne voit que "Default" en headless → on pilote au niveau
    # SYSTÈME via PipeWire (pactl), en routant les flux de Vesktop par-application.
    # Ça permet p.ex. d'envoyer le son Discord UNIQUEMENT vers le casque.
    @classmethod
    async def _pactl(cls, *args, want_json=False):
        if host.WINDOWS:
            return ""
        import vesktop
        pre = ("-f", "json") if want_json else ()
        p = await create_subprocess_exec("pactl", *pre, *args, stdout=PIPE, stderr=DEVNULL, env=vesktop._user_env())
        # ⚠ pactl pend indéfiniment quand PipeWire n'enregistre plus de clients
        # (wedge du 19/07) : sans timeout, le _golive_lock resterait pris pour
        # toujours et plus aucun go_live/stop ne passerait. "" est sûr pour tous
        # les appelants (strip() / loads(x or "[]")).
        try:
            out, _ = await wait_for(p.communicate(), 5)
        except Exception:
            try:
                p.kill()
            except ProcessLookupError:
                pass
            logger.warning(f"pactl {' '.join(args[:2])}: muet après 5s — PipeWire ne répond plus ?")
            return ""
        return out.decode()

    @classmethod
    @linux_only(None)
    async def get_stream_volume(cls):
        # Volume BROADCAST du Go Live = volume de la source virtuelle venmic
        # (vencord-screen-share, null-audio-sink avec channelVolumes) : atténue
        # ce que les SPECTATEURS entendent. Régler son propre volume « stream »
        # côté Discord est IGNORÉ par le moteur (on n'entend pas son propre
        # live) — c'était le slider fantôme qui retombait à 18 %.
        from json import loads
        try:
            for s in loads(await cls._pactl("list", "sources", want_json=True) or "[]"):
                if s.get("name") == "vencord-screen-share":
                    for v in (s.get("volume") or {}).values():
                        pct = str(v.get("value_percent", "")).rstrip("%")
                        if pct.isdigit():
                            return int(pct)
        except Exception:
            pass
        return None

    @classmethod
    @linux_only(False)
    async def set_stream_volume(cls, volume):
        try:
            v = max(0, min(100, int(volume)))
            await cls._pactl("set-source-volume", "vencord-screen-share", f"{v}%")
            return True
        except Exception:
            return False

    @staticmethod
    def _dev_label(d):
        # En locale française, `pactl -f json` ne sait pas encoder une
        # description accentuée (« Stéréo analogique ») : il écrit « Invalid
        # non-ASCII character » sur stderr et rend "(null)". Le QAM affichait
        # alors le nom technique `alsa_output…`. Les propriétés du nœud portent
        # un nom lisible sans accent ajouté par la traduction : on s'y replie.
        props = d.get("properties") or {}
        for v in (d.get("description"), props.get("node.nick"),
                  props.get("device.description"), props.get("device.product.name")):
            if v and v != "(null)":
                return v
        return d.get("name", "")

    @classmethod
    @linux_only({"error": "audio devices are managed by Windows"})
    async def get_audio_devices(cls):
        from json import loads
        try:
            sinks = loads(await cls._pactl("list", "sinks", want_json=True) or "[]")
            sources = loads(await cls._pactl("list", "sources", want_json=True) or "[]")
            def_sink = (await cls._pactl("get-default-sink")).strip()
            def_source = (await cls._pactl("get-default-source")).strip()
        except Exception as e:
            return {"error": str(e)}
        outputs = [{"name": s.get("name", ""), "label": cls._dev_label(s)} for s in sinks]
        # Entrées : exclure les monitors (rebouclage de sortie, pas un vrai micro).
        inputs = [{"name": s.get("name", ""), "label": cls._dev_label(s)}
                  for s in sources if not s.get("name", "").endswith(".monitor")]
        return {
            "outputs": outputs, "inputs": inputs,
            "default_output": def_sink, "default_input": def_source,
            "selected_output": cls._audio_out or "auto",
            "selected_input": cls._audio_in or "auto",
        }

    @classmethod
    @linux_only(False)
    async def set_audio_output(cls, name):
        cls._audio_out = None if name in (None, "auto") else name
        cls._save_audio_cfg()
        if cls._audio_out is None and not cls._ga_active:
            # Retour « Auto » : _apply_audio_routing ne touche pas aux flux
            # quand la cible est None → sans ce reset ils restaient collés au
            # dernier choix manuel (issue #14).
            await cls._reset_vesktop_routing(outputs=True)
        await cls._apply_audio_routing()
        return True

    @classmethod
    @linux_only(False)
    async def set_audio_input(cls, name):
        cls._audio_in = None if name in (None, "auto") else name
        cls._save_audio_cfg()
        if cls._audio_in is None and not cls._ga_active:
            await cls._reset_vesktop_routing(inputs=True)
        await cls._apply_audio_routing()
        return True

    @classmethod
    @linux_only({"ok": False})
    async def reload_audio_devices(cls):
        """Bouton « Recharger les périphériques audio » (issue #48).

        Côté système : si la source par défaut est restée sur un monitor ou sur
        un de nos montages alors qu'un vrai micro existe, on la lui rend, puis
        on remet le routage des flux Vesktop. Rien de tout ça pendant un Go
        Live ou un partage du son du jeu : ces modes posent eux-mêmes la source
        et la piste du partage, et les déplacer coupe le son du spectateur.
        Côté Discord : relecture de la liste des périphériques et réouverture
        de la capture (voir `$reload_audio_devices` dans steamcord_client.js)."""
        from json import loads
        report = {"fixed_default": None, "busy": False, "client": None}
        live = False
        try:
            live = bool(cls.evt_handler.me.is_live)
        except Exception:
            pass
        report["busy"] = bool(cls._ga_active or live or cls._golive_silence_restore is not None)
        if not report["busy"]:
            try:
                src = (await cls._pactl("get-default-source")).strip()
                if src.endswith(".monitor") or "steamcord_" in src:
                    real = cls._real_capture_source(
                        loads(await cls._pactl("list", "sources", want_json=True) or "[]"))
                    if real:
                        await cls._pactl("set-default-source", real)
                        report["fixed_default"] = real
                await cls._reset_vesktop_routing(outputs=cls._audio_out is None,
                                                 inputs=cls._audio_in is None)
                await cls._apply_audio_routing()
            except Exception as e:
                logger.warning(f"[audio] rechargement côté système KO: {e!r}")
        try:
            report["client"] = await cls.evt_handler.api.reload_audio_devices()
        except Exception as e:
            report["client"] = {"error": repr(e)}
        logger.info(f"[audio] rechargement des périphériques : {report}")
        return report

    @classmethod
    async def _reset_vesktop_routing(cls, outputs=False, inputs=False):
        """Ramène les flux Vesktop sur le périphérique système par défaut
        (@DEFAULT_SINK@/@DEFAULT_SOURCE@ sont résolus par pactl)."""
        from json import loads
        try:
            if outputs:
                for si in loads(await cls._pactl("list", "sink-inputs", want_json=True) or "[]"):
                    if cls._is_vesktop_stream(si):
                        await cls._pactl("move-sink-input", str(si.get("index")), "@DEFAULT_SINK@")
            if inputs:
                for so in loads(await cls._pactl("list", "source-outputs", want_json=True) or "[]"):
                    if cls._is_vesktop_stream(so):
                        if cls._is_golive_capture_output(so):
                            continue   # piste du Go Live : elle lit le jeu isolé
                        await cls._pactl("move-source-output", str(so.get("index")), "@DEFAULT_SOURCE@")
        except Exception as e:
            logger.warning(f"audio routing reset failed: {e!r}")

    @staticmethod
    def _is_vesktop_stream(s):
        props = s.get("properties", {}) or {}
        blob = " ".join(str(v) for v in props.values()).lower()
        return ("vesktop" in blob) or ("equibop" in blob) or ("discord" in blob) or ("electron" in blob)

    @staticmethod
    def _is_accessibility_stream(s):
        """#132 : la voix d'un lecteur d'écran (Linda, Orca via speech-dispatcher…)
        reste sur la vraie sortie : elle ne doit jamais partir dans un Go Live
        ni dans le partage du son du jeu."""
        props = s.get("properties", {}) or {}
        role = str(props.get("media.role", "")).strip().lower()
        binary = str(props.get("application.process.binary", "")).strip().lower()
        app = str(props.get("application.name", "")).strip().lower()
        return (role == "accessibility"
                or binary.startswith("speech-dispatcher") or binary.startswith("sd_")
                or "speech-dispatcher" in app)

    @classmethod
    async def _apply_audio_routing(cls):
        from json import loads
        out_target = cls._audio_out
        in_target = cls._audio_in
        if cls._ga_active:
            # Partage audio jeu : Vesktop ÉCOUTE sur la vraie sortie (surtout pas le
            # sink jeu, sinon la voix des autres repartirait dans le mix = écho) et
            # CAPTURE le mix micro+jeu à la place du micro.
            out_target = out_target or cls._ga_real_sink
            in_target = "steamcord_mic"
        # #58 : pendant un Go Live, le jeu appartient au sink du partage. Le
        # renvoyer dans `steamcord_game` vidait le stream et ne laissait le jeu
        # que dans le micro — le spectateur l'entendait même stream coupé. Le
        # mix du micro lit alors le monitor du partage (_ga_sync_game_branch).
        on_share = cls._ga_active and cls._golive_game_on_share()
        game_target = "steamcord_share_sink" if on_share else "steamcord_game"
        own = set(cls._ga_modules) | set(cls._golive_bridge_mods)
        try:
            if out_target or cls._ga_active:
                foreign = await cls._foreign_sinks() if cls._ga_active else set()
                for si in loads(await cls._pactl("list", "sink-inputs", want_json=True) or "[]"):
                    if cls._is_vesktop_stream(si):
                        if out_target:
                            await cls._pactl("move-sink-input", str(si.get("index")), out_target)
                    elif cls._ga_active and str(si.get("owner_module", "")) not in own \
                            and str(si.get("sink")) not in foreign:      # #152
                        # Tout le reste (jeu, système) joue dans le sink jeu — les
                        # nouveaux flux y vont déjà (default sink), ceci rattrape les
                        # apps qui ciblent un sink explicite. Move idempotent.
                        # Sauf le lecteur d'écran (#132) : vraie sortie.
                        dest = game_target
                        if cls._is_accessibility_stream(si):
                            dest = out_target or cls._ga_real_sink
                        if dest:
                            await cls._pactl("move-sink-input", str(si.get("index")), dest)
            if cls._ga_active:
                await cls._ga_sync_game_branch(on_share)
            if in_target:
                for so in loads(await cls._pactl("list", "source-outputs", want_json=True) or "[]"):
                    if cls._is_vesktop_stream(so):
                        # RecordStream du Go Live est une seconde capture : elle
                        # doit lire le jeu isolé, jamais le micro de l'appel.
                        if cls._is_golive_capture_output(so):
                            continue
                        await cls._pactl("move-source-output", str(so.get("index")), in_target)
        except Exception as e:
            logger.warning(f"audio routing failed: {e!r}")

    @classmethod
    def _golive_game_on_share(cls):
        """Le pont du Go Live est monté ET isole le jeu (sortie réelle connue)."""
        return bool(cls._golive_bridge_mods) and bool(cls._golive_bridge_real_sink)

    @classmethod
    async def _ga_sync_game_branch(cls, on_share):
        """Branche 🎮 du mix micro : elle lit le jeu là où il joue.

        Hors Go Live, le jeu est dans `steamcord_game` ; pendant, il est dans
        `steamcord_share_sink` (#58). On déplace la capture du loopback plutôt
        que de le recréer : sa jauge (volume du sink-input) reste intacte.
        """
        from json import loads
        mid = cls._ga_loop_mod.get("game")
        if not mid:
            return
        src = "steamcord_share_sink.monitor" if on_share else "steamcord_game.monitor"
        try:
            # Le JSON de pactl donne `source` en index, jamais en nom.
            src_idx = None
            for line in (await cls._pactl("list", "sources", "short")).splitlines():
                parts = line.split("\t")
                if len(parts) > 1 and parts[1] == src:
                    src_idx = parts[0]
            if src_idx is None:
                return
            for so in loads(await cls._pactl("list", "source-outputs", want_json=True) or "[]"):
                if str(so.get("owner_module")) != str(mid):
                    continue
                if str(so.get("source")) == src_idx:
                    return
                out = await cls._pactl("move-source-output", str(so.get("index")), src)
                logger.info("[gameaudio] branche jeu du micro → %s (%s)", src, out.strip() or "ok")
        except Exception as e:
            logger.warning(f"[gameaudio] branche jeu → {src}: {e!r}")

    @classmethod
    async def _audio_routing_watcher(cls):
        # Les flux Vesktop apparaissent/disparaissent (à chaque appel) → on ré-applique
        # le routage périodiquement pour qu'un nouveau flux suive le choix de l'user.
        while True:
            try:
                if cls._audio_out or cls._audio_in or cls._ga_active:
                    await cls._apply_audio_routing()
                # Go Live sans partage du son du jeu : le jeu n'était routé qu'au
                # montage du pont → un jeu lancé APRÈS le début du stream restait
                # sur le casque, absent du stream (mesuré 27/09 : flux OpenAL
                # « steam » → HDMI, share sink vide). Avec le partage actif,
                # _apply_audio_routing s'en charge déjà.
                elif cls._golive_bridge_mods:
                    await cls._golive_route_game(True)
                # Nouveau flux (jeu lancé, appel rejoint) : il arrive à 100 %.
                if cls._chat_mix_wanted():
                    await cls._apply_chat_mix()
            except Exception:
                pass
            await sleep(4)

    @classmethod
    def _chat_mix_wanted(cls):
        return cls._chat_mix != 50 or bool(cls._mix_touched) or bool(cls._load_mix_apps())

    # Écoutes `pactl subscribe` en cours, arrêtées au déchargement. Sans ça,
    # chaque rechargement en laissait une orpheline, et au bout d'une soixantaine
    # PipeWire refuse toute nouvelle application (64 connexions au plus) : plus
    # de son nulle part jusqu'au redémarrage (mesuré le 16/12).
    _pactl_subs: set = set()

    @classmethod
    async def _pactl_subscribe(cls):
        from asyncio import create_subprocess_exec
        import vesktop
        proc = await create_subprocess_exec(
            "pactl", "subscribe", stdout=PIPE, stderr=DEVNULL,
            env=dict(vesktop._user_env(), LC_ALL="C", LANG="C"))
        cls._pactl_subs = {p for p in cls._pactl_subs if p.returncode is None} | {proc}
        return proc

    @classmethod
    async def _chat_mix_event_watcher(cls):
        """Applique Chat Mix dès qu'un flux apparaît (#107).

        Le sondage de _audio_routing_watcher passe toutes les 4 s : un nouveau
        flux du jeu (son, réouverture de la sortie) jouait jusque-là à 100 %
        avant d'être baissé, d'où un pic de volume bref. `pactl subscribe`
        signale les créations et changements. Un flux déjà présent peut changer
        de volume ou de sortie sans être recréé. Nos propres changements sont
        sans effet supplémentaire : _apply_chat_mix ne réécrit pas sa cible."""
        from asyncio import wait_for, TimeoutError as _TO
        while True:
            if not cls._chat_mix_wanted():
                await sleep(4)
                continue
            proc = None
            try:
                proc = await cls._pactl_subscribe()
                while cls._chat_mix_wanted():
                    try:
                        line = await wait_for(proc.stdout.readline(), timeout=5)
                    except _TO:
                        continue
                    if not line:
                        break
                    if b" on sink-input #" in line and (b"'new'" in line or b"'change'" in line):
                        await cls._apply_chat_mix()
            except Exception as e:
                logger.warning(f"[chatmix] écoute PipeWire: {e!r}")
            finally:
                if proc and proc.returncode is None:
                    try:
                        proc.kill()
                    except ProcessLookupError:
                        pass
                    try:
                        await proc.wait()
                    except Exception:
                        pass
            await sleep(2)

    # ── Équilibre Jeu ↔ Discord (ce que l'on entend) ─────────────────────────
    # Suggestion Reddit (r/steammachine, 29/09) : le curseur « chat / jeu » de la
    # PlayStation. On ne touche QUE les flux qui jouent dans la vraie sortie
    # (casque/HDMI) : ceux qui partent vers l'appel ou le Go Live (steamcord_mix,
    # steamcord_share_sink…) ne passent pas par là, donc les autres n'entendent
    # aucun changement. Selon ce qui est actif, le jeu arrive dans la sortie soit
    # directement, soit par un loopback (partage du son du jeu, pont du Go Live) ;
    # Discord soit directement (Vesktop), soit par le loopback du pont BoneCast
    # (bonecast_discord). Tout ce qui n'est pas Discord compte comme « jeu ».
    # ⚠️ BoneCast capture le son du jeu sur le monitor de la sortie : pendant un
    # live BoneCast, baisser le jeu le baisse aussi pour ses spectateurs.
    @staticmethod
    def _chat_mix_levels(m):
        m = max(0, min(100, int(m)))
        return min(100, m * 2), min(100, (100 - m) * 2)     # (discord, jeu)

    @classmethod
    def _in_call(cls):
        return getattr(cls.evt_handler, "vc_channel_id", None) is not None

    @classmethod
    async def _real_output_sink(cls):
        # Seulement une sortie PRÉSENTE : le casque mémorisé dans _audio_out peut
        # être débranché, et son nom ne correspond alors à aucun sink → le mix ne
        # trouvait plus rien à régler (mesuré 01/10, sortie HDMI seule).
        present = {l.split("	")[1] for l in (await cls._pactl("list", "short", "sinks")).splitlines()
                   if l.count("	") >= 1}
        for name in (cls._ga_real_sink, cls._golive_bridge_real_sink, cls._audio_out):
            if name and "steamcord_" not in name and name in present:
                return name
        d = (await cls._pactl("get-default-sink")).strip()
        return d if d and "steamcord_" not in d and "bonecast_" not in d else None

    @classmethod
    async def _apply_chat_mix(cls):
        from asyncio import Lock
        if cls._chat_mix_lock is None:
            cls._chat_mix_lock = Lock()
        async with cls._chat_mix_lock:
            await cls._apply_chat_mix_locked()

    @classmethod
    def _chat_mix_game_mode(cls):
        if host.WINDOWS or _desktop_session():
            return False
        try:
            import vesktop
            return bool(vesktop.proc_running(comm="gamescope|gamescope-wl"))
        except Exception:
            return False

    @staticmethod
    def _mix_app_key(props):
        """Same application across its streams (not the PID, which changes)."""
        return str(props.get("application.process.binary") or props.get("application.name") or "")

    @classmethod
    def _load_mix_apps(cls):
        if cls._mix_apps is None:
            from json import load
            try:
                with open(cls._MIX_APPS_CFG, encoding="utf-8") as f:
                    data = load(f)
                cls._mix_apps = {k: v for k, v in data.items() if isinstance(k, str) and isinstance(v, dict)
                                 and all(isinstance(v.get(x), list) for x in ("applied", "original", "restore"))} \
                    if isinstance(data, dict) else {}
            except Exception:
                cls._mix_apps = {}
        return cls._mix_apps

    @classmethod
    def _save_mix_apps(cls):
        from json import dump
        try:
            os.makedirs(os.path.dirname(cls._MIX_APPS_CFG), exist_ok=True)
            with open(cls._MIX_APPS_CFG + ".tmp", "w", encoding="utf-8") as f:
                dump(cls._mix_apps or {}, f)
            os.replace(cls._MIX_APPS_CFG + ".tmp", cls._MIX_APPS_CFG)
        except Exception as e:
            logger.warning(f"[chatmix] save {cls._MIX_APPS_CFG}: {e!r}")

    @classmethod
    async def _apply_chat_mix_locked(cls):
        from json import loads
        # Desktop mixers retain ownership. Only restore streams we actually
        # changed, and only if their volume still matches our last write.
        active = cls._chat_mix_enabled and cls._chat_mix_game_mode() and cls._in_call()
        m = cls._chat_mix if active else 50
        apps = cls._load_mix_apps()
        apps_before = repr(apps)
        if m == 50 and not cls._mix_touched and not apps:
            return
        try:
            inputs = loads(await cls._pactl("list", "sink-inputs", want_json=True) or "[]")
            present = {str(si.get("index")) for si in inputs}
            for idx in set(cls._mix_touched) - present:
                cls._mix_touched.pop(idx, None)
            real_idx, mods = None, {}
            if m != 50:
                real = await cls._real_output_sink()
                sinks = loads(await cls._pactl("list", "sinks", want_json=True) or "[]")
                real_idx = next((str(x.get("index")) for x in sinks if x.get("name") == real), None)
                # A failed/partial device snapshot is not an instruction to
                # disable Chat Mix. Restoring every owned stream here briefly
                # raised game volume until the next successful reconciliation.
                if real_idx is None:
                    if not getattr(cls, "_chat_mix_output_missing", False):
                        logger.warning("[chatmix] output unavailable; preserving current stream volumes")
                    cls._chat_mix_output_missing = True
                    return
                cls._chat_mix_output_missing = False
                for line in (await cls._pactl("list", "short", "modules")).splitlines():
                    parts = line.split("\t")
                    if len(parts) >= 3:
                        mods[parts[0]] = parts[2]
            d, g = cls._chat_mix_levels(m)
            for si in inputs:
                idx = str(si.get("index"))
                props = si.get("properties") or {}
                identity = (str(si.get("client")), props.get("application.process.id"),
                            props.get("application.process.binary"), props.get("media.name"))
                volumes = [str(v.get("value_percent", "100%")) for v in (si.get("volume") or {}).values()]
                if not volumes:
                    continue
                saved = cls._mix_touched.get(idx)
                if saved and saved["identity"] != identity:
                    cls._mix_touched.pop(idx, None)
                    saved = None
                # Les sons d'interface/notification ne sont pas du son de jeu
                # (#106). Steam réutilise « steam » pour plusieurs flux : ne
                # pas leur appliquer une base héritée d'un jeu ou du navigateur.
                if props.get("media.role") in ("event", "notification"):
                    if saved:
                        if volumes == saved["applied"]:
                            await cls._pactl("set-sink-input-volume", idx, *saved["restore"])
                        cls._mix_touched.pop(idx, None)
                    continue
                key = cls._mix_app_key(props)
                # A new stream that starts at the volume we set for this
                # application inherited it from WirePlumber (#96): its real
                # baseline is the one we remembered, not the reduced volume.
                inherited = apps.get(key) if key and saved is None else None
                if inherited and volumes != inherited["applied"]:
                    inherited = None
                if m == 50 or str(si.get("sink")) != real_idx:
                    if saved:
                        if volumes == saved["applied"]:
                            await cls._pactl("set-sink-input-volume", idx, *saved["restore"])
                        cls._mix_touched.pop(idx, None)
                        apps.pop(key, None)
                    elif inherited and m == 50:
                        await cls._pactl("set-sink-input-volume", idx, *inherited["restore"])
                        apps.pop(key, None)
                    continue
                # An external mixer changed this stream: keep its new baseline.
                if inherited:
                    saved = {"identity": identity, "original": list(inherited["original"]),
                             "restore": list(inherited["restore"])}
                elif saved is None or volumes != saved["applied"]:
                    saved = {"identity": identity, "original": volumes,
                             "restore": [str(v.get("value")) if isinstance(v.get("value"), int) else str(v.get("value_percent", "100%"))
                                         for v in (si.get("volume") or {}).values()]}
                arg = mods.get(str(si.get("owner_module")), "")
                is_discord = cls._is_vesktop_stream(si) or "bonecast_discord" in arg
                gain = d if is_discord else g
                target = [f"{round(float(v.rstrip('%')) * gain / 100)}%" for v in saved["original"]]
                if volumes != target:
                    await cls._pactl("set-sink-input-volume", idx, *target)
                saved["applied"] = target
                cls._mix_touched[idx] = saved
                if key:
                    apps[key] = {"applied": target, "original": saved["original"],
                                 "restore": saved["restore"]}
        except Exception as e:
            logger.warning(f"[chatmix] {e!r}")
        if repr(apps) != apps_before:
            cls._save_mix_apps()

    @classmethod
    @linux_only({"ok": False})
    async def set_chat_mix_enabled(cls, enabled):
        if not isinstance(enabled, bool):
            return {"ok": False}
        cls._chat_mix_enabled = enabled
        cls._save_audio_cfg()
        await cls._apply_chat_mix()
        return await cls.get_chat_mix()

    @classmethod
    @linux_only({"mix": 50, "discord": 100, "game": 100})
    async def get_chat_mix(cls):
        d, g = cls._chat_mix_levels(cls._chat_mix)
        return {"mix": cls._chat_mix, "discord": d, "game": g,
                "enabled": cls._chat_mix_enabled, "active": cls._chat_mix_game_mode()}

    @classmethod
    @linux_only({"ok": False})
    async def set_chat_mix(cls, mix=50):
        try:
            cls._chat_mix = max(0, min(100, int(mix)))
        except (TypeError, ValueError):
            return {"ok": False}
        cls._save_audio_cfg()
        await cls._apply_chat_mix()
        d, g = cls._chat_mix_levels(cls._chat_mix)
        return {"ok": True, "mix": cls._chat_mix, "discord": d, "game": g}

    @classmethod
    def _load_audio_cfg(cls):
        from json import load
        try:
            with open(cls._AUDIO_CFG, encoding="utf-8") as f:
                cfg = load(f)
            cls._audio_out = cfg.get("output") or None
            cls._audio_in = cfg.get("input") or None
            if isinstance(cfg.get("mic"), dict):
                cls._mic_prefs = cfg["mic"]
            if isinstance(cfg.get("ga_vol"), dict):
                cls._ga_vol.update({k: int(v) for k, v in cfg["ga_vol"].items()
                                    if k in cls._ga_vol})
            cls._chat_mix_enabled = cfg.get("chat_mix_enabled", True) is not False
            if isinstance(cfg.get("chat_mix"), int):
                cls._chat_mix = max(0, min(100, cfg["chat_mix"]))
        except Exception:
            pass

    @classmethod
    def _save_audio_cfg(cls):
        from json import dump
        try:
            os.makedirs(os.path.dirname(cls._AUDIO_CFG), exist_ok=True)
            with open(cls._AUDIO_CFG, "w", encoding="utf-8") as f:
                dump({"output": cls._audio_out, "input": cls._audio_in,
                      "mic": cls._mic_prefs, "ga_vol": cls._ga_vol,
                      "chat_mix": cls._chat_mix, "chat_mix_enabled": cls._chat_mix_enabled}, f)
        except Exception as e:
            logger.warning(f"save audio cfg failed: {e!r}")

    # ── Raccourci vocal (manette / clavier / souris) ──
    # La MANETTE est détectée dans le FRONTEND (SteamClient.Input est la seule API
    # qui voit les boutons Steam). Le CLAVIER et la SOURIS sont lus ICI, par
    # input_watch : CEF n'a pas le focus clavier quand un jeu tourne, donc une
    # capture globale ne peut pas vivre côté frontend. Voir defaults/input_watch.py
    # pour les contraintes de vie privée (aucun code de touche journalisé).
    _INPUT_CFG = host.settings_file("steamcord-input.json")
    _input_lock = None            # asyncio.Lock (créé à la première écriture)
    _input_watcher = None
    _input_capture = None         # {"token": str, "task": Task} pendant une capture
    _voice_cache = None           # config normalisée (évite un accès disque par touche)
    _input_active = {}            # (kind, code, node) -> source, recalculé au rescan

    VOICE_CFG_V2 = {"version": 2, "enabled": False, "mode": "toggle", "bindings": []}

    @staticmethod
    def _valid_binding(b):
        if not isinstance(b, dict):
            return False
        if b.get("kind") == "controller":
            return isinstance(b.get("buttons"), list) and all(
                isinstance(x, int) for x in b["buttons"]
            )
        if b.get("kind") in ("keyboard", "mouse"):
            return isinstance(b.get("code"), int) and isinstance(b.get("device"), dict)
        return False

    @classmethod
    def _migrate_voice_cfg(cls, raw):
        """Normalise en v2 ; la v1 était {enabled, mode, buttons[], label}.

        La migration est EN MÉMOIRE et on n'écrit la v2 qu'au premier enregistrement
        de l'utilisateur : quelqu'un qui met à jour sans toucher aux réglages garde
        un fichier relisible par l'ancienne version (retour arrière possible).
        """
        cfg = {"version": 2, "enabled": False, "mode": "toggle", "bindings": []}
        if not isinstance(raw, dict):
            return cfg
        cfg["enabled"] = bool(raw.get("enabled", False))
        cfg["mode"] = raw.get("mode") if raw.get("mode") in ("toggle", "ptt") else "toggle"
        if raw.get("version") == 2 and isinstance(raw.get("bindings"), list):
            cfg["bindings"] = [b for b in raw["bindings"] if cls._valid_binding(b)]
            return cfg
        btns = [b for b in (raw.get("buttons") or []) if isinstance(b, int)]
        if btns:
            cfg["bindings"] = [{
                "kind": "controller",
                "buttons": btns,
                "label": raw.get("label") or "",
            }]
        return cfg

    @classmethod
    def _voice_cfg(cls, refresh=False):
        if cls._voice_cache is not None and not refresh:
            return cls._voice_cache
        from json import load
        try:
            with open(cls._INPUT_CFG, encoding="utf-8") as f:
                raw = load(f)
        except Exception:
            raw = None
        cls._voice_cache = cls._migrate_voice_cfg(raw)
        return cls._voice_cache

    @classmethod
    async def get_voice_shortcut(cls):
        return cls._voice_cfg(refresh=True)

    @classmethod
    @linux_only(False)
    async def set_voice_shortcut(cls, cfg):
        from json import dump
        # Fusion sur l'existant : l'ancienne version écrasait le blob entier, donc
        # tout appelant ignorant une clé la supprimait silencieusement. Sous verrou
        # (même motif que _golive_seq_lock) pour éviter deux écritures entrelacées.
        if cls._input_lock is None:
            from asyncio import Lock
            cls._input_lock = Lock()
        async with cls._input_lock:
            merged = cls._voice_cfg(refresh=True)
            merged = dict(merged)
            if isinstance(cfg, dict):
                merged.update(cfg)
            merged["version"] = 2
            merged.pop("buttons", None)         # reliquats de la v1
            merged.pop("label", None)
            merged["bindings"] = [
                b for b in (merged.get("bindings") or []) if cls._valid_binding(b)
            ]
            try:
                os.makedirs(os.path.dirname(cls._INPUT_CFG), exist_ok=True)
                with open(cls._INPUT_CFG, "w", encoding="utf-8") as f:
                    dump(merged, f)
            except Exception as e:
                logger.warning(f"save input cfg failed: {e!r}")
                return False
            cls._voice_cache = merged
        # Le binding a pu changer : on repart d'un état de sources propre (sinon une
        # touche « tenue » d'un ancien binding resterait vraie pour toujours) et on
        # réévalue les périphériques à écouter.
        await cls._ptt_release_all()
        await cls._input_refresh()
        return True

    # ── Lecture clavier / souris ────────────────────────────────────────────
    @classmethod
    async def _input_refresh(cls):
        """Démarre, arrête ou réévalue le lecteur selon la config et la capture."""
        try:
            await cls._hid_refresh()
        except Exception as e:
            logger.warning(f"controller_hid refresh failed: {e!r}")
        cfg = cls._voice_cfg()
        wants = bool(cfg["enabled"]) and any(
            b.get("kind") in ("keyboard", "mouse") for b in cfg["bindings"]
        )
        capturing = cls._input_capture is not None
        if not (wants or capturing):
            if cls._input_watcher is not None:
                cls._input_watcher.close()
                cls._input_watcher = None
            cls._input_active = {}
            return
        try:
            import input_watch
        except Exception as e:
            logger.warning(f"input_watch unavailable: {e!r}")
            return
        if cls._input_watcher is None:
            from asyncio import get_running_loop
            cls._input_watcher = input_watch.Watcher(
                get_running_loop(), cls._on_input_edge, cls._on_input_capture,
                log=logger.info, on_lost=cls._on_input_lost,
            )
        cls._input_watcher.rescan()
        # Résolution des empreintes → nœud COURANT. Le numéro de nœud change au
        # rebranchement (et le Bluetooth se reconnecte souvent), donc on ne se fie
        # jamais au nœud persisté : on remappe à chaque rescan.
        active = {}
        devices = input_watch.list_devices()
        for b in cfg["bindings"]:
            kind = b.get("kind")
            if kind not in ("keyboard", "mouse"):
                continue
            # PAS de `break` : l'empreinte (vendor+product+nom) ne distingue PAS
            # les nœuds d'un même périphérique, et plusieurs peuvent la partager à
            # l'octet près — mesuré sur un récepteur sans fil 2.4G grand public,
            # dont event3 et event7 sont tous deux « keyboard » avec des champs
            # identiques. S'arrêter au premier ancrait la liaison sur le nœud de
            # plus petit numéro, qui est souvent le nœud MUET : la touche liée
            # n'aurait alors jamais déclenché, sans la moindre erreur. On
            # enregistre donc TOUS les nœuds correspondants ; _input_active étant
            # déjà indexé par nœud, plusieurs entrées pour une même liaison sont
            # sans effet de bord, et l'ordre des nœuds cesse de compter.
            for d in devices:
                if d["kind"] == kind and input_watch.match(d, b.get("device")):
                    active[(kind, b["code"], d["node"])] = kind
        cls._input_active = active

    @classmethod
    def _on_input_lost(cls):
        """Un fd est mort (débranchement / réveil) : re-résoudre les nœuds."""
        create_task(cls._input_refresh())

    @classmethod
    async def _input_watchdog(cls):
        """Rescan périodique des périphériques d'entrée.

        Au RÉVEIL de veille et à chaque reconnexion Bluetooth, deux choses
        cassent en même temps : les fd ouverts deviennent morts, et
        /dev/input/eventN est RENUMÉROTÉ (vérifié sur l'appareil : le même
        clavier est passé de event18 à event19 après une mise en veille). Le
        rescan sur erreur de lecture (_on_input_lost) couvre le premier cas,
        mais un périphérique qui revient sur un nouveau nœud n'émet plus rien
        sur l'ancien fd — donc aucune erreur, donc aucun rescan. D'où ce filet
        périodique. Coût : ~20 open/close toutes les 20 s, négligeable, et rien
        du tout quand aucune liaison clavier/souris n'est configurée.
        """
        while True:
            await sleep(20)
            try:
                # Dongle rebranché / manette rallumée : même filet que ci-dessous.
                await cls._hid_refresh()
            except Exception as e:
                logger.warning(f"controller_hid refresh failed: {e!r}")
            try:
                cfg = cls._voice_cfg()
                wants = bool(cfg["enabled"]) and any(
                    b.get("kind") in ("keyboard", "mouse") for b in cfg["bindings"]
                )
                if not wants and cls._input_watcher is None:
                    continue
                await cls._input_refresh()
            except Exception as e:
                logger.warning(f"input watchdog failed: {e!r}")

    # ── Manette Valve lue en hidraw (#60) ───────────────────────────────────
    # SteamClient.Input ne livre plus aucun bouton au frontend dès qu'un jeu a le
    # focus : le raccourci manette était muet en jeu. Pour les manettes dont on
    # connaît le format (Steam Controller 2026, voir input_watch), on lit donc
    # AUSSI le dongle ici. En push-to-talk les deux chemins coexistent sans
    # risque grâce à l'agrégation par source de set_ptt ; en mode bascule, le
    # frontend se tait quand ce lecteur couvre la manette (sinon un appui QAM
    # ouvert basculerait deux fois = aucun effet).
    _hid_watcher = None
    _hid_combo = False
    _hid_key = None
    _hid_covered = False

    @classmethod
    def _hid_binding(cls):
        cfg = cls._voice_cfg()
        if not cfg["enabled"]:
            return None
        try:
            import input_watch
        except Exception:
            return None
        for b in cfg["bindings"]:
            if b.get("kind") == "controller" and b.get("buttons") \
                    and set(b["buttons"]) <= input_watch.HID_SUPPORTED_BUTTONS:
                return b
        return None

    @classmethod
    async def _hid_refresh(cls):
        b = cls._hid_binding()
        key = (tuple(b["buttons"]), cls._voice_cfg()["mode"]) if b else None
        if key != cls._hid_key:
            # Liaison changée : l'accord « tenu » de l'ancienne ne vaut plus rien.
            cls._hid_key = key
            cls._hid_combo = False
            await cls.set_ptt(False, "controller_hid")
        if b is None:
            if cls._hid_watcher is not None:
                cls._hid_watcher.close()
                cls._hid_watcher = None
        else:
            import input_watch
            if cls._hid_watcher is None:
                from asyncio import get_running_loop
                cls._hid_watcher = input_watch.HidControllerWatcher(
                    get_running_loop(), cls._on_hid_change, log=logger.info,
                )
            cls._hid_watcher.rescan()
        covered = cls._hid_watcher is not None and cls._hid_watcher.device_count > 0
        if covered != cls._hid_covered:
            cls._hid_covered = covered
            await emit("controller_hid", covered)

    @classmethod
    @linux_only(False)
    async def get_controller_hid(cls):
        return cls._hid_covered

    @classmethod
    def _on_hid_change(cls, held):
        """Appelé SYNCHRONEMENT par le lecteur hidraw : aiguillage seulement."""
        if cls._input_capture is not None:
            return                      # capture en cours : c'est elle qui décide
        b = cls._hid_binding()
        active = bool(b) and all(x in held for x in b["buttons"])
        if active == cls._hid_combo:
            return
        cls._hid_combo = active
        if cls._voice_cfg()["mode"] == "ptt":
            create_task(cls.set_ptt(active, "controller_hid"))
        elif active:
            create_task(cls._toggle_mute_notify())

    @classmethod
    def _on_input_edge(cls, kind, code, node, down):
        """Appelé SYNCHRONEMENT par le lecteur : aiguillage seulement, pas d'await.

        `code is None` = SYN_DROPPED (le noyau a jeté des événements) : notre état
        « tenu » n'est plus fiable, on relâche pour ne pas laisser le micro ouvert.
        """
        if code is None:
            create_task(cls.set_ptt(False, kind))
            return
        if (kind, code, node) not in cls._input_active:
            return                      # pas notre touche : ignorée, jamais stockée
        cfg = cls._voice_cfg()
        if cfg["mode"] == "ptt":
            create_task(cls.set_ptt(down, kind))
        elif down:
            create_task(cls._toggle_mute_notify())

    @classmethod
    async def _toggle_mute_notify(cls):
        try:
            await cls.toggle_mute()
        except Exception as e:
            logger.warning(f"toggle_mute from input failed: {e!r}")

    @classmethod
    def _on_input_capture(cls, kind, code, node, dev):
        cap = cls._input_capture
        if cap is None:
            return
        import input_watch
        payload = {
            "token": cap["token"],
            "status": "ok",
            "kind": kind,
            "code": code,
            "name": input_watch.code_name(code, kind),
            "label": input_watch.code_label(code, kind),
            "noisy": kind == "mouse" and code in input_watch.NOISY_BUTTONS,
            "device": input_watch.fingerprint(dev),
            "device_name": dev.get("name") or "",
        }
        create_task(cls._finish_capture(payload))

    @classmethod
    async def _finish_capture(cls, payload):
        cap = cls._input_capture
        if cap is None:
            return
        cls._input_capture = None
        task = cap.get("task")
        if task is not None:
            task.cancel()
        if cls._input_watcher is not None:
            cls._input_watcher.set_capturing(False)
        await emit("ptt_capture", payload)
        await cls._input_refresh()

    @classmethod
    async def _capture_timeout(cls, token, timeout_ms):
        try:
            await sleep(timeout_ms / 1000)
        except Exception:
            return
        cap = cls._input_capture
        if cap is None or cap["token"] != token:
            return
        cls._input_capture = None
        if cls._input_watcher is not None:
            cls._input_watcher.set_capturing(False)
        logger.info("input capture timed out")
        await emit("ptt_capture", {"token": token, "status": "timeout"})
        await cls._input_refresh()

    @classmethod
    @linux_only({"devices": [], "unreadable": []})
    async def list_input_devices(cls):
        """Périphériques clavier/souris réellement LISIBLES par nous.

        On ne devine pas depuis le bus ou le vendeur : input_watch tente open() sur
        chaque nœud. Un clavier présent mais absent de cette liste n'est pas lisible
        (l'UI le dit à l'utilisateur au lieu d'échouer en silence).
        """
        # Renvoie AUSSI les périphériques présents mais non ouvrables : les taire
        # laissait l'utilisateur appuyer sur un clavier qui ne répondra jamais,
        # sans aucun message. Hors SteamOS c'est le cas courant, pas un cas limite
        # (Bazzite ne pose `uaccess` que sur les joysticks).
        try:
            import input_watch
            return {"devices": input_watch.list_devices(),
                    "unreadable": input_watch.list_unreadable()}
        except Exception as e:
            logger.warning(f"list_input_devices failed: {e!r}")
            return {"devices": [], "unreadable": []}

    @classmethod
    @linux_only({"token": None, "error": "no_devices"})
    async def start_input_capture(cls, timeout_ms=10000):
        """Ouvre une fenêtre de capture ; le résultat arrive par l'événement
        `ptt_capture` (jeton apparié). Événement plutôt que promesse : l'annulation,
        l'expiration et le démontage du panneau restent explicites."""
        from secrets import token_hex
        await cls.cancel_input_capture()
        token = token_hex(8)
        cls._input_capture = {"token": token}
        await cls._input_refresh()
        if cls._input_watcher is None or cls._input_watcher.device_count == 0:
            cls._input_capture = None
            await cls._input_refresh()
            return {"token": None, "error": "no_devices"}
        cls._input_watcher.set_capturing(True)
        cls._input_capture["task"] = create_task(cls._capture_timeout(token, timeout_ms))
        logger.info("input capture started")     # jamais de code de touche
        return {"token": token, "devices": cls._input_watcher.device_count}

    @classmethod
    @linux_only(False)
    async def cancel_input_capture(cls, token=None):
        cap = cls._input_capture
        if cap is None:
            return False
        if token is not None and cap["token"] != token:
            return False
        cls._input_capture = None
        task = cap.get("task")
        if task is not None:
            task.cancel()
        if cls._input_watcher is not None:
            cls._input_watcher.set_capturing(False)
        await cls._input_refresh()
        return True

    @classmethod
    def _gst_env_or_default(cls):
        """Env des enfants GStreamer, même si _main n'a pas encore posé _gst_env.

        #38 : le repli était `dict(os.environ)`, donc l'env PyInstaller de
        plugin_loader (LD_LIBRARY_PATH/LD_PRELOAD vers /tmp/_MEI...) repassait par
        la fenêtre dès que ces lancements précédaient _main. On repart de la même
        base nettoyée que gst_env.
        """
        env = getattr(cls, "_gst_env", None)
        if env:
            return env
        import vesktop as _vesktop
        return _vesktop._user_env()

    @classmethod
    async def _ensure_screenshare_deps(cls):
        # gst_webrtc.py tourne sous le python SYSTÈME (requis pour les bindings
        # GStreamer `gi`, absents du python embarqué du plugin). Sur une machine fraîche
        # cet interpréteur n'a pas aiohttp → partage d'écran muet. On l'installe
        # automatiquement en user-site (sans root) → plugin self-contained sur toute BC-250.
        import vesktop
        env = vesktop._user_env()
        try:
            check = await create_subprocess_exec(
                sys_python(), "-c", "import aiohttp, aiohttp_cors",
                stdout=DEVNULL, stderr=DEVNULL, env=env,
            )
            if (await check.wait()) == 0:
                return
            logger.info("Screen-share deps missing — installing aiohttp (user-site) for system python…")
            proc = await create_subprocess_exec(
                sys_python(), "-m", "pip", "install", "--user", "--quiet",
                "aiohttp", "aiohttp_cors",
                stdout=DEVNULL, stderr=DEVNULL, env=env,
            )
            await proc.wait()
        except Exception as e:
            logger.warning(f"Screen-share deps auto-install failed: {e!r}")

    # ── Micro pendant le Go Live : silence si aucun vrai micro ────────────────
    # Sans micro branché, la source par défaut est le MONITOR de la sortie
    # (BC-250 : hdmi-stereo.monitor) → le canal VOIX diffuse tout le son système
    # (jeu, bips/artefacts HDMI, écho des voix des autres), EN DOUBLE du
    # soundshare venmic du stream, et le volume du live n'y peut rien (constaté
    # 19/07). Pendant un Go Live sans vrai micro : capture voix de Vesktop
    # basculée sur le monitor d'un null-sink muet → seul le stream porte l'audio
    # (contrôlable par son volume). Un vrai micro branché = on ne touche à rien.
    _golive_silence_restore = None   # source à restaurer au stop (None = inactif)
    _golive_silence_task = None      # veille « un vrai micro est-il apparu ? »

    # Pont audio du Go Live (cf. _golive_share_bridge). Modules pactl à décharger
    # au stop. Le pont est autonome : il ne dépend pas de venmic.
    _golive_bridge_mods = []
    _golive_capture_task = None

    @classmethod
    def _start_silence_watch(cls):
        """Le silence est posé une fois, au démarrage du partage. Brancher un
        casque APRÈS ne changeait rien : on restait muet jusqu'au stop, alors
        qu'un vrai micro était là (constaté 06/09, casque branché en cours de
        Go Live). On surveille donc son apparition et on lui rend la main."""
        task = cls._golive_silence_task
        if task is not None and not task.done():
            return
        cls._golive_silence_task = create_task(cls._silence_watch())

    @classmethod
    async def _silence_watch(cls):
        from json import loads
        while cls._golive_silence_restore is not None:
            await sleep(5)
            if cls._golive_silence_restore is None:
                return
            try:
                real = cls._real_capture_source(
                    loads(await cls._pactl("list", "sources", want_json=True) or "[]"))
            except Exception as e:
                logger.warning(f"[golive] veille micro: {e!r}")
                continue
            if real:
                logger.info(f"[golive] vrai micro apparu ({real}) → fin du silence")
                # Se retirer du registre AVANT : sinon la levée du silence
                # annulerait la tâche en cours d'exécution, c'est-à-dire nous.
                cls._golive_silence_task = None
                async with cls._golive_lock():
                    await cls._golive_mic_silence(False)
                return

    @staticmethod
    def _real_capture_source(sources):
        """Nom d'une VRAIE source de capture, ou None. Un `.monitor` est la
        sortie qu'on renvoie dans le micro, pas une entrée ; nos propres
        montages (silence, venmic) n'en sont pas non plus."""
        for s in sources or []:
            name = str(s.get("name", ""))
            if (not name or name.endswith(".monitor")
                    or "steamcord_" in name or "vencord-screen-share" in name):
                continue
            return name
        return None

    @classmethod
    async def _golive_mic_silence_if_no_capture(cls):
        """Silence permanent sur une machine sans micro. Ne fait rien dès qu'un
        vrai périphérique de capture existe : c'est lui que l'utilisateur veut."""
        from json import loads
        try:
            await sleep(2)  # laisser PipeWire finir d'énumérer au boot
            if await cls._adopt_leftover_silence():
                return
            if cls._real_capture_source(
                    loads(await cls._pactl("list", "sources", want_json=True) or "[]")):
                return
            await cls._golive_mic_silence(True)
        except Exception as e:
            logger.warning(f"[golive] silence au démarrage: {e!r}")

    @classmethod
    async def _adopt_leftover_silence(cls):
        """Le silence posé par l'instance PRÉCÉDENTE reste la source par défaut :
        son _unload ne peut pas finir la restauration (aucune suspension n'y
        reprend la main, cf. _unload). Sans reprise, personne ne surveillait
        plus l'arrivée d'un vrai micro : il restait muet jusqu'au reboot
        (mesuré 03/11, Elgato Wave:3 branché, silence gardé 16 s et plus).
        On le reprend à notre compte et on relance la veille : un vrai micro,
        déjà là ou branché ensuite, récupère la main en 5 s."""
        if cls._golive_silence_restore is not None:
            return False
        if (await cls._pactl("get-default-source")).strip() != "steamcord_silence_mic":
            return False
        sink = (await cls._pactl("get-default-sink")).strip()
        cls._golive_silence_restore = f"{sink}.monitor" if sink else "@DEFAULT_MONITOR@"
        logger.info("[golive] micro silencieux laissé par l'instance précédente → repris, "
                    "veille du vrai micro relancée")
        cls._start_silence_watch()
        return True

    @classmethod
    async def _golive_mic_silence(cls, enable):
        from json import loads
        try:
            if enable:
                if cls._ga_active or cls._golive_silence_restore is not None:
                    return  # partage "son du jeu" actif (il gère la source) ou déjà posé
                src = (await cls._pactl("get-default-source")).strip()
                if not src.endswith(".monitor") or "steamcord_" in src:
                    return  # vrai micro (ou déjà un de nos montages) → ne rien toucher
                out = (await cls._pactl(
                    "load-module", "module-null-sink", "sink_name=steamcord_silence",
                    "sink_properties=device.description=Steamcord-Silence")).strip()
                if not out.isdigit():
                    raise Exception(f"load-module: {out!r}")
                # Le silence doit être une VRAIE source, pas un `.monitor` :
                # WebRTC écarte les monitors, donc poser un monitor en source par
                # défaut ne rend pas la voix silencieuse — il empêche Discord
                # d'ouvrir la MOINDRE capture, voix ET son du partage. Le
                # spectateur n'entend alors plus rien du tout (constaté 06/09).
                # `module-remap-source` est l'idiome déjà validé en v1.8.0 pour
                # `steamcord_mic` : il présente le monitor comme une entrée.
                out = (await cls._pactl(
                    "load-module", "module-remap-source",
                    "master=steamcord_silence.monitor",
                    "source_name=steamcord_silence_mic",
                    "source_properties=device.description=Steamcord-Silence-Mic")).strip()
                if not out.isdigit():
                    raise Exception(f"load-module remap: {out!r}")
                cls._golive_silence_restore = src
                await cls._pactl("set-default-source", "steamcord_silence_mic")
                # Basculer aussi les captures voix DÉJÀ ouvertes de Vesktop qui
                # pompent l'ancien monitor.
                # ⚠️ Le commentaire d'origine disait que le RecordStream du partage
                # « vise vencord-screen-share, donc naturellement épargné ». Ce
                # n'est PLUS vrai : il vise `steamcord_share` et peut être posé
                # sur le micro à cet instant précis. Sans l'exclusion explicite,
                # on l'emmène sur le micro silencieux et le spectateur perd le
                # son du jeu.
                for so in loads(await cls._pactl("list", "source-outputs", want_json=True) or "[]"):
                    if cls._is_vesktop_stream(so):
                        if cls._is_golive_capture_output(so):
                            continue   # piste du Go Live : elle lit le jeu isolé
                        await cls._pactl("move-source-output", str(so.get("index")),
                                         "steamcord_silence_mic")
                logger.info(f"[golive] pas de vrai micro ({src}) → capture voix "
                            "silencieuse pendant le stream")
                cls._start_silence_watch()
            else:
                if cls._golive_silence_restore is None:
                    return
                src = cls._golive_silence_restore
                cls._golive_silence_restore = None
                # Ne JAMAIS remettre le monitor de la sortie en micro quand la
                # machine n'a aucun périphérique de capture : c'est un larsen
                # garanti dès que l'utilisateur est en vocal — il rediffuse la
                # voix de ses interlocuteurs, qui l'entendent revenir en bips
                # (signalé le 31/08 ; BC-250 vérifiée : `arecord -l` ne liste
                # AUCUN matériel de capture). Le silence n'est utile que pendant
                # le stream ; le monitor, lui, n'est jamais un micro valable.
                # Si un VRAI micro est apparu entre-temps, c'est lui qu'on rend.
                real = cls._real_capture_source(
                    loads(await cls._pactl("list", "sources", want_json=True) or "[]"))
                if real is None:
                    cls._golive_silence_restore = src
                    logger.info("[golive] aucun périphérique de capture sur la "
                                "machine — on GARDE la capture voix silencieuse "
                                f"(restaurer {src} rediffuserait le son système)")
                    return
                src = real
                await cls._pactl("set-default-source", src)
                for so in loads(await cls._pactl("list", "source-outputs", want_json=True) or "[]"):
                    if cls._is_vesktop_stream(so):
                        if cls._is_golive_capture_output(so):
                            continue   # piste du Go Live : elle lit le jeu isolé
                        await cls._pactl("move-source-output", str(so.get("index")), src)
                # unload via la purge par nom (steamcord_silence) — idempotent,
                # couvre aussi le cas restart plugin_loader (module survivant).
                for line in (await cls._pactl("list", "modules", "short")).splitlines():
                    parts = line.split("\t")
                    if len(parts) >= 3 and "steamcord_silence" in parts[2]:
                        await cls._pactl("unload-module", parts[0])
                logger.info("[golive] capture voix restaurée")
                # Seulement ici, une fois le silence levé : placé après le
                # if/else, ce bloc annulait aussi la veille que la pose du
                # silence venait de lancer, avant son premier tour (mesuré
                # 03/11 : un micro branché après coup n'était jamais repris).
                task = cls._golive_silence_task
                cls._golive_silence_task = None
                if task is not None and not task.done():
                    task.cancel()
        except Exception as e:
            logger.warning(f"[golive] mic-silence({enable}): {e!r}")

    # Nom EXACT attendu par Vesktop. Son override de `getDisplayMedia` fait, dans
    # son asar :
    #
    #     const devices = await navigator.mediaDevices.enumerateDevices();
    #     const audioDevice = devices.find(({ label }) => label === "vencord-screen-share");
    #     return audioDevice?.deviceId;
    #
    # C'est une égalité stricte sur le LABEL, et le label d'une source Pulse vu
    # par Chromium est sa `device.description`. D'où la description ci-dessous :
    # elle n'est pas cosmétique, c'est la clé de correspondance.
    _SHARE_LABEL = "vencord-screen-share"

    @classmethod
    async def _golive_share_bridge(cls, enable):
        """Rend le son du partage VISIBLE par Chromium. C'est LE défaut de #42.

        venmic (Vesktop) crée son nœud audio en `media.class =
        Audio/Source/Virtual`, et **Chromium n'expose pas les sources
        virtuelles** : `enumerateDevices()` ne le renvoie jamais, le `find()`
        ci-dessus rend `undefined`, aucune piste audio n'est attachée. Le
        spectateur a une barre de volume et pas un son. Mesuré au CDP le 06/09 —
        et la sonde de ce jour-là prouvait déjà qu'un `module-remap-source`
        apparaît IMMÉDIATEMENT dans `enumerateDevices`. Elle s'appelait
        « Steamcord-Share-Probe » : visible, mais le label ne correspondait pas,
        donc elle ne pouvait rien réparer.

        On monte donc un périphérique bien réel qui porte ce label exact :

            null-sink  steamcord_share_sink
              ├─ remap-source  steamcord_share   description=vencord-screen-share
              └─ loopback  steamcord_share_sink.monitor → vraie sortie

        Le périphérique existe AVANT que Vesktop n'énumère — c'est indispensable,
        l'énumération suit le clic de confirmation de quelques millisecondes —
        et le son y arrive directement depuis le monitor isolé. Vesktop masque
        de sa liste tout périphérique portant ce label, donc il ne pollue pas le
        sélecteur de micro.

        ⚠️ NON VÉRIFIÉ sur un vrai Go Live : la chaîne est complète et chaque
        maillon est mesuré séparément, mais personne n'a encore entendu le son.
        """
        if enable:
            if cls._golive_bridge_mods:
                return
            try:
                mods = []
                out = (await cls._pactl(
                    "load-module", "module-null-sink",
                    "sink_name=steamcord_share_sink",
                    "sink_properties=device.description=SteamcordShare")).strip()
                if not out.isdigit():
                    raise Exception(f"null-sink: {out!r}")
                mods.append(out)
                await cls._pactl("set-sink-volume", "steamcord_share_sink", "100%")
                out = (await cls._pactl(
                    "load-module", "module-remap-source",
                    "master=steamcord_share_sink.monitor",
                    "source_name=steamcord_share",
                    f"source_properties=device.description={cls._SHARE_LABEL}")).strip()
                if not out.isdigit():
                    raise Exception(f"remap-source: {out!r}")
                mods.append(out)
                # Le spectateur ne doit entendre QUE LE JEU. Le pipeline WebRTC
                # capturait le monitor de la sortie par défaut, c'est-à-dire le
                # mix complet du système — Discord compris : la voix des autres
                # repartait dans le stream (constaté à l'oreille le 13/09).
                #
                # On donne donc au partage sa propre sortie : les flux de lecture
                # qui ne sont PAS Vesktop y sont déplacés, et un loopback la
                # renvoie vers la vraie sortie pour que le joueur continue de tout
                # entendre normalement. Discord, lui, reste sur la vraie sortie et
                # n'entre jamais dans ce sink — la boucle est impossible par
                # construction, pas par filtrage.
                real = cls._audio_out or (await cls._pactl("get-default-sink")).strip()
                # #58 : « partager le son du jeu » actif = la sortie par défaut est
                # `steamcord_game` ; sans ce repli le jeu n'était pas isolé.
                if cls._ga_active and cls._ga_real_sink and "steamcord_" in real:
                    real = cls._ga_real_sink
                if real and "steamcord_" not in real:
                    cls._golive_bridge_real_sink = real
                    # ⚠️ ROUTER LE JEU D'ABORD, les loopbacks ensuite. Dans l'autre
                    # sens, le routage déplaçait nos PROPRES loopbacks dans le sink
                    # du partage : le retour vers le casque se rebouclait sur
                    # lui-même et le joueur n'entendait plus rien (mesuré à
                    # l'oreille le 13/09, les deux loopbacks se retrouvaient
                    # exactement inversés). Un sink-input tout juste créé n'a pas
                    # encore ses propriétés définitives, donc on ne peut pas
                    # compter sur son seul nom pour l'épargner.
                    await cls._golive_route_game(True)
                    out = (await cls._pactl(
                        "load-module", "module-loopback",
                        "source=steamcord_share_sink.monitor", *cls._MONITOR_LOOP,
                        f"sink={real}", "latency_msec=30",
                        f"sink_input_properties=media.name={cls._BRIDGE_TAG}")).strip()
                    if out.isdigit():
                        mods.append(out)
                        await cls._golive_bridge_unity(out)
                else:
                    logger.warning(f"[golive] sortie réelle introuvable ({real!r}) — "
                                   "le jeu n'est pas isolé, risque d'écho")
                cls._golive_bridge_mods = mods
                logger.info("[golive] pont audio monté — un périphérique réel "
                            f"porte le label «{cls._SHARE_LABEL}» attendu par Vesktop")
                # ⛔ On NE raccorde PLUS le nœud venmic à ce sink. C'était une
                # boucle : venmic capture l'application choisie, or le jeu joue
                # désormais DANS ce sink, donc venmic finissait par capturer le
                # sink lui-même — et le loopback le réinjectait dedans. Son
                # doublé, et de pire en pire (mesuré à l'oreille le 13/09).
                #
                # Le pont n'a pas besoin de venmic : la remap-source lit
                # `steamcord_share_sink.monitor`, qui contient déjà le jeu et
                # rien d'autre, et c'est ELLE que Vesktop attache au stream
                # puisqu'elle porte le label qu'il cherche. Un seul chemin, une
                # seule source de vérité.
            except Exception as e:
                logger.warning(f"[golive] pont audio KO: {e!r}")
                cls._golive_bridge_mods = mods
                await cls._golive_share_bridge(False)
            return

        # Rendre les flux à la vraie sortie AVANT de démonter le sink, sinon ils
        # se retrouvent orphelins et PipeWire les recase où il veut.
        await cls._golive_route_game(False)
        # #58 : la branche jeu du micro lisait le monitor du partage ; la
        # rebrancher AVANT de décharger le sink, sinon PipeWire la recase sur
        # la source par défaut — `steamcord_mic`, c'est-à-dire le mix lui-même.
        if cls._ga_active:
            await cls._ga_sync_game_branch(False)
        mods, cls._golive_bridge_mods = cls._golive_bridge_mods, []
        # Dans l'ordre inverse du montage : le loopback et le remap tiennent le
        # sink, qui refuserait de partir en premier.
        for mod in reversed(mods):
            try:
                await cls._pactl("unload-module", mod)
            except Exception as e:
                logger.debug(f"[golive] unload {mod}: {e!r}")
        if mods:
            logger.info("[golive] pont audio démonté")

    @staticmethod
    def _is_golive_capture_output(source_output):
        """La capture RecordStream créée pour le Go Live, jamais le vocal."""
        props = source_output.get("properties", {}) or {}
        # Vesktop donne ce marqueur à la seconde capture, le vocal normal ne
        # l'a pas. C'est donc un critère plus sûr que son nom RecordStream.
        return props.get("target.object") == "steamcord_share"

    @classmethod
    async def _golive_route_stream_audio(cls):
        """Bascule la piste du stream sur le monitor isolé du jeu.

        PipeWire peut ouvrir RecordStream sur le micro par défaut tout en lui
        donnant `target.object=steamcord_share`. Cela produit une voix doublée
        chez le spectateur et aucun son du jeu. Le vocal normal reste intact.
        """
        from json import loads
        try:
            outputs = loads(await cls._pactl("list", "source-outputs", want_json=True) or "[]")
            for so in outputs:
                if (not cls._is_vesktop_stream(so)
                        or not cls._is_golive_capture_output(so)):
                    continue
                if str(so.get("source")) == "steamcord_share":
                    return True
                index = str(so.get("index"))
                out = await cls._pactl("move-source-output", index, "steamcord_share")
                logger.info("[golive] piste stream %s → steamcord_share (%s)",
                            index, out.strip() or "ok")
                return True
        except Exception as e:
            logger.warning(f"[golive] routage piste stream: {e!r}")
        return False

    @classmethod
    async def _golive_wait_for_stream_audio(cls):
        """Attend RecordStream avec `pactl subscribe`, sans sondage actif."""
        from asyncio import wait_for, TimeoutError as _TO
        from time import monotonic
        proc = None
        try:
            if await cls._golive_route_stream_audio():
                return
            proc = await cls._pactl_subscribe()
            # Évite la course entre le premier état et l'abonnement : RecordStream
            # peut apparaître exactement pendant ces quelques millisecondes.
            if await cls._golive_route_stream_audio():
                return
            deadline = monotonic() + 20
            while True:
                left = deadline - monotonic()
                if left <= 0:
                    logger.warning("[golive] piste audio du stream non créée après 20 s")
                    return
                try:
                    event = await wait_for(proc.stdout.readline(), timeout=left)
                except _TO:
                    return
                if not event:
                    return
                if b"source-output" in event and await cls._golive_route_stream_audio():
                    return
        except Exception as e:
            logger.warning(f"[golive] attente piste stream: {e!r}")
        finally:
            if proc and proc.returncode is None:
                try:
                    proc.kill()
                except ProcessLookupError:
                    pass

    _golive_bridge_real_sink = None
    # Marque posée sur nos propres flux pour que le routage ne les déplace jamais.
    _BRIDGE_TAG = "steamcord-bridge"

    @classmethod
    async def _golive_bridge_unity(cls, module_id):
        """Un nouveau retour interne ne doit pas hériter d'un ancien Chat Mix.

        WirePlumber restaure les volumes même après déchargement du loopback.
        Initialiser uniquement les deux flux de CE module fraîchement créé,
        jamais les flux du jeu, le casque ou une autre application (#107).
        Le Chat Mix actif pourra ensuite appliquer son gain normalement.
        """
        from json import loads
        for kind, command in (("sink-inputs", "set-sink-input-volume"),
                              ("source-outputs", "set-source-output-volume")):
            streams = loads(await cls._pactl("list", kind, want_json=True) or "[]")
            for stream in streams:
                if str(stream.get("owner_module", "")) == str(module_id):
                    await cls._pactl(command, str(stream["index"]), "100%")

    @classmethod
    async def _foreign_sinks(cls, sinks=None):
        """#152 : index des sorties virtuelles d'AUTRES logiciels (ex. le sink de
        MicYou / Decky Mobile Mic, qui alimente leur micro virtuel). Ce qui y
        joue n'est pas le son du jeu : le déplacer renvoyait la voix dans le
        casque, en boucle. Une sortie matérielle, les nôtres, la sortie par
        défaut et la vraie sortie mémorisée restent du son ordinaire."""
        from json import loads
        if sinks is None:
            sinks = loads(await cls._pactl("list", "sinks", want_json=True) or "[]")
        keep = {cls._golive_bridge_real_sink, cls._ga_real_sink}
        try:
            keep.add((await cls._pactl("get-default-sink") or "").strip())
        except Exception:
            pass
        out = set()
        for sk in sinks:
            name = str(sk.get("name", ""))
            props = sk.get("properties", {}) or {}
            if name.startswith("steamcord_") or name in keep or props.get("device.api"):
                continue
            out.add(str(sk.get("index")))
        return out

    @classmethod
    async def _golive_route_game(cls, into_share):
        """Déplace les flux de lecture du JEU vers (ou hors de) la sortie du partage.

        « Le jeu » = tout ce qui n'est pas Vesktop. C'est volontairement large :
        un lecteur de musique en fond partira aussi dans le stream, ce qui est le
        comportement attendu ; ce qu'on veut exclure, et la seule chose qui crée
        une boucle, c'est Discord.
        """
        from json import loads
        target = "steamcord_share_sink" if into_share else cls._golive_bridge_real_sink
        if not into_share and cls._ga_active:
            target = "steamcord_game"   # #58 : le partage du son du jeu reprend la main
        if not target:
            return
        own = set(cls._ga_modules) | set(cls._golive_bridge_mods)
        try:
            # Appelé aussi toutes les 4 s pendant un Go Live → ne pas re-déplacer
            # ce qui est déjà en place (pactl rend `sink` en INDEX, pas en nom).
            # #132 : le lecteur d'écran reste sur la vraie sortie, jamais dans
            # le stream (ni dans steamcord_game, qui part aussi vers Discord).
            real = cls._golive_bridge_real_sink or cls._ga_real_sink
            target_idx = real_idx = None
            sinks = loads(await cls._pactl("list", "sinks", want_json=True) or "[]")
            foreign = await cls._foreign_sinks(sinks)
            for sk in sinks:
                if sk.get("name") == target:
                    target_idx = str(sk.get("index"))
                if real and sk.get("name") == real:
                    real_idx = str(sk.get("index"))
            for si in loads(await cls._pactl("list", "sink-inputs", want_json=True) or "[]"):
                if cls._is_vesktop_stream(si) or str(si.get("owner_module", "")) in own:
                    continue
                if str(si.get("sink")) in foreign:
                    continue                    # #152 : flux d'un autre logiciel (micro virtuel)
                if cls._is_accessibility_stream(si):
                    if real and str(si.get("sink")) != real_idx:
                        await cls._pactl("move-sink-input", str(si.get("index")), real)
                    continue
                if target_idx is not None and str(si.get("sink")) == target_idx:
                    continue
                props = si.get("properties", {}) or {}
                # Nos propres flux ne doivent JAMAIS être déplacés : le retour
                # vers le casque se reboucherait sur le sink du partage.
                name = str(props.get("media.name", "")).lower()
                if cls._BRIDGE_TAG in name or "loopback" in name:
                    continue
                await cls._pactl("move-sink-input", str(si.get("index")), target)
        except Exception as e:
            logger.warning(f"[golive] routage du jeu ({into_share}): {e!r}")

    # Sérialise start/stop (issue #12) : un stop→start rapproché faisait courir
    # la restauration pactl de _golive_mic_silence(False) EN MÊME TEMPS que le
    # montage de (True) → la purge par nom déchargeait le null-sink tout neuf et
    # la source par défaut pointait dans le vide (plus de capture voix, et selon
    # l'OS des clients pulse coincés). Un seul verrou = séquences entières,
    # jamais entrelacées.
    _golive_seq_lock = None

    @classmethod
    def _golive_lock(cls):
        if cls._golive_seq_lock is None:
            from asyncio import Lock
            cls._golive_seq_lock = Lock()
        return cls._golive_seq_lock

    _golive_started_at = 0.0

    @classmethod
    async def go_live(cls):
        async with cls._golive_lock():
            cls._golive_started_at = time.monotonic()
            if host.WINDOWS:
                await cls.evt_handler.send_client({"type": "$golive", "stop": False, "direct": True})
                return
            # Le pont AVANT d'ouvrir la modale : Vesktop énumère les
            # périphériques dans la foulée du clic de confirmation, le
            # périphérique doit donc déjà être là.
            await cls._golive_share_bridge(True)
            await cls._golive_mic_silence(True)
            task = cls._golive_capture_task
            if task is not None and not task.done():
                task.cancel()
            cls._golive_capture_task = create_task(cls._golive_wait_for_stream_audio())
            # #57 : en mode jeu, capture directe (une seule session portail)
            # au lieu du getDisplayMedia de Vesktop et de ses captures annexes.
            env = (await cls.get_share_env()).get("env")
            await cls.evt_handler.send_client({"type": "$golive", "stop": False,
                                               "direct": env == "gamescope"})

    @classmethod
    async def stop_go_live(cls):
        async with cls._golive_lock():
            await cls.evt_handler.send_client({"type": "$golive", "stop": True})
            if host.WINDOWS:
                return
            task, cls._golive_capture_task = cls._golive_capture_task, None
            if task is not None and not task.done():
                task.cancel()
            await cls._golive_mic_silence(False)
            await cls._golive_share_bridge(False)

    @classmethod
    async def _golive_ended(cls):
        """Le partage s'est arrêté SANS passer par stop_go_live.

        Quitter le salon (ou un stream coupé par Discord) émet STREAM_STOP mais
        n'appelle jamais stop_go_live : le pont audio, le routage du jeu dans
        `steamcord_share_sink` et le silence micro restaient en place jusqu'au
        déchargement du plugin, et le Go Live suivant réutilisait un pont
        raccordé à une sortie peut-être périmée (mesuré le 27/09 : quitter le
        salon à 09:49:36 → aucun « pont audio démonté », 3e Go Live sans
        « monté »). Après un clic sur Arrêter, tout est déjà démonté : les
        appels ci-dessous ne font alors rien.
        """
        async with cls._golive_lock():
            # Discord émet deux STREAM_STOP à ~5 s d'écart : le second peut
            # tomber pendant un Go Live relancé aussitôt. Ne pas lui démonter
            # son pont.
            if time.monotonic() - cls._golive_started_at < 10:
                return
            try:
                if cls.evt_handler.me.is_live:
                    return
            except Exception:
                return
            if not cls._golive_bridge_mods and cls._golive_capture_task is None:
                return
            logger.info("[golive] partage terminé hors bouton Arrêter — nettoyage")
            task, cls._golive_capture_task = cls._golive_capture_task, None
            if task is not None and not task.done():
                task.cancel()
            await cls._golive_mic_silence(False)
            await cls._golive_share_bridge(False)

    @classmethod
    async def _golive_wait_toast(cls, msg):
        """Le client attend l'expiration des captures temporaires du Go Live
        précédent (#57) : sans ce toast, le bouton se dégrise au bout de 2,5 s
        et rien ne se passe pendant jusqu'à 30 s."""
        import re
        m = re.search(r"attente de (\d+) s", msg)
        secs = m.group(1) if m else "a few"
        await cls._toast("Steamcord",
                         f"Go Live starts in {secs} s — the previous share is still "
                         "being released.", urgent=True)

    # ── Partage d'écran via CAMÉRA virtuelle (contournement gamescope) ──────────
    # gamescope n'a pas de portail → Go Live (getDisplayMedia) = écran noir. À la
    # place : gst_camera.py capture le node PipeWire gamescope → /dev/video42
    # (v4l2loopback), que Discord utilise comme caméra. Voir gst_camera.py + client.
    @classmethod
    @linux_only({"ok": False, "code": "unsupported"})
    async def start_screen_camera(cls):
        import os
        from pathlib import Path as _P
        device = cls._find_loopback_device()
        if not device:
            info = await cls._v4l2_hint()
            logger.warning(f"[gstcam] no v4l2loopback device — {info['hint']}")
            return {"ok": False, **info}
        info = await cls._gst_python_hint()
        if info:
            logger.warning(f"[gstcam] {info['hint']}")
            return {"ok": False, **info}
        # Tuer un feeder précédent puis (re)lancer.
        try:
            import vesktop
            vesktop.proc_kill("gst_camera.py")
            await sleep(0.5)
        except Exception:
            pass
        script = _P(DECKY_PLUGIN_DIR) / "gst_camera.py"
        if not script.exists():
            script = _P(DECKY_PLUGIN_DIR) / "defaults" / "gst_camera.py"
        logger.info(f"[gstcam] feeding {device}")
        cls.camera_feeder = await create_subprocess_exec(
            sys_python(),
            str(script),
            device,
            env=cls._gst_env_or_default(),
            stdout=PIPE, stderr=PIPE,
        )
        create_task(stream_watcher(cls.camera_feeder.stdout, prefix="[gstcam]"))
        create_task(stream_watcher(cls.camera_feeder.stderr, True, prefix="[gstcam]"))
        # Laisser le pipeline s'établir avant de sélectionner la caméra côté Discord.
        await sleep(2)
        if cls.camera_feeder.returncode is not None:
            logger.warning(f"[gstcam] feeder exited early rc={cls.camera_feeder.returncode}")
            return {"ok": False, "code": "gst_missing",
                    "hint": f"virtual camera feeder exited (device {device}) — see the Steamcord log"}
        await cls.evt_handler.send_client({"type": "$screen_camera", "stop": False})
        return {"ok": True}

    # ── stand-alone : une seule version pour tous les OS ────────────────────────
    # Le plugin vérifie ce que la machine a et dit exactement quoi installer.
    # Les hints sont STRUCTURÉS ({code, cmd, hint}) : le front traduit `code` via
    # l'i18n 9 langues et affiche `cmd` verbatim ; `hint` = phrase anglaise pour
    # les logs (issue #2 : le texte français codé en dur arrivait tel quel chez
    # un utilisateur en portugais).
    @staticmethod
    def _pkg_hint(arch, fedora, debian, nix=None, gentoo=None, alpine=None, void=None):
        """Install command for the package manager actually present.

        NixOS/Gentoo/Alpine/Void added for issue #29: those users got the Arch
        fallback (`install: python-gobject …`), a command that means nothing on
        their system. Declarative distros get the *declaration* to add, not an
        imperative command — telling a NixOS user to `nix-env -i` would work
        until the next rebuild wipes it, which is worse than saying nothing."""
        import shutil as _sh
        if _sh.which("pacman"):
            return f"sudo pacman -S {arch}"
        if _sh.which("rpm-ostree"):
            return f"rpm-ostree install {fedora}"
        if _sh.which("dnf"):
            return f"sudo dnf install {fedora}"
        if _sh.which("zypper"):
            return f"sudo zypper install {fedora}"
        if _sh.which("apt"):
            return f"sudo apt install {debian}"
        if _sh.which("nixos-rebuild") or _sh.which("nix"):
            return (f"add to environment.systemPackages: {nix or arch}"
                    " — then: sudo nixos-rebuild switch")
        if _sh.which("emerge"):
            return f"sudo emerge {gentoo or arch}"
        if _sh.which("apk"):
            return f"sudo apk add {alpine or arch}"
        if _sh.which("xbps-install"):
            return f"sudo xbps-install -S {void or arch}"
        return f"install: {arch}"

    @staticmethod
    def _is_steamos():
        # SteamOS stock : rootfs lecture seule, pas de headers noyau, et les MAJ
        # OS effacent les paquets ajoutés → « sudo pacman -S … » y est un faux
        # conseil, on renvoie un code dédié à la place.
        try:
            with open("/etc/os-release", encoding="utf-8") as f:
                for line in f:
                    if line.strip().startswith("ID="):
                        return line.split("=", 1)[1].strip().strip('"') == "steamos"
        except Exception:
            pass
        return False

    _gst_py_ok = False                    # cache : bindings gi/Gst OK (positif seulement)

    @classmethod
    async def _gst_python_hint(cls):
        """None si le python système a gi + Gst + pipewiresrc (requis par
        gst_camera.py), sinon {code, cmd, hint} pour cet OS. Présents sur
        Bazzite/SteamOS, pas sur Arch/Fedora/Debian de base."""
        if cls._gst_py_ok:
            return None
        import vesktop
        try:
            p = await create_subprocess_exec(
                sys_python(), "-c",
                "import gi; gi.require_version('Gst','1.0'); "
                "from gi.repository import Gst; Gst.init(None); "
                "raise SystemExit(0 if Gst.ElementFactory.find('pipewiresrc') else 1)",
                stdout=DEVNULL, stderr=DEVNULL, env=vesktop._user_env())
            if (await p.wait()) == 0:
                cls._gst_py_ok = True
                return None
        except Exception:
            pass
        cmd = cls._pkg_hint(
            "python-gobject gst-plugin-pipewire",
            "python3-gobject pipewire-gstreamer",
            "python3-gi gir1.2-gstreamer-1.0 gstreamer1.0-pipewire",
            # NixOS : pygobject3 seul ne suffit pas — le python doit être un
            # `withPackages` (sinon `import gi` échoue quelle que soit la
            # présence du paquet) et il faut le typelib GStreamer + le plugin
            # PipeWire. Le fallback gamescopectl+ffmpeg (voir preview) évite
            # tout ça et suffit à la plupart des installations.
            nix="(python3.withPackages (ps: [ ps.pygobject3 ])) "
                "gst_all_1.gstreamer gst_all_1.gst-plugins-base "
                "gst_all_1.gst-plugins-good pipewire",
            gentoo="dev-python/pygobject media-plugins/gst-plugins-pipewire",
            alpine="py3-gobject3 gst-plugins-base pipewire",
            void="python3-gobject gst-plugins-base1 pipewire")
        return {"code": "gst_missing", "cmd": cmd,
                "hint": f"GStreamer/PipeWire Python bindings missing for capture: {cmd}"}

    _MODPROBE = ("sudo modprobe v4l2loopback video_nr=42 "
                 "card_label=Steamcord exclusive_caps=1")

    # Un simple modprobe NE SUFFIT PAS quand le module est déjà chargé sans
    # video_nr=42 (issue #9 : Bazzite charge v4l2loopback en « OBS Virtual
    # Camera » via /usr/lib/modprobe.d/20-akmods.conf) : modprobe sort alors 0
    # EN SILENCE sans rien changer et /dev/video42 n'apparaît jamais — le user
    # relance la commande en boucle sans comprendre. Il faut décharger d'abord.
    # On donne donc un bloc unique qui vaut pour les deux cas (pas chargé /
    # mal chargé) ET qui persiste au reboot : sans les fichiers de conf le
    # module ne revient pas au boot suivant et le problème recommence.
    # « || true » sur le déchargement : il ÉCHOUE quand le module n'est pas
    # chargé (cas le plus fréquent) et, sous set -e, ferait quitter le script
    # avant même d'avoir rien fait.
    _MODPROBE_FIX = (
        "sudo modprobe -r v4l2loopback 2>/dev/null || true\n"
        "echo 'options v4l2loopback exclusive_caps=1 card_label=\"Steamcord Screen\" "
        "video_nr=42' | sudo tee /etc/modprobe.d/99-steamcord-v4l2loopback.conf\n"
        "echo v4l2loopback | sudo tee /etc/modules-load.d/steamcord-v4l2loopback.conf\n"
        "sudo modprobe v4l2loopback")

    _FIX_SCRIPT = "steamcord-fix-v4l2.sh"

    @classmethod
    def _write_v4l2_fix_script(cls, extra=""):
        """Écrit un script prêt à lancer dans le home et renvoie la commande à
        afficher. Le hint part dans un TOAST de chat Steam : un bloc de 4 lignes
        y serait tronqué et n'est de toute façon pas copiable en mode jeu → on
        n'affiche qu'un « bash ~/steamcord-fix-v4l2.sh ». Le plugin tourne en
        user (pas root) : il ne peut pas charger le module lui-même, mais il
        peut parfaitement déposer le script, qui demandera sudo au lancement.
        Renvoie None si l'écriture échoue (home en lecture seule) → l'appelant
        retombe sur les commandes en clair."""
        from pathlib import Path
        body = "\n".join(l for l in (extra, cls._MODPROBE_FIX) if l)
        # Script en ANGLAIS : il part chez tous les users, quelle que soit la
        # langue du QAM. Pas d'apostrophe dans les chaînes quotées en simple.
        script = (
            "#!/usr/bin/env bash\n"
            "# Generated by Steamcord.\n"
            "# Enables the /dev/video42 virtual webcam used for game-mode screen\n"
            "# share, and makes it survive reboots. Safe to re-run.\n"
            "set -e\n"
            + body + "\n"
            # Sans attendre udev, le ls affiche « crw------- root root » (règles
            # pas encore appliquées) : ça a l'air cassé alors que le device est
            # bon une seconde plus tard (crw-rw---- root video + ACL du user).
            "sudo udevadm settle 2>/dev/null || sleep 1\n"
            "echo\n"
            # Le déchargement peut avoir échoué silencieusement si une autre app
            # tient le module (OBS, Sunshine) : on le dit au lieu de laisser un
            # « ls: no such file » sec.
            "ls -l /dev/video42 || { echo \"Still no /dev/video42: something is "
            "still using v4l2loopback (OBS, Sunshine, a browser tab with the "
            "virtual camera). Close it and re-run this script, or reboot.\"; "
            "exit 1; }\n"
            'echo "Done - screen share is ready."\n')
        try:
            p = Path.home() / cls._FIX_SCRIPT
            p.write_text(script, encoding="utf-8")
            p.chmod(0o755)
            return f"bash ~/{cls._FIX_SCRIPT}"
        except Exception as e:
            logger.warning(f"[v4l2] script de correction non écrit: {e}")
            return None

    @staticmethod
    def _find_loopback_device():
        """Premier node v4l2loopback utilisable. /dev/video42 d'abord (la carte
        historique de Steamcord), mais Bazzite charge le module en « OBS Virtual
        Camera » sur /dev/video0 : exiger 42 rendait le bouton totalement inerte
        là-bas, sans le moindre message."""
        import os
        preferred = "/dev/video42"
        if os.path.exists(preferred):
            return preferred
        v4l = "/sys/class/video4linux"
        if not os.path.isdir(v4l):
            return None
        found = []
        for name in sorted(os.listdir(v4l)):
            if not name.startswith("video"):
                continue
            path = os.path.join(v4l, name)
            label = ""
            try:
                with open(os.path.join(path, "name"), encoding="utf-8") as f:
                    label = f.read().strip()
            except Exception:
                pass
            driver = ""
            try:
                driver = os.path.realpath(os.path.join(path, "device", "driver"))
            except Exception:
                pass
            blob = f"{label} {driver} {name}".lower()
            if ("v4l2loopback" in blob or "loopback" in blob
                    or "virtual camera" in blob or "dummy video" in blob
                    or "steamcord" in blob or "obs" in blob):
                found.append(f"/dev/{name}")
        return found[0] if found else None

    @staticmethod
    def _v4l2_loaded():
        """(chargé?, a un device loopback?) d'après sysfs — pas de lsmod à parser."""
        import os
        if not os.path.exists("/sys/module/v4l2loopback"):
            return False, False
        return True, bool(Plugin._find_loopback_device())

    @classmethod
    async def _v4l2_hint(cls):
        """Distingue « module pas installé » (installer le paquet — ou SteamOS,
        où c'est impossible proprement), « installé mais pas chargé » et
        « chargé mais sans /dev/video42 » (une autre app l'a chargé en premier)
        pour donner LA bonne commande. Appelé quand /dev/video42 est absent."""
        loaded, has42 = cls._v4l2_loaded()
        if loaded:
            # has42 vrai ici = module configuré pour 42 mais device absent quand
            # même (cas tordu) : la même séquence de rechargement le répare.
            return {"code": "v4l2_wrong_device",
                    "cmd": cls._write_v4l2_fix_script() or cls._MODPROBE_FIX,
                    "hint": "v4l2loopback is loaded without the /dev/video42 device "
                            "Steamcord needs (another app loaded it first); a plain "
                            "modprobe is a silent no-op — unload it first: "
                            + cls._MODPROBE_FIX.replace("\n", " ; ")}
        try:
            p = await create_subprocess_exec("modinfo", "v4l2loopback",
                                             stdout=DEVNULL, stderr=DEVNULL)
            installed = (await p.wait()) == 0
        except Exception:
            installed = False
        if installed:
            return {"code": "v4l2_not_loaded",
                    "cmd": cls._write_v4l2_fix_script() or cls._MODPROBE_FIX,
                    "hint": f"v4l2loopback installed but not loaded: {cls._MODPROBE_FIX}"}
        if cls._is_steamos():
            return {"code": "v4l2_steamos", "cmd": "",
                    "hint": "v4l2loopback missing and stock SteamOS cannot keep it "
                            "across OS updates — screen share (game mode) unavailable"}
        pkg = cls._pkg_hint("v4l2loopback-dkms", "v4l2loopback", "v4l2loopback-dkms",
                            # NixOS charge les modules par boot.extraModulePackages
                            # + boot.kernelModules, pas par un paquet utilisateur.
                            nix="boot.extraModulePackages = [ config.boot.kernelPackages"
                                ".v4l2loopback ]; boot.kernelModules = [ \"v4l2loopback\" ];",
                            gentoo="media-video/v4l2loopback",
                            alpine="v4l2loopback-dkms",
                            void="v4l2loopback")
        # même bloc persistant après l'installation du paquet : un modprobe seul
        # ne survivrait pas au reboot (cf _MODPROBE_FIX).
        cmd = f"{pkg}\n{cls._MODPROBE_FIX}"
        return {"code": "v4l2_missing",
                "cmd": cls._write_v4l2_fix_script(extra=pkg) or cmd,
                "hint": f"v4l2loopback kernel module missing: {cmd}"}

    @classmethod
    @linux_only(True)
    async def stop_screen_camera(cls):
        import os
        try:
            await cls.evt_handler.send_client({"type": "$screen_camera", "stop": True})
        except Exception:
            pass
        try:
            import vesktop
            vesktop.proc_kill("gst_camera.py")
        except Exception:
            pass
        if hasattr(cls, "camera_feeder") and cls.camera_feeder:
            # Laisser le feeder se déconnecter proprement de gamescope (voir
            # gst_camera.py, on_term) avant le kill de secours.
            try:
                from asyncio import wait_for
                await wait_for(cls.camera_feeder.wait(), timeout=3)
            except Exception:
                pass
            try:
                cls.camera_feeder.kill()
                await cls.camera_feeder.wait()
            except Exception:
                pass
            cls.camera_feeder = None
        return True

    @classmethod
    @linux_only({"running": False, "jpg": ""})
    async def get_camera_preview(cls):
        """Aperçu du partage écran pour le QAM : état du feeder + dernier JPEG.

        Le CEF de Steam n'a pas accès caméra en gamescope (getUserMedia échoue
        sur /dev/video42) → l'aperçu passe par les instantanés que gst_camera.py
        écrit toutes les 2s dans /tmp/steamcord-preview.jpg."""
        import base64
        import os
        import time as _t
        feeder = getattr(cls, "camera_feeder", None)
        running = feeder is not None and feeder.returncode is None
        jpg = ""
        path = "/tmp/steamcord-preview.jpg"
        try:
            if running and os.path.exists(path) and _t.time() - os.path.getmtime(path) < 6:
                with open(path, "rb") as f:
                    jpg = base64.b64encode(f.read()).decode()
        except Exception:
            jpg = ""
        return {"running": running, "jpg": jpg}

    # ── Aperçu du Go Live NATIF ──────────────────────────────────────────────
    # Quand le partage passe par le portail (portal_shim), la capture vit DANS
    # le Chromium de Vesktop → le QAM n'a aucune poignée sur le flux.
    #
    # ⚠️ On a longtemps branché ici un 2e `pipewiresrc` sur le node gamescope
    # (gst_preview.py, JPEG/2s). C'ÉTAIT LA CAUSE de l'écran figé chez les
    # spectateurs — voir _snapshot_once pour la mesure. Ce chemin est mort ;
    # l'aperçu est désormais UNE capture `gamescopectl`, prise au montage de la
    # tuile et rafraîchie seulement à la demande.
    #
    # Refcount + verrou (issue #12) : au flicker LIVE→pas LIVE→LIVE la tuile se
    # démonte/remonte en <1s, et le stop du 1er montage pouvait être traité APRÈS
    # le start du 2e → il effaçait l'instantané tout neuf. start/stop s'équilibrent ;
    # on ne nettoie que quand plus AUCUNE tuile n'est montée.
    _preview_seq_lock = None
    _preview_refs = 0
    _preview_fallback_task = None
    _preview_cleanup = None

    @classmethod
    def _preview_lock(cls):
        if cls._preview_seq_lock is None:
            from asyncio import Lock
            cls._preview_seq_lock = Lock()
        return cls._preview_seq_lock

    @classmethod
    async def _snapshot_once(cls):
        """UNE capture d'écran → /tmp/steamcord-golive-preview.jpg.

        `gamescopectl screenshot` + ffmpeg, JAMAIS un 2e `pipewiresrc`.
        MESURÉ le 01/09/2026 sur BC-250, jeu lancé + Go Live actif : un second
        consommateur PipeWire sur le node gamescope empêche le recyclage des
        tampons (un tampon n'est rendu que quand TOUS les consommateurs l'ont
        rendu) → gamescope tombe à court, n'a plus une seule image à envoyer, et
        le spectateur voit un écran FIGÉ pendant que Discord affiche ACTIVE.
        Chiffres : 880 `out of buffers` / 15 s avec l'aperçu, 0 sans.
        C'est la cause de l'issue #42 et du « elle ne voit rien » du user.

        Ce chemin-ci ne touche pas au pool… mais il n'est pas gratuit non plus :
        mesuré à +67 points de cœur pour gamescope (6 % → 74 %) à 1 image/s,
        plus ~0,6 cœur·s d'ffmpeg par vignette (le PNG fait 4,1 Mo en 1080p).
        D'où la capture UNIQUE au démarrage du partage, rafraîchie seulement à
        la demande : ~1,3 cœur·seconde ponctuel au lieu d'un coût permanent.
        """
        import os
        import vesktop
        env = vesktop._user_env()
        raw = "/tmp/steamcord-golive-preview-raw.png"
        path = "/tmp/steamcord-golive-preview.jpg"
        try:
            os.remove(raw)
        except OSError:
            pass
        p = await create_subprocess_exec(
            "gamescopectl", "screenshot", raw,
            stdout=DEVNULL, stderr=PIPE, env=env)
        _, err = await p.communicate()
        if p.returncode:
            raise Exception(f"gamescopectl rc={p.returncode}: {(err or b'').decode()[:200]}")
        # gamescopectl rend la main tout de suite ; gamescope écrit le fichier
        # juste après → on attend qu'il apparaisse ET que sa taille se stabilise
        # (le PNG n'est pas écrit atomiquement).
        #
        # 8 s, pas 2 : le PNG dépend de ce qui est à l'écran. Mesuré le 06/09 sur
        # BC-250 — 794 Ko sur un menu, 3,1 Mo une fois le jeu lancé, c'est-à-dire
        # exactement quand on veut l'aperçu. L'ancien budget expirait, ffmpeg
        # recevait un fichier tronqué ou absent, et le seul message était
        # « aucun fichier produit ». On exige aussi DEUX relevés stables
        # d'affilée : une écriture qui traîne peut marquer une pause.
        last, stable, size = -1, 0, 0
        for _ in range(80):
            await sleep(0.1)
            try:
                size = os.path.getsize(raw)
            except OSError:
                continue
            if size > 0 and size == last:
                stable += 1
                if stable >= 2:
                    break
            else:
                stable = 0
            last = size
        if not size:
            raise Exception(f"gamescope n'a écrit aucun PNG dans {raw}")
        # `-f image2` EXPLICITE : on écrit d'abord un `.tmp` (renommé ensuite,
        # pour qu'aucun lecteur ne voie un JPEG à moitié écrit), et ffmpeg déduit
        # le format de l'extension — « .tmp » ne lui dit rien, il refusait donc
        # de muxer : « Unable to choose an output format ». L'aperçu n'a jamais
        # produit une seule vignette depuis que l'écriture est atomique, et
        # l'erreur restait invisible, stderr partant dans /dev/null.
        p = await create_subprocess_exec(
            "ffmpeg", "-y", "-loglevel", "error", "-i", raw,
            "-vf", "scale=640:-2", "-q:v", "7", "-f", "image2", path + ".tmp",
            stdout=DEVNULL, stderr=PIPE, env=env)
        _, err = await p.communicate()
        if p.returncode:
            raise Exception(f"ffmpeg rc={p.returncode} (png {size} o): {(err or b'').decode()[:200]}")
        if os.path.exists(path + ".tmp"):
            os.replace(path + ".tmp", path)
            logger.info(f"[gstprev] vignette écrite ({size} o de PNG → "
                        f"{os.path.getsize(path)} o de JPEG)")
        try:
            os.remove(raw)
        except OSError:
            pass

    @classmethod
    async def _snapshot_task(cls):
        import os
        try:
            await cls._snapshot_once()
        except BaseException as e:
            # BaseException et pas Exception : une CancelledError est ce qui
            # arrivait à CHAQUE capture (voir stop_golive_preview) et elle
            # passait sous le radar — aucune trace, aperçu éternellement vide.
            logger.warning(f"[gstprev] capture unique KO: {e!r}")
            raise
        try:
            n = os.path.getsize("/tmp/steamcord-golive-preview.jpg")
            logger.info(f"[gstprev] instantané écrit ({n} octets)")
        except OSError:
            logger.warning("[gstprev] capture terminée mais aucun fichier produit")

    @classmethod
    def _snapshot_tools_hint(cls):
        """None si on peut capturer, sinon le hint structuré pour le QAM."""
        import shutil as _sh
        missing = [b for b in ("gamescopectl", "ffmpeg") if not _sh.which(b)]
        if not missing:
            return None
        return {"code": "snapshot_tools", "cmd": " ".join(missing)}

    @classmethod
    async def start_golive_preview(cls):
        """Prend UNE capture si on n'en a pas déjà une. Voir _snapshot_once
        pour la raison : l'ancien feeder PipeWire figeait le stream."""
        if host.WINDOWS:
            return {"ok": True}  # Preview reads the existing share; no helper to start/stop.
        import os
        async with cls._preview_lock():
            cls._preview_refs += 1
            hint = cls._snapshot_tools_hint()
            if hint is not None:
                logger.warning("[gstprev] gamescopectl/ffmpeg absents → "
                               "pas d'aperçu (le partage n'est pas affecté)")
                return {"ok": False, **hint}
            # Un démontage tout juste passé (flicker) avait programmé l'effacement
            # de l'image : on l'annule, la tuile est de retour.
            cleanup = getattr(cls, "_preview_cleanup", None)
            if cleanup is not None and not cleanup.done():
                cleanup.cancel()
            cls._preview_cleanup = None
            if os.path.exists("/tmp/steamcord-golive-preview.jpg"):
                return {"ok": True}
            if cls._preview_fallback_task is None or cls._preview_fallback_task.done():
                cls._preview_fallback_task = create_task(cls._snapshot_task())
            return {"ok": True}

    @classmethod
    async def refresh_golive_preview(cls):
        """Bouton « rafraîchir » du QAM : une nouvelle capture, à la demande."""
        if host.WINDOWS:
            return {"ok": True}  # Preview reads the existing share; no helper to start/stop.
        import os
        async with cls._preview_lock():
            hint = cls._snapshot_tools_hint()
            if hint is not None:
                return {"ok": False, **hint}
            if cls._preview_fallback_task is not None and not cls._preview_fallback_task.done():
                return {"ok": True}  # une capture est déjà en vol
            # D'ABORD la stream que Vesktop encode déjà : une image en sort pour
            # un `drawImage`, là où `gamescopectl` + ffmpeg coûtent ~0,57 cœur·s
            # par vignette — et surtout, lire une piste déjà ouverte n'ajoute
            # AUCUN consommateur PipeWire sur le node gamescope (c'est un second
            # consommateur qui figeait le partage chez les spectateurs, 01/09).
            # `gamescopectl` reste le secours : hors partage, ou si la stream
            # n'est pas (encore) là, il n'y a rien à échantillonner.
            if await cls._preview_from_share_stream():
                return {"ok": True}
            try:
                os.remove("/tmp/steamcord-golive-preview.jpg")
            except OSError:
                pass
            cls._preview_fallback_task = create_task(cls._snapshot_task())
            return {"ok": True}

    @classmethod
    async def _preview_from_share_stream(cls):
        """Écrit la vignette depuis la stream du partage. False si indisponible."""
        import base64
        import os
        try:
            api = getattr(cls.evt_handler, "api", None)
            if api is None:
                return False
            b64 = await wait_for(api.grab_preview_frame(640), 5)
            if not b64:
                return False
            raw = base64.b64decode(b64)
            if not raw:
                return False
            # Écriture atomique : le QAM lit ce fichier en boucle, il ne doit
            # jamais tomber sur un JPEG à moitié écrit.
            tmp = "/tmp/steamcord-golive-preview.jpg.tmp"
            with open(tmp, "wb") as f:
                f.write(raw)
            os.replace(tmp, "/tmp/steamcord-golive-preview.jpg")
            logger.info("[gstprev] vignette tirée de la stream du partage "
                        f"({len(raw)} octets) — ni gamescopectl ni ffmpeg")
            return True
        except Exception as e:
            # En info, pas en debug : c'est exactement le genre d'échec muet qui
            # a coûté une demi-journée aujourd'hui.
            logger.info(f"[gstprev] stream du partage indisponible ({e!r}) → gamescopectl")
            return False

    @classmethod
    async def stop_golive_preview(cls):
        if host.WINDOWS:
            return True  # Preview reads the existing share; no helper to start/stop.
        import os
        async with cls._preview_lock():
            cls._preview_refs = max(0, cls._preview_refs - 1)
            if cls._preview_refs:
                return True
            # ⚠️ NE PAS annuler une capture en vol. Au flicker LIVE→pas LIVE→LIVE
            # (issue #12) la tuile se démonte/remonte en <1 s, alors que la
            # capture dure ~1,3 s : on la tuait donc À CHAQUE FOIS, et comme une
            # CancelledError ne passait pas par le log, l'aperçu restait vide en
            # silence. Elle est courte et idempotente — on la laisse finir.
            #
            # L'effacement est différé pour la même raison : au remontage
            # immédiat l'image doit encore être là. Elle n'est jetée que si la
            # tuile reste absente, c'est-à-dire quand le partage est vraiment
            # fini — sinon on afficherait l'écran du partage PRÉCÉDENT.
            cleanup = getattr(cls, "_preview_cleanup", None)
            if cleanup is None or cleanup.done():
                cls._preview_cleanup = create_task(cls._preview_cleanup_later())
            return True

    @classmethod
    async def _preview_cleanup_later(cls, delay=3.0):
        import os
        try:
            await sleep(delay)
        except BaseException:
            return                      # remontage : on garde l'image
        if cls._preview_refs:
            return                      # la tuile est revenue entre-temps
        cls._preview_fallback_task = None
        for f in ("/tmp/steamcord-golive-preview.jpg",
                  "/tmp/steamcord-golive-preview.jpg.tmp",
                  "/tmp/steamcord-golive-preview-raw.png"):
            try:
                os.remove(f)
            except OSError:
                pass

    @classmethod
    async def _windows_share_preview(cls):
        """Sample the active Vesktop share. No extra capture, process or file."""
        import base64
        from asyncio import shield
        jpg = ""
        try:
            api = getattr(cls.evt_handler, "api", None)
            if api is not None:
                task = getattr(cls, "_windows_preview_request", None)
                if task is None or task.done():
                    task = create_task(wait_for(api.grab_preview_frame(640), 5))
                    cls._windows_preview_request = task
                # The QAM and expanded view can request the same frame. Closing
                # one view must not cancel the other's pending frame request.
                value = await shield(task)
                if isinstance(value, str) and len(value) <= 1024 * 1024:
                    raw = base64.b64decode(value, validate=True)
                    if raw.startswith(b"\xff\xd8") and raw.endswith(b"\xff\xd9"):
                        jpg = value
        except Exception:
            pass
        return {"running": bool(jpg), "pending": False, "oneshot": True, "jpg": jpg}

    @classmethod
    async def get_golive_preview(cls):
        """Instantané figé du partage + si une capture est en cours.
        `oneshot` dit au QAM d'afficher « image figée » plutôt que de laisser
        croire à un direct."""
        if host.WINDOWS:
            return await cls._windows_share_preview()
        import base64
        import os
        jpg = ""
        path = "/tmp/steamcord-golive-preview.jpg"
        try:
            if os.path.exists(path):
                with open(path, "rb") as f:
                    jpg = base64.b64encode(f.read()).decode()
        except Exception:
            jpg = ""
        task = cls._preview_fallback_task
        pending = task is not None and not task.done()
        return {"running": pending or bool(jpg), "pending": pending,
                "oneshot": True, "jpg": jpg}

    @classmethod
    async def get_vesktop_backend(cls):
        # stand-alone : dit au QAM si un moyen de faire tourner Vesktop existe
        # (flatpak ou binaire natif). backend=None → l'écran d'initialisation
        # affiche la marche à suivre au lieu d'un spinner infini (cas CachyOS
        # sans flatpak). Se ré-évalue à chaque appel → self-heal dès que le
        # user installe flatpak/vesktop.
        import vesktop
        try:
            b = vesktop.backend()
            if (b in ("flatpak", "windows") and vesktop.install_failures >= 3
                    and not await vesktop.installed()):
                # flatpak est là mais l'install Vesktop échoue en boucle (hors-
                # ligne, flathub bloqué, disque plein) → montrer l'écran d'aide
                # plutôt qu'un « Initializing » éternel. Se ré-évalue à chaque
                # appel : dès qu'une install passe, le compteur retombe à 0.
                return {"backend": None}
            return {"backend": b}
        except Exception as e:
            logger.warning(f"[standalone] get_vesktop_backend: {e!r}")
            return {"backend": "unknown"}

    @classmethod
    async def get_host(cls):
        """Host name and the features it has; the panel hides the others (src/host.ts)."""
        return {"os": host.NAME, "features": host.features()}

    @classmethod
    async def get_share_env(cls):
        # Bureau/Big Picture (KWin) vs console gamescope : décide quel bouton de
        # partage afficher (Go Live = portail, marche seulement sous KWin ; « mode
        # jeu » = node gamescope, marche seulement en console). KWin testé en
        # PREMIER : c'est le signal fiable — les sockets gamescope-* persistent
        # dans XDG_RUNTIME_DIR après une session gamemode, et un gamescope
        # imbriqué par-jeu peut tourner sous KWin (= Bureau quand même).
        # /proc plutôt que pgrep : procps n'est ni installé ni dans le PATH du
        # service sur NixOS/Alpine → FileNotFoundError à chaque ouverture du
        # panneau, et le partage d'écran disparaissait (issue #29).
        if host.WINDOWS:
            return {"env": "windows"}
        try:
            import vesktop
            if _desktop_session():
                return {"env": "desktop"}
            if vesktop.proc_running(comm="gamescope|gamescope-wl"):
                return {"env": "gamescope"}
        except Exception as e:
            logger.warning(f"[shareenv] {e!r}")
        return {"env": "unknown"}

    # ── Vocal : mode Gaming uniquement (#55) ─────────────────────────────────
    # Préférence séparée du fichier de vue : elle décide seulement si le QAM
    # expose les commandes vocales sous KWin. Le backend Discord reste connecté
    # afin de ne jamais raccrocher une conversation lors d'un changement de
    # session. Valeur par défaut = console Gamescope uniquement.
    _VOICE_ENV_CFG = host.settings_file("steamcord-voice-env.json")

    @classmethod
    async def get_voice_gamescope_only(cls):
        from json import load as _load
        try:
            with open(cls._VOICE_ENV_CFG, encoding="utf-8") as f:
                cfg = _load(f)
            if isinstance(cfg, dict) and isinstance(cfg.get("gamescope_only"), bool):
                return {"gamescope_only": cfg["gamescope_only"]}
        except Exception:
            pass
        return {"gamescope_only": True}

    # ── Vesktop absent du mode Bureau (#66, BrotherO4) ──────────────────────
    # Désactivé par défaut : Vesktop tourne partout pour ne jamais raccrocher un
    # appel au changement de session. Activé, Steamcord arrête Vesktop sous KWin
    # (un appel en cours se termine) et le relance au retour en mode Jeu.
    @classmethod
    def _voice_env_cfg(cls):
        from json import load as _load
        try:
            with open(cls._VOICE_ENV_CFG, encoding="utf-8") as f:
                cfg = _load(f)
            return cfg if isinstance(cfg, dict) else {}
        except Exception:
            return {}

    @classmethod
    def _vesktop_desktop_off(cls):
        return cls._voice_env_cfg().get("vesktop_desktop_off") is True

    @classmethod
    async def get_vesktop_desktop_off(cls):
        return {"off": cls._vesktop_desktop_off()}

    @classmethod
    def _save_voice_env(cls, changes):
        """Fusionne `changes` dans le fichier ; None si OK, sinon l'erreur."""
        from json import dump as _dump
        cfg = cls._voice_env_cfg()
        cfg.update(changes)
        tmp = cls._VOICE_ENV_CFG + ".tmp"
        try:
            os.makedirs(os.path.dirname(cls._VOICE_ENV_CFG), exist_ok=True)
            with open(tmp, "w", encoding="utf-8") as f:
                _dump(cfg, f)
            os.replace(tmp, cls._VOICE_ENV_CFG)
        except Exception as e:
            logger.warning(f"save {cls._VOICE_ENV_CFG} failed: {e!r}")
            return str(e)
        return None

    @classmethod
    def _set_waiting_game_mode(cls, waiting):
        cls.evt_handler.waiting_game_mode = bool(waiting)
        cls.evt_handler.state_changed_event.set()

    @classmethod
    async def set_vesktop_desktop_off(cls, off=False):
        if not isinstance(off, bool):
            return {"ok": False, "error": "expected boolean"}
        error = cls._save_voice_env({"vesktop_desktop_off": off})
        if error:
            return {"ok": False, "error": error}
        return {"ok": True, "off": off}

    @classmethod
    async def _desktop_off_watch(cls):
        """Arrête Vesktop quand on passe en mode Bureau avec l'option active.
        Le watchdog voit alors « Discord has died » et rappelle initialize(),
        qui attend le retour en mode Jeu avant de relancer et réinjecter."""
        import vesktop
        was_desktop = _desktop_session()
        while True:
            await sleep(5)
            try:
                desktop = _desktop_session()
                if was_desktop and not desktop:
                    create_task(cls._repair_mic_after_desktop())
                was_desktop = desktop
                if cls._vesktop_desktop_off() and desktop and await vesktop.is_up():
                    logger.info("[desktop-off] mode Bureau détecté : arrêt de Vesktop")
                    await vesktop.kill_for_recovery("[desktop-off]")
            except Exception as e:
                logger.warning(f"[desktop-off] {e!r}")

    @classmethod
    async def _mic_on_monitor(cls):
        """True si la voix de Discord écoute un `.monitor` (le son qui sort des
        haut-parleurs) alors qu'un vrai micro existe : défaut système retombé
        sur un monitor, ou capture vocale de Vesktop restée sur un monitor."""
        from json import loads
        sources = loads(await cls._pactl("list", "sources", want_json=True) or "[]")
        if not cls._real_capture_source(sources):
            return False
        names = {s.get("index"): str(s.get("name", "")) for s in sources}
        bad = lambda n: n.endswith(".monitor") and "steamcord_" not in n
        if bad((await cls._pactl("get-default-source")).strip()):
            return True
        for so in loads(await cls._pactl("list", "source-outputs", want_json=True) or "[]"):
            if (cls._is_vesktop_stream(so) and not cls._is_golive_capture_output(so)
                    and bad(names.get(so.get("source"), ""))):
                return True
        return False

    @classmethod
    async def _repair_mic_after_desktop(cls):
        """#127 : après un passage en mode Bureau pendant un appel, le micro
        de Discord pouvait capter le son de l'interface au retour en mode Jeu.
        Si c'est le cas, même réparation que le bouton « Recharger les
        périphériques audio » (#48), qui ne fait rien pendant un Go Live ou un
        partage du son du jeu."""
        # Device enumeration after a session transition is asynchronous. A
        # single check at four seconds missed microphones appearing later.
        for attempt in range(6):
            await sleep(2)
            if _desktop_session():
                return
            live = bool(getattr(getattr(getattr(cls, "evt_handler", None), "me", None), "is_live", False))
            if (getattr(cls, "_ga_active", False) or live
                    or getattr(cls, "_golive_silence_restore", None) is not None):
                continue  # Never reopen or reroute an active broadcast capture.
            try:
                if not await cls._mic_on_monitor():
                    continue
                report = await cls.reload_audio_devices()
                logger.info(f"[audio] réparation après le mode Bureau : {report}")
                if not report.get("busy"):
                    return
            except Exception as e:
                logger.warning(f"[audio] réparation après le mode Bureau KO: {e!r}")

    @classmethod
    async def set_voice_gamescope_only(cls, gamescope_only=True):
        if not isinstance(gamescope_only, bool):
            return {"ok": False, "error": "expected boolean"}
        from json import dump as _dump
        tmp = cls._VOICE_ENV_CFG + ".tmp"
        try:
            os.makedirs(os.path.dirname(cls._VOICE_ENV_CFG), exist_ok=True)
            cfg = cls._voice_env_cfg()       # garder vesktop_desktop_off (#66)
            cfg["gamescope_only"] = gamescope_only
            with open(tmp, "w", encoding="utf-8") as f:
                _dump(cfg, f)
            os.replace(tmp, cls._VOICE_ENV_CFG)
        except Exception as e:
            logger.warning(f"save {cls._VOICE_ENV_CFG} failed: {e!r}")
            return {"ok": False, "error": str(e)}
        return {"ok": True, "gamescope_only": gamescope_only}

    # ── Partage AUDIO du jeu (son du jeu → micro Discord, jauges voix/jeu) ───────
    # Deux sinks virtuels : `steamcord_game` devient la sortie PAR DÉFAUT (les jeux
    # y jouent) et reboucle vers la vraie sortie (le user continue d'entendre) ;
    # `steamcord_mix` reçoit micro + jeu via deux loopbacks dont le volume = les
    # jauges du QAM ; un micro virtuel `steamcord_mic` (remap-source du monitor du
    # mix) devient la SOURCE PAR DÉFAUT — indispensable : Discord (entrée «Default»)
    # ne liste pas les monitors, donc sans micro réel il n'ouvrirait AUCUNE capture.
    # Vesktop reste routé sur la vraie sortie → la voix des participants n'entre
    # pas dans le mix (pas d'écho chez eux).
    # « source=<sink>.monitor » seul ne suffit pas : WirePlumber voit une sortie
    # comme cible d'un flux de capture et se rabat sur le monitor de la sortie
    # PAR DÉFAUT. Si c'est la vraie sortie, la boucle renvoie le casque dans le
    # casque = écho infini (mesuré 01/10 sur BoneCast, pw-link). Ça ne tombait
    # juste ici que parce que la sortie par défaut est alors steamcord_game.
    _MONITOR_LOOP = ("source_dont_move=true",
                     "source_input_properties=stream.capture.sink=true")

    @classmethod
    async def _pactl_load(cls, *args):
        out = (await cls._pactl("load-module", *args)).strip()
        if not out.isdigit():
            raise Exception(f"load-module {args[0]} a échoué ({out!r})")
        cls._ga_modules.append(out)
        return out

    @classmethod
    async def _ga_boot_cleanup(cls):
        # Après un restart de plugin_loader, d'éventuels modules steamcord_* survivent
        # dans pipewire-pulse alors que notre état est perdu → on repart propre (et on
        # restaure la sortie par défaut si elle pointait encore sur le sink jeu).
        try:
            cur = ((await cls._pactl("get-default-sink")).strip() + " "
                   + (await cls._pactl("get-default-source")).strip())
            if "steamcord_" in cur:
                await cls.stop_game_audio()
            else:
                await cls._ga_cleanup_modules()
        except Exception as e:
            logger.warning(f"[gameaudio] boot cleanup: {e!r}")
        # APRÈS la purge, jamais en parallèle : cette purge décharge TOUS les
        # modules steamcord_*, silence compris. Lancées côte à côte, les deux
        # tâches se couraient après et le silence disparaissait une fois sur
        # deux (31/08, reproduit), laissant le monitor de la sortie en micro —
        # donc le larsen en vocal.
        await cls._golive_mic_silence_if_no_capture()

    @classmethod
    async def _ga_cleanup_modules(cls):
        # Purge idempotente des modules steamcord_* résiduels (crash / restart
        # plugin_loader : pipewire-pulse, lui, garde les modules chargés).
        # ⚠ le JSON de `pactl list modules` n'a PAS de champ index → format short
        # (index\tnom\targument ; les arguments multi-lignes n'ont pas de tab).
        try:
            for line in (await cls._pactl("list", "modules", "short")).splitlines():
                parts = line.split("\t")
                if len(parts) < 3 or "steamcord_" not in parts[2]:
                    continue
                # …sauf le pont audio d'un Go Live EN COURS. Cette purge tourne
                # aussi au démarrage de « partager le son du jeu » : sans cette
                # exception, activer ce mode pendant un partage déchargeait le
                # pont et coupait le son du live. Au boot la liste est vide, le
                # nettoyage après crash reste donc entier.
                if parts[0] in cls._golive_bridge_mods:
                    continue
                await cls._pactl("unload-module", parts[0])
        except Exception as e:
            logger.warning(f"[gameaudio] purge modules: {e!r}")

    # ── Traitement audio pendant le partage du son du jeu ────────────────────
    # Ce mode fait passer le son du jeu POUR UN MICRO (steamcord_mic, un
    # remap-source du mix) : sans ça Discord n'ouvrirait aucune capture, WebRTC
    # ne listant pas les monitors. Mais du coup Discord lui applique la chaîne
    # micro — Krisp, suppression de bruit, gain automatique, annulation d'écho.
    # Krisp est entraîné sur de la voix : il prend la musique et les effets pour
    # du bruit et les rabote, pendant que le gain auto pompe par-dessus.
    # On coupe donc TOUT traitement le temps du partage, et on rend au user
    # EXACTEMENT ses réglages à l'arrêt. `_mic_prefs` (sa volonté, persistée)
    # n'est jamais réécrit : on passe sous les setters, directement par l'API.
    _GA_NO_PROCESSING = {"noise": "none", "echoCancellation": False,
                         "automaticGainControl": False}

    @classmethod
    async def _ga_mute_processing(cls):
        if cls._ga_mic_saved is not None:
            return
        try:
            cur = await cls.get_audio_processing()
            if isinstance(cur, dict) and not cur.get("error"):
                cls._ga_mic_saved = {k: cur.get(k) for k in cls._GA_NO_PROCESSING}
            else:
                # Client muet : on repart de la volonté persistée du user plutôt
                # que de ne rien pouvoir restaurer.
                cls._ga_mic_saved = {k: cls._mic_prefs.get(k) for k in cls._GA_NO_PROCESSING}
            await cls._ga_push_processing(cls._GA_NO_PROCESSING)
            logger.info(f"[gameaudio] traitement audio coupé (à restaurer: {cls._ga_mic_saved})")
        except Exception as e:
            logger.warning(f"[gameaudio] coupure du traitement audio KO: {e!r}")

    @classmethod
    async def _ga_restore_processing(cls):
        saved, cls._ga_mic_saved = cls._ga_mic_saved, None
        if not saved:
            return
        try:
            await cls._ga_push_processing(saved)
            logger.info(f"[gameaudio] traitement audio restauré: {saved}")
        except Exception as e:
            logger.warning(f"[gameaudio] restauration du traitement audio KO: {e!r}")

    @classmethod
    async def _ga_push_processing(cls, vals):
        api = cls.evt_handler.api
        if vals.get("noise") is not None:
            await api.set_noise_reduction(vals["noise"])
        if vals.get("echoCancellation") is not None:
            await api.set_echo_cancellation(bool(vals["echoCancellation"]))
        if vals.get("automaticGainControl") is not None:
            await api.set_automatic_gain_control(bool(vals["automaticGainControl"]))

    @classmethod
    @linux_only(False)
    async def start_game_audio(cls):
        from json import loads
        if cls._ga_active:
            return True
        try:
            await cls._ga_cleanup_modules()
            cls._ga_modules = []
            cls._ga_loop_mod = {}
            real = cls._audio_out or (await cls._pactl("get-default-sink")).strip()
            if not real or "steamcord_" in real:
                raise Exception(f"sortie réelle introuvable ({real!r})")
            cls._ga_real_sink = real
            await cls._pactl_load("module-null-sink", "sink_name=steamcord_game",
                                  "sink_properties=device.description=SteamcordGame")
            await cls._pactl_load("module-null-sink", "sink_name=steamcord_mix",
                                  "sink_properties=device.description=SteamcordMix")
            # Le user continue d'entendre le jeu sur la vraie sortie.
            await cls._pactl_load("module-loopback", "source=steamcord_game.monitor",
                                  *cls._MONITOR_LOOP, f"sink={real}", "latency_msec=30")
            # Branche JEU du mix (jauge 🎮).
            cls._ga_loop_mod["game"] = await cls._pactl_load(
                "module-loopback", "source=steamcord_game.monitor",
                *cls._MONITOR_LOOP, "sink=steamcord_mix", "latency_msec=30")
            # Branche VOIX du mix (jauge 🎙️) — seulement si un vrai micro existe
            # (sur cette machine la source par défaut peut être un monitor HDMI).
            mic = cls._audio_in or (await cls._pactl("get-default-source")).strip()
            if mic and not mic.endswith(".monitor") and "steamcord_" not in mic:
                cls._ga_loop_mod["voice"] = await cls._pactl_load(
                    "module-loopback", f"source={mic}",
                    "sink=steamcord_mix", "latency_msec=30")
            else:
                logger.warning(f"[gameaudio] aucun micro réel ({mic!r}) — branche voix absente")
            # Micro virtuel branché sur le mix, promu source PAR DÉFAUT : sans lui,
            # Discord (entrée « Default ») n'a rien à ouvrir quand aucun micro réel
            # n'existe (WebRTC filtre les monitors) → aucune capture, mix jamais
            # transmis. « Micro-Steamcord » apparaît comme un vrai périphérique.
            await cls._pactl_load("module-remap-source", "master=steamcord_mix.monitor",
                                  "source_name=steamcord_mic",
                                  "source_properties=device.description=Micro-Steamcord")
            cur_src = (await cls._pactl("get-default-source")).strip()
            cls._ga_real_source = cur_src if cur_src and "steamcord_" not in cur_src else None
            await cls._pactl("set-default-source", "steamcord_mic")
            await cls._pactl("set-default-sink", "steamcord_game")
            cls._ga_active = True
            await cls._ga_mute_processing()
            await cls._apply_audio_routing()  # déplace jeu→steamcord_game, Vesktop→réel/mix
            await cls._ga_apply_volumes()
            logger.info(f"[gameaudio] ACTIF (sortie réelle={real}, micro={mic!r}, "
                        f"branches={list(cls._ga_loop_mod)})")
            return True
        except Exception as e:
            logger.warning(f"[gameaudio] démarrage KO: {e!r}")
            await cls.stop_game_audio()
            return False

    @classmethod
    @linux_only(True)
    async def stop_game_audio(cls):
        from json import loads
        cls._ga_active = False
        await cls._ga_restore_processing()
        try:
            real = cls._ga_real_sink or (await cls._pactl("get-default-sink")).strip()
            if not real or "steamcord_" in real:
                # État perdu (restart) et défaut encore sur le sink virtuel → premier
                # sink matériel disponible.
                for line in (await cls._pactl("list", "sinks", "short")).splitlines():
                    name = (line.split("\t") + [""])[1]
                    if name and "steamcord_" not in name:
                        real = name
                        break
            if real and "steamcord_" not in real:
                await cls._pactl("set-default-sink", real)
                own = set(cls._ga_modules) | set(cls._golive_bridge_mods)
                # #58 : Go Live en cours → le jeu retourne dans le sink du partage,
                # pas sur la vraie sortie (le stream perdrait son son).
                share = cls._golive_game_on_share()
                foreign = await cls._foreign_sinks()
                for si in loads(await cls._pactl("list", "sink-inputs", want_json=True) or "[]"):
                    if str(si.get("owner_module", "")) in own or str(si.get("sink")) in foreign:
                        continue                # #152 : micro virtuel d'un autre logiciel
                    dest = real
                    if share and not cls._is_vesktop_stream(si) and not cls._is_accessibility_stream(si):
                        dest = "steamcord_share_sink"
                    await cls._pactl("move-sink-input", str(si.get("index")), dest)
            # Restaurer la source par défaut (le micro virtuel va être déchargé).
            src = cls._ga_real_source
            if not src or "steamcord_" in src:
                cand = [(line.split("\t") + [""])[1]
                        for line in (await cls._pactl("list", "sources", "short")).splitlines()]
                cand = [n for n in cand if n and "steamcord_" not in n]
                src = next((n for n in cand if not n.endswith(".monitor")),
                           cand[0] if cand else None)
            if src and "steamcord_" not in src:
                await cls._pactl("set-default-source", src)
            # Rendre à Vesktop son entrée d'origine (choix user ou défaut système).
            mic = cls._audio_in or (await cls._pactl("get-default-source")).strip()
            if mic and "steamcord_" not in mic:
                for so in loads(await cls._pactl("list", "source-outputs", want_json=True) or "[]"):
                    if cls._is_vesktop_stream(so):
                        if cls._is_golive_capture_output(so):
                            continue   # piste du Go Live : elle lit le jeu isolé
                        await cls._pactl("move-source-output", str(so.get("index")), mic)
        except Exception as e:
            logger.warning(f"[gameaudio] restauration: {e!r}")
        for mid in reversed(cls._ga_modules):
            try:
                await cls._pactl("unload-module", mid)
            except Exception:
                pass
        cls._ga_modules = []
        cls._ga_loop_mod = {}
        cls._ga_real_sink = None
        cls._ga_real_source = None
        await cls._ga_cleanup_modules()
        logger.info("[gameaudio] arrêté, routage restauré")
        return True

    @classmethod
    async def _ga_apply_volumes(cls):
        # Les jauges = volume du sink-input que chaque loopback pousse dans le mix
        # (retrouvé par owner_module, seul lien stable module→flux).
        from json import loads
        try:
            sis = loads(await cls._pactl("list", "sink-inputs", want_json=True) or "[]")
            for kind, mid in cls._ga_loop_mod.items():
                pct = max(0, min(150, int(cls._ga_vol.get(kind, 100))))
                for si in sis:
                    if str(si.get("owner_module")) == str(mid):
                        await cls._pactl("set-sink-input-volume", str(si.get("index")), f"{pct}%")
        except Exception as e:
            logger.warning(f"[gameaudio] volumes: {e!r}")

    @classmethod
    @linux_only(False)
    async def set_game_audio_volume(cls, kind, pct):
        if kind in cls._ga_vol:
            cls._ga_vol[kind] = int(pct)
            cls._save_audio_cfg()
        if cls._ga_active:
            await cls._ga_apply_volumes()
        return True

    @classmethod
    @linux_only({"active": False, "has_mic": True, "voice": 100, "game": 100})
    async def get_game_audio(cls):
        return {"active": cls._ga_active,
                "has_mic": ("voice" in cls._ga_loop_mod) if cls._ga_active else True,
                "voice": cls._ga_vol["voice"], "game": cls._ga_vol["game"]}

    @classmethod
    async def mic_webrtc_answer(cls, answer):
        await cls.evt_handler.send_client({"type": "$webrtc", "payload": answer})

    # ── Relais vidéo inverse (voir le Go Live/cam des autres dans le QAM) ──
    @classmethod
    async def set_video_foreground(cls, visible):
        """Temporarily hide the external POV while a call/video surface is visible.

        This changes presentation only: saved preferences and capture keep running.
        A renewable lease restores the overlay if the frontend disappears.
        """
        import asyncio
        if not isinstance(visible, bool) or host.WINDOWS:
            return False
        handle = getattr(cls, "_video_foreground_timer", None)
        if handle:
            handle.cancel()
        cls._video_foreground = visible
        cls._video_foreground_timer = None
        if visible:
            def expire():
                cls._video_foreground = False
                cls._video_foreground_timer = None
                cls._write_overlay_state()
            cls._video_foreground_timer = asyncio.get_running_loop().call_later(35, expire)
        cls._write_overlay_state()
        return True

    @classmethod
    async def set_overlay_menu_visible(cls, visible):
        """Hide POV presentation during Steam menus, independently of video views.

        Only a renewable presentation flag changes. Recorders, call, saved
        preference and voice overlay are untouched. A lost frontend expires.
        """
        import asyncio
        if not isinstance(visible, bool) or host.WINDOWS:
            return False
        handle = getattr(cls, "_overlay_menu_timer", None)
        if handle:
            handle.cancel()
        changed = getattr(cls, "_overlay_menu_visible", False) != visible
        cls._overlay_menu_visible = visible
        cls._overlay_menu_timer = None
        if visible:
            def expire():
                cls._overlay_menu_visible = False
                cls._overlay_menu_timer = None
                cls._write_overlay_state()
            cls._overlay_menu_timer = asyncio.get_running_loop().call_later(35, expire)
        if changed:
            cls._write_overlay_state()
        return True

    @classmethod
    async def set_video_visibility(cls, user_ids, enabled):
        if not isinstance(user_ids, list) or not isinstance(enabled, bool):
            return False
        if len(user_ids) > 64 or any(not isinstance(uid, str) or not uid.isascii()
                                     or not uid.isdigit() or not 1 <= len(uid) <= 24
                                     for uid in user_ids):
            return False
        await cls.evt_handler.send_client({"type": "$VIDEO_VISIBILITY",
                                          "userIds": list(dict.fromkeys(user_ids)),
                                          "enabled": enabled})
        return True

    @classmethod
    async def video_notification_target(cls, channel_id, user_id, kind):
        """Revalidate an old notification against Discord before offering a join."""
        h = cls.evt_handler
        if not h.logged_in or not channel_id or not user_id or user_id == h.me.id or kind not in ("stream_start", "camera_start"):
            return {"available": False}
        states = await h.api.get_voice_states(channel_id)
        field = "video" if kind == "camera_start" else "live"
        available = isinstance(states, list) and any(
            isinstance(v, dict) and v.get("userId") == user_id and v.get(field)
            for v in states)
        return {"available": bool(available), "current_channel": h.vc_channel_id}

    @classmethod
    async def join_video_notification(cls, channel_id, user_id, kind, expected_channel):
        target = await cls.video_notification_target(channel_id, user_id, kind)
        if not target["available"]:
            return {"status": "ended"}
        channel = await cls.evt_handler.api.get_channel(channel_id)
        # Do not silently leave a call joined after the confirmation was opened.
        if cls.evt_handler.vc_channel_id != expected_channel:
            return {"status": "changed"}
        if not isinstance(channel, dict) or channel.get("type") not in (1, 2, 3, 13):
            return {"status": "ended"}
        if expected_channel != channel_id:
            await cls.evt_handler.api.join_vc(channel_id, channel.get("guild_id"))
        return {"status": "ok"}

    @classmethod
    async def watch_video(cls, user_id):
        # Ask the Discord tab to watch this user's stream, capture its video track
        # and offer it back to us. Correlated by user_id.
        await cls.evt_handler.send_client({"type": "$WATCH_VIDEO", "userId": user_id})

    @classmethod
    async def unwatch_video(cls, user_id):
        await cls.evt_handler.send_client({"type": "$UNWATCH_VIDEO", "userId": user_id})

    @classmethod
    async def video_webrtc_answer(cls, user_id, answer):
        await cls.evt_handler.send_client({"type": "$VIDEO_ANSWER", "userId": user_id, "payload": answer})

    # ── Overlays in-game (vocal + POV vidéo) ──────────────────────────────────
    # UNE seule fenêtre GTK transparente (gamescope n'a qu'UN plan
    # external-overlay — la recette mangoapp, éprouvée par le chat BoneCast)
    # qui héberge les deux widgets ; chacun s'active indépendamment via le
    # menu QAM. La page poll voice_state.json (roster + réglages, réécrit par
    # la boucle de state) et consomme /pov_feed : MP4/H264 dans WebKit MSE,
    # WebM/VP8 décodé par GStreamer sur SteamOS/Cairo.
    _OVERLAY_CFG = host.settings_file("steamcord-overlay.json")
    _overlay_proc = None
    _overlay_settings = None
    _overlay_caps_cache = None
    _voice_restore_channel = None
    _pov_restore_channel = None
    _voice_ov_on = False
    _pov_ov_on = False
    _pov_users = set()          # users actuellement relayés (client MediaRecorder)
    _pov_clients = {}           # ws overlay -> asyncio.Queue de fragments binaires
    _pov_init = {}              # uid -> fragment d'init MP4 ou WebM en cache
    _pov_media_seen = set()      # diagnostic one-shot, jamais de user ID dans les logs

    POV_MAX = 4
    POV_FEED_URL = f"ws://127.0.0.1:65123/pov_feed?k={LOCAL_KEY}"

    @classmethod
    def _overlay_dir(cls):
        return os.path.expanduser("~/.local/share/steamcord/game_overlay")

    @classmethod
    def _overlay_script(cls):
        script = Path(DECKY_PLUGIN_DIR) / "game_overlay" / "overlay.py"
        if not script.exists():
            script = Path(DECKY_PLUGIN_DIR) / "defaults" / "game_overlay" / "overlay.py"
        return script

    @staticmethod
    def _overlay_backend_args():
        """Optional local override for testing the SteamOS Cairo path on Bazzite.

        The probe and the actual helper must use the same backend, otherwise
        the frontend picks MP4 for WebKit while the renderer expects WebM.
        """
        backend = os.environ.get("STEAMCORD_OVERLAY_BACKEND", "").strip()
        if not backend:
            try:
                backend = (Path.home() / ".config/steamcord-overlay-backend").read_text(encoding="utf-8").strip()
            except OSError:
                pass
        return ("--backend", backend) if backend in ("cairo", "webkit") else ()

    @classmethod
    async def _overlay_caps(cls):
        """Ce que le helper sait rendre ICI : WebKit MSE ou GTK/Cairo avec
        GStreamer VP8/WebM sur SteamOS. Sondé une fois, puis mémorisé."""
        if cls._overlay_caps_cache is not None:
            return cls._overlay_caps_cache
        import json as _json
        caps = {"backend": "unknown", "voice": False, "pov": False}
        try:
            import vesktop
            # Même env que le lancement (_ensure_overlay_window) : celui de
            # plugin_loader porte le LD_LIBRARY_PATH PyInstaller, le Python
            # système y meurt sans rien écrire → « backend unknown ».
            proc = await create_subprocess_exec(
                sys_python(), str(cls._overlay_script()), "--probe",
                *cls._overlay_backend_args(),
                env=dict(vesktop._user_env()),
                stdout=PIPE, stderr=PIPE)
            out, _err = await wait_for(proc.communicate(), timeout=15)
            caps = _json.loads(out.decode().strip().splitlines()[-1])
        except Exception as e:
            logger.warning(f"[overlay] probe failed: {e!r}")
        cls._overlay_caps_cache = caps
        logger.info(f"[overlay] capabilities: {caps}")
        return caps

    @classmethod
    async def _sync_overlay_state(cls, state):
        if host.WINDOWS:
            return
        vc_channel = (state.get("vc") or {}).get("channel_id")
        if not vc_channel:
            cls._voice_restore_channel = None
            cls._pov_restore_channel = None
            if cls._voice_ov_on or cls._pov_ov_on:
                await cls.stop_pov_overlay(remember=False)
                await cls.stop_voice_overlay(remember=False)
            return
        if (not cls._voice_ov_on
                and cls._load_overlay_settings()["voice"].get("enabled", False)
                and cls._voice_restore_channel != vc_channel):
            cls._voice_restore_channel = vc_channel
            await cls.start_voice_overlay()
        # #113 : le bouton POV reste activé d'un appel à l'autre et après un
        # redémarrage, comme l'overlay vocal.
        if (not cls._pov_ov_on
                and cls._load_overlay_settings().get("pov", {}).get("enabled", False)
                and cls._pov_restore_channel != vc_channel):
            cls._pov_restore_channel = vc_channel
            await cls.start_pov_overlay()
        if cls._overlay_running():
            cls._write_overlay_state(state)
            if cls._pov_ov_on:
                await cls._sync_pov_users(state)

    @classmethod
    def _overlay_running(cls):
        return cls._overlay_proc is not None and cls._overlay_proc.returncode is None

    @classmethod
    def _load_overlay_settings(cls):
        import json as _json
        if cls._overlay_settings is None:
            try:
                with open(cls._OVERLAY_CFG, encoding="utf-8") as f:
                    cls._overlay_settings = _json.load(f)
            except Exception:
                cls._overlay_settings = {}
        if not isinstance(cls._overlay_settings, dict):
            cls._overlay_settings = {}
        voice = cls._overlay_settings.get("voice")
        cls._overlay_settings["voice"] = {
            "pos": "bottom-left", "opacity": 85, "scale": 100, "enabled": False,
            "names": "nick",
            **(voice if isinstance(voice, dict) else {})}
        pov = cls._overlay_settings.get("pov")
        cls._overlay_settings["pov"] = {
            "layout": "right", "opacity": 90, "scale": 100, "show_names": True,
            **(pov if isinstance(pov, dict) else {})}
        return cls._overlay_settings

    @classmethod
    def _save_overlay_settings(cls):
        import json as _json
        try:
            with open(cls._OVERLAY_CFG, "w", encoding="utf-8") as f:
                _json.dump(cls._load_overlay_settings(), f)
        except Exception as e:
            logger.warning(f"[overlay] save settings failed: {e!r}")

    # Arrivées / départs du vocal dans l'overlay (demande user 04/10 : comme
    # l'overlay de Discord, savoir qui entre et sort sans quitter le jeu).
    # Référence remise à None à la fermeture de l'overlay : un nouvel appel ne
    # doit pas annoncer tous ses membres comme « arrivés ».
    _ov_prev_users = None          # {id: pseudo} à l'écriture précédente
    _ov_prev_channel = None        # salon de cette référence
    _ov_events = []                # [{"kind": "join"|"leave", "name", "ts" (ms)}]
    OV_EVENT_MS = 5000

    @classmethod
    def _ov_track_members(cls, users, channel_id=None):
        # Overlay vocal éteint → pas de référence : sinon l'écriture faite par
        # stop_voice_overlay recréait une référence périmée, et l'appel suivant
        # annonçait tout le monde.
        if not cls._voice_ov_on:
            cls._ov_prev_users, cls._ov_prev_channel, cls._ov_events = None, None, []
            return []
        now = int(time.time() * 1000)
        cur = {str(u["id"]): u.get("username") or "" for u in users if u.get("id")}
        # Changement de salon : nouvelle référence, pas une rafale d'annonces
        # pour tous les membres des deux salons.
        if channel_id != cls._ov_prev_channel:
            cls._ov_prev_users, cls._ov_events = None, []
            cls._ov_prev_channel = channel_id
        prev = cls._ov_prev_users
        if prev is not None:
            cls._ov_events += [{"kind": "join", "name": n, "ts": now}
                               for i, n in cur.items() if i not in prev]
            cls._ov_events += [{"kind": "leave", "name": n, "ts": now}
                               for i, n in prev.items() if i not in cur]
        cls._ov_prev_users = cur
        cls._ov_events = [e for e in cls._ov_events if now - e["ts"] < cls.OV_EVENT_MS + 1000][-6:]
        return cls._ov_events

    # Name shown for each participant in the voice and POV overlays (setting
    # `names`). "nick" follows Discord: server nickname, then display name,
    # then username. "global" skips the server nickname; "username" shows the
    # account name only.
    OV_NAME_MODES = ("nick", "global", "username")

    @staticmethod
    def _overlay_name(user, mode):
        login = user.get("username") or ""
        if mode == "username":
            return login
        if mode != "global" and user.get("nick"):
            return user["nick"]
        return user.get("global_name") or login

    @classmethod
    def _write_overlay_state(cls, state=None):
        import json as _json
        try:
            st = state or cls.evt_handler.build_state_dict()
            vc = st.get("vc") or {}
            s = cls._load_overlay_settings()
            names = (s.get("voice") or {}).get("names")
            users = []
            for u in vc.get("users") or []:
                av = u.get("avatar")
                users.append({
                    "id": u.get("id"),
                    "username": cls._overlay_name(u, names),
                    "avatar_url": (
                        f"https://cdn.discordapp.com/avatars/{u.get('id')}/{av}.webp?size=64"
                        if av else "https://cdn.discordapp.com/embed/avatars/0.png"),
                    "is_speaking": bool(u.get("is_speaking")),
                    "is_muted": bool((st.get("me") or {}).get("is_muted") if u.get("id") == (st.get("me") or {}).get("id") else u.get("is_muted")),
                    "is_deafened": bool((st.get("me") or {}).get("is_deafened") if u.get("id") == (st.get("me") or {}).get("id") else u.get("is_deafened")),
                    "is_live": bool(u.get("is_live")),
                    "is_watching_me": bool(u.get("is_watching_me")),
                })
            pov_hidden = (getattr(cls, "_video_foreground", False)
                          or getattr(cls, "_overlay_menu_visible", False))
            payload = {
                "voice": {"enabled": cls._voice_ov_on, "settings": s.get("voice"), "users": users,
                          "events": cls._ov_track_members(users, vc.get("channel_id")),
                          "event_ms": cls.OV_EVENT_MS},
                "pov": {"enabled": cls._pov_ov_on and not pov_hidden, "settings": s.get("pov"), "feed": cls.POV_FEED_URL},
            }
            d = cls._overlay_dir()
            os.makedirs(d, exist_ok=True)
            # The feed URL carries the session key: never leave it world-readable.
            fd, tmp = tempfile.mkstemp(prefix=".voice_state-", dir=d)
            try:
                with os.fdopen(fd, "w", encoding="utf-8") as f:
                    _json.dump(payload, f)
                os.replace(tmp, os.path.join(d, "voice_state.json"))
            finally:
                if os.path.exists(tmp):
                    os.unlink(tmp)
        except Exception as e:
            logger.debug(f"[overlay] write state failed: {e!r}")

    @classmethod
    async def _ensure_overlay_window(cls):
        if cls._overlay_running():
            return True
        script = cls._overlay_script()
        cls._write_overlay_state()
        try:
            import vesktop
            # Env graphique de la vraie session (l'env plugin_loader n'a pas de
            # cookie X → GTK meurt sur « Authorization required ») ; on repart
            # de _user_env, JAMAIS d'os.environ : le LD_LIBRARY_PATH PyInstaller
            # (/tmp/_MEI*) casse libcurl/gio dans WebKit (leçon BoneCast).
            env = dict(vesktop._user_env())
            try:
                env.update(await vesktop._show_env())
            except Exception:
                pass
            from discord_client.overlay_environment import overlay_environment
            env = overlay_environment(env, {}, vesktop._steam_display_env(), _desktop_session())
            # Settings ▸ Proxy : l'overlay charge les avatars avec urllib, donc
            # il suit les variables d'environnement (pont local = pas de mot de
            # passe en argv). Vide quand le proxy est off.
            try:
                from discord_client import netproxy
                env.update(netproxy.env(bridge=netproxy.bridge_url()))
            except Exception:
                pass
            cls._overlay_proc = await create_subprocess_exec(
                sys_python(), str(script), "--state-dir", cls._overlay_dir(),
                *cls._overlay_backend_args(),
                env=env, stdout=PIPE, stderr=PIPE)
            create_task(stream_watcher(cls._overlay_proc.stdout, prefix="[overlay]"))
            create_task(stream_watcher(cls._overlay_proc.stderr, True, prefix="[overlay]"))
            # Le spawn réussit TOUJOURS ; ce qui compte c'est la survie du
            # helper. Sur certains OS (SteamOS n'a pas forcément WebKit2 4.1 /
            # python-xlib) il meurt dans la seconde. On attend un court instant
            # et on renvoie False s'il a déjà rendu la main, pour que le toggle
            # repasse OFF tout de suite au lieu de « mentir » puis se corriger
            # au ré-affichage du panel (#22). Le motif exact du crash est déjà
            # loggé par stream_watcher, préfixe [overlay].
            await sleep(0.7)
            if cls._overlay_proc is not None and cls._overlay_proc.returncode is not None:
                rc = cls._overlay_proc.returncode
                cls._overlay_proc = None
                logger.warning(
                    f"[overlay] helper exited immediately (rc={rc}) — see [overlay] stderr above")
                return False
            logger.info("[overlay] overlay window started")
            return True
        except Exception as e:
            logger.warning(f"[overlay] start failed: {e!r}")
            return False

    @classmethod
    async def _maybe_stop_overlay_window(cls):
        if cls._voice_ov_on or cls._pov_ov_on:
            return
        proc = cls._overlay_proc
        cls._overlay_proc = None
        if proc is not None and proc.returncode is None:
            try:
                proc.terminate()
                try:
                    await wait_for(proc.wait(), timeout=2)
                except Exception:
                    proc.kill()
            except Exception:
                pass

    # ── Overlay vocal ─────────────────────────────────────────────────────────
    @classmethod
    @linux_only({"ok": False})
    async def start_voice_overlay(cls):
        cls._load_overlay_settings()["voice"]["enabled"] = True
        cls._save_overlay_settings()
        cls._voice_ov_on = True
        ok = await cls._ensure_overlay_window()
        if not ok:
            cls._voice_ov_on = False
        cls._write_overlay_state()
        return {"ok": ok}

    @classmethod
    @linux_only({"ok": True})
    async def stop_voice_overlay(cls, remember=True):
        if remember:
            cls._load_overlay_settings()["voice"]["enabled"] = False
            cls._save_overlay_settings()
        cls._voice_ov_on = False
        cls._write_overlay_state()
        await cls._maybe_stop_overlay_window()
        return {"ok": True}

    @classmethod
    @linux_only({"ok": False})
    async def set_voice_overlay_settings(cls, settings):
        if "names" in (settings or {}) and settings["names"] not in cls.OV_NAME_MODES:
            return {"ok": False}
        cur = cls._load_overlay_settings()
        cur["voice"] = {**cur.get("voice", {}), **(settings or {})}
        cls._save_overlay_settings()
        if cls._overlay_running():
            cls._write_overlay_state()
        return {"ok": True, "settings": cur["voice"]}

    # ── Overlay POV ───────────────────────────────────────────────────────────
    @classmethod
    @linux_only({"ok": False, "reason": "pov_unsupported"})
    async def start_pov_overlay(cls):
        # Échec honnête si ni WebKit MSE ni GStreamer VP8/WebM ne peuvent
        # décoder la vidéo. Le roster vocal reste disponible.
        caps = await cls._overlay_caps()
        if not caps.get("pov", True):
            logger.info("[overlay] POV refused: backend %s has no video decoder"
                        % caps.get("backend"))
            return {"ok": False, "reason": "pov_unsupported"}
        cls._load_overlay_settings().setdefault("pov", {})["enabled"] = True
        cls._save_overlay_settings()
        cls._pov_ov_on = True
        ok = await cls._ensure_overlay_window()
        if not ok:
            cls._pov_ov_on = False
            cls._write_overlay_state()
            return {"ok": ok}
        cls._write_overlay_state()
        logger.info("[overlay] POV enabled: backend=%s format=%s" % (
            caps.get("backend"), caps.get("pov_format")))
        # Lance tout de suite le relais des POV déjà actives (sans attendre le
        # prochain event de state).
        await cls._sync_pov_users()
        return {"ok": ok}

    @classmethod
    @linux_only({"ok": True})
    async def stop_pov_overlay(cls, remember=True):
        if remember:
            cls._load_overlay_settings().setdefault("pov", {})["enabled"] = False
            cls._save_overlay_settings()
        cls._pov_ov_on = False
        for uid in list(cls._pov_users):
            try:
                await cls.evt_handler.send_client({"type": "$POV_STOP", "userId": uid})
            except Exception:
                pass
        cls._pov_users.clear()
        cls._pov_init.clear()
        cls._pov_media_seen.clear()
        logger.info("[overlay] POV disabled")
        cls._write_overlay_state()
        await cls._maybe_stop_overlay_window()
        return {"ok": True}

    @classmethod
    @linux_only({"ok": False})
    async def set_pov_overlay_settings(cls, settings):
        cur = cls._load_overlay_settings()
        previous_source = cur.get("pov", {}).get("source", "auto")
        if "source" in (settings or {}) and settings["source"] not in ("auto", "screen", "camera"):
            return {"ok": False}
        cur["pov"] = {**cur.get("pov", {}), **(settings or {})}
        cls._save_overlay_settings()
        if cls._pov_ov_on and previous_source != cur["pov"].get("source", "auto"):
            await cls.stop_pov_overlay(remember=False)
            return {**await cls.start_pov_overlay(), "settings": cur["pov"]}
        if cls._overlay_running():
            cls._write_overlay_state()
        return {"ok": True, "settings": cur["pov"]}

    @classmethod
    async def get_overlay_status(cls):
        s = cls._load_overlay_settings()
        caps = await cls._overlay_caps()
        return {
            "voice_on": cls._voice_ov_on and cls._overlay_running(),
            "pov_on": cls._pov_ov_on and cls._overlay_running(),
            "voice": s.get("voice"),
            "pov": s.get("pov"),
            # Le menu masque le POV là où il ne peut pas fonctionner (SteamOS).
            "pov_supported": bool(caps.get("pov", True)),
            "voice_supported": bool(caps.get("voice", True)),
            "backend": caps.get("backend"),
        }

    @classmethod
    async def _sync_pov_users(cls, state=None):
        """Aligne les enregistreurs client sur les participants vidéo-actifs
        (max POV_MAX, hors soi) — appelé à chaque changement de state tant que
        l'overlay POV est actif."""
        if not cls._pov_ov_on:
            return
        try:
            st = state or cls.evt_handler.build_state_dict()
            me = (st.get("me") or {}).get("id")
            vc = st.get("vc") or {}
            source = cls._load_overlay_settings().get("pov", {}).get("source", "auto")
            want = []
            for u in vc.get("users") or []:
                eligible = (u.get("is_video") if source == "camera" else
                            u.get("is_live") if source == "screen" else
                            u.get("is_live") or u.get("is_video"))
                if u.get("id") != me and eligible:
                    want.append(u["id"])
                if len(want) >= cls.POV_MAX:
                    break
            want = set(want)
            added = len(want - cls._pov_users)
            removed = len(cls._pov_users - want)
            for uid in want - cls._pov_users:
                caps = await cls._overlay_caps()
                await cls.evt_handler.send_client({"type": "$POV_START", "userId": uid,
                                                   "format": caps.get("pov_format", "mp4"), "source": source})
            for uid in cls._pov_users - want:
                await cls.evt_handler.send_client({"type": "$POV_STOP", "userId": uid})
                cls._pov_init.pop(uid, None)
                cls._pov_media_seen.discard(uid)
            cls._pov_users = want
            if added or removed:
                logger.info("[overlay] POV sources: active=%d requested=%d stopped=%d" % (
                    len(want), added, removed))
        except Exception as e:
            logger.debug(f"[overlay] sync pov users failed: {e!r}")

    @classmethod
    def _on_pov_chunk(cls, data):
        """Fragment MP4/WebM du client (base64) → fragment binaire poussé aux pages
        overlay connectées : [1o len uid][uid][1o init][payload]. L'init
        (marqué `init`) est mis en CACHE par user pour être renvoyé
        en TÊTE à tout consommateur qui se connecte après (un fragment
        média n'est décodable qu'avec l'init de son flux). Une queue par
        client + tâche d'envoi dédiée : l'ordre des fragments est vital."""
        import base64
        try:
            uid = str(data.get("userId") or "")
            payload = base64.b64decode(data.get("data") or "")
            if not uid or not payload:
                return
            is_init = bool(data.get("init"))
            frame = bytes([len(uid)]) + uid.encode() + bytes([1 if is_init else 0]) + payload
            if is_init:
                first_init = uid not in cls._pov_init
                cls._pov_init[uid] = frame
                if first_init:
                    logger.info("[overlay] POV init received: sources=%d consumers=%d" % (
                        len(cls._pov_init), len(cls._pov_clients)))
            elif uid not in cls._pov_media_seen:
                cls._pov_media_seen.add(uid)
                logger.info("[overlay] POV first media received: sources=%d consumers=%d" % (
                    len(cls._pov_media_seen), len(cls._pov_clients)))
            for q in list(cls._pov_clients.values()):
                # Client à la traîne : on jette les fragments média récents
                # plutôt que d'accumuler (l'image reprendra, la latence non).
                if q.qsize() < 120:
                    q.put_nowait(frame)
        except Exception as e:
            logger.debug(f"[overlay] pov chunk relay failed: {e!r}")

    @classmethod
    async def _pov_feed(cls, request):
        if not local_key_ok(request):
            return Response(status=403, text="forbidden")
        """WS binaire consommé par la fenêtre overlay (MSE ou GStreamer).
        À la connexion, on envoie d'abord l'init caché de chaque user actif
        pour que les fragments média qui suivent soient décodables."""
        from asyncio import Queue
        # #114 : plus de taille illimitée. 64 Mio couvrent largement les plus
        # gros messages du client (captures et fragments vidéo en base64).
        ws = WebSocketResponse(max_msg_size=64 * 1024 * 1024)
        await ws.prepare(request)
        q = Queue()
        for uid in list(cls._pov_users):
            fr = cls._pov_init.get(uid)
            if fr:
                q.put_nowait(fr)
        cls._pov_clients[ws] = q
        logger.info("[overlay] POV feed connected: clients=%d cached_inits=%d" % (
            len(cls._pov_clients), q.qsize()))

        async def sender():
            try:
                while True:
                    await ws.send_bytes(await q.get())
            except Exception:
                pass

        send_task = create_task(sender())
        try:
            async for _ in ws:
                pass
        finally:
            cls._pov_clients.pop(ws, None)
            logger.info("[overlay] POV feed disconnected: clients=%d" % len(cls._pov_clients))
            send_task.cancel()
        return ws

    @classmethod
    async def _unload(cls):
        # ⏱️ Le loader SIGKILL le plugin 5 s après la demande d'arrêt, à CHAQUE
        # rechargement. Instrumenté étape par étape le 22/09 : on arrivait toujours
        # à 0,00 s jusqu'à `await webrtc_server.wait()`, et plus rien ensuite.
        #
        # Ce n'est pas une attente « longue » : un `wait_for(sleep(10), 0.2)` posé
        # là ne se déclenche pas non plus, alors que la boucle se dit bien vivante
        # (`running=True closed=False`). Autrement dit, pendant le déchargement,
        # la première suspension RÉELLE ne reprend jamais la main. Borner ne sert
        # donc à rien : il faut ne pas se suspendre du tout.
        #
        # Conséquence, bien pire que les 5 s : tout ce qui suivait était mort
        # depuis toujours — arrêt du serveur HTTP et surtout
        # `DISCORD_TAB.Destroy()`, la destruction de la vue Discord.
        # → le nettoyage qui compte est fait ICI, sans await ; la fin, qui exige
        #   un aller-retour (HTTP, CEF), part en tâche de fond au cas où la boucle
        #   se libère, et on rend la main immédiatement.
        from time import monotonic as _mono
        _t0 = _mono()
        foreground_timer = getattr(cls, "_video_foreground_timer", None)
        if foreground_timer:
            foreground_timer.cancel()
        cls._video_foreground_timer = None
        cls._video_foreground = False
        menu_timer = getattr(cls, "_overlay_menu_timer", None)
        if menu_timer:
            menu_timer.cancel()
        cls._overlay_menu_timer = None
        cls._overlay_menu_visible = False

        # ⚠️ Budget TOTAL : le loader SIGKILL à 5 s. Des garde-fous mis bout à
        # bout (1+1+1+2+2+2) le dépassaient — mesuré : toujours 5,1 s. D'où des
        # délais courts, et les trois processus fils arrêtés EN PARALLÈLE.
        def _kill(proc, name):
            """SIGKILL, sans l'attendre : `await proc.wait()` est précisément ce
            qui fige le déchargement, et le fils meurt de toute façon."""
            if proc is None:
                return
            try:
                proc.kill()
            except Exception as e:
                logger.debug(f"[unload] {name}: {e!r}")

        # Copies mp4 faites pour Discord : rien d'autre ne les effacerait, et
        # elles vivent dans /tmp avec la taille d'un clip.
        for f in list(getattr(cls, "_clip_tmp", ())):
            try:
                os.unlink(f)
            except OSError:
                pass
        cls._clip_tmp = set()
        # Les fils meurent AVANT tout `await` : ceux qui suivent se terminent
        # aujourd'hui sans se suspendre, mais si l'un d'eux s'y mettait un jour,
        # tout ce qui est en dessous cesserait de s'exécuter (cf. en-tête). Un
        # SIGKILL ne coûte rien et ne peut pas attendre.
        _kill(getattr(cls, "webrtc_server", None), "webrtc_server")
        _kill(getattr(cls, "portal_shim", None), "portal_shim")
        for sub in cls._pactl_subs:
            _kill(sub, "pactl subscribe")
        proc = getattr(cls, "golive_preview", None)
        if proc is not None and proc.returncode is None:
            _kill(proc, "golive_preview")

        # Fermer les fd /dev/input AVANT tout le reste : un rechargement de plugin
        # détruit les objets Python sans tuer le processus, donc rien ne les
        # refermerait tout seul (fuite de fd + lecteur fantôme).
        try:
            if cls._input_capture is not None:
                cls._input_capture = None
            # Relâcher AVANT de fermer les fd : si une touche liée est tenue au
            # moment du rechargement, le client a reçu $ptt=true et plus personne
            # ne lui dira l'inverse — le micro resterait ouvert.
            if cls._ptt_sources:
                try:
                    await cls._ptt_release_all()
                except Exception:
                    pass
            if cls._input_watcher is not None:
                cls._input_watcher.close()
                cls._input_watcher = None
            if cls._hid_watcher is not None:
                cls._hid_combo = False   # close() publie « rien de tenu » : sans effet
                cls._hid_watcher.close()
                cls._hid_watcher = None
        except Exception:
            pass
        # Restaurer la capture voix si un Go Live sans micro était en cours
        # (sinon la source par défaut resterait le null-sink silencieux).
        try:
            await cls._golive_mic_silence(False)
            await cls._golive_share_bridge(False)
        except Exception:
            pass
        try:
            cls._voice_ov_on = False
            cls._pov_ov_on = False
            await cls._maybe_stop_overlay_window()
        except Exception:
            pass
        # ⛔ Ce qui manque ici, et qu'on ne PEUT pas faire : l'arrêt propre du
        # serveur aiohttp et `DISCORD_TAB.Destroy()`. Les deux exigent un
        # aller-retour (handlers, websocket CEF), donc une suspension — celle-là
        # même qui ne revient jamais. Les lancer en tâche de fond ne change rien
        # (la boucle ne les exécute pas) et laisse un « Task pending » dans le
        # journal. Sans conséquence pratique : le processus meurt juste après,
        # donc le port est rendu ; seule la BrowserView Discord survit côté Steam,
        # et le prochain chargement la réutilise — c'est déjà ce qui se passait,
        # silencieusement, avant qu'on mesure tout ça.

        _dt = _mono() - _t0
        # Au-delà, le loader nous SIGKILL et la fin du nettoyage saute : il vaut
        # mieux que ça se voie dans le journal.
        (logger.warning if _dt > 3 else logger.info)(f"[unload] terminé en {_dt:.2f}s")
