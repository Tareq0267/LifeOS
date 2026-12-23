# Configuration

LIFE.OS keeps its settings in three places:

| Where | What | Edited by |
|---|---|---|
| **`.env`** | secrets and anything personal: accounts, calendar links, your folders, city | setup, the dashboard's buttons and `,` settings, or by hand |
| **`config.json`** | shareable settings: news feeds, clocks, commands, port | the dashboard (clocks, sites) or by hand |
| **your browser** | how it looks: theme, CRT tube, text size, glass weather, clock style | the `,` settings popover |

`data/` holds what the dashboard saves as you use it: Spotify tokens, journal, Claude chat log,
limits and your page layout.

`.env`, `config.json` and `data/` are all git-ignored and never touched by an update. Edits you
make by hand take effect when you restart the server.

## `.env`

Created from `.env.example` by `npm run setup`. Real environment variables take priority over
the file. If you put anything personal in `config.json`, it's **moved into `.env` on the next
start**, and the console says what moved.

| Variable | What it's for |
|---|---|
| `SPOTIFY_CLIENT_ID` | NOW PLAYING: your Spotify app's client id ([setup](connect/spotify.md)) |
| `GITHUB_USER` | GITHUB and PULL REQUESTS: your username |
| `GITHUB_TOKEN` | optional: a read-only fine-grained token, for review requests and private repos |
| `WAKATIME_API_KEY` | optional: CODING TIME from WakaTime instead of Claude activity |
| `WEATHER_CITY` | TIME & WEATHER: any city name. Blank uses your timezone's city |
| `REPO_ROOTS` | REPOS: folders whose sub-folders are git projects, `;`-separated, e.g. `~/code;~/work` |
| `REPOS` | REPOS: extra individual project folders, `;`-separated |
| `CALENDAR_1_NAME`, `CALENDAR_1_URL` | CALENDAR: an iCal link and a short label. Add `CALENDAR_2_…`, `CALENDAR_3_…` and so on for more |
| `SITE_1_NAME`, `SITE_1_URL` | SERVICES: your own sites to check. Numbered the same way |
| `CLAUDE_BIN` | CLAUDE panel: full path to `claude` / `claude.exe`. Blank finds it in the VS Code extension or on your `PATH` |
| `EINK_FLASH` | `1` turns on the E-INK tubes' page-turn flashing. Also in `,` settings |
| `LIFEOS_PORT` | overrides `port` from `config.json`, e.g. to run a second copy |

Paths can use `/` on every OS.

## `config.json`

Created from `config.example.json` the first time you start LIFE.OS or run setup.

```json
{
  "port": 7777,
  "claude_model": "claude-haiku-4-5-20251001",
  "news_feeds": [ … ],
  "clocks": [ … ],
  "commands": [ … ]
}
```

### `port`

Default `7777`. If you change it, also change the Spotify redirect URI to
`http://127.0.0.1:<port>/callback`. On Windows, `LIFE.OS.bat` assumes 7777, so use `npm start`
or edit the bat's URL.

### `claude_model`

The model the CLAUDE panel asks. The default is a fast, cheap one. Any model id your Claude Code
can use works.

### `news_feeds`

The FOR YOU panel. Each feed's `group` becomes a filter chip at the top of the panel
(`TECH · DEV · WORLD` by default); `f` cycles through them.

```json
{ "name": "ARSTECHNICA", "group": "TECH", "type": "rss", "url": "https://feeds.arstechnica.com/arstechnica/index" }
```

| `type` | |
|---|---|
| `rss` | any RSS or Atom feed (`url` required) |
| `hn` | Hacker News front page |
| `gh-trending` | GitHub trending repos. Optional `"language": "rust"` |

Open a story to read it inside the app: title, picture and the publisher's own summary. Reddit
feeds don't work, because Reddit blocks RSS requests without a login.

### `clocks`

World clocks on TIME & WEATHER. You can also add them with `[+]` on the panel, and remove one by
clicking it twice.

```json
{ "name": "TOKYO", "tz": "Asia/Tokyo" }
```

`tz` is an [IANA timezone](https://en.wikipedia.org/wiki/List_of_tz_database_time_zones).

### `commands`

The COMMANDS panel runs any shell command on a timer and shows its output. If the output is a
number, it also gets a sparkline.

```json
{ "name": "UPTIME", "cmd": "node -e \"console.log((require('os').uptime()/3600).toFixed(1))\"", "every": 300, "unit": "h" }
```

| Field | |
|---|---|
| `name` | label |
| `cmd` | the command line, run by `cmd.exe` on Windows and `/bin/sh` elsewhere |
| `every` | seconds between runs |
| `unit` | optional, shown after the value |

Some ideas:

| | Windows | macOS | Linux |
|---|---|---|---|
| Battery % | `powershell -NoProfile -Command "(Get-CimInstance Win32_Battery).EstimatedChargeRemaining"` | `pmset -g batt \| grep -o '[0-9]*%' \| tr -d %` | `cat /sys/class/power_supply/BAT0/capacity` |
| Wi-Fi signal % | `netsh wlan show interfaces \| findstr /C:"Signal"` | — | `nmcli -t -f IN-USE,SIGNAL dev wifi \| grep '^\*' \| cut -d: -f2` |
| Docker containers | `docker ps -q \| find /c /v ""` | `docker ps -q \| wc -l` | `docker ps -q \| wc -l` |
| Load average | — | `sysctl -n vm.loadavg \| awk '{print $2}'` | `cut -d' ' -f1 /proc/loadavg` |

Commands run with your user's permissions, so only put in commands you trust.

### `status_pages`

Optional. Replaces the services SERVICES checks (by default Claude, GitHub, Vercel, npm and
Cloudflare). Any [Atlassian Statuspage](https://www.atlassian.com/software/statuspage) URL works:

```json
"status_pages": [{ "name": "OPENAI", "url": "https://status.openai.com" }]
```

### `sites`

Your own uptime checks, added with SERVICES → `[+add]`. The URLs are stored in `.env` as
`SITE_n_…`.

## Settings popover (`,`)

Everything here takes effect immediately.

| Section | Setting | Stored in |
|---|---|---|
| **Appearance** | theme · CRT on/off · tube · text size · e-ink flash · glass weather, its strength and lightning · clock style | browser (`EINK_FLASH` in `.env`) |
| **Layout** | bottom hint bar · pages and panels editor · reset layout | `data/layout.json` |
| **Notifications** | desktop alerts when a Claude agent needs you · connect the Claude status line | browser · `~/.claude/settings.json` |
| **Accounts** | GitHub user and token, WakaTime key, Spotify app, weather city, Claude model | `.env` (`claude_model` in `config.json`) |
| **Clocks / Calendars / Sites** | add and remove | `config.json` / `.env` |
| **Server** | which repo folders, feeds and commands are loaded, and the port (read-only) | — |

Browser settings are per browser: the app window and a normal tab can look different.

## URL options

Handy for trying things out without changing your settings:

| | |
|---|---|
| `?crt=1` / `?crt=0` | force the CRT tube on or off |
| `?wx=rain` | show a weather look on the glass: `drizzle`, `rain`, `showers`, `storm`, `fog`, `snow`, `clear` |
