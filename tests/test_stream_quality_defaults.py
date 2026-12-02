import json,tempfile,unittest,os
from unittest.mock import AsyncMock
from test_audio_overlay_regressions import methods
class StreamDefaults(unittest.IsolatedAsyncioTestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
  self.p=methods({'_load_stream_settings','set_stream_prefs'})
  self.p._STREAM_CFG=os.path.join(self.tmp.name,'stream.json');self.p._stream_settings=None
  self.p._STREAM_RES=('source','720','1080','1440');self.p._STREAM_FPS=('source','15','30','60')
  self.p.apply_stream_prefs=AsyncMock()
 def save(self,obj):
  with open(self.p._STREAM_CFG,'w')as f:json.dump(obj,f)
 def test_no_saved_choice_defaults_to_low_cost_profile(self):
  self.assertEqual(self.p._load_stream_settings(),{'resolution':'720','frameRate':'30'})
 def test_explicit_high_quality_and_source_are_preserved(self):
  for prefs in [{'resolution':'1080','frameRate':'60'},{'resolution':'source','frameRate':'source'},{'resolution':'1440','frameRate':'30'}]:
   self.p._stream_settings=None;self.save(prefs);self.assertEqual(self.p._load_stream_settings(),prefs)
 def test_malformed_or_partial_preferences_recover_safely(self):
  self.save([]);self.assertEqual(self.p._load_stream_settings(),{'resolution':'720','frameRate':'30'})
 async def test_invalid_fps_does_not_partially_change_the_saved_resolution(self):
  self.save({'resolution':'1080','frameRate':'60'});self.p._load_stream_settings()
  report=await self.p.set_stream_prefs('720','invalid')
  self.assertFalse(report['ok']);self.assertEqual(self.p._load_stream_settings()['resolution'],'1080');self.p.apply_stream_prefs.assert_not_awaited()
 async def test_explicit_quality_is_persisted_and_applied_for_next_share(self):
  self.assertTrue((await self.p.set_stream_prefs('1080','60'))['ok'])
  self.p._stream_settings=None;self.assertEqual(self.p._load_stream_settings(),{'resolution':'1080','frameRate':'60'});self.p.apply_stream_prefs.assert_awaited_once()
