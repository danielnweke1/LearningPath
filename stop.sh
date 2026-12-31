#!/bin/bash
# Stops LearningPath. Only touches a server started from this folder.
#   ./stop.sh      (or PORT=3001 ./stop.sh)
set -u
cd "$(dirname "$0")" || exit 1
PROJECT="$(pwd -P)"
PORT="${PORT:-3000}"
# True only for a Next.js server started from this folder.
is_our_app() {
  [ "$(lsof -a -p "$1" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p')" = "$PROJECT" ] &&
    ps -o command= -p "$1" | grep -q "next"
}
listener() { lsof -nP -tiTCP:"$PORT" -sTCP:LISTEN 2>/dev/null | head -1; }

pid="$(listener)"
if [ -z "$pid" ]; then echo "LearningPath is not running on port $PORT."; exit 0; fi
if ! is_our_app "$pid"; then
  echo "Port $PORT is used by another program (process $pid), so nothing was stopped."; exit 1
fi

kill "$pid" 2>/dev/null
for _ in $(seq 20); do
  if ! kill -0 "$pid" 2>/dev/null; then echo "LearningPath stopped."; exit 0; fi
  sleep 0.5
done
kill -9 "$pid" 2>/dev/null
echo "LearningPath stopped (it had to be forced)."
