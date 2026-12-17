import asyncio
import sys
import types
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, patch
from test_audio_overlay_regressions import methods


class _Proc(types.SimpleNamespace):
    __hash__ = object.__hash__


class MixEvents(unittest.IsolatedAsyncioTestCase):
    async def watch(self, line):
        p = methods({'_chat_mix_event_watcher', '_pactl_subscribe'}, sleep=asyncio.sleep, DEVNULL=-3, PIPE=-1)
        p._pactl_subs = set()
        p._chat_mix_wanted = lambda: True
        applied = asyncio.Event()
        async def apply(): applied.set()
        p._apply_chat_mix = AsyncMock(side_effect=apply)
        queue = asyncio.Queue()
        queue.put_nowait(line)
        proc = _Proc(stdout=types.SimpleNamespace(readline=queue.get),
                                     returncode=None, kill=lambda: None, wait=AsyncMock())
        with patch.dict(sys.modules, vesktop=types.SimpleNamespace(_user_env=lambda: {})), patch(
                'asyncio.create_subprocess_exec', AsyncMock(return_value=proc)):
            task = asyncio.create_task(p._chat_mix_event_watcher())
            try:
                await asyncio.wait_for(applied.wait(), .25)
            finally:
                task.cancel()
                with self.assertRaises(asyncio.CancelledError): await task
        self.assertEqual(p._pactl_subs, {proc})   # _unload stops what is listed here
        return p

    async def test_existing_stream_change_is_handled_without_four_second_poll(self):
        await self.watch(b"Event 'change' on sink-input #12\n")

    def test_unload_stops_every_audio_listener(self):
        src = (Path(__file__).resolve().parents[1] / 'main.py').read_text(encoding='utf-8')
        self.assertEqual(src.count('"pactl", "subscribe"'), 1)   # one way in, so none is forgotten
        unload = src[src.index('async def _unload('):]
        self.assertIn('for sub in cls._pactl_subs:', unload)

    async def test_new_stream_is_still_handled(self):
        await self.watch(b"Event 'new' on sink-input #12\n")
