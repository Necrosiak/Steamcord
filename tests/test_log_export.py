"""Logs saved for an issue (Steamcord #156) must not carry anything private."""
import os
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "py_modules" / "steamcord_lib"))
import log_export as le  # noqa: E402


class Clean(unittest.TestCase):
    def gone(self, line, *private, keep=()):
        out = le.clean(line, ["Jane Doe", "jane_d", "ab"])
        for p in private:
            self.assertNotIn(p, out, line)
        for k in keep:
            self.assertIn(k, out, line)

    def test_private_values_are_removed(self):
        self.gone("open https://user:pw@site.tv/w/AbC123?token=zzz ok", "AbC123", "zzz", "pw@", keep=["https://site.tv/", " ok"])
        self.gone("push rtmp://live.twitch.tv/app/live_123_abcDEF", "live_123", keep=["rtmp://live.twitch.tv/"])
        self.gone('{"access_token": "s3cr et", "fps": 60}', "s3cr", keep=['"fps": 60'])
        self.gone("Authorization: Bearer abcdef123456 next", "abcdef123456")
        self.gone("a=ice-ufrag:Xy9z a=ice-pwd:qwertyuiop", "Xy9z", "qwertyuiop")
        self.gone("a=fingerprint:sha-256 AA:BB:CC:DD:EE:FF:00:11:22", "AA:BB", "11:22")
        self.gone("from 192.168.1.42 and fe80::1c2:3ff:fe4:5 and 2a01:e0a:12:34::1", "192.168", "fe80", "2a01")
        self.gone("bluez_output.AA_BB_CC_DD_EE_FF.1 a.b@mail.org", "AA_BB", "a.b@")
        self.gone("channel 123456789012345678 key MTIzNDU2Nzg5MDEyMzQ1Njc4", "123456789012345678", "MTIz")
        self.gone("/home/jane/Videos/a.mp4 /var/home/jane/x C:\\Users\\jane\\y", "jane", keep=["/Videos/a.mp4"])
        self.gone("call with jane doe (JANE_D)", "jane doe", "JANE_D", keep=["call with"])

    def test_notification_titles_of_older_logs(self):
        self.gone("built: kind=dm title='Bob (#news)' icon=oui", "Bob", "news", keep=["kind=dm", "icon=oui"])
        self.gone("title=\"it's Bob\" icon=oui", "Bob", keep=["icon=oui"])
        self.gone(r"title='a\'Bob' icon=oui", "Bob", keep=["icon=oui"])

    def test_what_helps_is_kept(self):
        for line in ("[2026-12-29 09:20:14,123][INFO]: started 01:22:24: ok",
                     "bridge http://127.0.0.1:8080", "127.0.0.1:1337 grab about table",
                     "alsa_output.pci-0000_04_00.1.hdmi-stereo 1920x1080@60 h264_vaapi"):
            self.assertEqual(le.clean(line, ["ab"]).replace("/…", ""), line.replace(":8080", ""))


class Save(unittest.TestCase):
    def test_the_latest_logs_in_one_new_file(self):
        with tempfile.TemporaryDirectory() as d:
            logs, out = os.path.join(d, "logs [x]"), os.path.join(d, "Downloads")
            os.makedirs(logs)
            with self.assertRaises(FileNotFoundError):
                le.save("P", "1.0", logs, out)
            for i in range(5):
                p = os.path.join(logs, f"{i}.log")
                Path(p).write_text(f"start {i}\nhello Jane\n", encoding="utf-8")
                os.utime(p, (i, i))
            first, second = (le.save("P", "1.0", logs, out, ["Jane"]) for _ in range(2))
            self.assertNotEqual(first, second)
            text = Path(first).read_text(encoding="utf-8")
            self.assertTrue(text.startswith("P 1.0\n"))
            self.assertNotIn("Jane", text)
            self.assertNotIn("start 1", text)
            self.assertLess(text.index("start 2"), text.index("start 4"))

    def test_a_huge_log_keeps_its_end(self):
        with tempfile.TemporaryDirectory() as d:
            Path(d, "a.log").write_text("old line\n" * 300_000 + "the end\n", encoding="utf-8")
            text = Path(le.save("P", "1", d, d)).read_text(encoding="utf-8")
            self.assertLess(len(text), le.MAX_BYTES + 1000)
            self.assertTrue(text.endswith("the end\n"))


if __name__ == "__main__":
    unittest.main()
