# Spotify

**Powers:** NOW PLAYING (track, album art, controls, volume, seek) and, when you zoom it with `Z`,
the playlist browser (your playlists and Liked Songs).

**You need:**
- a **Spotify Premium** account. Since February 2026, Spotify only lets personal developer apps
  work for owners who have Premium. Without it, the panel shows *SPOTIFY API BLOCKED*.
- about 3 minutes

LIFE.OS can't ship a shared Spotify login: Spotify limits each personal app to 5 users. So you
make your own small app, which takes two minutes and costs nothing. You'll be its owner and its
only user.

## 1. Create your Spotify app

1. Go to **[developer.spotify.com/dashboard](https://developer.spotify.com/dashboard)** and log in
   with your normal Spotify account. Accept the developer terms if it's your first time.
2. Click **Create app** and fill in:

   | Field | What to put |
   |---|---|
   | App name | anything, e.g. `LIFE.OS` |
   | App description | anything, e.g. `my dashboard` |
   | Website | leave blank |
   | **Redirect URIs** | `http://127.0.0.1:7777/callback` then click **Add** |
   | Which API/SDKs? | tick **Web API** |

   The redirect URI must match **exactly**: `127.0.0.1`, not `localhost`, which Spotify no
   longer accepts. If you changed LIFE.OS's port, use yours instead of `7777`.
3. Tick the terms box and **Save**.
4. On your new app's page, open **Settings** and copy the **Client ID**. You don't need the
   client secret: LIFE.OS signs in with PKCE, which doesn't use one.

## 2. Give LIFE.OS the client ID

In the dashboard, do one of these:
- click **[ set up spotify ]** in the NOW PLAYING panel, or
- press `,` → **spotify app** → **[set]**.

Then paste the Client ID with `Ctrl+V` and press `Enter`.

Or put it in `.env` and restart:

```
SPOTIFY_CLIENT_ID=your-client-id
```

## 3. Connect

1. NOW PLAYING now says *not linked*. Click **[ connect spotify ]**.
2. Spotify asks you to allow access. Check it's your account, then click **Agree**.
3. You land back on the dashboard. Start playing something anywhere (phone, desktop app, web
   player) and it shows up within a few seconds.

LIFE.OS asks for permission to:

| Permission | Used for |
|---|---|
| read what's playing and your playback state | the track, progress and device |
| control playback | play, pause, skip, seek, shuffle, repeat, volume |
| read recently played and top items | *last played* when nothing is on |
| read your playlists (private and collaborative) and Liked Songs | the zoomed playlist browser |

It can't change your playlists, library or account.

## Check it works

- Playing music → track, artist and dithered album art appear. The buttons control the device
  that's playing.
- Zoom NOW PLAYING (`Z`) → your playlists in a grid. Click one, then a song, to play it.

## Where things are stored

| | |
|---|---|
| Client ID | `.env` → `SPOTIFY_CLIENT_ID` |
| Login tokens | `data/spotify-tokens.json`. They refresh by themselves; you won't need to log in again |

## Problems

| You see | Fix |
|---|---|
| *SPOTIFY API BLOCKED* | the app's owner (you) needs an active Premium subscription. It starts working again as soon as you have one |
| *INVALID_CLIENT: Invalid redirect URI* | the redirect URI in your Spotify app must be exactly `http://127.0.0.1:<port>/callback`. Edit it under your app's **Settings** → **Redirect URIs** |
| *[ reconnect spotify ]* in the playlist browser | you linked before the playlist permissions existed. Click it once |
| 403 on a control button, or *SPOTIFY REFUSED* | no active device: start playing in a Spotify app first, then use the controls |
| Connected on one computer but not another | each copy of LIFE.OS has its own tokens. Connect once per machine (the same app and Client ID are fine, as long as each machine uses the same port) |

## Disconnect

1. Delete `data/spotify-tokens.json`, and optionally `SPOTIFY_CLIENT_ID` from `.env` (or `,` →
   spotify app → `[x]`).
2. To revoke access on Spotify's side too: [spotify.com/account/apps](https://www.spotify.com/account/apps)
   → your app → **Remove access**.
3. You can delete the developer app itself at [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard).
