# zsh functions

Personal zsh functions for WSO2 API Manager / Identity Server pack management,
support branch workflows, and local dev environments.

## Installation

These files are plain zsh function definitions (one function per file, `kube.zsh`,
`tokens.zsh` and `newbranch` are exceptions — see below). They're wired up in
`~/.zshrc`:

```zsh
fpath=(~/.zsh/functions $fpath)
autoload -U ~/.zsh/functions/*(:t)

# Explicitly sourced because they define more than one function, or need to
# run immediately (e.g. to register a compdef):
source ~/.zsh/functions/tokens.zsh
source ~/.zsh/functions/kube.zsh
source ~/.zsh/functions/newbranch
```

Everything else (`freshPack`, `patch-apim`, `restart-gateway`, etc.) is picked
up lazily via `autoload` — no explicit `source` needed, as long as the
filename matches the function name.

To add a new function: drop a file named exactly like the function into this
directory. If it defines a single function, `autoload` picks it up
automatically on next shell start. If it defines multiple functions (like
`tokens.zsh`) or needs to run top-level code at shell startup (like
`newbranch`'s `compdef`), add an explicit `source` line to `.zshrc`.

## Prerequisites

### WSO2 update tool credentials (Keychain)

`freshPack`, `freshPackDs`, `freshISPack`, `checkManualFiles`,
`checkManualFilesDs`, `originalPack`, `updatePack` and `updatePackDs` all
shell out to WSO2's `wso2update_darwin` / `wso2update_darwin_arm64` tool,
which needs your WSO2 update credentials. These are read from macOS Keychain,
not prompted for — save them once:

```zsh
security add-generic-password -a "dinethh@wso2.com" -s "wso2-update" -w "YOUR_PASSWORD"
```

The account defaults to `dinethh@wso2.com`, overridable per-shell via
`APIM_EMAIL`.

### Environment variables (optional overrides)

| Variable | Default | Used by |
|---|---|---|
| `APIM_EMAIL` | `dinethh@wso2.com` | all functions that run the update tool |
| `APIM_ORIGINAL_DIR` | `/Users/dineth/Code/APIM-packs-original` | `originalPack` |
| `APIM_PATCHES_DIR` | `/Users/dineth/Code/APIM-packs-patches` | `originalPack` |
| `GO_BUILD_PARALLELISM` | `6` | `restart-gateway --hard` |

### Expected folder structure

All the pack-management functions assume a fixed layout under
`/Users/dineth/Code/`. Paths are hardcoded (not derived from `$PWD`) except
where a function checks it's being run from a specific directory.

```
/Users/dineth/Code/
├── APIM-packs-original/
│   ├── wso2am-<version>.zip                  # pristine, untouched packs (source for originalPack)
│   └── wso2apip-<product>-<version>.zip      # pristine APIP packs
├── APIM-packs-patches/
│   ├── wso2am-<version>.zip                  # working copy zips (freshPack/updatePack unzip+rezip these)
│   ├── wso2am-<version>/                     # unzipped pack (created/replaced by freshPack)
│   ├── wso2apip-<product>-<version>.zip      # API Platform packs (freshPack apip-*)
│   ├── wso2apip-<product>-<version>/
│   ├── wso2is-<version>.zip
│   ├── wso2is-<version>/
│   ├── backups/
│   │   └── wso2am-<version>-<name>.zip        # backupPack snapshots
│   └── Distributed-Setup/
│       └── <major.minor>/                     # e.g. 4.7 (VERSION with the patch component stripped)
│           ├── wso2am-acp-<version>.zip
│           ├── wso2am-tm-<version>.zip
│           └── wso2am-universal-gw-<version>.zip
├── apim-distributed-dev-setup/
│   └── components/                            # target for `freshPackDs --prep` (acp/tm/gw, version-suffix stripped)
├── is-km-stuff/
│   └── wso2is.notification.event.handlers-<jar_version>.jar   # required by configureIS7
├── apictls/
│   └── apictl-<version>*.tar.gz                # source tarballs for switch-apictl
├── apictl/                                      # switch-apictl's extraction target
├── gateway-controllers/
│   └── policies/<folder>/                       # source for movePolicy
├── api-platform/
│   └── gateway/                                 # restart-gateway's docker-compose project; dev-policies/<folder> is movePolicy's default destination
├── wso2-support/
│   └── support-api-platform/
│       └── gateway/                             # restart-gateway -s / movePolicy -s target
└── product-apim/
    └── all-in-one-apim/modules/distribution/product/target/
        └── wso2am-4.7.0-SNAPSHOT.zip            # freshPackMaster's local build output
```

Other requirements:
- `git`, `unzip`/`zip`, `keytool` (JDK), `kubectl`, `jq`, `docker compose`, and
  `apictl` on `$PATH` depending on which functions you use.
- A `git` remote named `upstream` with `support-<N>.x-full` branches, for
  `newbranch`.
- `docker compose` project files (`docker-compose.yaml`, `scripts/setup.sh`)
  present in the gateway dirs above, for `restart-gateway`.

## Functions

### Pack management (WSO2 APIM / IS)

#### `freshPack [apim|apip-gw|apip-aigw|apip-ap|apip-aiw] <version> [--staging]`
Unzips the product's pack zip in `APIM-packs-patches/` (wiping any existing
unzipped copy), runs the WSO2 update tool against it (running
`update_tool_setup.sh` first if the binary isn't shipped), handles the
tool's own self-update, and `cd`s into the pack's `bin/`. With `--staging`,
re-runs the tool a second time against the `TESTING` update level after a
successful normal run.

The product type is optional and defaults to `apim`, so `freshPack 4.7.0`
still works:

| Type | Zip |
|---|---|
| `apim` (default) | `wso2am-<version>.zip` (≥4.6.0 uses `wso2update_darwin_arm64`, older uses `wso2update_darwin`) |
| `apip-gw` | `wso2apip-api-gateway-<version>.zip` |
| `apip-aigw` | `wso2apip-ai-gateway-<version>.zip` |
| `apip-ap` | `wso2apip-api-portal-<version>.zip` |
| `apip-aiw` | `wso2apip-ai-workspace-<version>.zip` |

APIP packs use `wso2update_darwin_arm64`. The product-type → pack-name
mapping lives in the `wso2PackName` helper, shared by `freshPack`,
`checkManualFiles`, `updatePack` and `originalPack`.

#### `freshPackDs <version> [--staging] [--prep]`
Same as `freshPack` but for the three distributed-setup packs (`acp`, `tm`,
`gw`) under `Distributed-Setup/<major.minor>/`. Unzips and preps all three in
parallel, then runs the update tool for `acp` first alone (to resolve any
tool self-update safely against the shared `~/.wso2-updates` cache), copies
its now-current tool binary to `tm`/`gw`, then runs those two in parallel with
live prefixed log streaming. `--prep` additionally empties
`apim-distributed-dev-setup/components/` (keeping `.gitkeep`) and then copies
the three updated packs (version suffix stripped) into it.

#### `freshISPack <version>`
Unzips `wso2is-<version>.zip` in `APIM-packs-patches/` and runs
`wso2update_darwin` against it.

#### `originalPack [apim|apip-gw|apip-aigw|apip-ap|apip-aiw] <version>`
Copies the product's pack zip (same optional product type as `freshPack`,
defaulting to `apim`) from `APIM-packs-original/` into
`APIM-packs-patches/`, unzips it fresh, and runs the update tool — i.e. reset
a patched pack back to a clean base before re-patching. Uses
`APIM_ORIGINAL_DIR` / `APIM_PATCHES_DIR` if set.

