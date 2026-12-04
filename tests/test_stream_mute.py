import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock
from test_audio_overlay_regressions import methods


class StreamMute(unittest.IsolatedAsyncioTestCase):
    async def test_get_set_use_acknowledged_stream_commands(self):
        plugin = methods({'get_stream_mute', 'set_stream_mute'})
        request = AsyncMock(return_value={'muted': False})
        plugin.evt_handler = SimpleNamespace(api=SimpleNamespace(_store_access_request=request))
        self.assertEqual(await plugin.get_stream_mute('123'), {'muted': False})
        request.assert_awaited_with('$get_stream_mute', id='123')
        self.assertEqual(await plugin.set_stream_mute('123', False), {'muted': False})
        request.assert_awaited_with('$set_stream_mute', id='123', muted=False)
        request.side_effect = RuntimeError('discord_reconnecting')
        with self.assertRaisesRegex(RuntimeError, 'discord_reconnecting'):
            await plugin.set_stream_mute('123', True)

    async def test_invalid_requests_never_touch_discord(self):
        plugin = methods({'get_stream_mute', 'set_stream_mute'})
        request = AsyncMock()
        plugin.evt_handler = SimpleNamespace(api=SimpleNamespace(_store_access_request=request))
        for uid in ['', 'abc', '１２３', '1'*25, None, 123]:
            with self.assertRaises(ValueError):
                await plugin.get_stream_mute(uid)
            with self.assertRaises(ValueError):
                await plugin.set_stream_mute(uid, False)
        for state in [0, 1, None, 'false', {}]:
            with self.assertRaises(ValueError):
                await plugin.set_stream_mute('123', state)
        request.assert_not_awaited()
