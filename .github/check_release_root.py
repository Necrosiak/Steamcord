#!/usr/bin/env python3
"""Refuse a release zip that adds a new entry at the plugin's top level.

Decky leaves the plugin's own folder owned by root, while this plugin's
backend runs as the user. The in-plugin updater can therefore replace
existing files and write inside existing sub-folders, but it can never create
a new file or folder at the top level: such a release can only be installed
through Decky, and every user on an older version is stuck on it.

Usage: check_release_root.py <plugin.zip> <allowlist>
The allowlist (.github/release-root.txt) holds one top-level entry per line,
folders with a trailing slash. Add an entry there only if users are told to
reinstall through Decky.
"""
import sys
import zipfile


def top_level(zip_path):
    entries = set()
    with zipfile.ZipFile(zip_path) as z:
        for name in z.namelist():
            parts = name.split("/")
            if len(parts) < 2 or not parts[1]:
                continue
            entries.add(parts[1] + ("/" if len(parts) > 2 else ""))
    return entries


def main(zip_path, allow_path):
    allowed = {l.strip() for l in open(allow_path, encoding="utf-8")
               if l.strip() and not l.startswith("#")}
    new = sorted(top_level(zip_path) - allowed)
    if not new:
        print(f"release root OK ({len(allowed)} known entries)")
        return 0
    folders = ", ".join(sorted(e for e in allowed if e.endswith("/") and e != "dist/"))
    print("::error::New top-level entries in the release zip: " + ", ".join(new))
    print("The in-plugin updater cannot create files at the plugin's top level "
          "(the folder belongs to root), so users would be stuck on their version.")
    print(f"Put new modules in an existing sub-folder instead ({folders}).")
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1], sys.argv[2]))
