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


class NotificationRelay(unittest.IsolatedAsyncioTestCase):
    """#137: the stream/camera notification must reach the frontend with the
    publishing user, or the toast is shown without a click action."""

    async def test_video_notification_keeps_user_and_call(self):
        import json
        sent = []
        tab = types.SimpleNamespace(ensure_open=AsyncMock(), evaluate=AsyncMock(side_effect=lambda js: sent.append(js)))
        async def notifications():
            yield {"title": "", "body": "Friend", "kind": "stream_start", "icon": "",
                   "user_id": "1234", "channel_id": "5678"}
        p = methods({'_notification_dispatcher'}, dumps=json.dumps, logger=types.SimpleNamespace(info=lambda *a: None, warning=lambda *a: None))
        p.evt_handler = types.SimpleNamespace(yield_notification=notifications)
        p._load_overlay_settings = lambda: {"voice": {"video_notifications": True}}
        p.shared_js_tab = tab
        await p._notification_dispatcher()
        self.assertEqual(len(sent), 1)
        payload = json.loads(sent[0][len("window.STEAMCORD.dispatchNotification("):-2])
        self.assertEqual((payload["user_id"], payload["channel_id"], payload["kind"]), ("1234", "5678", "stream_start"))

