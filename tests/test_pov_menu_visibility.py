import json
import tempfile
import types
import unittest
from unittest.mock import Mock, patch
from test_audio_overlay_regressions import methods


class PovMenuVisibility(unittest.IsolatedAsyncioTestCase):
    async def test_menu_lease_is_independent_of_video_and_saved_settings(self):
        p = methods({'set_overlay_menu_visible', 'set_video_foreground', '_write_overlay_state'})
        with tempfile.TemporaryDirectory() as directory:
            p._overlay_dir = lambda: directory
            p.evt_handler = types.SimpleNamespace(build_state_dict=lambda: {'vc': None})
            settings = {'voice': {'enabled': True}, 'pov': {'enabled': True}}
            p._load_overlay_settings = lambda: settings
            p._voice_ov_on = p._pov_ov_on = True
            p._pov_users, p._pov_init = {'source'}, {'source': b'original'}
            p._ov_track_members = lambda *_: []
            p.OV_EVENT_MS, p.POV_FEED_URL = 5000, 'local'
            callbacks = []
            loop = Mock()
            loop.call_later.side_effect = lambda seconds, fn: (callbacks.append(fn) or Mock())
            def read():
                with open(directory + '/voice_state.json') as f:
                    return json.load(f)
            with patch('asyncio.get_running_loop', return_value=loop):
                await p.set_overlay_menu_visible(True)
                self.assertFalse(read()['pov']['enabled'])
                self.assertTrue(read()['voice']['enabled'])
                self.assertTrue(settings['pov']['enabled'])
                self.assertTrue(p._pov_ov_on)
                self.assertEqual(p._pov_users, {'source'})
                self.assertEqual(p._pov_init, {'source': b'original'})
                handle = p._overlay_menu_timer
                await p.set_overlay_menu_visible(True)
                handle.cancel.assert_called_once()
                await p.set_video_foreground(True)
                await p.set_overlay_menu_visible(False)
                self.assertFalse(read()['pov']['enabled'], 'closing menu cannot undo video-view suppression')
                await p.set_overlay_menu_visible(True)
                await p.set_video_foreground(False)
                self.assertFalse(read()['pov']['enabled'], 'closing video cannot undo menu suppression')
                await p.set_overlay_menu_visible(False)
                self.assertTrue(read()['pov']['enabled'])
                await p.set_overlay_menu_visible(True)
                callbacks[-1]()
                self.assertTrue(read()['pov']['enabled'], 'frontend loss expires the hide lease')
                p._pov_ov_on = False
                await p.set_overlay_menu_visible(False)
                p._write_overlay_state()
                self.assertFalse(read()['pov']['enabled'], 'never enable an overlay disabled by the user')
                self.assertFalse(await p.set_overlay_menu_visible('true'))

    async def test_windows_is_noop(self):
        p = methods({'set_overlay_menu_visible'})
        p.set_overlay_menu_visible.__func__.__globals__['host'].WINDOWS = True
        p._write_overlay_state = Mock()
        self.assertFalse(await p.set_overlay_menu_visible(True))
        p._write_overlay_state.assert_not_called()