#### `freshPackMaster`
Copies the locally built `wso2am-4.7.0-SNAPSHOT.zip` from a
`product-apim` Maven build output directory into `APIM-packs-patches/`,
unzips it, and `cd`s into `bin/`. Filename/version is hardcoded.

#### `updatePack [apim|apip-gw|apip-aigw|apip-ap|apip-aiw] <version>`
Runs `freshPack` (same optional product type, defaulting to `apim`), then
re-zips the resulting pack directory back into its zip in
`APIM-packs-patches/` (replacing the original).

#### `updatePackDs <version>`
Same as `updatePack` but for the distributed setup: runs `freshPackDs`, then
re-zips all three (`acp`/`tm`/`gw`) packs in place.

#### `checkManualFiles [apim|apip-gw|apip-aigw|apip-ap|apip-aiw] <version>`
Runs `freshPack` (same optional product type, defaulting to `apim`), then interactively prompts for a list of file paths
(relative to the pack root) that are manually maintained and shouldn't
silently change when the update tool runs at the `TESTING` staging level.
Snapshots those files, runs the update tool against `TESTING`, then diffs
before/after and reports which manually tracked files changed.

#### `checkManualFilesDs <version>`
Same idea as `checkManualFiles`, but checks the given paths across all three
distributed-setup packs (`acp`/`tm`/`gw`) at once. A path only needs to exist
in at least one component: it's snapshotted and diffed only in the components
that have it (e.g. gateway-only config in `gw`), and rejected only if it's
missing from all three.

