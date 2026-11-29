import importlib.util
from pathlib import Path
import subprocess
import unittest
from unittest.mock import Mock, patch, AsyncMock
spec = importlib.util.spec_from_file_location('sc_external_links', Path(__file__).parents[1] / 'py_modules/steamcord_lib/external_links.py')
links = importlib.util.module_from_spec(spec)
spec.loader.exec_module(links)

class ExternalLinks(unittest.TestCase):
    def test_linux_opens_web_url_as_one_argument_without_shell(self):
        proc = Mock(); proc.wait.return_value = 0
        with patch.object(links.sys, 'platform', 'linux'), patch.object(links, 'default_browser', return_value=None), patch.object(links.subprocess, 'Popen', return_value=proc) as launch:
            self.assertTrue(links.open_link('https://example.org/a?q=$(touch%20bad)&x=1', {'DBUS_SESSION_BUS_ADDRESS': 'test-session'}))
            self.assertEqual(launch.call_args.args[0], ['xdg-open', 'https://example.org/a?q=$(touch%20bad)&x=1'])
            self.assertNotIn('shell', launch.call_args.kwargs)
            self.assertEqual(launch.call_args.kwargs['env'], {'DBUS_SESSION_BUS_ADDRESS': 'test-session'})
    def test_windows_uses_default_url_handler(self):
        with patch.object(links.sys, 'platform', 'win32'), patch.object(links.os, 'startfile', create=True) as launch:
            self.assertTrue(links.open_link('https://example.org'))
            launch.assert_called_once_with('https://example.org')
    def test_rejects_unsafe_schemes_credentials_and_malformed_values(self):
        with patch.object(links.subprocess, 'Popen') as launch:
            for url in [None, 'file:///tmp/test', 'javascript:alert(1)', '--help', 'https://user:secret@example.org', 'https://example.org:bad', 'https://example.org\n', 'https://']:
                self.assertFalse(links.open_link(url), url)
            launch.assert_not_called()
    def test_missing_browser_and_nonzero_exit_are_reported(self):
        with patch.object(links.sys, 'platform', 'linux'), patch.object(links, 'default_browser', return_value=None), patch.object(links.subprocess, 'Popen', side_effect=FileNotFoundError):
            self.assertFalse(links.open_link('https://example.org'))
        proc=Mock(); proc.wait.return_value=1
        with patch.object(links.sys, 'platform', 'linux'), patch.object(links, 'default_browser', return_value=None), patch.object(links.subprocess, 'Popen', return_value=proc):
            self.assertFalse(links.open_link('https://example.org'))

class GameModeBrowser(unittest.TestCase):
    def query(self, answer):
        done = Mock(stdout=answer + "\n")
        with patch.object(links.shutil, 'which', return_value='/usr/bin/x'), \
             patch.object(links.subprocess, 'run', return_value=done) as run:
            result = links.default_browser('https', {'XDG_CURRENT_DESKTOP': 'gamescope', 'DISPLAY': ':0'})
        return result, run.call_args

    def test_reads_the_association_outside_the_gamescope_session(self):
        result, call = self.query('org.mozilla.firefox.desktop')
        self.assertEqual(result, 'org.mozilla.firefox.desktop')
        self.assertEqual(call.args[0], ['xdg-mime', 'query', 'default', 'x-scheme-handler/https'])
        self.assertNotIn('XDG_CURRENT_DESKTOP', call.kwargs['env'])
        self.assertEqual(call.kwargs['env']['DISPLAY'], ':0')

    def test_steam_loader_or_odd_answers_fall_back_to_xdg_open(self):
        for answer in ('steam_http_loader.desktop', '', 'evil; rm -rf ~', '-x.desktop'):
            self.assertIsNone(self.query(answer)[0], answer)

    def test_launches_the_default_browser_directly(self):
        proc = Mock(); proc.wait.return_value = 0
        with patch.object(links.sys, 'platform', 'linux'), patch.object(links, 'default_browser', return_value='org.mozilla.firefox.desktop'), patch.object(links.subprocess, 'Popen', return_value=proc) as launch:
            self.assertTrue(links.open_link('https://example.org', {'DISPLAY': ':0'}))
        self.assertEqual(launch.call_args.args[0], ['gtk-launch', 'org.mozilla.firefox.desktop', 'https://example.org'])

class BackendLinkBoundary(unittest.IsolatedAsyncioTestCase):
    async def test_linux_backend_supplies_desktop_session_environment(self):
        import sys
        import types
        from test_audio_overlay_regressions import methods
        p = methods({'open_external_link'})
        opener = Mock(return_value=True)
        environment = {'DBUS_SESSION_BUS_ADDRESS': 'session-test'}
        with patch.dict(sys.modules, {'steamcord_lib': types.SimpleNamespace(external_links=types.SimpleNamespace(open_link=opener)),
                                     'vesktop': types.SimpleNamespace(_user_env=lambda: dict(environment), _show_env=AsyncMock(return_value={'DISPLAY': ':wrong', 'XDG_CURRENT_DESKTOP': 'gamescope'}), _steam_display_env=lambda: {'DISPLAY': ':0', 'XAUTHORITY': '/test/auth'})}):
            self.assertTrue(await p.open_external_link('https://example.org'))
        opener.assert_called_once_with('https://example.org', {**environment, 'DISPLAY': ':0', 'XAUTHORITY': '/test/auth', 'XDG_CURRENT_DESKTOP': 'gamescope'})

    async def test_windows_backend_does_not_load_linux_session_helpers(self):
        import sys
        import types
        from test_audio_overlay_regressions import methods
        p = methods({'open_external_link'})
        p.open_external_link.__func__.__globals__['host'].WINDOWS = True
        opener = Mock(return_value=True)
        with patch.dict(sys.modules, {'steamcord_lib': types.SimpleNamespace(external_links=types.SimpleNamespace(open_link=opener)), 'vesktop': None}):
            self.assertTrue(await p.open_external_link('https://example.org'))
        opener.assert_called_once_with('https://example.org', None)
