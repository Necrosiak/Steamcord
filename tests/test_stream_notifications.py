import types
import unittest
from unittest.mock import AsyncMock
from test_audio_overlay_regressions import methods

class StreamNotifications(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.p = methods({'video_notification_target', 'join_video_notification'})
        self.api = types.SimpleNamespace(get_voice_states=AsyncMock(return_value=[{'userId':'other','live':True}]),
            get_channel=AsyncMock(return_value={'id':'target','type':2,'guild_id':'guild'}), join_vc=AsyncMock())
        self.p.evt_handler = types.SimpleNamespace(api=self.api, logged_in=True,
            me=types.SimpleNamespace(id='self'), vc_channel_id=None)

    async def test_click_can_join_live_target(self):
        self.assertEqual(await self.p.join_video_notification('target','other','stream_start',None), {'status':'ok'})
        self.api.join_vc.assert_awaited_once_with('target','guild')

    async def test_ended_target_cannot_join(self):
        self.api.get_voice_states.return_value=[]
        self.assertEqual(await self.p.join_video_notification('target','other','stream_start',None), {'status':'ended'})
        self.api.join_vc.assert_not_awaited()

    async def test_call_change_during_lookup_requires_new_confirmation(self):
        async def channel(_):
            self.p.evt_handler.vc_channel_id='new-call'
            return {'id':'target','type':2}
        self.api.get_channel.side_effect=channel
        self.assertEqual(await self.p.join_video_notification('target','other','stream_start',None), {'status':'changed'})
        self.api.join_vc.assert_not_awaited()

    async def test_same_call_does_not_rejoin(self):
        self.p.evt_handler.vc_channel_id='target'
        self.assertEqual(await self.p.join_video_notification('target','other','stream_start','target'), {'status':'ok'})
        self.api.join_vc.assert_not_awaited()

    async def test_camera_is_separate_from_stream(self):
        self.assertFalse((await self.p.video_notification_target('target','other','camera_start'))['available'])
        self.assertFalse((await self.p.video_notification_target('target','other','invalid'))['available'])
