# Claude Code → AGENTS, LIMITS, AI USAGE, CLAUDE

These panels read the files Claude Code already keeps on your computer. There is no account
to link and nothing is uploaded. If Claude Code is installed and you have used it once, they
work.

| Panel | Reads | Needs |
|---|---|---|
| AGENTS | `~/.claude/sessions` and `~/.claude/projects` | Claude Code |
| LIMITS | the same transcripts; optionally a status-line hook | Claude Code; the hook for exact % |
| AI USAGE | `~/.claude/projects`, and `~/.codex` if you use Codex | either one |
| CLAUDE (chat) | runs `claude -p` | the Claude Code program |
| CODING TIME | falls back to Claude activity | Claude Code |

`~` is your home folder: `C:\Users\you` on Windows, `/Users/you` on macOS, `/home/you` on Linux.

## 1. Install Claude Code

Install it from [claude.com/claude-code](https://claude.com/claude-code), either as the
VS Code extension or the command-line tool, and sign in the way it asks. Then send it one
message, so `~/.claude` exists.

LIFE.OS finds the program by itself in:

- the VS Code extension's folder
- your `PATH`
- `~/.local/bin` or `~/.claude/local`

If it is somewhere else, set the full path in `.env`:

```ini
CLAUDE_BIN=C:/tools/claude.exe
```

`npm run doctor` tells you whether it was found.

## 2. Exact plan limits (optional)

By default LIMITS **estimates** your 5-hour and weekly use from your transcripts. Claude Code
can tell LIFE.OS the real percentages through its status line:

1. On LIMITS, click **`[connect real limits]`**.
2. Send Claude Code any message. The panel switches to exact numbers.

That button adds one entry to `~/.claude/settings.json`:

```json
"statusLine": { "type": "command", "command": "node \"/path/to/LIFE.OS/statusline.js\"" }
```

It saves a backup first, as `settings.json.lifeos-backup`. It also prints a short status line in
Claude Code (model, context, limits).

**Already have your own status line?** LIFE.OS won't overwrite it; the panel says so. To use
both, have your script also pipe Claude Code's input into `statusline.js`. For example, in a
Node status-line script:

```js
require('child_process').spawnSync('node', ['/path/to/LIFE.OS/statusline.js'], { input: raw });
```

## 3. The CLAUDE chat panel

It asks Claude with tools turned off, so it can only answer; it can't read or change files.
It uses your Claude Code sign-in. The model is set by `claude_model` in `config.json`
(see [configuration](../configuration.md#claude_model)).

## Where things are stored

LIFE.OS only reads `~/.claude` (and `~/.codex`). The one write is the status-line entry above,
made only when you click the button. The hook writes to `data/limits.json` and `data/live/` in
the LIFE.OS folder. It never reads your Claude credentials.

## Problems

| You see | Fix |
|---|---|
| AGENTS is empty | Start a Claude Code session. Ended sessions show for a while, then drop off. |
| CLAUDE says it can't find claude | Set `CLAUDE_BIN` to the full path, then restart. |
| LIMITS stays at "estimates only" | After connecting, send a message *in Claude Code*. Check `settings.json` has the `statusLine` entry. |
| AI USAGE shows no Codex | Codex isn't installed, or `~/.codex` doesn't exist. That's fine. |

## Disconnecting

Remove the `statusLine` entry from `~/.claude/settings.json`, or restore
`settings.json.lifeos-backup`. Hide any panel you don't want with `,` → layout.
