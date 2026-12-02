#!/bin/bash
# Runs one Kiro CLI build step headless in this repo.
#   scripts/kiro-run.sh <log-file> "<prompt>"         start a fresh session (steering + spec load automatically)
#   RESUME=1 scripts/kiro-run.sh <log-file> "<prompt>" continue the most recent session
# If the Kiro service throttles a long run, it waits and resumes the same session (up to 4 times).
set -u
LOG=$1; PROMPT=$2
cd "$(dirname "$0")/.."
K=${KIRO:-$HOME/.local/bin/kiro-cli}
ARGS=(chat --no-interactive --trust-workspace --trust-tools=@builtin)
if [ "${RESUME:-}" = 1 ]; then "$K" "${ARGS[@]}" -r "$PROMPT" > "$LOG" 2>&1; else "$K" "${ARGS[@]}" "$PROMPT" > "$LOG" 2>&1; fi
for i in 1 2 3 4; do
  tail -3 "$LOG" | grep -q "throttled" || break
  cat "$LOG" >> "$LOG.all"; echo "--- throttled, resuming ($i)" >> "$LOG.all"
  sleep $((60 * i))
  "$K" "${ARGS[@]}" -r "You were throttled. Continue exactly where you stopped on the same task." > "$LOG" 2>&1
done
cat "$LOG" >> "$LOG.all"
tail -15 "$LOG"
