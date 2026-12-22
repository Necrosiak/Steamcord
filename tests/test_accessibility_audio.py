"""#132: screen reader speech must never be sent to a Go Live or the shared game audio."""
import json
import unittest
from unittest.mock import AsyncMock
from test_audio_overlay_regressions import methods

SINKS = [{'index': 1, 'name': 'speakers'}, {'index': 2, 'name': 'steamcord_share_sink'},
         {'index': 3, 'name': 'steamcord_game'}]
GAME = {'index': 10, 'sink': 1, 'properties': {'application.name': 'Game', 'media.name': 'game'}}
LINDA = {'index': 11, 'sink': 1, 'properties': {'application.name': 'Linda', 'media.role': 'Accessibility'}}
SPD = {'index': 12, 'sink': 2, 'properties': {'application.name': 'libao[speech-dispatcher]',
                                              'application.process.binary': 'speech-dispatcher'}}


def plugin(names):
    p = methods(names | {'_is_vesktop_stream', '_is_accessibility_stream', '_foreign_sinks'})
    p._ga_modules, p._golive_bridge_mods, p._BRIDGE_TAG = [], [], 'steamcord-bridge'
    p._golive_bridge_real_sink, p._ga_real_sink, p._ga_active = 'speakers', None, False
    moves = []

    async def pactl(*args, **kwargs):
        if args[:2] == ('list', 'sinks'):
            return json.dumps(SINKS)
        if args[:2] == ('list', 'sink-inputs'):
            return json.dumps([GAME, LINDA, SPD])
        if args[0] == 'move-sink-input':
            moves.append(args[1:])
        return ''
    p._pactl = AsyncMock(side_effect=pactl)
    return p, moves


class AccessibilityStreamTests(unittest.TestCase):
    def test_detects_linda_and_speech_dispatcher_only(self):
        p = methods({'_is_accessibility_stream'})
        self.assertTrue(p._is_accessibility_stream(LINDA))
        self.assertTrue(p._is_accessibility_stream(SPD))
        self.assertTrue(p._is_accessibility_stream({'properties': {'application.process.binary': 'sd_espeak-ng'}}))
        self.assertFalse(p._is_accessibility_stream(GAME))
        self.assertFalse(p._is_accessibility_stream({}))


class GoLiveRoutingTests(unittest.IsolatedAsyncioTestCase):
    async def test_go_live_moves_the_game_but_keeps_speech_on_the_real_output(self):
        p, moves = plugin({'_golive_route_game'})
        await p._golive_route_game(True)
        # The game goes to the share; speech already in the share comes back out.
        self.assertEqual(sorted(moves), [('10', 'steamcord_share_sink'), ('12', 'speakers')])

    async def test_game_audio_share_never_takes_speech(self):
        p, moves = plugin({'_golive_route_game'})
        p._golive_bridge_real_sink, p._ga_real_sink, p._ga_active = None, 'speakers', True
        await p._golive_route_game(False)
        self.assertIn(('10', 'steamcord_game'), moves)
        self.assertNotIn(('11', 'steamcord_game'), moves)
        self.assertNotIn(('12', 'steamcord_game'), moves)
        self.assertIn(('12', 'speakers'), moves)


if __name__ == '__main__':
    unittest.main()
