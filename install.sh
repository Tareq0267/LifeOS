#!/bin/sh
# LIFE.OS installer for macOS and Linux.
#
#   curl -fsSL https://raw.githubusercontent.com/Tareq0267/LifeOS/main/install.sh | sh
#
# Installs into ~/LIFE.OS (set LIFEOS_DIR to change it), then runs the setup.
# Run it again to update: your .env, config.json and data/ are never touched.
set -e

REPO="${LIFEOS_REPO:-Tareq0267/LifeOS}"
BRANCH="${LIFEOS_BRANCH:-main}"
DIR="${LIFEOS_DIR:-$HOME/LIFE.OS}"

say() { printf '%s\n' "$*"; }
die() { printf 'error: %s\n' "$*" >&2; exit 1; }

# ── Node 18.17+ ──
command -v node >/dev/null 2>&1 || die "LIFE.OS needs Node.js 18.17 or newer — get it from https://nodejs.org (or: brew install node / your package manager), then run this again"
node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>18||(a===18&&b>=17)?0:1)' \
  || die "Node $(node -v) is too old — LIFE.OS needs 18.17 or newer (https://nodejs.org)"

# ── get or update the code ──
if [ -d "$DIR/.git" ]; then
  say "updating $DIR"
  git -C "$DIR" pull --ff-only
elif command -v git >/dev/null 2>&1 && [ ! -e "$DIR" ]; then
  say "downloading LIFE.OS into $DIR"
  git clone --depth 1 --branch "$BRANCH" "https://github.com/$REPO.git" "$DIR"
else
  # no git (or an existing download without it): fetch the tarball and copy it over,
  # keeping your own files
  command -v curl >/dev/null 2>&1 || die "needs git or curl to download"
  say "downloading LIFE.OS into $DIR"
  TMP="$(mktemp -d)"
  trap 'rm -rf "$TMP"' EXIT
  curl -fsSL "https://github.com/$REPO/archive/refs/heads/$BRANCH.tar.gz" | tar -xz -C "$TMP"
  SRC="$(find "$TMP" -mindepth 1 -maxdepth 1 -type d | head -n 1)"
  mkdir -p "$DIR"
  rm -rf "$SRC/data" "$SRC/.env" "$SRC/config.json"
  cp -R "$SRC/." "$DIR/"
fi

chmod +x "$DIR/lifeos.sh" 2>/dev/null || true

# ── setup (reads answers from the terminal even when this script is piped into sh) ──
cd "$DIR"
if [ -r /dev/tty ]; then node scripts/setup.js < /dev/tty; else node scripts/setup.js --yes; fi
