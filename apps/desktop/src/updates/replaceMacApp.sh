# Puts a downloaded Chitti in place of the running one, and brings the old one back if the new one
# does not start. It outlives the app that started it. It only moves and copies: MacAppReplacement
# removes what is left over once an app has started.
#
#   $1 process to wait for   $2 the app            $3 the new app       $4 where the old app is kept
#   $5 data folder           $6 where data is kept $7 file that says a new version is on trial
#   the rest: options for `open`, so the app keeps the home folder it was started with
set -u
pid=$1 app=$2 next=$3 previous=$4 data=$5 kept=$6 trial=$7
shift 7

keep_data() {
  mkdir -p "$kept/new" && chmod 700 "$kept" || return 1
  for file in "$data"/*.sqlite* "$data"/*.json; do
    [ -f "$file" ] || continue
    # A clone takes no room and no time. Disks that cannot clone get an ordinary copy.
    cp -cp "$file" "$kept/" 2>/dev/null || cp -p "$file" "$kept/" || return 1
  done
}

put_data_back() {
  # The new version's leftovers must not be read together with the old database.
  for file in "$data"/*.sqlite*; do
    [ ! -f "$file" ] || mv -f "$file" "$kept/new/" || return 1
  done
  for file in "$kept"/*; do
    [ ! -f "$file" ] || mv -f "$file" "$data/" || return 1
  done
}

swap() {
  mv "$app" "$previous" || return 1
  mv "$next" "$app" && return 0
  mv "$previous" "$app"
  return 1
}

waited=0
while kill -0 "$pid" 2>/dev/null; do
  [ "$waited" -lt 240 ] || exit 1
  sleep 0.25
  waited=$((waited + 1))
done

if ! keep_data || ! swap; then
  open "$app" "$@" --args --update-undone
  exit 1
fi

printf '%s' "$$" >"$trial"
open -W "$app" "$@" --args --update-trial &
opened=$!
# The new app removes the file once it has started. If it closes first, it did not start.
while [ -e "$trial" ] && kill -0 "$opened" 2>/dev/null; do sleep 0.5; done
if [ "$(cat "$trial" 2>/dev/null)" != "$$" ]; then
  kill "$opened" 2>/dev/null
  exit 0
fi

if mv "$app" "$next" && mv "$previous" "$app"; then
  # Under another name, a copy that could not be put back is never cleared away.
  put_data_back || mv "$kept" "$kept-saved"
fi
: >"$trial"
open "$app" "$@" --args --update-undone
