# Connecting your accounts

LIFE.OS is useful with nothing connected. Each guide here links one module to **your own**
account, step by step. Your tokens and links stay on your machine, in `.env` or `data/`, and
are only ever sent to the service they belong to.

| Module | Powers | Account needed | Time |
|---|---|---|---|
| [Spotify](spotify.md) | Now Playing, playlist browser | Spotify **Premium** + a free developer app | 3 min |
| [Calendar](calendar.md) | Calendar, month view | any calendar with an iCal link: Google, Outlook, iCloud, Proton, Fastmail… | 1 min |
| [GitHub](github.md) | GitHub heatmap, Pull Requests & CI | a GitHub username; a read-only token for more | 1–3 min |
| [WakaTime](wakatime.md) | Coding Time | a WakaTime account and its editor plugin | 3 min |
| [Claude Code](claude-code.md) | Agents, Limits, AI Usage, Claude | Claude Code installed | 0–1 min |
| [Weather and clocks](weather-and-clocks.md) | Time & Weather | none | 1 min |
| [Repos](repos.md) | Repos, standup | `git` and your project folders | 1 min |
| [News feeds](news.md) | For You | none | — |
| [Status and your sites](status.md) | Status | none | 1 min |
| [Commands](commands.md) | Commands | none | — |

## Two ways to set anything

1. **From the dashboard.** Press `,` for settings, or use the button on the panel itself
   (`[ set up spotify ]`, `[+ connect a calendar]`, `[add token]` …). These take effect right away.
2. **By editing `.env`** in the LIFE.OS folder, then restarting (`npm stop`, `npm start`).
   Every variable is listed in [configuration.md](../configuration.md#env).

To check what's connected at any time, run `npm run doctor`.

## Disconnecting

Each guide ends with how to unlink that module. In general: `,` → the setting → `[x]`, or delete
the line from `.env`. Revoking LIFE.OS's access on the service's own website also works; each
guide says where.
