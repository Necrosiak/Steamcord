"""#127: after Desktop Mode, Discord's voice could stay on a monitor (UI sound)."""
import json
import unittest
from unittest.mock import AsyncMock

from test_audio_overlay_regressions import methods

SOURCES = [{"index": 1, "name": "alsa_output.speakers.monitor"},
           {"index": 2, "name": "alsa_input.headset_mic"}]


def vesktop_output(source, golive=False):
    props = {"application.name": "vesktop"}
    if golive:
        props["target.object"] = "steamcord_share"
    return {"index": 9, "source": source, "properties": props}


class MicAfterDesktopTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.p = methods({'_mic_on_monitor', '_repair_mic_after_desktop', '_real_capture_source',
                          '_is_vesktop_stream', '_is_golive_capture_output'},
                         sleep=AsyncMock(), loads=json.loads, _desktop_session=lambda: False)
        self.p._real_capture_source = staticmethod(self.p._real_capture_source)
        self.p._is_vesktop_stream = staticmethod(self.p._is_vesktop_stream)
        self.p._is_golive_capture_output = staticmethod(self.p._is_golive_capture_output)

    def pactl(self, default, outputs, sources=SOURCES):
        async def run(*args, want_json=False):
            if args[:2] == ("list", "sources"):
                return json.dumps(sources)
            if args[:2] == ("list", "source-outputs"):
                return json.dumps(outputs)
            if args == ("get-default-source",):
                return default + "\n"
            return ""
        self.p._pactl = run

    async def test_default_on_monitor_is_detected(self):
        self.pactl("alsa_output.speakers.monitor", [])
        self.assertTrue(await self.p._mic_on_monitor())

    async def test_voice_capture_on_monitor_is_detected(self):
        self.pactl("alsa_input.headset_mic", [vesktop_output(1)])
        self.assertTrue(await self.p._mic_on_monitor())

    async def test_go_live_capture_is_not_the_voice(self):
        self.pactl("alsa_input.headset_mic", [vesktop_output(1, golive=True)])
        self.assertFalse(await self.p._mic_on_monitor())

    async def test_machine_without_microphone_is_left_alone(self):
        self.pactl("alsa_output.speakers.monitor", [vesktop_output(1)], sources=SOURCES[:1])
        self.assertFalse(await self.p._mic_on_monitor())

    async def test_repair_uses_the_reload_button_logic_only_when_needed(self):
        self.p.reload_audio_devices = AsyncMock(return_value={"fixed_default": "alsa_input.headset_mic"})
        self.pactl("alsa_input.headset_mic", [vesktop_output(2)])
        await self.p._repair_mic_after_desktop()
        self.p.reload_audio_devices.assert_not_awaited()
        self.pactl("alsa_output.speakers.monitor", [vesktop_output(1)])
        await self.p._repair_mic_after_desktop()
        self.p.reload_audio_devices.assert_awaited_once()

    async def test_microphone_that_returns_late_is_retried(self):
        self.p._mic_on_monitor = AsyncMock(side_effect=[False, False, True])
        self.p.reload_audio_devices = AsyncMock(return_value={"busy": False})
        await self.p._repair_mic_after_desktop()
        self.assertEqual(self.p._mic_on_monitor.await_count, 3)
        self.p.reload_audio_devices.assert_awaited_once()

    async def test_no_capture_reopen_during_active_game_audio_share(self):
        self.p._ga_active = True
        self.p._mic_on_monitor = AsyncMock(return_value=True)
        self.p.reload_audio_devices = AsyncMock()
        await self.p._repair_mic_after_desktop()
        self.p.reload_audio_devices.assert_not_awaited()

    async def test_repair_aborts_if_desktop_mode_returns(self):
        self.p._repair_mic_after_desktop.__func__.__globals__['_desktop_session'] = lambda: True
        self.p._mic_on_monitor = AsyncMock(return_value=True)
        self.p.reload_audio_devices = AsyncMock()
        await self.p._repair_mic_after_desktop()
        self.p.reload_audio_devices.assert_not_awaited()


if __name__ == "__main__":
    unittest.main()
