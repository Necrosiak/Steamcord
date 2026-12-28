"""#154: the injected client survives a soft reconnect, and its loss is noticed."""
import asyncio
import importlib.util
import sys
import types
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, Mock, patch

sys.path.insert(0, str(Path(__file__).parent))
from test_startup_recovery import ROOT, load


class FakeSocket:
    def __init__(self):
        self.closed = False
        self.sent = []

    async def send_json(self, data):
        self.sent.append(data)

    async def close(self):
        self.closed = True


class ReopenTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.sockets = sockets = []

        class Session:
            async def ws_connect(self, url):
                await asyncio.sleep(0)
                sockets.append(FakeSocket())
                return sockets[-1]

            async def close(self):
                pass

        names = ("aiohttp", "aiohttp.client_exceptions")
        mods = {n: types.ModuleType(n) for n in names}
        mods["aiohttp"].ClientSession = Session
        mods["aiohttp.client_exceptions"].ClientConnectorError = OSError
        mods["aiohttp.client_exceptions"].ClientOSError = OSError
        spec = importlib.util.spec_from_file_location("cdp154", ROOT / "defaults/tab_utils/cdp.py")
        cdp = importlib.util.module_from_spec(spec)
        with patch.dict(sys.modules, mods):
            spec.loader.exec_module(cdp)
        self.tab = cdp.Tab({"title": "", "id": "1", "url": "", "webSocketDebuggerUrl": "ws://x"})

    def scripts(self, i):
        return [m["params"]["source"] for m in self.sockets[i].sent
                if m["method"] == "Page.addScriptToEvaluateOnNewDocument"]

    async def test_script_is_registered_again_without_reloading(self):
        await self.tab.open_websocket()
        self.assertEqual(self.sockets[0].sent, [])
        self.tab.startup_script = "client"
        await self.tab.close_websocket()
        await self.tab.ensure_open()
        self.assertEqual(self.scripts(1), ["client"])
        self.assertNotIn("Page.reload", [m["method"] for m in self.sockets[1].sent])

    async def test_two_tasks_reopening_share_one_session(self):
        await self.tab.open_websocket()
        self.tab.startup_script = "client"
        await self.tab.close_websocket()
        await asyncio.gather(self.tab.ensure_open(), self.tab.ensure_open())
        self.assertEqual(len(self.sockets), 2)


class WatchdogTests(unittest.IsolatedAsyncioTestCase):
    async def run_with(self, answers):
        """Play the page states seen by the watchdog, then let the tab die."""
        answers = list(answers)
        self.handler = Mock(loaded=True)
        self.recovered = 0
        socket = types.SimpleNamespace(closed=False)

        class Tab:
            websocket = socket
            close_websocket = AsyncMock()

            async def evaluate(tab, js, wait=False):
                if not wait:
                    return None
                val = answers.pop(0)
                socket.closed = not answers
                if isinstance(val, Exception):
                    raise val
                return {"result": {"result": {"value": val}}}

        async def handshake(_):
            self.recovered += 1

        async def sleep(_):
            await asyncio.sleep(0)

        ns = load("main.py", {"watchdog", "_client_lost", "_CLIENT_MISSING_JS"}, {
            "discord_runtime": types.SimpleNamespace(wait_enabled=AsyncMock()), "logger": Mock(),
            "sleep": sleep, "wait_for": asyncio.wait_for, "create_task": asyncio.create_task,
            "initialize": AsyncMock(), "_ensure_handshake": handshake,
            "Plugin": types.SimpleNamespace(evt_handler=self.handler)})
        with patch.dict(sys.modules, {"vesktop": types.SimpleNamespace(is_up=AsyncMock(return_value=False))}):
            await asyncio.wait_for(ns["watchdog"](Tab()), 5)
        await asyncio.sleep(0)

    async def test_a_healthy_page_is_left_alone(self):
        await self.run_with(["ok"] * 5)
        self.assertEqual(self.recovered, 0)
        self.assertTrue(self.handler.loaded)

    async def test_a_lost_client_is_recovered(self):
        await self.run_with(["ok", "missing", "missing", "ok"])
        self.assertEqual(self.recovered, 1)
        self.assertFalse(self.handler.loaded)

    async def test_the_network_error_page_is_recovered(self):
        await self.run_with(["offline", "offline", "ok"])
        self.assertEqual(self.recovered, 1)

    async def test_one_bad_answer_or_a_busy_page_is_not_enough(self):
        await self.run_with(["missing", "ok", "missing", RuntimeError("concurrent"), "missing", "ok"])
        self.assertEqual(self.recovered, 0)


if __name__ == "__main__":
    unittest.main()
