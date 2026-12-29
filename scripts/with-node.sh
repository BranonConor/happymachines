#!/bin/sh
set -eu

# npm inherits whichever `node` happened to be first on PATH. This launcher
# uses the exact project-pinned runtime from PATH, an explicit override, or nvm.
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
PINNED=$(tr -d '[:space:]' < "$ROOT/.nvmrc")

is_pinned() {
  candidate=$1
  [ -x "$candidate" ] || return 1
  version=$("$candidate" -p 'process.versions.node' 2>/dev/null) || return 1
  [ "$version" = "$PINNED" ]
}

NODE_BIN=
if [ -n "${HAPPY_MACHINES_NODE:-}" ]; then
  if is_pinned "$HAPPY_MACHINES_NODE"; then
    NODE_BIN=$HAPPY_MACHINES_NODE
  else
    echo "HAPPY_MACHINES_NODE must point to Node.js $PINNED; got ${HAPPY_MACHINES_NODE}." >&2
    exit 1
  fi
else
  CURRENT_NODE=$(command -v node 2>/dev/null || true)
  if is_pinned "$CURRENT_NODE"; then
    NODE_BIN=$CURRENT_NODE
  else
    # Find the project runtime even when the current shell has not activated
    # its version manager. This is common in IDE tasks and GUI-launched servers.
    NVM_ROOT=${NVM_DIR:-"$HOME/.nvm"}
    ASDF_ROOT=${ASDF_DATA_DIR:-"$HOME/.asdf"}
    MISE_ROOT=${MISE_DATA_DIR:-"$HOME/.local/share/mise"}
    VOLTA_ROOT=${VOLTA_HOME:-"$HOME/.volta"}
    FNM_ROOT=${FNM_DIR:-"$HOME/.local/share/fnm"}
    NODENV_ROOT=${NODENV_ROOT:-"$HOME/.nodenv"}
    for candidate in \
      "$NVM_ROOT/versions/node/v$PINNED/bin/node" \
      "$ASDF_ROOT/installs/nodejs/$PINNED/bin/node" \
      "$MISE_ROOT/installs/node/$PINNED/bin/node" \
      "$VOLTA_ROOT/tools/image/node/$PINNED/bin/node" \
      "$FNM_ROOT/node-versions/v$PINNED/installation/bin/node" \
      "$HOME/Library/Application Support/fnm/node-versions/v$PINNED/installation/bin/node" \
      "$NODENV_ROOT/versions/$PINNED/bin/node"; do
      if is_pinned "$candidate"; then
        NODE_BIN=$candidate
        break
      fi
    done
  fi
fi

if [ -z "$NODE_BIN" ]; then
  echo "HappyMachines requires Node.js $PINNED, but it is not installed. Install the version listed in .nvmrc with your Node version manager, then run this command again." >&2
  exit 1
fi

NODE_VERSION=$("$NODE_BIN" -p 'process.versions.node')
REQUIRED_NPM=10.9.8

