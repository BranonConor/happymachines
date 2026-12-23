#!/bin/sh
set -eu

# The caller supplies the pinned Node executable via the project launcher.
if [ "$(uname -s)" != "Darwin" ] || [ ! -x /usr/bin/sandbox-exec ]; then
  echo "Claude tool canary requires macOS sandbox-exec; refusing to run." >&2
  exit 1
fi

NODE_BIN=$1
NODE_DIR=$(dirname "$NODE_BIN")
INITIAL_HOME=$(/usr/bin/mktemp -d /tmp/hm-claude-canary-home.XXXXXX)
trap 'rm -rf "$INITIAL_HOME"' EXIT
trap 'exit 1' HUP INT TERM
/usr/bin/env -i PATH="$NODE_DIR:/usr/bin:/bin:/usr/sbin:/sbin" HOME="$INITIAL_HOME" TMPDIR=/tmp \
  HM_ISOLATED_CLAUDE_CANARY=1 /usr/bin/sandbox-exec -p \
  '(version 1) (allow default) (deny network-outbound) (allow network-outbound (remote ip "localhost:*"))' \
  "$NODE_BIN" --import tsx tests/fixtures/claude-tool-canary.mjs
