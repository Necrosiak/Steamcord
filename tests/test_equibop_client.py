"""#31: Equibop replaces Vesktop only when Vesktop is not there."""
import re
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from test_steam_display_env import load_vesktop


class EquibopClientTest(unittest.TestCase):
    def setUp(self):
        self.v = load_vesktop()
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name)
        self.bins = set()
        self.apps = set()
        for p in (mock.patch.object(self.v.Path, "home", lambda: self.home),
                  mock.patch.object(self.v.shutil, "which", lambda n, **k: f"/usr/bin/{n}" if n in self.bins else None),
                  mock.patch.object(self.v, "_flatpak_installed", lambda app: app in self.apps)):
            p.start()
            self.addCleanup(p.stop)

    def test_vesktop_always_wins(self):
        for bins, apps in (({"vesktop", "equibop"}, set()), ({"flatpak", "equibop"}, {self.v.VESKTOP_APP}),
                           ({"flatpak", "vesktop"}, {self.v.EQUIBOP_APP}), ({"flatpak"}, set()), (set(), set())):
            self.bins, self.apps = bins, apps
            self.assertEqual(self.v.client(), "vesktop", (bins, apps))
            self.assertEqual(self.v._app_id(), self.v.VESKTOP_APP)

    def test_native_equibop(self):
        self.bins = {"flatpak", "equibop"}
        self.assertEqual((self.v.client(), self.v.backend(), self.v._native_bin()), ("equibop", "native", "/usr/bin/equibop"))
        own = self.home / ".config/equibop"
        own.mkdir(parents=True)
        (own / "settings.json").write_text("{}")
        self.v._ensure_profile("42")
        self.assertTrue(own.is_symlink())                             # the session in use is kept
        self.assertEqual(own.resolve(), (self.home / ".config/steamcord-profiles/42/equibop").resolve())
        self.assertTrue((own / "settings.json").exists())
        self.assertFalse((self.home / ".config/vesktop").exists())

    def test_flatpak_equibop(self):
        self.bins, self.apps = {"flatpak"}, {self.v.EQUIBOP_APP}
        self.assertEqual((self.v.client(), self.v.backend()), ("equibop", "flatpak"))
        self.assertTrue(self.v._flatpak_vesktop_installed())          # nothing more to install
        self.assertEqual(self.v._config_base(), self.home / ".var/app" / self.v.EQUIBOP_APP / "config")

    def test_flatpak_equibop_under_its_old_name(self):
        # Flathub renamed the app; an install that was never updated keeps working.
        old = "io.github.equicord.equibop"
        self.assertEqual(self.v.EQUIBOP_APP, "org.equicord.equibop")
        self.bins, self.apps = {"flatpak"}, {old}
        self.assertEqual((self.v.client(), self.v.backend(), self.v._app_id()), ("equibop", "flatpak", old))
        self.assertTrue(self.v._flatpak_vesktop_installed())
        self.assertEqual(self.v._config_base(), self.home / ".var/app" / old / "config")
        self.apps.add(self.v.EQUIBOP_APP)
        self.assertEqual(self.v._app_id(), self.v.EQUIBOP_APP)        # both: the maintained one
        self.apps.add(self.v.VESKTOP_APP)
        self.assertEqual(self.v._app_id(), self.v.VESKTOP_APP)

    def test_only_the_main_process_is_signalled(self):
        self.bins = {"equibop"}
        pat = re.compile(self.v._main_proc_pattern())
        self.assertTrue(pat.search("/opt/Equibop/equibop --remote-debugging-port=9223"))
        self.assertFalse(pat.search("/opt/Equibop/equibop --type=zygote"))
        self.assertFalse(pat.search("/usr/lib/vesktop/app.asar"))


if __name__ == "__main__":
    unittest.main()
