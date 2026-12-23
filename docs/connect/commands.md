# Commands → COMMANDS

COMMANDS runs any shell command on a timer and shows what it prints. If the output is a number,
it also draws a sparkline. Use it for anything you can measure from a terminal: battery,
Docker containers, a queue length, a test count. There is no account.

## Add one

Edit `commands` in `config.json`, then restart:

```json
"commands": [
  { "name": "DOCKER", "cmd": "docker ps -q | wc -l", "every": 60 },
  { "name": "BATTERY", "cmd": "cat /sys/class/power_supply/BAT0/capacity", "every": 300, "unit": "%" }
]
```

- `every` is in seconds.
- On Windows, commands run in `cmd.exe`; elsewhere in `/bin/sh`.
- They run with your user's permissions. Only add commands you trust.

[configuration](../configuration.md#commands) has ready-made commands for Windows, macOS and
Linux.

## Problems

| You see | Fix |
|---|---|
| `error` or nothing | Run the exact command in a terminal first. On Windows, try it in `cmd`, not PowerShell. |
| no sparkline | The output isn't a plain number. Trim it, e.g. with `tr -d %` or `findstr`. |