# Keep every version declaration in sync. This catches an accidental edit to
# one pin file before it turns into a confusing machine-specific Node failure.
PIN_CONFIG=$(cd "$ROOT" && "$NODE_BIN" -e '
  const p = require("./package.json");
  process.stdout.write([p.engines?.node, p.volta?.node, p.volta?.npm, p.packageManager].join("\n"));
')
PACKAGE_NODE=$(printf '%s\n' "$PIN_CONFIG" | sed -n '1p')
VOLTA_NODE=$(printf '%s\n' "$PIN_CONFIG" | sed -n '2p')
VOLTA_NPM=$(printf '%s\n' "$PIN_CONFIG" | sed -n '3p')
PACKAGE_MANAGER=$(printf '%s\n' "$PIN_CONFIG" | sed -n '4p')
NODE_VERSION_FILE=$(tr -d '[:space:]' < "$ROOT/.node-version")
ASDF_NODE=$(awk '$1 == "nodejs" { print $2 }' "$ROOT/.tool-versions")
if [ "$PACKAGE_NODE" != "$PINNED" ] || [ "$VOLTA_NODE" != "$PINNED" ] || [ "$NODE_VERSION_FILE" != "$PINNED" ] || [ "$ASDF_NODE" != "$PINNED" ]; then
  echo "Node pin mismatch: .nvmrc=$PINNED, .node-version=$NODE_VERSION_FILE, .tool-versions=$ASDF_NODE, package engines=$PACKAGE_NODE, Volta=$VOLTA_NODE" >&2
  exit 1
fi
if [ "$VOLTA_NPM" != "$REQUIRED_NPM" ] || [ "$PACKAGE_MANAGER" != "npm@$REQUIRED_NPM" ]; then
  echo "npm pin mismatch: expected npm 10.9.8 in packageManager and Volta config" >&2
  exit 1
fi

# Keep child processes (including SDK tools and scripts that invoke `node`)
# on the same runtime as the app. Selecting the parent runtime alone is not
# enough when the machine's global Node is older.
NODE_BIN_DIR=$(dirname "$NODE_BIN")
PATH="$NODE_BIN_DIR:$PATH"
export PATH

# Fail early if PATH still resolves a different runtime. The child server and
# provider tools inherit this exact PATH after this launcher execs them.
PATH_NODE=$(command -v node)
PATH_NODE_VERSION=$("$PATH_NODE" -p 'process.versions.node')
if [ "$PATH_NODE_VERSION" != "$NODE_VERSION" ]; then
  echo "Node runtime mismatch: this project requires $PINNED, but PATH resolves $PATH_NODE_VERSION at $PATH_NODE" >&2
  exit 1
fi
NPM_BIN=$(command -v npm 2>/dev/null || true)
NPM_VERSION=$("$NPM_BIN" --version 2>/dev/null || true)
if [ "$NPM_VERSION" != "$REQUIRED_NPM" ]; then
  echo "HappyMachines requires npm $REQUIRED_NPM, but PATH resolves ${NPM_VERSION:-no npm} at ${NPM_BIN:-no executable}. Run 'nvm install && nvm use' or activate the pinned project toolchain." >&2
  exit 1
fi
command=${1:-}
  [ -n "$command" ] || { echo "Usage: npm run {build|dev|start|typecheck|test|world:new|metrics|doctor}" >&2; exit 2; }
shift

# npm exposes the versions that launched the current lifecycle/script process.
# Report a stale outer shell explicitly: the wrapper can pin Node for app and
# child processes, but cannot change the Node already running npm itself.
NPM_LAUNCHER=${npm_config_user_agent:-${NPM_CONFIG_USER_AGENT:-}}
if [ -n "$NPM_LAUNCHER" ]; then
  LAUNCHER_NPM=$(printf '%s' "$NPM_LAUNCHER" | sed -n 's/.*npm\/\([^ ]*\).*/\1/p')
  LAUNCHER_NODE=$(printf '%s' "$NPM_LAUNCHER" | sed -n 's/.*node\/\([^ ]*\).*/\1/p')
  LAUNCHER_NODE=${LAUNCHER_NODE#v}
  if [ -n "$LAUNCHER_NPM" ] && [ "$LAUNCHER_NPM" != "$REQUIRED_NPM" ]; then
    LAUNCHER_MISMATCH="npm $LAUNCHER_NPM"
  fi
  if [ -n "$LAUNCHER_NODE" ] && [ "$LAUNCHER_NODE" != "$PINNED" ]; then
    LAUNCHER_MISMATCH="${LAUNCHER_MISMATCH:-} Node.js $LAUNCHER_NODE"
  fi
  if [ -n "${LAUNCHER_MISMATCH:-}" ]; then
    if [ "${npm_lifecycle_event:-}" = "preinstall" ]; then
      echo "Install was launched with $LAUNCHER_MISMATCH. Run 'nvm install && nvm use', then retry 'npm install'." >&2
      exit 1
    fi
    if [ "$command" = "check-node" ]; then
      echo "This npm process started with $LAUNCHER_MISMATCH; re-running this check with the pinned project toolchain."
      unset npm_config_user_agent NPM_CONFIG_USER_AGENT
      exec "$NPM_BIN" run node:check
    fi
    echo "Re-running this command with the pinned project toolchain (npm $REQUIRED_NPM, Node.js $PINNED)."
    unset npm_config_user_agent NPM_CONFIG_USER_AGENT
    exec "$NPM_BIN" run "$command" -- "$@"
  fi
fi
echo "Using Node.js $NODE_VERSION and npm $NPM_VERSION (also used by child processes)"

cd "$ROOT"
generate_character_packs() {
  "$NODE_BIN" scripts/generate-character-packs.mjs
}
generate_sprite_catalog() {
  "$NODE_BIN" scripts/generate-sprite-catalog.mjs
}
validate_world() {
  "$NODE_BIN" scripts/generate-sprite-catalog.mjs --check
  "$NODE_BIN" scripts/generate-character-packs.mjs --check
  "$NODE_BIN" --import tsx scripts/validate-character-assets.mjs
  "$NODE_BIN" --import tsx -e 'Promise.all([
    import("./agent-inc/game/environment-content.ts"),
    import("./agent-inc/game/asset-registry.ts"),
    import("./agent-inc/game/environment-packs.ts"),
    import("./agent-inc/game/character-content.ts"),
    import("node:fs/promises")
  ]).then(async ([content, assets, packs, characters, fs]) => {
    const { LIVE_OFFICE_ENVIRONMENT, loadEnvironmentDefinition, validateEnvironmentDefinition, validateWorldObjectCatalog, WORKSTATION_ROTATION_FIXTURE, validateEnvironmentAssetReferences } = content;
    const { loadEnvironmentPackManifest } = packs;
    const { ENVIRONMENT_ASSET_REGISTRY } = assets;
    const { COWORKER_APPEARANCE_PACK, COWORKER_DEFINITION_PACK, CHARACTER_APPEARANCE_PACKS, CHARACTER_DEFINITION_PACKS } = characters;
    validateEnvironmentDefinition(LIVE_OFFICE_ENVIRONMENT);
    validateWorldObjectCatalog();
    validateEnvironmentDefinition(WORKSTATION_ROTATION_FIXTURE);
    validateEnvironmentAssetReferences(LIVE_OFFICE_ENVIRONMENT, ENVIRONMENT_ASSET_REGISTRY);
    validateEnvironmentAssetReferences(WORKSTATION_ROTATION_FIXTURE, ENVIRONMENT_ASSET_REGISTRY);
    const roomWithoutContextStation = loadEnvironmentDefinition({ ...LIVE_OFFICE_ENVIRONMENT, contextStation: null });
    validateEnvironmentDefinition(roomWithoutContextStation);
    validateEnvironmentAssetReferences(roomWithoutContextStation, ENVIRONMENT_ASSET_REGISTRY);
    const catalogFixture = { ...LIVE_OFFICE_ENVIRONMENT, spritePlacements: [{ id: "catalog-fixture",
      assetId: "modern-sleek-monitor-01", source: "catalog", position: [0, 0, 0], size: [1, 1] }] };
    validateEnvironmentDefinition(catalogFixture);
    validateEnvironmentAssetReferences(catalogFixture, ENVIRONMENT_ASSET_REGISTRY);
    const candidateFixture = { ...catalogFixture, spritePlacements: [{ ...catalogFixture.spritePlacements[0], assetId: "pencil-cup" }] };
    let reviewCandidateRejected = false;
    try { validateEnvironmentAssetReferences(candidateFixture, ENVIRONMENT_ASSET_REGISTRY); }
    catch (error) { reviewCandidateRejected = error?.path === "spritePlacements[catalog-fixture].assetId"; }
    if (!reviewCandidateRejected) throw new Error("A review-candidate sprite must not be accepted as live room content.");
    const files = (await fs.readdir("./agent-inc/game/environments")).filter(file => file.endsWith(".json")).sort();
    const sources = await Promise.all(files.map(async file => ({
      fileName: file,
      content: JSON.parse(await fs.readFile(`./agent-inc/game/environments/${file}`, "utf8"))
    })));
    const manifest = await fs.readFile("./agent-inc/game/world-content-manifest.json", "utf8");
    const roomCatalog = loadEnvironmentPackManifest(manifest, sources);
    const definitions = roomCatalog.definitions;
    const characterCount = CHARACTER_DEFINITION_PACKS.reduce((total, pack) => total + pack.characters.length, 0);
    const appearanceCount = CHARACTER_APPEARANCE_PACKS.reduce((total, pack) => total + pack.appearances.length, 0);
    console.log(`Validated ${LIVE_OFFICE_ENVIRONMENT.desks.length} live-office placements, rotated workstation fixture, optional game context-station fixture, ${CHARACTER_DEFINITION_PACKS.length} character pack(s) / ${characterCount} character contract(s) (default ${COWORKER_DEFINITION_PACK.id}), ${CHARACTER_APPEARANCE_PACKS.length} appearance pack(s) / ${appearanceCount} look(s) (legacy order begins with ${COWORKER_APPEARANCE_PACK.id}), and ${definitions.length} JSON room pack(s): ${definitions.map(pack => pack.name).join(", ")}.`);
  });'
}

