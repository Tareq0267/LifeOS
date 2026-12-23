# Troubleshooting

Start with **`npm run doctor`**. It checks your Node version and files, the optional tools,
and which accounts are connected, without changing anything.

The background server logs to **`data/server.log`**. If you'd rather watch it live, run the
server in a terminal with `npm run server`.

## Installing and starting

**`node: command not found`, or "Node … is too old"**
Install Node.js 18.17 or newer ([setup.md](setup.md#install)), then open a **new** terminal so
it's on your `PATH`.

**`irm … | iex` is blocked on Windows**
Your execution policy may block scripts. Run it once with
`powershell -ExecutionPolicy Bypass -Command "irm https://raw.githubusercontent.com/Tareq0267/LifeOS/main/install.ps1 | iex"`,
or install by hand with `git clone`.

**"port 7777 is taken by something else"**
Another program is using the port. Set a different `port` in `config.json` (and update your
Spotify redirect URI to match), or run with `LIFEOS_PORT=7778 npm start`.

**"the server didn't start"**
Look at the end of `data/server.log`. The usual causes are a broken `config.json` (check it's
valid JSON) or the port being in use.

**The window opens in a normal browser tab**
`npm start` looks for Chrome, Edge, Brave, Chromium or Arc to make an app window. Without one,
it uses your default browser. Everything still works.

**The app window opens at a strange size**
It's a separate browser profile that remembers its last size. Resize it once and it keeps that
size. To start over, delete the `lifeos-shell` profile folder ([setup.md](setup.md#uninstall)).

**`npm stop` says nothing is running, but the dashboard is up**
It may be running under a different port, e.g. through `LIFEOS_PORT`. Stop it with the same
setting: `LIFEOS_PORT=7778 npm stop`.

## Panels

**A panel says "not configured" or is empty**
Most panels need an account or a tool; [panels.md](panels.md) lists what each one needs.

**REPOS is empty**
Set `REPO_ROOTS` (folders whose sub-folders are git projects) or `REPOS` (individual
projects) in `.env`, or re-run `npm run setup`. You also need `git` installed.

**PORTS is empty on macOS / Linux**
It uses `lsof`, or `ss` on Linux. Install one: `sudo apt install lsof`, `sudo dnf install lsof`.
Processes owned by other users may show without a name unless you run as that user.

**Spotify: "403", or the buttons do nothing**
Since February 2026 Spotify's personal developer apps only work if their owner has Premium;
without it the panel shows *SPOTIFY API BLOCKED*. A 403 on a button usually means no device is
active: start playing in a Spotify app first. If playlists won't load, click **[ reconnect spotify ]**: newer permissions were added for browsing.

**Spotify: "INVALID_CLIENT: Invalid redirect URI"**
The Redirect URI in your Spotify app must be exactly `http://127.0.0.1:<port>/callback`. That
means `127.0.0.1`, not `localhost`, and the port must match `config.json`.

**Calendar shows an error**
Check the iCal link opens in a browser and downloads a `.ics` file. For Google, use the
**secret** address, not the public one (the public one only works for public calendars).

**Weather is for the wrong place**
Set `WEATHER_CITY` in `.env`, or click the weather to change it. Blank uses your
timezone's city.

**AGENTS / LIMITS / USAGE are empty**
They read Claude Code's files in `~/.claude`. Use Claude Code once and they fill in.

**CLAUDE panel: "claude binary not found"**
Install Claude Code, or set `CLAUDE_BIN` in `.env` to the full path of `claude` / `claude.exe`.

**"you already have a custom statusLine"**
LIFE.OS won't replace your own Claude Code status line. Pipe the same input into
`node "<LIFE.OS folder>/statusline.js"` from your script ([connect/claude-code.md](connect/claude-code.md)).

**GitHub panels hit a rate limit**
Without a token, GitHub allows 60 requests an hour. Add a read-only token
([connect/github.md](connect/github.md)).

## Display

**The screen is flat, not a CRT**
Press `C`. If it comes back flat with a message, your browser or GPU doesn't support WebGL 2.
Check `chrome://gpu`, and make sure hardware acceleration is on in your browser settings.

**The CRT feels sluggish**
Try a smaller window or a bigger text size (`+`). The effects are drawn for every pixel, so a
4K window is a lot of work for an integrated GPU.

**Text is too small or too big in CRT mode**
`+` / `-`, or `,` → text size.

**Things flicker too much**
Pick a calmer tube with `T`. You can also turn the e-ink flash off (`,` → e-ink flash), turn
lightning off (`,` → lightning), or turn on *reduce motion* in your OS, which stops all flicker
and wobble.

**Rain or fog makes things hard to read**
`,` → glass weather: lower the strength to **soft**, or set it to **off**.

## Starting over

- **Layout**: `,` → reset layout.
- **Look** (theme, tube, glass weather): these are saved in the browser. Clear the site data
  for `127.0.0.1:7777`.
- **Everything**: stop the server, then delete `.env`, `config.json` and `data/` and run
  `npm run setup`. That loses your journal and connected accounts.
