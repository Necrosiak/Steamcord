"""#148: display names in DMs and calls, with a setting for account names."""
import json
import os
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, Mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "py_modules"))
from steamcord_lib.names import name_channels, person_name  # noqa: E402
from test_audio_overlay_regressions import methods  # noqa: E402

ANNA = {"id": "1", "username": "anna42", "global_name": "Anna"}


class PersonNameTests(unittest.TestCase):
    def test_order_is_nickname_display_account(self):
        self.assertEqual(person_name({**ANNA, "nick": "Sis"}), "Sis")
        self.assertEqual(person_name(ANNA), "Anna")
        self.assertEqual(person_name({"username": "bob", "globalName": "Bob"}), "Bob")
        self.assertEqual(person_name({"username": "bob", "global_name": None, "nick": ""}), "bob")
        self.assertEqual(person_name({}), "")

    def test_account_names(self):
        self.assertEqual(person_name({**ANNA, "nick": "Sis"}, True), "anna42")
        # A person not loaded yet still gets the name we know.
        self.assertEqual(person_name({"username": "", "global_name": "Anna"}, True), "Anna")

    def test_conversations_are_named_after_people(self):
        rows = [{"id": "a", "type": 1, "name": "anna42", "recipients": [ANNA]},
                {"id": "b", "type": 3, "name": "Team", "recipients": [ANNA]},
                {"id": "c", "type": 1, "name": "Kept", "recipients": []},
                {"id": "d", "type": 3, "name": "Group (3)", "unnamed": True,
                 "recipients": [ANNA, {"username": "bob", "nick": "Bobby"}]},
                {"id": "e", "type": 3, "name": "Group (1)", "unnamed": True, "recipients": []}]
        self.assertEqual([r["name"] for r in name_channels(rows)], ["Anna", "Team", "Kept", "Anna, Bobby", "Group (1)"])
        self.assertEqual([r["name"] for r in name_channels(rows, True)], ["anna42", "Team", "Kept", "anna42, bob", "Group (1)"])
        self.assertEqual(rows[0]["name"], "anna42")


class NameSettingTests(unittest.IsolatedAsyncioTestCase):
    async def test_choice_is_saved_and_applied_at_once(self):
        emit = AsyncMock()
        p = methods({"get_open_view", "set_open_view"}, emit=emit)
        with tempfile.TemporaryDirectory() as d:
            p._VIEW_CFG = os.path.join(d, "steamcord-view.json")
            p._VIEW_TOPS, p._VIEW_SRCS, p._VIEW_BIGS = ("voice", "text"), ("servers", "dms"), ("qam", "big")
            p._VIEW_MENUS, p._VIEW_NAMES, p._VEIL_MIN = ("on", "off"), ("display", "account"), 60
            p.evt_handler = types.SimpleNamespace(account_names=False, state_changed_event=Mock())
            self.assertIsNone((await p.get_open_view())["names"])
            await p.set_open_view(None, None, None, None, "off")
            emit.assert_not_awaited()
            self.assertTrue((await p.set_open_view(names="account"))["ok"])
            self.assertTrue(p.evt_handler.account_names)
            p.evt_handler.state_changed_event.set.assert_called_once()
            emit.assert_any_await("dm_channels_changed", {})
            with open(p._VIEW_CFG, encoding="utf-8") as f:
                self.assertEqual(json.load(f), {"menu": "off", "names": "account"})
            self.assertFalse((await p.set_open_view(names="other"))["ok"])
            await p.set_open_view(names="display")
            self.assertFalse(p.evt_handler.account_names)

    def test_call_members_follow_the_setting(self):
        h = methods({"_build_vc_dict"}, source="defaults/discord_client/event_handler.py",
                    klass="EventHandler", person_name=person_name)()
        h.me = types.SimpleNamespace(id="", is_live=False)
        member = types.SimpleNamespace(id="1", is_live=False)
        member.to_dict = lambda: {**ANNA, "nick": "Sis"}
        h.vc_channel_id, h.vc_members, h.streaming_users = "c", {"1": member}, set()
        h.api = types.SimpleNamespace(_channel_name=None, _guild_name=None)
        self.assertEqual(h._build_vc_dict()["users"][0]["shown_name"], "Sis")
        h.account_names = True
        self.assertEqual(h._build_vc_dict()["users"][0]["shown_name"], "anna42")


if __name__ == "__main__":
    unittest.main()
