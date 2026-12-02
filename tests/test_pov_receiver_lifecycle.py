import ast
from collections import deque
from pathlib import Path
import threading
import types
import unittest

class PovLifecycle(unittest.TestCase):
    def setUp(self):
        tree=ast.parse((Path(__file__).parents[1]/'defaults/game_overlay/overlay.py').read_text())
        node=next(n for n in tree.body if isinstance(n,ast.ClassDef) and n.name=='PovReceiver')
        self.idle=[];self.frames=[];self.clears=[]
        class Decoder:
            def __init__(self,uid,callback): self.uid=uid;self.callback=callback
            def push(self,payload): pass
            def close(self): pass
        ns={'threading':threading,'deque':deque,'PovDecoder':Decoder,'GLib':types.SimpleNamespace(idle_add=lambda fn,*args:self.idle.append((fn,args)),timeout_add=lambda *_:1)}
        exec(compile(ast.fix_missing_locations(ast.Module(body=[node],type_ignores=[])),'<actual-receiver>','exec'),ns)
        self.receiver=ns['PovReceiver'](types.SimpleNamespace(set_pov_frame=lambda *args:self.frames.append(args),clear_pov_frame=lambda uid:self.clears.append(uid)))
    def init(self):
        self.receiver._handle_message(b'\x01u\x01init')
        return self.receiver.decoders['u']
    def test_replaced_decoder_cannot_enqueue_stale_frames(self):
        old=self.init();old.callback('u',b'old',1,1)
        current=self.init();old.callback('u',b'late-old',1,1);current.callback('u',b'current',1,1)
        self.receiver._flush_frames()
        self.assertEqual(self.frames,[('u',b'current',1,1)])
    def test_stop_rejects_late_frames_and_restarts_do_not_accept_old_decoder(self):
        old=self.init();self.receiver.stop();old.callback('u',b'late',1,1)
        self.assertFalse(self.receiver.pending)
        self.receiver.stop_event=threading.Event()
        current=self.init();old.callback('u',b'old-generation',1,1);current.callback('u',b'fresh',1,1)
        self.receiver._flush_frames()
        self.assertEqual(self.frames,[('u',b'fresh',1,1)])
    def test_old_scheduled_clear_cannot_erase_the_new_decoder_surface(self):
        self.init();self.init()
        for callback,args in self.idle:callback(*args)
        self.assertEqual(self.clears,['u'])

    def test_reset_between_queue_pop_and_paint_rejects_old_generation(self):
        old=self.init();old.callback('u',b'old',1,1)
        lock=self.receiver.pending_lock
        reset=self.init
        class InterleavedLock:
            armed=True
            def __enter__(self): lock.acquire()
            def __exit__(self,*args):
                lock.release()
                if self.armed:
                    self.armed=False
                    reset()
        self.receiver.pending_lock=InterleavedLock()
        self.receiver._flush_frames()
        self.assertEqual(self.frames,[])
