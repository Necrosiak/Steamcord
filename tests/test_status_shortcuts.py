import asyncio
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock
from test_audio_overlay_regressions import methods


class StatusShortcutsTests(unittest.IsolatedAsyncioTestCase):
    async def test_status_awaits_client_ack_and_propagates_failures(self):
        plugin = methods({'set_discord_status'})
        request = AsyncMock(return_value={'status': 'invisible'})
        plugin.evt_handler = SimpleNamespace(api=SimpleNamespace(_store_access_request=request))
        self.assertEqual(await plugin.set_discord_status('invisible'), {'status': 'invisible'})
        request.assert_awaited_once_with('$set_status', status='invisible')
        with self.assertRaises(ValueError):
            await plugin.set_discord_status('unknown')
        request.side_effect = RuntimeError('discord_reconnecting')
        with self.assertRaisesRegex(RuntimeError, 'discord_reconnecting'):
            await plugin.set_discord_status('online')

    async def test_failed_send_does_not_add_history_and_success_is_not_blocked(self):
        tasks = []
        def schedule(coro):
            task = asyncio.create_task(coro)
            tasks.append(task)
            return task
        plugin = methods({'send_message', '_msg_action'}, create_task=schedule)
        send = AsyncMock(return_value=False)
        plugin.evt_handler = SimpleNamespace(api=SimpleNamespace(send_message=send))
        gate = asyncio.Event()
        visited = []
        async def visit(channel):
            visited.append(channel)
            await gate.wait()
            raise RuntimeError('history offline')
        plugin.visit_conversation = visit
        self.assertFalse(await plugin.send_message('1', 'text'))
        self.assertFalse(tasks)
        send.return_value = True
        self.assertTrue(await asyncio.wait_for(plugin.send_message('1', 'text'), .5))
        await asyncio.sleep(0)
        self.assertEqual(visited, ['1'])
        gate.set()
        await asyncio.gather(*tasks)
        send.side_effect = RuntimeError('permission denied')
        self.assertFalse((await plugin.send_message('1', 'text'))['ok'])
        self.assertEqual(len(tasks), 1)


if __name__ == '__main__':
    unittest.main()