#### `checkUpdateJars [-v] <issue-url | issue-number>`
Fetches an update-tracking issue's description with `gh` (a bare number
assumes `wso2-enterprise/wso2-apim-internal`), then prompts for a pack path
(Enter = the current directory is the pack's `bin`). Checks every `.jar` listed
under each U2 update's `Added:` / `Modified:` / `Removed:` section against the
pack: added and modified jars must be there, and removed jars must be gone. It
also flags jars found at a different path or in a different version. Parsing
copes with messy descriptions: markdown/bold headers, any bullet style or none,
inline comma lists, `<PRODUCT_HOME>/`-style prefixes and Windows paths. Jars
listed outside a section are reported as warnings, not dropped. `-v` prints the
parsed list. Returns non-zero if any check fails.

#### `closePatchIssue [-y] [--force] <issue-number | issue-url> [--public <PR link>...]`
Fetches a patch-tracking issue with `gh` (a bare number assumes
`wso2-enterprise/wso2-apim-internal`) and fills the closure grid: **U2 No.**
(from the `wso2updatecreator` bot's `UMT Entry` comment), **U2 Status** (✅
Released + update level if the bot posted the release comment, else ⏳
Pending), **U2 PR** (every `wso2-support` PR linked in the issue text or cross-referenced in its timeline) and
**Master Fix** (the links given to `--public`). Prints the table, asks for
confirmation (skip with `-y`), posts it as a comment and closes the issue.
`--public N/A` means no public fix. Before closing, the issue is labelled
`Resolution/Released in Public` (PR links) or `Resolution/Released N/A in
public` (`N/A`). Without `--public`, the comment is still posted, but the
issue is not labelled or closed. Refuses to post if the U2 isn't released unless `--force` is
given. Setting
`CLOSE_PATCH_ISSUE_JSON_FILE` tests against saved `gh issue view --json
title,state,body,comments` output as a dry run.

#### `createUpdates [-y] [--dry-run] [--deduce <original issue>]`
Creates Proactive UMT updates for `wso2am` from GitHub, one issue per APIM
version. Prompts for `version → issue` pairs (a bare number assumes
`wso2-enterprise/wso2-apim-internal`; blank version to finish), then — once,
shared by every issue — the issue type (Bug / Improvement / Feature), whether
it's a security fix (asks for the Security Internal Git issue URL, required;
else the public issue URL, optional — blank omits it) and the best-case ETA
(must be a Thursday; most likely = +1 week, worst = +3 weeks). Each issue is
checked with `gh`: issues that already carry a `umt/state/*` label (an update
exists) are skipped. Prints the plan, asks for confirmation (skip with `-y`)
and comments on each issue:

```
/umt create --product wso2am 4.5.0 --type Bug --proactive --eta 2026-11-26,2026-12-03,2026-12-17 --public-issue <url>
```

(`--security-issue <url>` instead of `--public-issue` for security fixes.)
`--dry-run` prints the comments without posting.

