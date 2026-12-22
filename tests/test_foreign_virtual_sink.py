"""#152: a stream that another app plays into its own virtual sink (MicYou /
Decky Mobile Mic feeding its virtual mic) is not game audio. Go Live and the
game audio share must leave it where it is, or the voice ends up in the
headset and loops."""
import json
import unittest
from unittest.mock import AsyncMock
from test_audio_overlay_regressions import methods

SINKS = [{'index': 1, 'name': 'speakers', 'properties': {'device.api': 'alsa'}},
         {'index': 2, 'name': 'steamcord_share_sink', 'properties': {}},
         {'index': 3, 'name': 'steamcord_game', 'properties': {}},
         {'index': 4, 'name': 'MicYouVirtualSink',
          'properties': {'factory.name': 'support.null-audio-sink'}},
         {'index': 5, 'name': 'easyeffects_sink', 'properties': {}},
         {'index': 6, 'name': 'hdmi', 'properties': {'device.api': 'alsa'}}]
GAME = {'index': 10, 'sink': 1, 'properties': {'application.name': 'Game', 'media.name': 'game'}}
MICYOU = {'index': 11, 'sink': 4, 'properties': {'node.name': 'alsa_playback.micyou-cli',
                                                 'media.name': 'ALSA Playback'}}
MUSIC = {'index': 12, 'sink': 5, 'properties': {'application.name': 'Music'}}
SHARED = {'index': 13, 'sink': 2, 'properties': {'application.name': 'Game2'}}

NAMES = {'_golive_route_game', '_apply_audio_routing', 'stop_game_audio',
         '_foreign_sinks', '_is_vesktop_stream', '_is_accessibility_stream'}


def plugin(streams, default='speakers'):
    p = methods(NAMES)
    p._ga_modules, p._golive_bridge_mods, p._BRIDGE_TAG = [], [], 'steamcord-bridge'
    p._golive_bridge_real_sink, p._ga_real_sink, p._ga_active = 'speakers', None, False
    p._audio_out = p._audio_in = None
    moves = []

    async def pactl(*args, **kwargs):
        if args[:2] == ('list', 'sinks'):
            return json.dumps(SINKS)
        if args[:2] == ('list', 'sink-inputs'):
            return json.dumps(streams)
        if args[:2] == ('list', 'source-outputs'):
            return '[]'
        if args[0] == 'get-default-sink':
            return default + '\n'
        if args[0] == 'move-sink-input':
            moves.append(args[1:])
        return ''
    p._pactl = AsyncMock(side_effect=pactl)
    return p, moves


class ForeignSinkTests(unittest.IsolatedAsyncioTestCase):
    async def test_go_live_leaves_micyou_alone(self):
        p, moves = plugin([GAME, MICYOU])
        await p._golive_route_game(True)
        self.assertEqual(moves, [('10', 'steamcord_share_sink')])

    async def test_stopping_go_live_never_sends_micyou_to_the_headset(self):
        p, moves = plugin([MICYOU, SHARED])
        await p._golive_route_game(False)
        self.assertEqual(moves, [('13', 'speakers')])

    async def test_default_virtual_sink_is_still_game_audio(self):
        # EasyEffects is the default output: what plays there is the game.
        p, moves = plugin([MUSIC, MICYOU], default='easyeffects_sink')
        await p._golive_route_game(True)
        self.assertEqual(moves, [('12', 'steamcord_share_sink')])

    async def test_hardware_outputs_are_not_foreign(self):
        p, _ = plugin([])
        self.assertEqual(await p._foreign_sinks(), {'4', '5'})
        p, _ = plugin([], default='easyeffects_sink')
        self.assertEqual(await p._foreign_sinks(), {'4'})

    async def test_game_audio_share_leaves_micyou_alone(self):
        p, moves = plugin([GAME, MICYOU])
        p._ga_active, p._ga_real_sink = True, 'speakers'
        p._golive_game_on_share = lambda: False
        p._ga_sync_game_branch = AsyncMock()
        await p._apply_audio_routing()
        self.assertIn(('10', 'steamcord_game'), moves)
        self.assertFalse([m for m in moves if m[0] == '11'], moves)

    async def test_stopping_game_audio_share_leaves_micyou_alone(self):
        p, moves = plugin([GAME, MICYOU], default='steamcord_game')
        p._ga_real_sink, p._ga_real_source = 'speakers', 'mic'
        p._ga_restore_processing = AsyncMock()
        p._golive_game_on_share = lambda: False
        try:
            await p.stop_game_audio()
        except Exception:
            pass                                   # the rest of the teardown is not under test
        self.assertIn(('10', 'speakers'), moves)
        self.assertFalse([m for m in moves if m[0] == '11'], moves)


if __name__ == '__main__':
    unittest.main()
