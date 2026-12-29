#!/bin/sh
set -eu

if [ "$(uname -s)" != "Darwin" ] || [ ! -x /usr/bin/sandbox-exec ]; then
  echo "BYOM canary requires macOS sandbox-exec; refusing to run." >&2
  exit 1
fi

NODE_BIN=$1
NODE_DIR=$(dirname "$NODE_BIN")
INITIAL_HOME=$(/usr/bin/mktemp -d /tmp/hm-byom-canary-home.XXXXXX)
trap 'rmdir "$INITIAL_HOME"' EXIT
trap 'exit 1' HUP INT TERM
/usr/bin/env -i PATH="$NODE_DIR:/usr/bin:/bin:/usr/sbin:/sbin" HOME="$INITIAL_HOME" TMPDIR=/tmp \
  HM_BYOM_SUPERVISOR=1 "$NODE_BIN" --import tsx tests/fixtures/byom-canary-supervisor.mjs
