"""#155: Vencord's files are in place before Vesktop starts, without GitHub's API."""
import asyncio
import json
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, Mock, patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "py_modules"))
from steamcord_lib import vencord_files as vf  # noqa: E402


class Response:
    def __init__(self, data, error=None):
        self.data, self.error = data, error
        self.content = self

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_):
        return False

    def raise_for_status(self):
        if self.error:
            raise self.error

    async def iter_chunked(self, size):
        for i in range(0, len(self.data), size):
            yield self.data[i:i + size]


class Session:
    """Stands in for aiohttp.ClientSession; `answers` maps a file to a Response."""
    def __init__(self, answers=None):
        self.answers, self.urls = answers or {}, []

    def __call__(self):
        return self

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_):
        return False

    def get(self, url, **_):
        self.urls.append(url)
        return self.answers.get(url.rsplit("/", 1)[1], Response(b"code"))


class VencordFilesTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.data = Path(tmp.name) / "vesktop"
        self.data.mkdir()
        self.target = self.data / "sessionData" / "vencordFiles"
        self.slept = []
        vf._failures = 0

        async def sleep(n):
            self.slept.append(n)

        for patcher in (patch.object(vf, "sleep", sleep),
                        patch.object(vf, "_proxy", AsyncMock(return_value=None))):
            patcher.start()
            self.addCleanup(patcher.stop)

    def prepare(self, session):
        aiohttp = types.SimpleNamespace(ClientSession=session, ClientTimeout=Mock())
        with patch.dict(sys.modules, {"aiohttp": aiohttp}):
            return asyncio.run(vf.prepare(self.data, Mock()))

    def test_missing_files_are_put_in_place_without_the_api(self):
        session = Session()
        self.assertTrue(self.prepare(session))
        self.assertEqual({p.name for p in self.target.iterdir()}, {*vf.FILES, "package.json"})
        self.assertFalse(vf.missing(self.data))
        self.assertFalse([u for u in session.urls if "api.github.com" in u])

    def test_a_complete_profile_downloads_nothing(self):
        self.prepare(Session())
        session = Session()
        self.assertFalse(self.prepare(session))
        self.assertEqual(session.urls, [])

    def test_a_failed_download_leaves_nothing_behind(self):
        for bad in (Response(b""), Response(b"x", OSError("403")), Response(b"x" * (vf.MAX_SIZE + 1))):
            self.assertFalse(self.prepare(Session({vf.FILES[-1]: bad})))
            self.assertFalse(self.target.exists())

    def test_failures_wait_longer_then_reset(self):
        for _ in range(6):
            self.prepare(Session({vf.FILES[0]: Response(b"")}))
        self.assertEqual(self.slept, [0, 30, 60, 120, 300, 300])
        self.assertTrue(self.prepare(Session()))
        self.assertEqual(vf._failures, 0)

    def test_the_users_own_vencord_folder_is_left_alone(self):
        (self.data / "state.json").write_text(json.dumps({"vencordDir": "/somewhere"}))
        session = Session()
        self.assertFalse(self.prepare(session))
        self.assertEqual(session.urls, [])

    def test_unreadable_state_uses_the_usual_folder(self):
        (self.data / "state.json").write_text("[]")
        self.assertEqual(vf.folder(self.data), self.target)


class LaunchOrderTests(unittest.TestCase):
    def test_files_come_after_the_profile_and_before_vesktop(self):
        linux = (ROOT / "defaults/vesktop.py").read_text(encoding="utf-8")
        body = linux[linux.index("async def launch():"):]
        self.assertLess(body.index("_ensure_profile(account)"), body.index("await _prepare_vencord()"))
        self.assertLess(body.index("await _prepare_vencord()"), body.index('"systemd-run"'))
        windows = (ROOT / "defaults/vesktop_win.py").read_text(encoding="utf-8")
        body = windows[windows.index("async def launch(is_up):"):]
        self.assertLess(body.index("vencord_files.prepare("), body.index("_spawn, command"))


if __name__ == "__main__":
    unittest.main()
