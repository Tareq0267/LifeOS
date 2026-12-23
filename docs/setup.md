# Setup and accounts

- [Install](#install)
- [Starting and stopping](#starting-and-stopping)
- [Start it when you log in](#start-it-when-you-log-in)
- [Update](#update)
- [Uninstall](#uninstall)
- [Connecting accounts](#connecting-accounts): Spotify, calendar, GitHub, WakaTime, Claude, and the rest

## Install

LIFE.OS needs **Node.js 18.17 or newer** and nothing else: there are no npm packages to
install. Get Node from [nodejs.org](https://nodejs.org), or:

| | |
|---|---|
| Windows | `winget install OpenJS.NodeJS.LTS` |
| macOS | `brew install node` |
| Debian / Ubuntu | `sudo apt install nodejs`, but check `node -v`: older releases ship an older Node, so use [NodeSource](https://github.com/nodesource/distributions) or [nvm](https://github.com/nvm-sh/nvm) if it's below 18.17 |
| Fedora | `sudo dnf install nodejs` |
| Arch | `sudo pacman -S nodejs npm` |

### One-line installer

**Windows** (PowerShell):

```powershell
irm https://raw.githubusercontent.com/Tareq0267/LifeOS/main/install.ps1 | iex
```

**macOS / Linux**:

```sh
curl -fsSL https://raw.githubusercontent.com/Tareq0267/LifeOS/main/install.sh | sh
```

The installer:

1. checks your Node version
2. downloads LIFE.OS into `~/LIFE.OS`, using `git clone` if you have git and the ZIP/tarball otherwise
3. runs `npm run setup`

You can change where it goes or what it downloads with environment variables:

| Variable | Default |
|---|---|
| `LIFEOS_DIR` | `~/LIFE.OS` (`%USERPROFILE%\LIFE.OS` on Windows) |
| `LIFEOS_BRANCH` | `main` |
| `LIFEOS_REPO` | `Tareq0267/LifeOS` |

For example: `curl -fsSL …/install.sh | LIFEOS_DIR=~/apps/lifeos sh`.

If you'd rather read an installer before running it, download it first, read it, then run it
with `sh install.sh` or `powershell -File install.ps1`.

### By hand

```sh
git clone https://github.com/Tareq0267/LifeOS.git
cd LifeOS
npm run setup
```

Or download the ZIP from GitHub (**Code → Download ZIP**), unzip it anywhere, open a terminal
in that folder and run `npm run setup`.

### What setup does

`npm run setup` is safe to run again at any time, and never overwrites anything you've set.

1. Creates **`config.json`** from `config.example.json` (news feeds, clocks, commands, port).
2. Creates **`.env`** from `.env.example`. This holds your private settings and is never committed.
3. Asks a few optional questions: weather city, GitHub username, the folders your git projects
   live in (it suggests the usual places it finds), and the port. Press Enter to skip any of them.
4. Checks the optional tools some panels use (git, a Chromium browser for the app window,
   Claude Code, `nvidia-smi`, `lsof`) and shows which accounts are connected.
5. Offers a shortcut: a Desktop and Start-menu shortcut on Windows, `LIFE.OS.command` on the
   macOS Desktop, or an app-menu entry on Linux.

| | |
|---|---|
| `npm run setup -- --yes` | no questions: defaults only, no shortcut |
| `npm run setup -- --shortcut` | add the shortcut without asking |
| `npm run doctor` | only check; change nothing |

## Starting and stopping

| | |
|---|---|
| `npm start` | starts the server in the background if it isn't running, then opens the dashboard in its own app window |
| `npm start -- --browser` | open it in a normal browser tab instead |
| `npm start -- --no-window` | only make sure the server is running |
| `npm stop` | stop the background server |
| `npm run server` | run the server in this terminal (stop it with `Ctrl+C`) |
| `LIFE.OS.bat` | Windows: start the server and open a centred app window |
| `./lifeos.sh` | macOS / Linux: the same as `npm start` |

The **app window** is Chrome, Edge, Brave, Chromium or Arc in app mode: no tabs or address bar,
and its own taskbar or dock icon (pin it to keep it). It uses a separate browser profile, so it
remembers its own size and doesn't mix with your normal browsing. Without one of those browsers,
`npm start` opens your default browser.

The background server logs to `data/server.log`.

## Start it when you log in

- **Windows**: press `Win+R`, type `shell:startup`, and put a shortcut to `LIFE.OS.bat` in that folder
  (setup's shortcut works: copy it there).
- **macOS**: System Settings → General → Login Items → `+` → choose `LIFE.OS.command` on your Desktop.
- **Linux**: copy `~/.local/share/applications/lifeos.desktop` to `~/.config/autostart/`.

## Update

Run the installer again, or from the LIFE.OS folder:

```sh
git pull
npm run setup     # picks up any new settings; keeps yours
```

Restart the server afterwards (`npm stop`, then `npm start`). Your `.env`, `config.json` and
`data/` are never touched by an update.

## Uninstall

1. `npm stop`
2. Delete the LIFE.OS folder. That removes everything it stored: `.env`, `config.json` and `data/`.
3. Optionally, delete:
   - the shortcut(s) setup made
   - the app window's browser profile: `%LOCALAPPDATA%\lifeos-shell` on Windows,
     `~/Library/Application Support/lifeos-shell` on macOS, `~/.config/lifeos-shell` on Linux
   - the Claude Code status line, if you connected real limits: remove the `statusLine` entry from
     `~/.claude/settings.json`, or restore `settings.json.lifeos-backup`

---

## Connecting accounts

Everything is optional. Each module has its own step-by-step guide in
[connect/](connect/README.md):

| Guide | For |
|---|---|
| [Spotify](connect/spotify.md) | NOW PLAYING and the playlist browser (needs Premium) |
| [Calendar](connect/calendar.md) | Google, Outlook, iCloud, Proton, Fastmail, Nextcloud… |
| [GitHub](connect/github.md) | heatmap, PRs, CI; a read-only token for private repos |
| [WakaTime](connect/wakatime.md) | CODING TIME from your editor |
| [Claude Code](connect/claude-code.md) | AGENTS, LIMITS (exact %), AI USAGE, CLAUDE chat |
| [Weather and clocks](connect/weather-and-clocks.md) | your city, world clocks |
| [Repos](connect/repos.md) | which folders hold your projects |
| [News](connect/news.md), [Status](connect/status.md), [Commands](connect/commands.md) | your own feeds, sites and commands |

Most of it is a button inside the dashboard, which writes `.env` for you. You can also edit
`.env` by hand and restart; see [configuration.md](configuration.md).
