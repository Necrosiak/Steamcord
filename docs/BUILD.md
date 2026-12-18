# Steamcord: manual install and building from source

[← Back to the README](../README.md)

## What gets installed

Vesktop is installed and launched automatically by the plugin the first time it runs. If you already have Equibop and not Vesktop, Steamcord uses Equibop. Just log in once (QR code, or Vesktop in Desktop Mode) and you stay logged in.

Nothing else is required: the Python dependencies are vendored, and the handful of system tools some features shell out to (`pw-dump`, `pactl`, `ffmpeg`, `gamescopectl`) are optional — each one only costs the feature it powers, and the backend logs a `[deps]` line at startup naming any that are missing. See **[docs/OS-NOTES.md](OS-NOTES.md)** for the full table and per-distro packages, including NixOS, Gentoo, Alpine and Void.

## Automatic updates

Decky owns the plugin's top-level directory, so the built-in updater can rewrite existing files but cannot create new ones there. A release that adds a file at the top level has to be installed the normal way, with *Install plugin from URL*. The release notes say so whenever that is the case.

## Build from source

```bash
git clone https://github.com/Necrosiak/Steamcord
cd Steamcord
pnpm install --frozen-lockfile
pnpm run build
decky plugin build .
```

Build with Node.js 22, pnpm 9 and the Decky Plugin CLI (the release workflow uses CLI 0.0.8). Install the generated `out/Steamcord.zip` through Decky’s developer installer. Packaging places the contents of `defaults/` at the plugin root and includes `py_modules/`; copying `defaults/` as a nested folder is not an equivalent installation.
