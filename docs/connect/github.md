# GitHub

**Powers:**
- **GITHUB**: your contribution heatmap, streaks and avatar.
- **PULL REQUESTS & CI**: the latest GitHub Actions run on your recently pushed repos, your open
  pull requests, and (with a token) pull requests waiting for your review and issues assigned
  to you.

There are two levels. Pick what you need:

| | Username only | Username + token |
|---|---|---|
| contribution heatmap, streaks | ✓ | ✓ |
| your open PRs (public repos) | ✓ | ✓ |
| CI status of your public repos | ✓ | ✓ |
| private repos | | ✓ |
| review requests, assigned issues | | ✓ |
| rate limit | 60 requests / hour | 5,000 requests / hour |

## 1. Your username

In the dashboard: `,` → **github user** → **[set]**, then type your GitHub username (the one in
`github.com/<username>`) and press `Enter`. `npm run setup` asks for this too.

Or in `.env`:

```
GITHUB_USER=your-username
```

GITHUB fills in straight away. The heatmap is read from your public profile page, so it counts
private contributions only if you've turned on **Include private contributions on my profile**
in your GitHub profile settings.

## 2. A token (optional)

LIFE.OS only ever **reads**. A fine-grained token lets you give it exactly that and nothing more.

1. On github.com: your avatar → **Settings** → **Developer settings** (bottom of the sidebar) →
   **Personal access tokens** → **Fine-grained tokens** → **Generate new token**.
   Direct link: [github.com/settings/personal-access-tokens/new](https://github.com/settings/personal-access-tokens/new).
2. Fill in:

   | Field | Set to |
   |---|---|
   | Token name | `LIFE.OS` |
   | Expiration | your choice. 90 days or a year is sensible; you'll paste a new one when it expires |
   | Resource owner | you. Pick an organisation instead if you want its repos and it allows tokens |
   | Repository access | **All repositories**, or **Only select repositories** to limit it |

3. Under **Permissions** → **Repository permissions**, set these to **Read-only**:

   | Permission | For |
   |---|---|
   | **Actions** | CI status |
   | **Pull requests** | your PRs and review requests on private repos |
   | **Issues** | issues assigned to you |
   | Metadata | added automatically |

   Leave everything else at *No access*, including all **Account permissions**.
4. **Generate token** and copy it. It starts with `github_pat_`, and GitHub only shows it once.
5. In the dashboard: PULL REQUESTS & CI → **[add token]**, or `,` → **github token** → **[set]**.
   Paste it and press `Enter`.

Or in `.env`:

```
GITHUB_TOKEN=github_pat_…
```

A classic token (`ghp_…`) with the `repo` scope also works, but gives far more access than
LIFE.OS needs. Prefer fine-grained.

## Check it works

- GITHUB shows your heatmap, current and best streak, and avatar.
- PULL REQUESTS & CI lists up to five recently pushed repos with their last workflow run
  (✓ passed, ✗ failed, a spinner while running, · no workflows), then **YOUR OPEN PRS**
  (◌ marks a draft). With a token there are also **REVIEW REQUESTED** and
  **ASSIGNED ISSUES** sections.

## Where things are stored

`.env` → `GITHUB_USER`, `GITHUB_TOKEN`. The token is only sent to `api.github.com`, and the
settings screen shows it as `(set)`, never the value.

## Problems

| You see | Fix |
|---|---|
| `github_token rejected (401)` | the token expired or was revoked. Make a new one and replace it |
| `github 403` or `rate limit` | without a token you get 60 requests an hour. Add a token, or wait an hour |
| a private repo is missing | the token needs access to that repo (*Repository access*) and to its owner (*Resource owner*: an organisation's repos need a token made for that organisation, and the org may have to approve it) |
| the heatmap is empty | check the username. Private-only activity needs *Include private contributions* turned on in your profile |

## Disconnect

- `,` → **github token** → `[x]` → `[sure?]`, and the same for **github user**. Or delete the
  lines from `.env`.
- Revoke the token itself: [github.com/settings/personal-access-tokens](https://github.com/settings/personal-access-tokens)
  → the token → **Delete**.
