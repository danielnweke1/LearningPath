#!/bin/bash
# Checks the APIs, then starts LearningPath in the background.
#   ./start.sh                 check, start, open the browser
#   ./start.sh --skip-checks   start even if an API is failing
#   ./start.sh --no-browser    don't open the browser
# Use another port with: PORT=3001 ./start.sh   (and PORT=3001 ./stop.sh)
set -u
cd "$(dirname "$0")" || exit 1
PROJECT="$(pwd -P)"
PORT="${PORT:-3000}"
URL="http://127.0.0.1:$PORT"
LOG="$PROJECT/.run/app.log"
CHECKS=1 BROWSER=1
for arg in "$@"; do
  case "$arg" in
    --skip-checks) CHECKS=0 ;;
    --no-browser) BROWSER=0 ;;
    *) echo "Unknown option: $arg"; sed -n '2,6p' "$0"; exit 2 ;;
  esac
done
# True only for a Next.js server started from this folder.
is_our_app() {
  [ "$(lsof -a -p "$1" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p')" = "$PROJECT" ] &&
    ps -o command= -p "$1" | grep -q "next"
}
open_app() { if [ "$BROWSER" = 1 ] && command -v open >/dev/null; then open "$URL"; fi; }

# 1. Is something already on the port?
pid="$(lsof -nP -tiTCP:"$PORT" -sTCP:LISTEN 2>/dev/null | head -1)"
if [ -n "$pid" ]; then
  if is_our_app "$pid"; then
    echo "Already running at $URL (stop it with ./stop.sh)"; open_app; exit 0
  fi
  echo "Port $PORT is used by another program (process $pid). Try: PORT=3001 ./start.sh"; exit 1
fi

# 2. Node.js and packages
if ! command -v node >/dev/null; then echo "Node.js is not installed. Get it from https://nodejs.org"; exit 1; fi
if ! node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>20||(a===20&&b>=9)?0:1)'; then
  echo "Node.js 20.9 or newer is needed (you have $(node -v))."; exit 1
fi
if [ ! -x node_modules/.bin/next ]; then
  echo "Installing packages (first run only)..."
  npm ci --ignore-scripts --no-fund --no-audit || exit 1
fi

# 3. API checks. Keys are read from .env.local and never printed.
if [ "$CHECKS" = 1 ]; then
  echo "Checking APIs..."
  node - <<'JS'
const fs = require("node:fs");
const env = {};
if (fs.existsSync(".env.local")) {
  for (const line of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
  }
}
// Like Next.js, a variable set in the shell wins over .env.local.
const get = (name) => {
  const v = (process.env[name] ?? env[name] ?? "").trim();
  return /^your_.*_here$/.test(v) ? "" : v;
};
const claude = get("ANTHROPIC_API_KEY"), openai = get("OPENAI_API_KEY"), youtube = get("YOUTUBE_API_KEY");
let failed = false;
const report = (mark, name, text) => console.log(`  [${mark}] ${name}: ${text}`);

async function check(name, url, options) {
  try {
    const res = await fetch(url, { ...options, signal: AbortSignal.timeout(30000) });
    const body = await res.json().catch(() => ({}));
    if (res.ok) return report(" OK ", name, "working");
    failed = true;
    report("FAIL", name, `${res.status} ${body.error?.message ?? res.statusText}`);
  } catch (e) {
    failed = true;
    report("FAIL", name, e.name === "TimeoutError" ? "no reply after 30 seconds" : "could not connect");
  }
}

(async () => {
  const checks = [];
  if (claude) {
    // A tiny real request, because only that also catches missing credit.
    for (const [name, model] of [["Claude Haiku", "claude-haiku-5-5"], ["Claude Sonnet", "claude-sonnet-5-6"]]) {
      checks.push(check(name, "https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": claude, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({ model, max_tokens: 16, messages: [{ role: "user", content: "Say hola." }] }),
      }));
    }
  }
  if (openai) checks.push(check("OpenAI", "https://api.openai.com/v1/models", { headers: { authorization: `Bearer ${openai}` } }));
  if (youtube) {
    checks.push(check("YouTube", "https://www.googleapis.com/youtube/v3/videos?part=id&id=dQw4w9WgXcQ", { headers: { "x-goog-api-key": youtube } }));
  }
  await Promise.all(checks);
  if (!claude && !openai) report("WARN", "AI", "no key in .env.local, so plans will use built-in templates");
  if (!youtube) report("WARN", "YouTube", "no key in .env.local, so video search will be less reliable");
  process.exit(failed ? 1 : 0);
})();
JS
  if [ $? -ne 0 ]; then
    echo "Not started. Fix the problem above, or run: ./start.sh --skip-checks"; exit 1
  fi
fi

# 4. Start, reachable from this computer only
mkdir -p .run
# Older Node 22 releases need this flag to load the Tailwind tooling.
if ! node -e 'process.exit(process.features.require_module?0:1)' && node --experimental-require-module -e 0 2>/dev/null; then
  export NODE_OPTIONS="${NODE_OPTIONS:-} --experimental-require-module"
fi
echo "Starting LearningPath..."
nohup node_modules/.bin/next dev --webpack -H 127.0.0.1 -p "$PORT" >"$LOG" 2>&1 </dev/null &
app=$!
for _ in $(seq 60); do
  if curl -s -o /dev/null -f -m 30 "$URL"; then
    echo "Running at $URL"; echo "Log: $LOG"; echo "Stop it with ./stop.sh"; open_app; exit 0
  fi
  if ! kill -0 "$app" 2>/dev/null; then break; fi
  sleep 1
done
echo "The app did not start. Last lines of the log:"; tail -15 "$LOG"
kill "$app" 2>/dev/null
exit 1