case "$command" in
  check-node)
    echo "Node executable: $PATH_NODE"
    echo "npm executable: $NPM_BIN"
    echo "npm version: $NPM_VERSION"
    ;;
  doctor)
    exec "$NODE_BIN" scripts/doctor.mjs "$@"
    ;;
  test-claude-canary)
    exec sh scripts/run-claude-tool-canary.sh "$NODE_BIN"
    ;;
  test-byom-canary)
    exec sh scripts/run-byom-canary.sh "$NODE_BIN"
    ;;
  build)
    validate_world
    exec "$NODE_BIN" node_modules/vite/bin/vite.js build "$@"
    ;;
  validate-world)
    validate_world
    ;;
  world-generate)
    generate_sprite_catalog
    generate_character_packs
    ;;
  world-new)
    exec "$NODE_BIN" --import tsx scripts/create-environment.mjs "$@"
    ;;
  world-asset-candidate)
    exec "$NODE_BIN" scripts/create-sprite-candidate.mjs "$@"
    ;;
  world-asset-approve)
    exec "$NODE_BIN" scripts/approve-sprite-candidate.mjs "$@"
    ;;
  world-character-asset-approve)
    exec "$NODE_BIN" scripts/approve-character-sheet-candidate.mjs "$@"
    ;;
  repo-map)
    exec "$NODE_BIN" scripts/repo-map.mjs "$@"
    ;;
  metrics)
    exec "$NODE_BIN" scripts/harness-metrics.mjs "$@"
    ;;
  dev)
    generate_sprite_catalog
    generate_character_packs
    validate_world
    "$NODE_BIN" node_modules/vite/bin/vite.js build
    exec "$NODE_BIN" --import tsx server/main.ts "$@"
    ;;
  start)
    generate_sprite_catalog
    generate_character_packs
    exec "$NODE_BIN" --import tsx server/main.ts "$@"
    ;;
  typecheck)
    validate_world
    exec "$NODE_BIN" node_modules/typescript/bin/tsc --noEmit "$@"
    ;;
  test-unit)
    # These focused suites do not import the generated world/character catalogs.
    exec "$NODE_BIN" --import tsx --test tests/providers.test.ts tests/team-delegation.test.ts tests/delegation-retry.test.ts
    ;;
  test)
    generate_sprite_catalog
    generate_character_packs
    if [ "$#" -gt 0 ]; then
      exec "$NODE_BIN" --import tsx --test "$@"
    fi
    exec "$NODE_BIN" --import tsx --test tests/*.test.ts tests/*.test.tsx "$@"
    ;;
  *)
    echo "Unknown HappyMachines command: $command" >&2
    exit 2
    ;;
esac
