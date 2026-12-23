# WakaTime → CODING TIME

CODING TIME shows hours per day for the last week, plus your top projects. Without WakaTime
it works these out from your Claude Code activity. With WakaTime it uses real editor time,
and adds a LANGUAGES column when the panel is wide enough.

## What you need

- A free [WakaTime](https://wakatime.com) account.
- The WakaTime plugin in your editor. It records the time; LIFE.OS only reads it.

## 1. Install the editor plugin

1. Sign up at [wakatime.com](https://wakatime.com/signup).
2. Install the plugin for your editor from [wakatime.com/plugins](https://wakatime.com/plugins).
   For VS Code, search the extensions for **WakaTime**.
3. Paste the API key it asks for. That key is on
   [wakatime.com/settings/api-key](https://wakatime.com/settings/api-key).
4. Code for a few minutes, then check that time shows up on your WakaTime dashboard.

## 2. Get a read token for LIFE.OS

WakaTime's API keys are meant for editor plugins. For reading your own stats, WakaTime
recommends a personal token instead:

1. Open [wakatime.com/oauth](https://wakatime.com/oauth) while signed in.
2. Copy your personal access token. It starts with `waka_tok_`.

An old-style API key also works if your account still accepts it for reading. If you get a
`401` or `403`, switch to the token.

## 3. Give it to LIFE.OS

**From the dashboard:** on CODING TIME click **`[add key]`** (bottom right) and paste it.

**Or in `.env`:**

```ini
WAKATIME_API_KEY=waka_tok_xxxxxxxxxxxxxxxx
```

Then restart (`npm stop`, `npm start`).

## Check it works

The bottom line saying *editor time by language needs wakatime* goes away, and a LANGUAGES
column appears. Data is cached for 10 minutes. Press `r` to reload the dashboard.

## Where things are stored

`.env` → `WAKATIME_API_KEY`. It is only sent to `wakatime.com`.

## Problems

| You see | Fix |
|---|---|
| `wakatime 401` / `403` | Use the `waka_tok_…` token from [wakatime.com/oauth](https://wakatime.com/oauth), not the plugin key. |
| bars are all empty | WakaTime has no data yet. Check its website first: the editor plugin may not be sending. |
| projects named `Unknown Project` | Open a folder (not a single file) in your editor so WakaTime can name the project. |

## Disconnecting

Delete `WAKATIME_API_KEY` from `.env` and restart. The panel goes back to Claude activity. To
revoke the token itself, reset it on [wakatime.com/oauth](https://wakatime.com/oauth).
