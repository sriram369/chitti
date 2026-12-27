#!/bin/sh
# Installs the Chitti app on a Mac, or replaces it with the latest release:
#
#   curl -fsSL https://github.com/sriram369/chitti/releases/latest/download/install-mac.sh | sh
#
# A browser marks what it downloads, and macOS blocks a marked app that Apple has not checked.
# curl leaves no mark, so the app opens at once. The checksum below stands in for that check:
# it proves the file is the one the release lists, not that Apple has looked at it.
#
# Environment:
#   CHITTI_APP_DIR       where the app goes (default: /Applications, or ~/Applications without admin rights)
#   CHITTI_DOWNLOAD_URL  where the release's files are (default: the latest release on GitHub)
#   CHITTI_NO_OPEN       set to leave the app closed afterwards
set -eu

fail() {
  printf '\nCould not install Chitti: %s\n' "$1" >&2
  exit 1
}

cleanup() {
  [ -z "$mounted" ] || hdiutil detach -quiet -force "$work/image" || true
  [ -z "$fresh" ] || rm -rf "$fresh"
  rm -rf "$work"
}

# In a function, so a download of this script that breaks off runs nothing.
main() {
  [ "$(uname -s)" = Darwin ] || fail "this script is for Macs."
  url="${CHITTI_DOWNLOAD_URL:-https://github.com/sriram369/chitti/releases/latest/download}"
  # Not `uname -m`, which says x86_64 in a terminal that runs under Rosetta.
  if [ "$(sysctl -n hw.optional.arm64 2>/dev/null)" = 1 ]; then arch=arm64; else arch=x64; fi

  if [ -n "${CHITTI_APP_DIR:-}" ]; then
    folder="$CHITTI_APP_DIR"
  elif [ -w /Applications ]; then
    folder=/Applications
  else
    folder="$HOME/Applications"
  fi
  mkdir -p "$folder"
  app="$folder/Chitti.app"
  ! pgrep -qf "^$app/Contents/MacOS/Chitti" || fail "it is open. Quit Chitti, then run this again."

  work="$(mktemp -d)" mounted="" fresh=""
  trap cleanup EXIT
  trap 'exit 1' HUP INT TERM

  curl -fsSL --retry 3 "$url/SHA256SUMS" -o "$work/sums" || fail "the release could not be found."
  line="$(grep -E " [ *]Chitti-[0-9][0-9A-Za-z.-]*-$arch\.dmg\$" "$work/sums")" ||
    fail "the release has no file for this Mac ($arch)."
  file="Chitti-${line##*Chitti-}"

  printf 'Downloading %s\n' "$file"
  curl -fL --progress-bar --retry 3 "$url/$file" -o "$work/$file" || fail "the download broke off."
  [ "$(shasum -a 256 "$work/$file" | cut -d ' ' -f 1)" = "${line%% *}" ] ||
    fail "the file is not the one the release lists. Try again later."

  mkdir "$work/image"
  hdiutil attach -quiet -nobrowse -readonly -mountpoint "$work/image" "$work/$file" ||
    fail "the file could not be opened."
  mounted=1
  # Copied next to the old app first, so a full disk leaves the old one working.
  fresh="$folder/.Chitti-$$.app"
  ditto "$work/image/Chitti.app" "$fresh" || fail "the app could not be copied to $folder."
  codesign --verify --deep --strict "$fresh" 2>/dev/null || fail "the app is damaged."
  if [ -e "$app" ]; then mv "$app" "$work/old.app"; fi
  if ! mv "$fresh" "$app"; then
    [ ! -e "$work/old.app" ] || mv "$work/old.app" "$app"
    fail "the app could not be put in $folder."
  fi
  fresh=""

  printf 'Chitti is in %s\n' "$folder"
  [ -n "${CHITTI_NO_OPEN:-}" ] || open "$app"
}

main
