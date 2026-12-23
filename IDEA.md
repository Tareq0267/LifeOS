# Ideas

## YouTube "Connect" — cross-device now-playing sync

Goal: replicate Spotify Connect for YouTube. Watch a video on the phone, have the
laptop dashboard know what's playing and at what timestamp — a "YOUTUBE" panel
next to MUSIC, and eventually resume playback across devices.

**Why not the YouTube API:** there's no public API for "what's currently playing
on this device." Spotify Connect is unusual in exposing that. YouTube's own
continue-watching feature (phone -> desktop web mini-player) is real but lives
entirely inside YouTube's own UI with no API access.

**The actual mechanism:** Android publishes a system-wide media session (the same
data behind lock-screen controls) for whatever app is playing media, YouTube
included. Reading that via `MediaSessionManager` (needs notification-access
permission) is how every real project in this space does it.

**Prior art found:**
- [air-relay](https://github.com/tachyons/air-relay/pull/14) — Android
  `MediaSessionManager` listener forwards playback state to a macOS menu-bar
  widget. Closest match: small standalone project, not a whole desktop-env
  framework. Best candidate to adapt — swap its macOS relay target for a POST
  to our own `dash.js`.
- [KDE Connect / GSConnect](https://github.com/GSConnect/gnome-shell-extension-gsconnect/wiki/Features) —
  most mature/hardened implementation of reading Android's media session and
  exposing it as MPRIS, but the desktop side is GNOME/KDE-only, doesn't port to
  Windows without serious work.
- [YouTube ContinueOn](https://chromewebstore.google.com/detail/youtube-continueon/mhcjapbkgbhinjdeihhejmalpjbphnhp) —
  QR-code handoff (video + timestamp). Manual, not a live sync.

**Recommended path:**
1. Prototype fast with Tasker (or MacroDroid) using a now-playing/media-utility
   plugin: read the active media session, HTTP POST `{title, positionMs,
   durationMs, playing, app}` to a new `dash.js` endpoint on a timer. Proves the
   data and update cadence are good enough, zero custom Android code.
2. If that works, build a small dedicated Android app modeled on air-relay's
   listener (more reliable than an automation app fighting battery
   optimization), still POSTing to the same endpoint.
3. Server: `dash.js` needs to accept pushes from the phone, which means binding
   beyond `127.0.0.1` (LAN or Tailscale IP) and a shared-secret header on that
   one write endpoint, since it's no longer purely local-loopback like
   everything else.
4. Client: a YOUTUBE panel mirroring MUSIC's now-playing layout (art/title/
   progress bar), fed by whatever the phone last pushed.

Not started — revisit when there's time to prototype step 1.
