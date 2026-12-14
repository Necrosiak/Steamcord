"""#136: start-up recovers when Vesktop exits early or the network is late."""
import ast
import asyncio
import types
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, Mock

ROOT = Path(__file__).resolve().parents[1]


def load(source, names, namespace):
    tree = ast.parse((ROOT / source).read_text(encoding="utf-8"))
    body = [n for n in tree.body
            if getattr(n, "name", None) in names
            or (isinstance(n, ast.Assign) and getattr(n.targets[0], "id", None) in names)]
    for n in body:                                  # annotations need no import
        for a in getattr(getattr(n, "args", None), "args", []):
            a.annotation = None
    exec(compile(ast.fix_missing_locations(ast.Module(body=body, type_ignores=[])),
                 source, "exec"), namespace)
    return namespace


class EarlyExitTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.slept = []

        async def sleep(n):
            self.slept.append(n)

        self.ns = load("defaults/vesktop.py", {"_early_exits", "_wait_for_port"}, {
            "host": types.SimpleNamespace(CDP_PORT=39223), "logger": Mock(), "sleep": sleep,
            "VESKTOP_UNIT": "u", "is_up": AsyncMock(return_value=False),
            "_unit_active": AsyncMock(return_value=False), "_running": AsyncMock(return_value=False)})

    async def wait(self):
        self.slept.clear()
        return await self.ns["_wait_for_port"]()

    async def test_does_not_wait_a_minute_for_a_dead_vesktop(self):
        self.assertFalse(await self.wait())
        self.assertLess(sum(self.slept), 5)

    async def test_waits_longer_after_each_failure_then_resets(self):
        waits = []
        for _ in range(7):
            await self.wait()
            waits.append(len(self.slept) + 1)
        self.assertEqual(waits[:5], [3, 6, 12, 24, 48])
        self.assertTrue(all(w <= 61 for w in waits))
        self.ns["is_up"].return_value = True
        self.assertTrue(await self.wait())
        self.assertEqual(self.ns["_early_exits"], 0)

    async def test_a_slow_but_living_vesktop_keeps_its_full_minute(self):
        self.ns["_running"].return_value = True
        self.assertFalse(await self.wait())
        self.assertEqual(len(self.slept), 60)

    async def test_a_unit_created_late_is_not_taken_for_dead(self):
        self.ns["_unit_active"].side_effect = [False, True, True, True, True, True]
        self.ns["is_up"].side_effect = [False] * 5 + [True]
        self.assertTrue(await self.wait())


class OfflinePageTests(unittest.IsolatedAsyncioTestCase):
    async def run_with(self, values):
        values = list(values)
        self.handler = types.SimpleNamespace(loaded=False)
        self.reloads = 0

        class Tab:
            async def evaluate(tab, js, wait=False):
                if not wait:
                    return None
                val = values.pop(0) if values else "ok"
                if val == "ok" and not values:
                    self.handler.loaded = True
                return {"result": {"result": {"value": val}}}

            async def _send_devtools_cmd(tab, cmd, _):
                self.reloads += cmd["method"] == "Page.reload"

        async def sleep(_):
            pass

        tab = Tab()
        ns = load("main.py", {"_ensure_handshake", "_CLIENT_MISSING_JS", "_REHANDSHAKE_JS"}, {
            "discord_runtime": types.SimpleNamespace(enabled=True), "logger": Mock(), "sleep": sleep,
            "Plugin": types.SimpleNamespace(discord_tab=tab, evt_handler=self.handler)})
        await asyncio.wait_for(ns["_ensure_handshake"](tab), 5)
        return ns

    async def test_error_page_is_reloaded_until_the_network_is_back(self):
        await self.run_with(["offline"] * 50 + ["ok"])
        self.assertEqual(self.reloads, 50)          # well past the 30 normal tries
        self.assertTrue(self.handler.loaded)

    async def test_a_document_without_the_client_still_reloads_twice_at_most(self):
        await self.run_with(["missing"] * 5 + ["ok"])
        self.assertEqual(self.reloads, 2)

    async def test_error_page_is_checked_before_the_client_flag(self):
        ns = await self.run_with(["ok"])
        js = ns["_CLIENT_MISSING_JS"]
        self.assertLess(js.index("chrome-error:"), js.index("STEAMCORD_IS_VESKTOP"))


if __name__ == "__main__":
    unittest.main()
