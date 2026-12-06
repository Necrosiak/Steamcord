import asyncio
import types
import unittest
from unittest.mock import AsyncMock, Mock
from test_audio_overlay_regressions import methods


class LoginReady(unittest.IsolatedAsyncioTestCase):
    def handler(self):
        User = lambda data: types.SimpleNamespace(id=data['id'])
        cls = methods({'_logged_in'}, source='defaults/discord_client/event_handler.py',
                      klass='EventHandler', User=User)
        h = cls()
        h.logged_in = h.loaded = False
        h.me = User({'id': ''})
        h.state_changed_event = asyncio.Event()
        h.remote_auth = Mock()
        h.api = types.SimpleNamespace(get_media=AsyncMock(return_value={'mute': False, 'deaf': False, 'live': False}))
        h.on_logged_in = AsyncMock()
        return h

    async def test_publish_before_media_and_settings(self):
        h = self.handler()
        gate = asyncio.Event()
        async def media():
            await gate.wait()
            return {'mute': True, 'deaf': False, 'live': False}
        h.api.get_media.side_effect = media
        task = asyncio.create_task(h._logged_in({'user': {'id': 'one'}}))
        await asyncio.sleep(0)
        self.assertTrue(h.loaded and h.logged_in and h.state_changed_event.is_set())
        self.assertFalse(task.done())
        await h._logged_in({'user': {'id': 'one'}})
        self.assertEqual(h.api.get_media.await_count, 1)
        gate.set()
        await task
        h.on_logged_in.assert_awaited_once()
        self.assertTrue(h.me.is_muted)

    async def test_invalid_identity_does_not_log_in(self):
        h = self.handler()
        for data in ({}, {'user': {}}, {'user': 'invalid'}):
            await h._logged_in(data)
        self.assertFalse(h.logged_in)
        h.remote_auth.stop.assert_not_called()

    async def test_media_failure_keeps_session_and_applies_settings(self):
        h = self.handler()
        h.api.get_media.side_effect = RuntimeError('unavailable')
        await h._logged_in({'user': {'id': 'one'}})
        self.assertTrue(h.loaded and h.logged_in)
        h.on_logged_in.assert_awaited_once()

    async def test_old_media_cannot_write_after_logout(self):
        h = self.handler()
        gate = asyncio.Event()
        async def media():
            await gate.wait()
            return {'mute': True, 'deaf': True, 'live': True}
        h.api.get_media.side_effect = media
        task = asyncio.create_task(h._logged_in({'user': {'id': 'one'}}))
        await asyncio.sleep(0)
        h.logged_in = False
        h.me = types.SimpleNamespace(id='')
        gate.set()
        await task
        self.assertFalse(hasattr(h.me, 'is_live'))
        h.on_logged_in.assert_not_awaited()
