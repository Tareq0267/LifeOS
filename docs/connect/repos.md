# Your projects → REPOS

REPOS shows the git status of every project you work on: branch, uncommitted changes, ahead or
behind. Press `s` for **STANDUP**, a list of your own recent commits across all of them. There
is no account; it runs `git` on your computer.

## What you need

[git](https://git-scm.com) installed and on your `PATH`. `npm run doctor` checks this.

## Tell it where your projects are

LIFE.OS finds projects three ways:

1. **Folders Claude Code has worked in.** These are found automatically.
2. **`REPO_ROOTS`**: folders that *contain* your projects. Every sub-folder is checked.
3. **`REPOS`**: single project folders anywhere else.

`npm run setup` asks for `REPO_ROOTS` and suggests folders it finds. To change them later, edit
`.env` and restart. (`,` → repo folders lists what is set.) Separate entries with `;`, and use `~`
for your home folder:

```ini
REPO_ROOTS=~/code;~/work
REPOS=~/notes;D:/games/my-mod
```

Only one level is scanned: `~/code/app` is found, `~/code/clients/app` is not. For that one,
add `~/code/clients` as a root too.

## Standup

STANDUP lists commits whose author matches your global git identity:

```sh
git config --global user.email
git config --global user.name
```

If these are empty, set them to what you commit with.

## Where things are stored

`.env` → `REPO_ROOTS`, `REPOS`. Nothing leaves your computer; the open-in-editor and terminal
buttons only start local programs.

## Problems

| You see | Fix |
|---|---|
| a project is missing | It's more than one folder deep. Add its parent to `REPO_ROOTS`, or the folder to `REPOS`. |
| "no commits yet" in standup | Your global `user.email` / `user.name` don't match your commits. |
| `[open in code]` does nothing | Install VS Code's `code` command (VS Code → Command Palette → *Shell Command: Install 'code'*). |
