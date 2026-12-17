import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock
from test_audio_overlay_regressions import methods

STEAM = ("steam", "Stream/Input/Video")
VESKTOP = ("vesktop.bin", "Stream/Input/Video")


def gamescope(fmt):
    return [{"type": "PipeWire:Interface:Node", "info": {
        "props": {"node.name": "gamescope"}, "params": {"Format": [{"format": fmt}]}}}]


class SteamRecordingWarningTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.p = methods({"_warn_steam_recording", "_is_client_node", "_gamescope_format"})
        self.p._steam_rec_warned = False
        self.p._steam_rec_seen = ""
        self.log = self.p._warn_steam_recording.__func__.__globals__["logger"] = Mock()
        self.p._toast = AsyncMock()
        self.live(False)

    def live(self, value):
        self.p.evt_handler = SimpleNamespace(me=SimpleNamespace(is_live=value))

    async def run_once(self, *nodes, fmt="NV12"):
        await self.p._warn_steam_recording(dict(enumerate(nodes)), gamescope(fmt) if fmt else [])
        return self.p._toast.await_count

    async def test_capture_seen_in_nv12_warns_once(self):
        self.assertEqual(await self.run_once(STEAM, VESKTOP), 1)
        self.assertEqual(await self.run_once(STEAM, VESKTOP), 1)
        # 144: streamer mode must not hold it until the share is over.
        self.assertTrue(self.p._toast.await_args.kwargs["urgent"])

    async def test_live_share_whose_capture_already_died_warns_once(self):
        self.live(True)
        self.assertEqual(await self.run_once(STEAM), 1)
        self.assertEqual(await self.run_once(STEAM), 1)
        self.live(False)
        await self.run_once(STEAM)
        self.live(True)
        self.assertEqual(await self.run_once(STEAM), 2)

    async def test_no_false_warning(self):
        self.assertEqual(await self.run_once(STEAM), 0)                        # no share
        self.live(True)
        self.assertEqual(await self.run_once(VESKTOP), 0)                      # no recording
        self.assertEqual(await self.run_once(STEAM, VESKTOP, fmt="BGRx"), 0)   # both work
        self.assertEqual(await self.run_once(STEAM, fmt=None), 0)              # desktop, no gamescope

    async def test_the_log_says_why_there_is_no_warning(self):          # 144
        self.live(True)
        await self.run_once(STEAM, VESKTOP, fmt="BGRx")
        await self.run_once(STEAM, VESKTOP, fmt="BGRx")                  # same state: one line
        line, = [c.args[0] for c in self.log.info.call_args_list if "[screendiag]" in c.args[0]]
        self.assertIn("format=BGRx capture=True discord_live=True", line)


if __name__ == "__main__":
    unittest.main()