`--deduce <original issue>` reads the original issue instead of asking for the
pairs: every cross-referenced `[ForwardPort][x.y.z]` issue whose project
board Status (e.g. *APIM Patches*) is **Open**, **In Progress** or **PR Sent** becomes a
`version → issue` pair (issues on no project count if they're open; others are
listed as ignored). Sorted by version, and accepted with Enter (`n` falls back to manual entry). It also
pre-fills the security answer (`Type/Security` label or a
`security-internals` link), the Security Internal URL and the public issue
URL (`Public Git Issue :` line or a `github.com/wso2/*/issues/N` link) from
the body and comments — Enter accepts, or edit them in place. See the UMT
[developer guide](https://github.com/wso2-enterprise/updates-creation/blob/1.x.x/updates-orchestrator/docs/developer-guide.md).
Reading the Status needs the `read:project` scope on the `gh` token
(`gh auth refresh -s read:project`); without it, it falls back to open/closed.

#### `backupPack <name>` / `backupPack -r <name>`
Must be run from inside `APIM-packs-patches/wso2am-<version>/bin` (or a
`wso2apip-<product>-<version>/bin`). Zips the whole pack directory to
`APIM-packs-patches/backups/<pack>-<name>.zip`
(refuses to overwrite an existing backup of the same name). `-r` restores a
named backup over the current pack directory.

#### `patch-apim [-t] <version> <file...>`
Deploys built `.jar`/`.war` artifacts into
`APIM-packs-patches/wso2am-<version>/repository/components/...`. `.jar` files
go to `dropins/` by default (removing any matching old JAR from `plugins/`
first); with `-t`, directly replaces the matching JAR in `plugins/` in place
instead. `.war` files are deployed to `webapps/`, removing any previously
unpacked directory of the same name.

#### `configureIS7 <is_version> <am_version>`
One-time wiring between a WSO2 IS and APIM pack pair in
`APIM-packs-patches/`: appends OAuth/event-listener config to IS's
`deployment.toml`, copies the IS notification event-handler JAR (from
`is-km-stuff/`, version selected by IS version) into IS's `dropins/`, and
exchanges TLS certificates so each product trusts the other
(`wso2carbon` keystore/truststore in both directions).

Pass `--DS` to wire IS against the distributed setup (ACP/TM/GW in
`apim-distributed-dev-setup/components`) instead of the all-in-one AM pack. In
that mode the script also sets IS's port offset to 3 (9446) and imports the IS
cert into the ACP, TM and gateway truststores.

**Running APIM on 9443 and IS on 9444** (all-in-one, no `--DS`): the script
never sets a port offset in this mode, so IS would start on 9443 and clash with
APIM. Run the script, then give IS an offset of 1:

```
configureIS7 7.1.0 4.5.0        # <is_version> <am_version>
```

Then in `wso2is-<is_version>/repository/conf/deployment.toml` add:

```toml
[server]
offset = 1
```

- The notification endpoint the script writes
  (`https://localhost:9443/internal/data/v1/notify`) already points at APIM on
  9443, so it needs no change.
- Start APIM, then IS. When you register IS as a Key Manager in the Admin
  portal, use the 9444 URLs (e.g. `https://localhost:9444/oauth2/token`).
- The script is safe to re-run. It skips the `deployment.toml` append if the
  block is already there and replaces the cert aliases.

### Git / branch workflow

#### `newbranch [-f] <issue_number> <branch_number>`
Fetches `upstream`, then creates/checks out
`support-<branch_number>.x-full.<issue_number>` from
`upstream/support-<branch_number>.x-full`. `-f` force-checks-out, discarding
local changes. Includes tab-completion for known APIM branch numbers.

### Gateway / dev environment

#### `restart-gateway [--hard] [--skip-tests] [-s] [--profile <name>]...`
Runs `docker compose down/up` for the gateway project at
`~/Code/api-platform/gateway` (or `~/Code/wso2-support/support-api-platform/gateway`
with `-s`), then tails logs. On first run (no `api-platform.env`) or with
`--hard`, runs `scripts/setup.sh` first to provision admin credentials/certs.
`--hard` also rebuilds `gateway-builder`, `gateway-runtime` and
`gateway-controller` locally before starting (builder and runtime build in
parallel; `--skip-tests` skips each Makefile's `test` target).
`--profile <name>` (repeatable) enables docker-compose profiles (e.g.
tracing/logging/metrics) via `COMPOSE_PROFILES`.

#### `movePolicy [-s] <folder>`
Copies `gateway-controllers/policies/<folder>/*` into
`api-platform/gateway/dev-policies/<folder>/` (or the `wso2-support` gateway
with `-s`), wiping the destination folder first.

#### `switch-apictl <version>`
Finds `apictl-<version>*.tar.gz` in `~/Code/apictls/`, extracts it, replaces
`~/Code/apictl/` with it, and logs into the `dev` environment as
`admin/admin`.

### Kubernetes

#### `kshell <partial-pod-name>`
Finds the first pod whose name matches `<partial-pod-name>` (via
`kubectl get pods`) and opens an interactive shell in it (`/bin/bash`,
falling back to `/bin/sh`).

### OAuth / tokens

#### `gettoken`
Requests a client-credentials token from a hardcoded WSO2 IdP endpoint
(`idp.am.wso2.com`) with `apk:api_create` scope, prints the raw response, and
exports the access token as `$ACCESS_TOKEN`. Requires `jq`.

#### `introspect [token]`
Introspects an OAuth2 token against `https://localhost:9443/oauth2/introspect`
using `admin:admin` basic auth. Uses `$1` if given, otherwise falls back to
`$ACCESS_TOKEN`.
