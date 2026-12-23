# LIFE.OS

A terminal-style personal dashboard that lives in a simulated CRT tube. Your music,
calendar, weather, news, git repos, dev servers, system load and Claude Code sessions,
on one keyboard-driven screen that runs entirely on your own machine.

![LIFE.OS in its CRT tube, with rain on the glass](docs/screenshots/crt-rain.jpg)

- **Looks like a real terminal**: a character grid with box-drawing panels, dithered album
  art and ten big-clock styles.
- **CRT mode**: a WebGL port of [cool-retro-term](https://github.com/Swordfish90/cool-retro-term)'s
  tube, with curved glass, bloom, scanlines, phosphor burn-in and flicker. Nine tubes to pick from.
- **E-ink mode**: a paper-white or dark panel that refreshes like an e-reader. Page turns flash,
  small updates leave ghosting, and the whole screen holds 16 greys.
- **Weather on the glass**: when it rains outside, drops bead and run down the front of the
  tube and bend the picture behind them. Fog steams the glass up, and storms bring lightning.
- **Twenty panels across four pages**, all rearrangeable, all usable without a mouse.
- **Local and private**: no account, no telemetry, zero npm dependencies. The server only
  listens on `127.0.0.1`.

## Screenshots

| | |
|---|---|
| ![Amber tube](docs/screenshots/crt-amber.jpg) | ![Calendar month view](docs/screenshots/calendar-month.jpg) |
| **Amber tube**: one of nine CRTs | **Calendar, zoomed**: a month view of any iCal link |
| ![E-ink](docs/screenshots/eink.jpg) | ![E-ink dark](docs/screenshots/eink-dark.jpg) |
| **E-ink**: 16 greys, ghosting, page-turn flashes | **E-ink dark** |
| ![Fog on the glass](docs/screenshots/crt-fog.jpg) | ![Flat synth theme](docs/screenshots/flat-synth.jpg) |
| **Fog**: the glass steams up when it's foggy outside | **CRT off**: nine flat themes, this one is *synth* |

## Quick start

You need **[Node.js](https://nodejs.org) 18.17 or newer**. Then pick one:

**Windows** (PowerShell):

```powershell
irm https://raw.githubusercontent.com/Tareq0267/LifeOS/main/install.ps1 | iex
```

**macOS / Linux**:

```sh
curl -fsSL https://raw.githubusercontent.com/Tareq0267/LifeOS/main/install.sh | sh
```

**Or by hand** (any OS):

```sh
git clone https://github.com/Tareq0267/LifeOS.git
cd LifeOS
npm run setup
npm start
```

The installers put LIFE.OS in `~/LIFE.OS` and run the setup. Setup asks a few optional questions
(weather city, GitHub username, where your projects live) and can add a desktop shortcut.
Running the installer again updates LIFE.OS without touching your settings.

After that:

| | |
|---|---|
| `npm start` | open the dashboard in its own window (starts the server in the background if needed) |
| `npm stop` | stop the background server |
| `npm run server` | run the server in the current terminal instead |
| `npm run doctor` | check what's installed and what's configured |

Windows users can also double-click **`LIFE.OS.bat`**, and macOS/Linux users can run **`./lifeos.sh`**.

The dashboard is at **http://127.0.0.1:7777**.

## What works out of the box

Nothing needs an account to get started. These panels work straight away: the clock,
weather and world clocks, news, journal, system monitor, dev-server ports, git repos (once
setup knows your project folders), service status and custom commands. If you use
[Claude Code](https://claude.com/claude-code), the agent, limits and usage panels also fill in
by themselves.

The rest is one click away inside the dashboard. You can connect Spotify, a calendar,
GitHub and WakaTime there. Each one has a step-by-step guide in [docs/connect](docs/connect/README.md).

## Basics

| Key | |
|---|---|
| `Tab` / `[` `]` | change page |
| `Shift` + arrows | move between panels |
| arrows, `Enter` | move inside a panel, press what's selected |
| `Z` | zoom a panel full-screen. Calendar becomes a month view, music a playlist browser |
| `C` | CRT on / off |
| `T` | next theme, or next tube in CRT mode |
| `,` | settings |
| `L` | rearrange pages and panels |
| `?` | every key |

The mouse works everywhere too: anything that highlights on hover is clickable.

## Documentation

- [Setup](docs/setup.md): installing, updating, uninstalling
- [Connecting your accounts](docs/connect/README.md): one guide per module: Spotify, calendars, GitHub, WakaTime, Claude Code and more
- [Panels](docs/panels.md): what each panel shows, what it needs, and platform support
- [Display](docs/display.md): CRT tubes, e-ink, weather on the glass, themes, clock styles
- [Keys and mouse](docs/usage.md): the full keyboard and mouse reference
- [Configuration](docs/configuration.md): every setting in `.env`, `config.json` and the settings popover
- [Troubleshooting](docs/troubleshooting.md)

## Privacy and security

- Everything runs on your machine. LIFE.OS talks only to the services you connect (Spotify,
  GitHub, your calendar link, and so on) and to public feeds (weather, news, status pages).
- The server binds to `127.0.0.1`, so nothing else on your network can reach it. It rejects
  requests with a foreign `Host` header, and refuses writes that lack its own header, so other
  websites open in your browser can't use it.
- Secrets and personal settings live in `.env`, and your tokens, journal and layout live in
  `data/`. Both are git-ignored, and the settings API only ever reports `(set)`, never a value.
- The Claude panel runs `claude -p` with no tools allowed: it can answer questions but cannot
  read files or run anything.

## Platforms

LIFE.OS is developed on Windows and supports macOS and Linux. A few panels use OS tools:

| | Windows | macOS | Linux |
|---|---|---|---|
| Ports | `netstat` + `tasklist` | `lsof` | `lsof`, or `ss` |
| System: network, disks, processes | built in | `netstat`, `df`, `ps` | `/proc`, `df`, `ps` |
| GPU | `nvidia-smi` | (not shown) | `nvidia-smi` |
| App window | Chrome, Edge or Brave | Chrome, Edge, Brave, Chromium or Arc | Chrome, Chromium, Edge or Brave |

Without a Chromium-based browser it opens in your default browser instead. CRT mode needs
WebGL 2, and falls back to the flat screen without it.

## License and credits

LIFE.OS is free software under the **GNU GPL v3 or later**; see [LICENSE](LICENSE).

- The CRT renderer (`public/crt.js`) is a port of the shaders from
  [cool-retro-term](https://github.com/Swordfish90/cool-retro-term) by Filippo Scognamiglio, GPL-3.0.
- The pixel font is [Greybeard](https://github.com/flowchartsman/greybeard) by Andy Walker, after Uwe Waldmann's work, MIT
  ([licenses/Greybeard-MIT.txt](licenses/Greybeard-MIT.txt)).
- The `cyberspace`, `c64` and `lcd` themes and the image dithering borrow from cyberspace.online.
- Weather data comes from [Open-Meteo](https://open-meteo.com).
