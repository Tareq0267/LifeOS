# Panels

The dashboard is split into **pages** so no screen gets crowded. Switch pages with the tabs
top-left, `Tab`, or `[` / `]`.

| Page | Panels |
|---|---|
| **HOME** | Now Playing · Time & Weather · Calendar · Journal · For You |
| **DEV** | Repos · Pull Requests & CI · Ports · System |
| **AI** | Agents · Limits · AI Usage · Claude |
| **STATS** | GitHub · Coding Time · Status · Commands |

**Make it yours**: press `L` (or `,` → layout). Pick a page on the left and tick panels on the
right. Reorder them with `[↑]` `[↓]`, and add, rename, move or delete pages. A panel can sit on
several pages. **[reset all]** brings back the defaults.

**Zoom**: `[+]` on a panel's top border (or `Z`) makes it full-screen; `[-]` or `Esc` goes back.
Some panels show more when zoomed.

The layout reflows with the window: three columns when wide, two at medium width, and one
full-screen panel when narrow. Panels only fetch data while they're on screen. Agents is the
exception: it always polls, so it can tell you when a session finishes.

## Life

| Panel | What it shows | Needs |
|---|---|---|
| **Now Playing** | track, transport controls, seek, volume, dithered album art. **Zoomed**: your playlists and Liked Songs, covers in a grid; click a song to play it | [Spotify](connect/spotify.md). Needs Spotify Premium |
| **Time & Weather** | big clock (ten styles), world clocks, current weather, the next 24 hours, a 5-day forecast. Click the weather to change city | nothing ([Open-Meteo](https://open-meteo.com), no key) |
| **Calendar** | what's on now and next, with a countdown, then the agenda. **Zoomed**: a month grid with the selected day's details | an [iCal link](connect/calendar.md) |
| **Journal** | today's entry and a 30-day strip. `i` to write, `Esc` to save | nothing (saved in `data/journal.json`) |
| **For You** | news by group (`TECH · DEV · WORLD`). Open a story to read it in the app: title, dithered photo and the publisher's summary. `← →` next story, `Enter` open in browser, `D` discussion | nothing ([feeds in config.json](configuration.md#news_feeds)) |

## Dev

| Panel | What it shows | Needs |
|---|---|---|
| **Repos** | branch, changes, ahead/behind and last commit for every project. The **standup** tab (`s`) lists your commits since the last workday. Click a repo to open it in VS Code, a file manager or a terminal | `git`, and `REPO_ROOTS` / `REPOS` |
| **Pull Requests & CI** | the latest GitHub Actions run per repo, your open PRs, review requests | `GITHUB_USER`. Review requests and private repos need a token |
| **Ports** | dev servers listening on this machine. `[open]` in the browser, `[kill]` → `[sure?]`. System processes and the dashboard itself are protected | built in on Windows, `lsof` or `ss` on macOS / Linux |
| **System** | CPU (with per-core), RAM, GPU, network, disks, top memory users | built in. GPU needs `nvidia-smi` |

## AI

These read [Claude Code](https://claude.com/claude-code)'s local files in `~/.claude`. Without
Claude Code they stay empty.

| Panel | What it shows | Needs |
|---|---|---|
| **Agents** | every Claude Code session (*working*, *your turn*, *idle*) with its last prompt and context %. Click one to open it in VS Code, open its folder or copy the resume command. `[notify on]` gives desktop alerts when an agent needs you | Claude Code |
| **Limits** | 5-hour and weekly plan usage, reset times, burn rate, this week's tokens | Claude Code. Exact numbers need the [status line](connect/claude-code.md); otherwise it's an estimate |
| **AI Usage** | all-time tokens by day, project and model (Claude Code, plus whatever Codex keeps) | Claude Code |
| **Claude** | ask Claude a quick question, read-only. `/` to ask, `↑` for history | the `claude` command |

## Stats

| Panel | What it shows | Needs |
|---|---|---|
| **GitHub** | contribution heatmap, streaks, avatar | `GITHUB_USER` |
| **Coding Time** | hours per day and project, with commit dots | WakaTime, otherwise your Claude Code activity |
| **Status** | Claude, GitHub, Vercel, npm and Cloudflare status, plus uptime for your own sites | nothing ([configurable](configuration.md#status_pages)) |
| **Commands** | any shell command as a live readout, with a sparkline for numbers | [commands in config.json](configuration.md#commands) |

## Notes

- **Claude panel safety**: it runs `claude -p` with `--allowed-tools ""`, so it can answer
  questions but cannot read files, run commands or edit anything.
- **Opening folders**: `[open in code]`, `[folder]` and `[terminal]` only work on folders the
  dashboard already knows (your repos and agent session folders). On Linux the terminal button
  tries `x-terminal-emulator`, GNOME Terminal, Konsole, Xfce Terminal, kitty, Alacritty and
  xterm, in that order.
- **Limit estimates**: until the status line is connected, LIMITS compares your current 5-hour
  block with your biggest recent one. Anthropic doesn't publish token caps, so only the status
  line gives true percentages.
- **Codex usage** is thin: `~/.codex` doesn't keep a token log, so that row reports what it can
  find rather than inventing a number.
