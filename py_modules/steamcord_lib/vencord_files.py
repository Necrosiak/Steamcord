"""Vencord files Vesktop needs before it can start (#155).

On its first start Vesktop asks api.github.com where to download Vencord. That
API allows 60 requests an hour per IP address, often shared by many homes: once
it refuses, Vesktop only shows "Vesktop failed to start", and every new start
uses up another request. The same files also have direct links, which do not
count against that limit, so Steamcord puts them in place before starting it.
"""
import json
import os
import ssl
from asyncio import sleep
from pathlib import Path

BASE_URL = "https://github.com/Vendicated/Vencord/releases/latest/download/"
FILES = ("vencordDesktopMain.js", "vencordDesktopPreload.js",
         "vencordDesktopRenderer.js", "vencordDesktopRenderer.css")
MAX_SIZE = 32 << 20
# Seconds to wait before starting Vesktop anyway, after failures in a row.
WAITS = (0, 30, 60, 120, 300)
_failures = 0


def folder(data_dir):
    """Where this Vesktop profile keeps Vencord, or None when the user chose
    their own copy in Vesktop: that one is never ours to fill."""
    try:
        state = json.loads((Path(data_dir) / "state.json").read_text(encoding="utf-8"))
        if state.get("vencordDir"):
            return None
    except (OSError, ValueError, AttributeError):
        pass
    return Path(data_dir) / "sessionData" / "vencordFiles"


def missing(data_dir):
    target = folder(data_dir)
    return target is not None and not all((target / name).is_file() for name in FILES)


async def _fetch(session, name, options):
    async with session.get(BASE_URL + name, **options) as response:
        response.raise_for_status()
        data = bytearray()
        async for chunk in response.content.iter_chunked(1 << 18):
            data += chunk
            if len(data) > MAX_SIZE:
                raise ValueError(f"{name} is too large")
    if not data:
        raise ValueError(f"{name} is empty")
    return bytes(data)


async def download(data_dir, session_factory, **options):
    """Fetch the four files, then put them in place together."""
    target = folder(data_dir)
    async with session_factory() as session:
        contents = {name: await _fetch(session, name, options) for name in FILES}
    target.mkdir(parents=True, exist_ok=True)
    parts = {name: target / (name + ".steamcord") for name in FILES}
    try:
        for name, data in contents.items():
            parts[name].write_bytes(data)
        for name, part in parts.items():
            os.replace(part, target / name)
    finally:
        for part in parts.values():
            part.unlink(missing_ok=True)
    marker = target / "package.json"
    if not marker.exists():
        marker.write_text("{}", encoding="utf-8")


def _ssl_context():
    """The system's certificates: Decky's own Python does not find them (Linux)."""
    for ca in ("/etc/pki/tls/certs/ca-bundle.crt", "/etc/ssl/certs/ca-certificates.crt",
               "/etc/ssl/cert.pem"):
        if os.path.exists(ca):
            return ssl.create_default_context(cafile=ca)
    return ssl.create_default_context()


async def _proxy():
    """Settings ▸ Proxy: without it GitHub may be out of reach."""
    from discord_client import netproxy
    cfg = netproxy.load()
    if not netproxy.is_active(cfg):
        return None
    return netproxy.aiohttp_proxy(cfg, await netproxy.ensure_bridge(cfg))


async def prepare(data_dir, logger):
    """True when files were missing and are now in place. Never raises.

    When the download fails, Vesktop still gets its own chance, but later and
    later: closing its error window must not start it again in a tight loop."""
    global _failures
    try:
        if not missing(data_dir):
            _failures = 0
            return False
        from aiohttp import ClientSession, ClientTimeout  # type: ignore
        proxy = None
        try:
            proxy = await _proxy()
        except Exception as e:
            logger.warning(f"[vencord] proxy unavailable: {e!r}")
        logger.info("[vencord] files missing, downloading them before starting Vesktop")
        await download(data_dir, ClientSession, proxy=proxy, ssl=_ssl_context(),
                       timeout=ClientTimeout(total=60, sock_connect=15, sock_read=20))
        _failures = 0
        logger.info("[vencord] files ready")
        return True
    except Exception as e:
        wait = WAITS[min(_failures, len(WAITS) - 1)]
        _failures += 1
        logger.warning(f"[vencord] download failed ({e!r}), starting Vesktop in {wait}s")
        await sleep(wait)
        return False
