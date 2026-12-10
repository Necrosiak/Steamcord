import unittest
from unittest.mock import Mock

from test_audio_overlay_regressions import methods


class RpcSuspendTests(unittest.IsolatedAsyncioTestCase):
    """#140 : le temps passé en veille ne compte pas dans le chrono Discord."""

    def setUp(self):
        self.slept = 0
        self.p = methods({'_rpc_payload', '_rpc_paused', 'set_rpc'},
                         _suspended_ms=lambda: self.slept,
                         _desktop_session=lambda: False,
                         _running_executables=lambda: [])
        self.p._rpc_game = self.p._rpc_since = None
        self.p._rpc_slept0 = self.p._rpc_paused_ms = 0
        self.p._rpc_pref = Mock(return_value=False)
        self.p._rpc_detect_pref = Mock(return_value=False)
        self.p._rpc_override_pref = Mock(return_value='')

    async def start(self, game):
        self.p._rpc_pref.return_value = False   # pas de client Discord ici
        await self.p.set_rpc(game)
        self.p._rpc_pref.return_value = True

    async def test_sleep_shifts_the_start_by_the_time_spent_suspended(self):
        self.slept = 50_000                     # veilles avant le jeu : ignorées
        await self.start('Hades')
        since = self.p._rpc_since
        first = await self.p._rpc_payload()
        self.assertEqual((first['started_at'], first['paused_ms']), (since, 0))
        self.slept += 3_600_000                 # une heure de veille
        woke = await self.p._rpc_payload()
        self.assertEqual(woke['started_at'], since + 3_600_000)
        self.assertEqual(woke['paused_ms'], 3_600_000)

    async def test_tiny_clock_jitter_does_not_move_the_start(self):
        await self.start('Hades')
        since = self.p._rpc_since
        self.slept = 1_500
        self.assertEqual((await self.p._rpc_payload())['started_at'], since)

    async def test_a_new_game_starts_without_the_previous_sleeps(self):
        await self.start('Hades')
        self.slept = 600_000
        await self.p._rpc_payload()
        await self.start('Celeste')
        payload = await self.p._rpc_payload()
        self.assertEqual(payload['paused_ms'], 0)
        self.assertEqual(payload['started_at'], self.p._rpc_since)


if __name__ == '__main__':
    unittest.main()
