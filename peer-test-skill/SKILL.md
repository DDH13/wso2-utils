---
name: peer-test
description: Peer test a WSO2 APIM version's staging updates against its GitHub tracking issue (e.g. "Peer Test APIM 4.3.0" in wso2-enterprise/wso2-apim-internal). Started with just a version ("/peer-test 3.2.1"), it creates the labelled, self-assigned tracking issue and waits for the user to fill in the updates. Runs freshPack with --staging (plus freshPackDs for the ACP/TM/UGW distributed setup on 4.5.0+), runs end to end without approval prompts, posts the applied-updates line(s) and a matrix of only the updates whose UMT lifecycle state is Staging, posts the UAT/UATStaging updates as a separate comment, flags Staging updates missing from the issue, classifies every update by lifecycle state and UMT major version (to promote, from another version, unlisted staging, already in UAT/UATStaging, missing) and checks its staging/manual-testing status via Chrome, verifies added/modified/removed jars and wars, posts manual-file diffs, and suggests a promotion order for updates that may conflict (same manual file or same UI portal) based on their UMT staging timestamps, identifies security updates (those with a security internal Git issue) and flags any that have no security advisory, then writes a README of what it did and what the user must verify. Also covers WSO2 API Platform products (API/AI Gateway, API Portal, AI Workspace), where the jar/war check and TestGrid builds are skipped. Use when the user says "peer test", "/peer-test <version | issue>", or asks to verify a staging update level against an issue.
argument-hint: <version | issue-url | issue-number> [results]
---

# Peer Test

Verify that the **staging** update level for an APIM version delivers what the peer-test
tracking issue lists, posting results as issue comments. When started with a version (e.g.
`/peer-test 3.2.1`), the skill first creates that issue and waits for the user to fill it in
(step 0a). A later `/peer-test <issue> results` run checks the TestGrid builds and posts the
verdict (see "Results mode").

**Run end to end without asking for approval.** There are no approval gates: don't stop to ask
the user to approve a match, a jar result, a comment or a TestGrid trigger. The checkpoints
marked **CHECKPOINT** below say what to record and when *not* to post. The rule everywhere: post
an "all good" comment only when its check really passed. When something needs a human decision
(a ⚠️, a ❌, an unlisted update, a skipped step), carry on with the rest of the run and add it to
the README's **Verify** list (see "Finish: README"). The only times you stop and wait:

- step 0a, while the user fills in the issue (that's input, not an approval)
- errors you can't work around (VPN / access denied, a failed `freshPack`, `gh` auth, too little
  disk space). Even then, write the README with what was done so far before stopping.

Keep a running notes file at `$SCRATCH/readme-notes.md`. After each step, append what you did,
what you posted (comment links), and anything for the Verify list, so the README can be built
from it at the end.

Reuse the user's zsh functions in `~/.zsh/functions` instead of re-implementing them. They are
autoloaded, not on PATH, so run them like this:

```bash
zsh -c 'autoload -U ~/.zsh/functions/*(:t); <function> <args>'
```

Pack location: `PACK=~/Code/APIM-packs-patches/wso2am-<version>` (the all-in-one pack, **AIO**).

`SCRATCH` is this session's scratchpad directory (from the system prompt). Shell variables don't
carry over between Bash calls, so every command that uses `$SCRATCH`, `$PACK` or `$DSDIR` must set
it again at the start (or use the absolute path).

### Distributed setup (DS): APIM 4.5.0 and above

For versions **≥ 4.5.0** the peer test also covers the distributed setup. Check the version with
`[[ "$(printf '%s\n' 4.5.0 <version> | sort -V | head -1)" == 4.5.0 ]]`.

`DSDIR=~/Code/APIM-packs-patches/Distributed-Setup/<major.minor>` (e.g. `.../4.7`). It holds
three component packs:

| Label | Pack dir | `checkManualFilesDs` label |
| --- | --- | --- |
| ACP | `$DSDIR/wso2am-acp-<version>` | `acp` |
| UGW | `$DSDIR/wso2am-universal-gw-<version>` | `gw` |
| TM | `$DSDIR/wso2am-tm-<version>` | `tm` |

Each step below says what changes for DS. Below 4.5.0, skip every **DS** note.

**Never run the AIO and DS functions at the same time.** `freshPack`, `freshPackDs`,
`checkManualFiles` and `checkManualFilesDs` all share the update tool's machine-wide self-update
cache (`~/.wso2-updates`), and running them in parallel can corrupt it. Always wait for one to
finish before starting the next.

### API Platform (APIP) products

The skill also covers WSO2 API Platform products: API Gateway (`apip-gw`), AI Gateway
(`apip-aigw`), API Portal (`apip-ap`) and AI Workspace (`apip-aiw`). An argument that names one of
them (e.g. `APIP AI/API GW 1.1.0`, `apip-gw 1.2.0`, an issue titled "Peer Test APIP …") makes this an
APIP run. Several products can share one issue and one version (API GW + AI GW usually do).

**For APIP, skip step 3 (jar / war check) and step 6 (TestGrid builds) entirely.** APIP packs
have no jars/wars to check, and the APIM TestGrid jobs don't apply. Don't add them to the Verify
list: they're out of scope, not skipped work. In the README's "What I did", note them once as
"not applicable to APIP". Everything else applies, with these changes:

- **Issue (0a):** title `Peer Test APIP <products> <version>` (e.g. `Peer Test APIP AI/API Gateway
  1.1.0`). Labels: `product/api-platform`, plus the per-product label
  (`product/wso2apip-api-gateway`, `product/wso2apip-ai-gateway`, `product/wso2apip-api-portal`,
  `product/wso2apip-ai-workspace`), `Type/Other`, `Type/PeerReview` and `<version>`. No
  `product/apim`.
- **Packs:** `$PACK=~/Code/APIM-packs-patches/wso2apip-<api-gateway|ai-gateway|api-portal|ai-workspace>-<version>`.
  Pass the product type first to every function: `freshPack apip-gw <version> --staging`,
  `checkManualFiles apip-aigw <version>`. Run them one product at a time (same update-tool cache
  rule as DS). If a product's `<pack>.zip` is missing, the function fails with
  `Zip file not found`: carry on with the other products, add a Verify item asking the user to put
  the zip in `~/Code/APIM-packs-patches`, and pick it up when they say it's there.
- **Manual files** are usually known from the issue/UMT before building (e.g. `docker-compose.yaml`,
  `build.yaml`, `build-manifest.yaml`, `configs/config-template.toml`), so use the step 1 shortcut:
  run `checkManualFiles <type> <version>` directly instead of `freshPack --staging`.
- **Applied line / matrix (2.2):** one line per product, labelled by product (`API Gateway - …`,
  `AI Gateway - …`), and one matrix column per product. There's no DS.
- **UMT (2b):** the API works the same, but the product rows aren't `wso2am`. Classify rows by
  `productName` (`/api-gateway/`, `/ai-gateway/`, …) and `baseVersion`, and return short labels
  (`APIGW`/`AIGW`) instead of names. Don't use `:` or `=` in the returned text, because the Chrome
  tool blocks output that looks like a query string. The `CompatibleInitial` row is the major
  product (often the API Gateway even for AI GW updates). `portals` and UI-portal conflicts don't
  apply.
- **Manual file diffs (4):** post one `## Manual file diffs` comment with a `### <Product>` section
  per product. When a later product's diffs are identical to an earlier one's, say so instead of
  repeating them. A `docker-compose.yaml` image-tag change is the main thing to check: tags must go
  up, never back.
- **Promotion order (5):** still applies. Most APIP updates modify `docker-compose.yaml`, so they
  usually form one conflict group.
- **README:** `~/Code/APIM-packs-patches/peer-tests/APIP-<products>-<version>-<issue>/README.md`,
  with no "Jar / war check" section and no "Next: results mode" line.

If any step fails (freshPack exits non-zero, log missing, `gh` auth error), stop and report it.
Don't guess or work around it. Only ever add **comments** to the issue. Never edit its body,
except to link bare update IDs (step 0).

### Link every update ID

Every update ID you write to the GitHub issue (comments, and the description fix in step 0)
must link to its UMT edit page, e.g.
`[20297](https://umt.wso2.com/update?updateId=20297&type=editUpdate)`. Don't link by hand. Pipe
every comment body file through the script just before posting:

```bash
perl ~/.claude/skills/peer-test/scripts/link-update-ids.pl < "$SCRATCH/x.md" > "$SCRATCH/x.linked.md"
gh issue comment <ref> --body-file "$SCRATCH/x.linked.md"
```

The script:
- links bare 4–6 digit IDs
- never touches `Applied updates:` lines (e.g.
  `[03-10-2026 11:23:48] DEBUG - Applied updates: 20237, 20269`). They're grep output and are
  always posted **verbatim**, with no links. This is the one exception to the linking rule.
- leaves alone IDs that are already linked, numbers inside URLs, `#issue` refs, longer numbers
  and dotted versions
- is idempotent, so re-running it is safe

That's why every comment that can contain an ID is posted with `--body-file`, never
`--body "<text>"`. Only the fixed, ID-free sentences (e.g. "All modified jars are present") use
`--body`.

## 0a. Create the tracking issue (only when the argument is a version)

The argument decides how the run starts:

- **A version** (`x.y.z`, e.g. `3.2.1`): a new peer test. Do this step.
- **An APIP product name plus a version** (e.g. `APIP AI/API GW 1.1.0`): a new APIP peer test.
  Do this step, using the APIP title and labels (see "API Platform (APIP) products").
- **An issue URL, or a bare number with no dots** (e.g. `19731`): an existing issue. Skip to step 0.

Don't read Google Chat, and don't post anything there.

1. **Version label.** Check that the label exists. `--search` is fuzzy, so match the exact name:
   `gh label list -R wso2-enterprise/wso2-apim-internal --search <version> --json name -q '.[].name' | grep -Fx '<version>'`.
   If it's missing, create it (`gh label create <version> -R wso2-enterprise/wso2-apim-internal`)
   and note that in the README.
2. **Create the issue.** Always create a new one, without checking for existing open issues. Running `/peer-test <version>` is itself the request, so there's no extra
   gate:

   ```bash
   gh issue create -R wso2-enterprise/wso2-apim-internal \
     --title "Peer Test APIM <version>" --body "# Updates" \
     --label product/apim --label Type/Other --label Type/PeerReview --label <version> \
     --assignee @me
   ```

3. **WAIT for the user.** Give them the new issue URL and ask them to fill in its description
   with the updates for this version, then tell you when it's done. Do nothing else until they do.
   Don't start `freshPack` early, because they may still be adding updates.
4. When they say it's done, fetch the body again (`gh issue view <url> --json body`). If it still
   has no `U2:` entry, say so and wait again. Otherwise use this issue as `<ref>` from step 0 on.

## 0. Inputs

- Argument: issue URL or number, or the issue created in 0a. A bare number means
  `wso2-enterprise/wso2-apim-internal`.
- Fetch it: `gh issue view <ref> --json title,body,comments`.
- Take the version from the title (`Peer Test APIM 4.3.0` → `4.3.0`). If it can't be parsed, ask.
- Check existing comments too. If an earlier run already posted a step's comment, don't post a
  duplicate: skip that post, link the existing comment in the README, and add a Verify item if
  the new result differs. Only look at comments by the user (`gh api user -q .login`), and
  recognise each step by its text: `Applied updates:` (step 2), `already in UAT/UATstaging` (step 2's
  UAT/UATStaging comment; older runs used `already past staging`), `All modified jars are present` (step 3), `## Manual file diffs`
  (step 4), `UI tests:` (step 6).
- **Link bare IDs in the description.** If any `U2:` line has an update ID that isn't a link
  (e.g. `U2: 20237`, `U2: 19894-AIO, 19906-UGW`), fix the body without asking. Only `U2:` lines
  are touched, and IDs that are already links (even to `viewUpdate`) are left as they are:

  ```bash
  gh issue view <ref> --json body -q .body > "$SCRATCH/body.md"
  LINK_U2_ONLY=1 perl ~/.claude/skills/peer-test/scripts/link-update-ids.pl < "$SCRATCH/body.md" > "$SCRATCH/body.linked.md"
  if ! diff -q "$SCRATCH/body.md" "$SCRATCH/body.linked.md" >/dev/null; then
    diff "$SCRATCH/body.md" "$SCRATCH/body.linked.md"   # record this in the README
    gh issue edit <ref> --body-file "$SCRATCH/body.linked.md"
  fi
  ```

  Re-fetch the body right before editing, so a change the user just made isn't overwritten.
  Never change anything else in the body.
- Manual files and UI portals don't come from the issue body. Step 2b reads them from each
  update's UMT view page (see "Manual files and UI portals" there).

## 0b. Disk space pre-check

Before building any pack, check free space. The update tool aborts below 3.2 GB
(`Insufficient disk space`) and leaves the pack half-built. Every run also writes a full backup
to `~/.wso2-updates/backup`.

```bash
df -k ~ | awk 'NR==2 {printf "%.1f GiB free\n", $4/1048576}'
du -sh ~/.wso2-updates/backup 2>/dev/null
```

- Need at least **10 GiB** free for AIO, or **20 GiB** for DS (AIO + 3 component packs).
- If there's less, **stop**. Show the numbers and offer cleanup options, largest win first:
  1. extracted pack directories in `~/Code/APIM-packs-patches` (and `Distributed-Setup/…`) for
     versions other than this one. They can be re-created from their zips. List them with sizes
     (`du -sh`).
  2. the oldest entries in `~/.wso2-updates/backup` (list them with sizes and dates)
- **Never delete anything without an explicit yes for those exact paths.** Backups are the
  pre-update baseline, so only remove them if the user agrees. (This is a destructive-action
  stop, not an approval gate. The no-approval rule doesn't cover deleting files.)

## 1. Build the staging pack

```bash
zsh -c 'autoload -U ~/.zsh/functions/*(:t); freshPack <version> --staging' \
  > "$SCRATCH/freshpack.log" 2>&1
```

This takes minutes (often more than the 10-minute foreground limit), so run it with
`run_in_background`. Its output is long, so keep it in the file, not in the conversation. If it
exits non-zero, show the user the `tail -40` of the log and stop. It re-extracts `$PACK`, applies
production updates, then re-runs the update tool at the TESTING level (the `🧪 Re-running…` line in
the log marks where the staging run starts).

While it runs, do the UMT check (step 2b), which needs only the issue's update IDs. Chrome doesn't
touch the update tool, so this is safe to run in parallel.

**DS:** after `freshPack` has finished, run the same way, to `$SCRATCH/freshpackds.log`:
`zsh -c 'autoload -U ~/.zsh/functions/*(:t); freshPackDs <version> --staging'`.
It does the same prod-then-staging run for ACP, TM and UGW.

**Shortcut when you already know the manual files:** if step 2b has already found every update's
Additional Files (e.g. it finished before you started step 1), you can run `checkManualFiles`
(step 4) here instead of `freshPack --staging`. It does the same prod-then-staging run and also produces the
diffs, which saves a whole pack cycle. Keep its raw output for step 4. The same goes for
`checkManualFilesDs` in place of `freshPackDs --staging`.

## 2. Applied updates: post and compare

The pack was freshly extracted in step 1, so every log in `updates/logs/` comes from this run.
Grep all of them, not just today's file (a run that crosses midnight splits across two files),
and sort by the line's own `[DD-MM-YYYY HH:MM:SS]` timestamp:

```bash
cd "$PACK/bin"
grep -h "Applied " ../updates/logs/wso2update-*.log \
  | sort -t' ' -k1.8,1.11 -k1.5,1.6 -k1.2,1.3 -k2,2
```

You should get two lines: the production run first, then the staging run. Take the **last**
line. If there is only one line, don't assume which run it came from. Look at the step 1 log:
the production run may have had nothing to apply (the zip is already current), or staging may
have applied nothing. Tell the user which it was, write the README with what was done so far,
and stop.

**DS:** run the same grep in each component's `bin` (`$DSDIR/wso2am-acp-<version>/bin`, etc.) and
take the last line from each. If any component doesn't have two lines, check the same way and
report it.

1. **Lifecycle state of every applied update (before posting anything).** The staging Applied
   line pulls in every update the TESTING level has, including many that are already past
   staging (UAT / UATStaging) and aren't part of this peer test. Only updates whose UMT lifecycle
   state is **Staging** belong in the matrix.

   Take the union of the IDs in the Applied line(s) and the issue IDs (2.4). On a `umt.wso2.com`
   tab (see 2b for opening one), run this once with `javascript_tool`, after filling in `IDS`.
   It returns plain `id state sec advisories secIssue` text. Don't format the output as
   `key=value`, because the Chrome tool blocks output that looks like a query string.

   ```js
   const IDS = [20193, 20004, 20519];
   const out = [];
   for (const id of IDS) { try { const r = await fetch(`/api/update/${id}`, { credentials: 'include' }); if (!r.ok) { out.push(id + ' HTTP' + r.status); continue; } const j = await r.json(); const gi = String(j.securityInternalGitIssue ?? '').trim(); const isSec = /^https?:\/\//.test(gi) || j.lifecycle === 'SecurityUpdateLifecycle'; const adv = (j.securityAdvisories ?? []).map(a => a.securityAdvisoryName).filter(Boolean).join(','); out.push([id, j.lifecycleState, isSec ? 'SEC' : '-', adv || 'NONE', /^https?:\/\//.test(gi) ? gi : '-'].join(' ')); } catch (e) { out.push(id + ' ERR'); } }
   out.join('\n')
   ```

   - `lifecycleState` is `Staging`, `UAT`, `UATStaging`, … (checked on 20193 = `Staging` and
     20004 = `UAT`).
   - **Security fields** (checked on 20519 vs 20193/20004): a security update has
     `securityInternalGitIssue` set to a `security-internals` issue URL (e.g.
     `https://github.com/wso2-enterprise/security-internals/issues/4213`) and `lifecycle:
     SecurityUpdateLifecycle`. A normal update has `"N/A"` and `UpdateLifecycle`.
     `securityAdvisories` is a list of `{securityAdvisoryName: "WSO2-2026-6756", …}`, or `[]`
     when none has been added. Example output: `20519 Staging SEC WSO2-2026-6756 https://…/4213`
     for a security update, `20193 <state> - NONE -` for a normal one.
   - 401/403 means you're off the VPN, so treat it like `ACCESS_DENIED` in 2b. For any other
     failure, open `https://umt.wso2.com/update?updateId=<id>&type=editUpdate` and read the
     lifecycle state from a screenshot.
   - Write the result to `$SCRATCH/lifecycle.txt` (`<id> <state>` per line) and the Staging IDs to
     `$SCRATCH/staging-ids.txt`:
     `awk '$2=="Staging"{print $1}' "$SCRATCH/lifecycle.txt" > "$SCRATCH/staging-ids.txt"`.
     `lifecycle.txt` keeps the full line; every awk here only reads `$1`/`$2`, so the extra
     columns are harmless. Also write the security columns to `$SCRATCH/security.txt`:
     `awk '{print $1, $3, $4, $5}' "$SCRATCH/lifecycle.txt" > "$SCRATCH/security.txt"`
     (`<id> <SEC|-> <advisories|NONE> <security issue URL|->`). They're used in 2b.
   - A state that is none of Staging / UAT / UATStaging (e.g. Development, Released): keep it out
     of both the matrix and the UAT comment, and add it to the Verify list.

2. **Post the applied line(s) and the staging-only matrix** as one comment, without asking first.
   The Applied lines are posted **verbatim**, because they're log lines and include every ID. The
   matrix lists **only Staging IDs**.

   Write the line(s) to `$SCRATCH/applied.txt` as `AIO - <line>` (and for DS also `ACP - …`,
   `UGW - …`, `TM - …`, in that order), then build the matrix with the snippet below. Don't type
   the matrix by hand. The snippet takes `staging-ids.txt` as its first file and drops every ID
   that isn't in it.

   ```bash
   awk -F' - ' '
     NR==FNR { if ($1+0 > 0) ok[$1+0]=1; next }
     { sub(/\r$/, ""); label=$1; order[++n]=label; sub(/.*Applied updates: */, ""); m=split($0, ids, /, */)
       for (i=1;i<=m;i++) if ((ids[i]+0) in ok && !((ids[i]+0) in all)) { all[ids[i]+0]=1; u[++k]=ids[i]+0 }
       for (i=1;i<=m;i++) has[ids[i]+0, label]=1 }
     END {
       for (i=2;i<=k;i++) { v=u[i]; for (j=i-1;j>=1 && u[j]>v;j--) u[j+1]=u[j]; u[j+1]=v }
       printf "| Update |"; for (j=1;j<=n;j++) printf " %s |", order[j]; print ""
       printf "| :--- |"; for (j=1;j<=n;j++) printf " :---: |"; print ""
       for (i=1;i<=k;i++) { printf "| **%s** |", u[i]; for (j=1;j<=n;j++) printf " %s |", ((u[i], order[j]) in has ? "✅" : "❌"); print "" }
     }' "$SCRATCH/staging-ids.txt" "$SCRATCH/applied.txt" > "$SCRATCH/matrix.md"
   { cat "$SCRATCH/applied.txt"; echo; cat "$SCRATCH/matrix.md"; } \
     | perl ~/.claude/skills/peer-test/scripts/link-update-ids.pl > "$SCRATCH/applied-comment.md"
   gh issue comment <ref> --body-file "$SCRATCH/applied-comment.md"
   ```

   **AIO-only (below 4.5.0):** as before, there's no matrix. Post the single line verbatim
   (`gh issue comment <ref> --body "<line>"`). The UAT comment below still applies.

   The DS result looks like this before linking. The AIO line contains 21 IDs, but only the 4 in
   Staging get matrix rows. The link script leaves the `Applied updates:` lines verbatim, and
   only the `**20193**` matrix cells become
   `**[20193](https://umt.wso2.com/update?updateId=20193&type=editUpdate)**`:

   ```
   AIO - [07-10-2026 13:23:09] DEBUG - Applied updates: 20234, 20297, 20168, ...
   ACP - [...]
   UGW - [...]
   TM - [...]

   | Update | AIO | ACP | UGW | TM |
   | :--- | :---: | :---: | :---: | :---: |
   | **20193** | ✅ | ✅ | ✅ | ✅ |
   | **20297** | ✅ | ✅ | ✅ | ✅ |
   | **20342** | ✅ | ✅ | ✅ | ✅ |
   | **20344** | ✅ | ✅ | ❌ | ❌ |
   ```

3. **Post the UAT / UATStaging updates as a separate comment**, right after, without asking
   first. Only post it if there are any. Sort the IDs numerically, and leave out a state's line
   when it has no IDs:

   ```bash
   { echo "The following updates are already in UAT/UATstaging: "
     echo
     for s in UATStaging UAT; do
       ids=$(awk -v s=$s '$2==s{print $1}' "$SCRATCH/lifecycle.txt" | sort -n | paste -sd, - | sed 's/,/, /g')
       [[ -n $ids ]] && echo "- **$s:** $ids"
     done; } | perl ~/.claude/skills/peer-test/scripts/link-update-ids.pl > "$SCRATCH/uat-comment.md"
   gh issue comment <ref> --body-file "$SCRATCH/uat-comment.md"
   ```

   Only Applied-line IDs go in this comment. An **issue** ID that is in UAT / UATStaging is a
   Verify item (see the classification in 2b), not part of this list.
4. **Find the issue's update IDs** (needed by 2.1, so do this first in practice). Take **every** 4–6 digit ID on a `U2:` line, not just the
   first (`U2: 19894-AIO, 19906-UGW` has two), plus any `updateId=NNNN`. Lines look like
   `U2: 20237` and `U2: [20215](https://umt.wso2.com/update?updateId=20215...)`. For each ID, also
   record its **expected components**: a `-AIO` / `-UGW` / `-ACP` / `-TM` suffix on the ID, or the
   update's `Applicable Components:` line. If neither is given, expect it everywhere it applies.
5. **Compare** the log IDs with the issue IDs. The log should be a superset of the issue.
   - **Extra** (in the log, not in the issue) and **missing** (in the issue, not in the log)
     aren't just flagged. Every ID is **classified** in 2b using its lifecycle state (2.1) and
     its UMT major version (see "Classification" there). An extra that is in **Staging** is the
     important case, because the issue should list every update being peer tested. Flag it at
     Checkpoint 1.
   - Show a short table: issue IDs, Staging log IDs, UAT/UATStaging log IDs, extra, missing. The
     categories go into the 2b table.
   - **DS:** the "log IDs" are the union of all four lines, so an issue ID counts as present if it
     appears in **any** component. Then check each ID against its **expected components** (from
     2.4). A ❌ in a component the update is meant for (e.g. `Applicable Components: AIO, UGW` but
     ❌ under UGW) is **missing** in that component, so flag it. A ❌ in a component the update
     isn't meant for is normal, so list it as information. DS-only and AIO-only updates are
     still classified by their major version in 2b.

### 2b. UMT check per update (report-only)

For **every update ID in the issue, plus every Applied-line ID whose lifecycle state (2.1) is
Staging** (for DS, the union of all four lines), open its UMT edit page in Chrome. UAT /
UATStaging updates that aren't in the issue need no further checks: they're only listed in the
2.3 comment. On each page:

- read its **major version**
- confirm the staging build status and manual testing status have been updated
- for updates in the issue, also read its **manual files** and **UI portals** from its view page
  (see "Manual files and UI portals" below)

Then classify the update. Don't post anything to GitHub from this step.

**API first.** Try the UMT JSON API before any page reading or screenshots. It's faster and gives
exact paths. On any `umt.wso2.com` tab (e.g. the first update's `viewUpdate` page), run the
snippet below with `javascript_tool` once per update, after setting `ID` and `V` (the version
being tested). Run it as top-level statements, not inside an async IIFE.

```js
const ID = 20028, V = '4.6.0';
const get = async p => { try { const r = await fetch(p, { credentials: 'include' }); return { status: r.status, j: r.ok ? await r.json() : null }; } catch (e) { return { status: 'ERR ' + e.message, j: null }; } };
const pra = await get(`/api/update/${ID}/pullRequestAnalysis`);
const its = await get(`/api/update/${ID}/integrationTest/staging`);
const esc = V.replace(/\./g, '\\.');
const isV = x => new RegExp('^' + esc + '(\\.|$)').test(String(x.baseVersion ?? ''));
const row = x => ({ product: x.productName, type: x.type, auto: x.automatedTestResult, manual: x.manualTestResult });
const majorRow = Array.isArray(its.j) ? its.j.find(x => x.type === 'CompatibleInitial') : null;
const add = (pra.j?.additionalFileOperations ?? []).map(f => ({ file: f.file, operation: f.operation }));
({
  id: ID, status: { pra: pra.status, its: its.status },
  manualFiles: add.filter(f => !/\.(jar|war)$/i.test(f.file)),
  additionalJars: add.filter(f => /\.(jar|war)$/i.test(f.file)),
  portals: [...new Set((pra.j?.identifiedFileOperations ?? []).map(f => (String(f.file).match(/^repository\/deployment\/server\/webapps\/(publisher|devportal|admin)\//) || [])[1]).filter(Boolean))],
  major: majorRow ? { ...row(majorRow), isApim: /^wso2am(-|$)/.test(majorRow.productName), isTestedVersion: isV(majorRow) } : null,
  testedRows: Array.isArray(its.j) ? its.j.filter(isV).map(row) : null,
  prs: (pra.j?.pullRequests ?? []).map(p => p.pr),
})
```

What it returns (checked on 20028, 20294 and 20324):

- `manualFiles`: the update's **Additional Files**, without `.jar`/`.war`. It never returns the
  signed `downloadURL`, and you must never fetch or print that field yourself.
- `additionalJars`: jars/wars that UMT put under Additional Files (e.g. 20294's `jdbc-pool`
  Added/Removed). They aren't manual files, but they are deliverables, so add them to the step 3
  jar check.
- `portals`: the UI portals the update touches, taken from its main Files list
  (`identifiedFileOperations`). 20324 → `devportal`, `publisher`, `admin`. A `.war` never counts.
- `major`: the **major product** is the row with `type: "CompatibleInitial"`. `isTestedVersion`
  says whether its version is the one being tested, and `isApim` whether it's an APIM product
  (`wso2am…`).
- `prs`: the update's pull request URLs (used for the PR merge order in 5b).
- `testedRows`: the rows for the version being tested: the AIO `wso2am` row, plus the
  `wso2am-acp` / `-tm` / `-universal-gw` rows for DS. Statuses are `success`, `failure` or
  `not_built` (Not Performed).
- The Chrome tool redacts version strings (`[BLOCKED: JWT token]`). That's why the snippet
  compares versions in the page and returns only booleans. If `major.isTestedVersion` is false,
  open the `editUpdate` page and read `Major Product - …` from a screenshot to label it
  `From <x.y.z>`.

**Use the manual procedure below instead** for an update when any of these happens:

- a `status` isn't `200`
- the result is missing fields, or has no `CompatibleInitial` row
- a value you need comes back `[BLOCKED…]`
- `javascript_tool` is blocked

If an endpoint returns 401/403 or a login page, you're probably off the VPN. Treat it like
`ACCESS_DENIED` below. There is no API for lifecycle history, so staging timestamps (5b) are
always read by hand.

**Manual procedure (fallback).**

1. Load the Chrome tools in **one** ToolSearch call:
   `select:mcp__claude-in-chrome__tabs_context_mcp,mcp__claude-in-chrome__tabs_create_mcp,mcp__claude-in-chrome__navigate,mcp__claude-in-chrome__javascript_tool,mcp__claude-in-chrome__computer,mcp__claude-in-chrome__find,mcp__claude-in-chrome__read_page,mcp__claude-in-chrome__tabs_close_mcp`
   (`computer` is for screenshots: the manual fallback, the major version, Additional Files, and
   lifecycle history. `find`/`read_page` are for locating the Additional Files table.)
2. Call `tabs_context_mcp` and create one tab. For each ID, navigate it to
   `https://umt.wso2.com/update?updateId=<id>&type=editUpdate`, then run the snippet below with
   `javascript_tool`. Reuse the same tab for every update, and close it when you're done.
   - **Stale-page check.** UMT is a single-page app, so right after `navigate` the snippet can
     still see the *previous* update's page. Check that the returned `update` heading contains
     `<id>`. If it doesn't, or the result is "section not found", wait 2–3 seconds and run the
     snippet once more. Use the manual fallback only if it still fails.
   - **View page in the same pass.** For updates in the issue, then navigate the same tab to
     `https://umt.wso2.com/update?updateId=<id>&type=viewUpdate`. Read the manual files and UI
     portals there (below) if the API didn't give them.
   - **Staging timestamps.** Whether the API worked or not, if an update in the issue has any
     manual file or UI portal, it could end up in a conflict group. Read its staging timestamp
     on its `viewUpdate` page in the same pass (the 5b steps), so you don't need a second Chrome
     pass later.
3. If the snippet returns `ACCESS_DENIED`, the page only loads on the VPN / internal network.
   Stop the UMT check, tell the user to connect to the VPN, and don't keep retrying.
4. **Read-only.** Never click anything on UMT except the Other Products table's **Search** box
   and its **Next/Previous** paging (see "Major version" below). The page has Update / Save /
   Proceed / "Demote to Development" buttons, and clicking them would change the update.

**Manual files and UI portals (for updates in the issue). The API gives these. Read the
viewUpdate page as below only when the API fails.**

- **Manual files are only the files in the "Additional Files" section.** It sits under "Pull
  Request Analysis Results", after the main `File | Operation` list. `find` the "Additional Files"
  heading or table, scroll to it, and read its `File | Operation` rows from a screenshot (`zoom` on
  long paths). You can also run `read_page` on that table only.
  - Example: 20028 has jars and wars in the main list, and `api-manager.xml.j2` and
    `default.json` under Additional Files. Only those two are its manual files.
  - **No Additional Files section means no manual files.** For example, 20324's main list is all
    portal `.js`/`.jsx`/`.json`/`index.jsp` files, and none of them count.
  - Nothing in the main Files list or in "Product Analysis Results" is ever a manual file, and no
    `.jar`/`.war` is ever a manual file, even one listed under Additional Files (send those to
    the step 3 jar check).
  - **Never copy the Source column.** Its URLs are signed download links (`…&sig=…`). Never put
    them in a comment or in output.
  - Don't use `get_page_text` on this page. On a big UI update it returns 100k+ characters (20324
    returns about 130k).
- **UI portals:** if the main Files list has paths under
  `repository/deployment/server/webapps/{publisher,devportal,admin}/`, the update touches that
  portal. A screenshot of the top of the list is enough. A `.war` such as `api#am#publisher.war`
  is a REST API, not a UI. Also count an issue-text signal such as `UI(Publisher portal)`. If an
  update says "UI" but no portal can be found, add it to the Verify list.
- **DS:** "Product Analysis Results" has one table per product (`wso2am`, `wso2am-acp`,
  `wso2am-tm`, `wso2am-universal-gw`). Use them only to see which components get each additional
  file. The paths still come from Additional Files.

**Major version (for every update).** Take a screenshot and read
`Major Product - <product>-<x.y.z>` at the top of "Staging Integration Test Results" (e.g.
`Major Product - wso2am-4.6.0`). Read it from the screenshot, because the Chrome tool redacts
product names in JS output. For DS-specific updates the major product can be a component pack
(e.g. `wso2am-universal-gw-4.5.0`), so compare only the **version number** with the version
being tested.

If the major version is **different**, also find the row for the version being tested in the
**Other Products** table (e.g. `wso2am-4.4.0`, and for DS the component rows such as
`wso2am-acp-4.5.0`). The table is paged 10 at a time. Type the version into the table's
**Search** box, or click **Next**, then read that row's Manual Testing from a screenshot.

Extraction snippet. "Manual Testing" is a radio group (Successful / Failed / Not Performed), and
`get_page_text` lists every option without showing which is selected, so use this instead:

```js
(() => {
  const txt = el => (el?.innerText || '').replace(/\s+/g, ' ').trim();
  const checked = root => { const r = root?.querySelector('input[type=radio]:checked'); return r ? txt(r.closest('label') || r.parentElement) || r.value : 'NONE SELECTED'; };
  if (/access denied/i.test(document.title)) return { error: 'ACCESS_DENIED' };
  const heading = [...document.querySelectorAll('*')].find(e => e.children.length <= 1 && /^Major Product\s*-/.test(txt(e)));
  if (!heading) return { error: 'Staging Integration Test Results section not found', title: document.title };
  let box = heading.parentElement;
  while (box && !box.querySelector('input[type=radio]')) box = box.parentElement;
  const autoLabel = [...box.querySelectorAll('*')].find(e => e.children.length === 0 && txt(e) === 'Automated Integration Test');
  let autoVal = '';
  if (autoLabel) { let row = autoLabel.parentElement; while (row && txt(row) === 'Automated Integration Test') row = row.parentElement; autoVal = txt(row).replace('Automated Integration Test', '').split('Manual Testing')[0].trim(); }
  const others = [...document.querySelectorAll('table tbody tr')].filter(tr => tr.querySelector('input[type=radio]')).map(tr => { const td = tr.querySelectorAll('td'); return { automated: txt(td[2]), manual: checked(tr) }; });
  return { update: txt(document.querySelector('h1,h2,h3')), major: { automated: autoVal, manual: checked(box) }, others };
})()
```

- It returns `major` (e.g. wso2am-4.3.0) and `others` (the Other Products table, e.g. wso2am-acp)
  in page order. Product names are left out on purpose, because the Chrome tool redacts them.
  Label the rows "major" and "other #1", "other #2", and so on.

**Manual fallback: check by eye.** Use it for an update when the script is blocked or its result
can't be trusted. That covers any of these:

- the `javascript_tool` call is denied, blocked, or throws
- it returns an error other than `ACCESS_DENIED` (for example, the page layout changed)
- any value is empty, contains `[BLOCKED`, or isn't one of Successful / Failed / Not Performed

In that case, for that update:

1. Take a `screenshot` of the tab, at `scale` 0.6 or above so the radio buttons stay readable.
2. Read the "Staging Integration Test Results" section. For the major product, check the
   "Automated Integration Test" text and which "Manual Testing" radio is filled (●). Do the same
   for every row of the "Other Products" table.
3. If the Other Products table is cut off, use `scroll` (not a click) and take another screenshot.
   If a radio is too small to read, use `zoom` on that region.
4. You can read product names from the screenshot, so use real names in the report for
   manually checked updates.
5. Mark those rows "(manual)" in the classification table.

If the script is blocked on the first update, go straight to the manual check for the rest
instead of retrying the script on each page. Never click anything while doing the manual check.

**Pass rule:** for the major product and every other product, both "Automated Integration Test"
and "Manual Testing" must be `Successful`. Flag anything else with ⚠️: Not Performed, Failed,
empty, NONE SELECTED, or pending. Also flag any update where the issue's own
`Staging build status:` / `Manual Testing:` lines disagree with UMT (e.g. the issue says SUCCESS
but UMT says Not Performed).

An automated result that is **PENDING** (not finished yet) means the update **is** on staging but
its confirming build hasn't finished. It's a risk: if that build later fails, the pack and test
evidence are invalid. Flag it ⚠️, but never treat it as "missing from staging".

**Security updates and advisories.** For the same IDs that 2b checks (every issue ID, plus
every Staging Applied-line ID), use `$SCRATCH/security.txt` from 2.1:

- An update is a **security update** if it has a security internal Git issue (column 2 is
  `SEC`). Mark it 🔒 everywhere it's reported.
- A security update whose advisories column is `NONE` has **no security advisory** on its UMT
  edit view. Flag it ⚠️ **"Security update without a security advisory"**, with its
  `editUpdate` link and its security-internals issue link. The user should add the advisory
  (`WSO2-YYYY-NNNN`) in the edit view's **Security Advisories** section before promoting.
- **Fallback** when the 2.1 API call failed for an ID: on its
  `https://umt.wso2.com/update?updateId=<id>&type=editUpdate` page, read the Security Internal
  Git Issue field and the **Security Advisories** section (`find` the "Security Advisories"
  heading, `scroll_to` it, take a screenshot). It's read-only: never type in or click anything
  in that section. If it still can't be read, add a Verify item saying the security check
  couldn't be done for that update.
- Report-only: don't post anything to GitHub about it. It goes in the classification table, the
  README's Verify list and the chat reply.

**Classification.** Put every ID into exactly one category. Check the lifecycle state (2.1)
first, then the major version:

| In issue? | In Applied line? | Lifecycle | Major version | Category | Promote? |
| --- | --- | --- | --- | --- | --- |
| yes | yes | Staging | = tested | **Promote** | yes |
| any | yes | Staging | ≠ tested | **From `<x.y.z>`**: promoted by that version's peer tester | no |
| any | yes | Staging | not APIM (e.g. `wso2is`) | **Other product (`<product>`)**: e.g. an IS update that lands in the APIM pack. If the issue lists it (e.g. `Relevant IS update:`), it's expected. Only report its Manual Testing. | no |
| no | yes | Staging | = tested | ⚠️ **Unlisted staging update**: in Staging but not in the issue description. Flag it. | no |
| no | yes | UAT / UATStaging | any | **Already in UAT / UATStaging**: listed in the 2.3 comment only. No status checks needed. | no |
| yes | yes | UAT / UATStaging | any | ⚠️ **Issue update already past staging**: the issue lists it, but it's no longer in Staging. Flag it. | no |
| yes | no | any | any | ⚠️ **Missing from staging**: flag it, because it breaks the superset rule | n/a |

- **Promote:** the pass rule above applies, so both statuses must be Successful.
- **From another version:** you don't promote these. Only check Manual Testing, for the major
  product and for the tested version's row. Flag it with ⚠️ if it isn't Successful.
- **Unlisted staging update:** someone may have forgotten to add it to the issue, or it may be
  another peer tester's. Check its statuses like a Promote update, but don't treat it as one.
  Add it to the Verify list with its UMT link, and ask the user to confirm whether it belongs
  in the issue.
- **Already in UAT / UATStaging:** no checks beyond the lifecycle state. Never promoted.
- **Other product:** like From another version. You don't promote it, so only check Manual
  Testing.

Keep one table: update ID | category | lifecycle | major | automated | manual | security |
manual files | UI portals | ✅/⚠️ note. The **security** cell is `🔒 <advisory IDs>` (e.g.
`🔒 WSO2-2026-6756`), `🔒 ⚠️ no advisory`, or blank for a non-security update. Leave out the
Already-in-UAT/UATStaging rows (they're in the 2.3 comment) and give just their count. Under it,
add a **To promote** list containing only the **Promote** category, with 🔒 on security
updates. This table goes in the README.

If step 1 is still running when the UMT check finishes, wait for it and do step 2 before
Checkpoint 1.

**CHECKPOINT 1 (no approval).** Don't stop. Add every ⚠️ to the Verify list (unlisted staging
update, issue update already past staging, missing from staging, failed or pending statuses,
issue/UMT disagreements, unexpected lifecycle states, security updates without a security
advisory), and continue with step 3. The step 2
comments are posted whatever the result.

## 3. Jar / war presence

**APIP: skip this step** (see "API Platform (APIP) products").

Read every update's **Deliverables** yourself. The format isn't standard. Formats seen so far:

- `Modified:` / `Added:` / `Removed:` header followed by paths, with or without `- ` bullets
- inline: `Modified: repository/components/plugins/foo_1.2.3.jar`
- under `Manual Files:`, one entry per line: `path/to/x.jar:    Added` / `Removed` / `Modified`
- paths that start with `<PRODUCT_HOME>/` or `wso2am-x.y.z/`. Strip these so the path is
  relative to `$PACK`.

Optional quick first pass (a hint only): from `$PACK/bin`, run
`echo | zsh -c 'autoload -U ~/.zsh/functions/*(:t); checkUpdateJars -v <ref>'`.
The empty stdin answers its prompt with "current dir is bin". It skips `.war` files and doesn't
understand the `path: Added` suffix style. Check everything it flags, and anything it missed.

For each `.jar` / `.war`:

- **Added / Modified**: the exact file must exist at the listed path (`ls "$PACK/<path>"`).
  If it's missing, look for other versions of it (`find "$PACK" -name '<artifact>_*'`) and report
  what is there instead.
- **Removed**: the file must be absent. Also note if another version of the artifact remains
  (this is expected when a newer version was Added in its place).

**DS:** check each update's jars/wars in **every** pack where the matrix shows ✅: `$PACK` for
AIO, and each DS component pack. Don't stop at AIO just because the update is in the AIO line. For
the quick first pass in a component, pipe its `bin` path in instead of the empty line:
`echo "$DSDIR/wso2am-acp-<version>/bin" | zsh -c '…; checkUpdateJars -v <ref>'`.

**Same-name Modified files:** when a Modified jar/war has the same filename before and after,
`ls` passing proves nothing, because the production-level file is already there. Add those paths
to the step 4 `checkManualFiles` (and `checkManualFilesDs`) input. A real change shows up as
`⚠️ changed` with `Binary files … differ`, and `✅ unchanged` means staging didn't replace it, so
flag it. Report the result here, or say it's waiting for step 4. These jars/wars are only checked
this way. They are **not** manual files, so they never go in the `## Manual file diffs` comment.

**Also check:**

- the jars/wars that 2b found under UMT Additional Files (`additionalJars`)

**Staging changelog cross-check.** The pack has `updates/changelog-<from>-2147483647.md`, which
is the staging (TESTING) delta. For DS, each component pack has its own. List it by section:

```bash
f=$(ls "$PACK"/updates/changelog-*-2147483647.md)
awk '/^## /{sec=$2} sec!="" && /^- /{sub(/^- /,""); print sec"\t"$0}' "$f"   # Added / Updated / Removed
```

- **New filename** (an Added or version-bumped jar/war): it should be under **Added**, and its old
  version under **Removed**. A version bump never shows as "Modified" there.
- **Removed** jar: it should be under **Removed**.
- **Same-name Modified** file: it should be under **Updated**. That's direct evidence it changed,
  so the step 4 binary diff is only needed for same-name files that are *not* listed there.
- **Reverse check:** list Added/Removed jars/wars in the changelog that no issue update claims.
  The changelog covers the whole delta, so try to attribute them to the extra / other-version /
  other-product / unlisted-staging / UAT / UATStaging updates from step 2. Use their UMT `identifiedFileOperations`, which you can fetch
  with the same API (`/api/update/<id>/pullRequestAnalysis`; print only `file` and `operation`).
  Flag anything still unexplained.

**Supersession.** Before reporting ❌ for a missing Added/Modified jar, check whether another
update in the same staging set ships a **newer version of the same artifact** that is in the pack.
If so, the later update replaced it legitimately, so report ✅ "superseded by `<id>` (pack has
`<file>`)". Do the same before failing a Removed check when a newer version is present.

Report results grouped by update, with ✅/❌ per file and a one-line summary.

**CHECKPOINT 2 (no approval).** If every jar/war check is ✅ (superseded counts as ✅), post the
comment straight away. If anything is ❌, or a same-name check is still waiting on step 4,
**don't** post it yet. Add the failing files to the Verify list. For the step 4 case, post it
after step 4 confirms the change. The changelog reverse-check notes go in the README either
way.

```bash
gh issue comment <ref> --body "All modified jars are present"
```

If no update in the issue has manual files (2b found no non-jar Additional Files, so step 4
won't post a `## Manual file diffs` comment), say so in the same comment instead:

```bash
gh issue comment <ref> --body "All modified jars are present, and there are no manual file diffs"
```

Decide this from 2b's result, which is known by now. Note in the README which wording you
posted.

## 4. Manual file diffs (only if some update has Additional Files)

The manual files are the **Additional Files** that 2b found for the updates in the issue, with
nothing taken from the issue text. Skip this step if no update has any (the step 3 comment already
says "no manual file diffs"), unless step 3 queued
same-name jars/wars. In that case run `checkManualFiles` for those only, and don't post a
`## Manual file diffs` comment.

- Leave out files that are only **Added**. They don't exist in the baseline pack, and
  `checkManualFiles` requires them to. List them separately and confirm each one exists in `$PACK`.
- Also pass the same-name Modified jars/wars from step 3 in the same run. That saves a pack
  cycle. Report their results in step 3's jar result, never in the manual file diffs comment.
- Feed the paths to `checkManualFiles` on stdin: the paths, an empty line, then `y`. If stdin runs
  out before the `y`, the function aborts with `No confirmation received`:

```bash
printf '%s\n' '<path1>' '<path2>' '' 'y' \
  | zsh -c 'autoload -U ~/.zsh/functions/*(:t); checkManualFiles <version>' \
  > "$SCRATCH/manual-diff.raw" 2>&1
```

  It re-extracts the pack, applies production updates, snapshots the files, applies staging, and
  diffs. The pack ends in the same staging state, which is why this step runs last. Run it with
  `run_in_background`, like step 1. (Skip running it if you already ran it in step 1 as the
  shortcut.)
- **Check the run before using the output.** If it exited non-zero, or the raw output contains
  `❌`, don't post the diff comment. Put the relevant lines in the Verify list and continue with
  step 5. Report every `⚠️  Not found: <path>`: the
  function drops that path and carries on, so it's either a typo or a file that was actually Added.
  `⚠️  removed by staging update: <path>` means staging deleted the file. That's expected only if
  Additional Files lists it as **Removed**, so flag it otherwise.
- Clean up the output: strip ANSI colors, and change the temporary baseline path and the pack path
  to `a/` and `b/`:

```bash
sed -E $'s/\x1b\\[[0-9;]*m//g' "$SCRATCH/manual-diff.raw" \
  | sed -E 's#[ab]/[^ ]*/tmp\.[A-Za-z0-9]+/#a/#g; s#b/Users/[^ ]*/wso2am-[^/ ]+/#b/#g'
```

- Keep only the `✅ unchanged:` / `⚠️ changed:` lines and the diff hunks for the manual files.
  Leave out the `.jar`/`.war` results. Drop the freshPack and
  update-tool noise. Show the result to the user.
- Write the comment to a file in the scratchpad and post it with
  `gh issue comment <ref> --body-file <file>`. Use this format:

  ````markdown
  ## Manual file diffs

  `repository/resources/conf/templates/.../web.xml.j2`
  ```diff
  <diff hunks>
  ```

  Unchanged: `<path>` (if any)
  ````

  Post it without asking first, because the diff is factual. If a file that Additional Files
  lists as **Modified** comes out unchanged, still post, but add it to the Verify list. The
  same goes for every `Not found` / unexpected `removed by staging update` line.

**DS:** after `checkManualFiles` has finished, also run `checkManualFilesDs`. It uses the same
stdin protocol and re-runs `freshPackDs`, so this is also safe as the last step.

- Pass every manual path except Added-only ones (the same rule as AIO). `checkManualFilesDs` tracks each path in whichever components it exists
  in (`ℹ️ Only in [gw] (not in [acp, tm]): <path>`) and diffs it only there. It rejects a path only
  if it is missing from **all three** (`⚠️ Not found in any component`). Report those, and the
  "Only in" notes, to the user. A path that exists in only some components is normal: for example,
  gateway-only config is only in UGW.

```bash
printf '%s\n' '<path1>' '' 'y' \
  | zsh -c 'autoload -U ~/.zsh/functions/*(:t); checkManualFilesDs <version>' \
  > "$SCRATCH/manual-diff-ds.raw" 2>&1
```

- The output is labelled `✅ [acp|tm|gw] unchanged:` / `⚠️  [label] changed:` /
  `⚠️  [label] removed by staging update:`. In the comment, leave out a component section that has
  no tracked files. Clean it up the same
  way, with one extra rule that drops the per-component baseline folder:

```bash
sed -E $'s/\x1b\\[[0-9;]*m//g' "$SCRATCH/manual-diff-ds.raw" \
  | sed -E 's#[ab]/[^ ]*/tmp\.[A-Za-z0-9]+/#a/#g; s#a/(acp|tm|gw)/#a/#g; s#b/Users/[^ ]*/wso2am-[^/ ]+/#b/#g'
```

- Post **one** combined comment for AIO and DS, with the same per-file format inside each section:

  ```markdown
  ## Manual file diffs

  ### AIO
  ...
  ### ACP
  ...
  ### UGW
  ...
  ### TM
  ...
  ```

## 5. Suggested promotion order (report-only)

Order only matters for updates that could conflict. Jars are left out on purpose: the update
tool detects jar overlaps correctly, so updates that only share jars don't need ordering. Conflicting updates must be promoted in the
**same order they reached staging**. The **PR merge order** is checked alongside it: the two should
agree, and any disagreement is flagged to the user. This step gives advice only: don't post a comment, and don't
promote or change anything on UMT.

### 5a. Find conflict groups

Do this after 2b, using what it read from each update's UMT view page:

- **Manual files:** its Additional Files paths, e.g. `repository/resources/conf/default.json`.
  Jars and wars never count. For DS, the same relative path in AIO and in a component counts as
  the same file.
- **UI portals:** `publisher`, `devportal` or `admin`, from its webapp paths, or from a
  `UI(Publisher portal)`-style line in the issue.

Only updates in the **Promote** category (2b) count. Updates from another version, unlisted
staging updates, and updates already in UAT / UATStaging aren't promoted by the user, so they
never join a conflict group. If one was
put in a group, drop it, and drop any group that's left with fewer than two
updates. In the 5c report, name the dropped updates once as "not promoted by you".

A **conflict group** is any manual-file path or portal touched by **two or more** updates. If
there are none, report "No conflicts: any promotion order is fine" and skip 5b.

### 5b. Staging timestamps (only for updates in a conflict group)

Normally you've already done this during the step 2b pass, which reads the timestamp for every
update that has a manual file or UI portal. Use this section to get any
timestamps still missing, and as the procedure for reading them.

Do this **by hand** in Chrome, not with a script. Load the Chrome tools in one ToolSearch call:
`tabs_context_mcp`, `tabs_create_mcp`, `navigate`, `computer`, `find`, `tabs_close_mcp`. Use one tab
for all updates and close it at the end.

For each update:

1. Navigate to `https://umt.wso2.com/update?updateId=<id>&type=viewUpdate`. If the page says
   "Access Denied", ask the user to connect to the VPN, as in 2b.
2. Take a screenshot (`scale` 0.6 or above). Find the **Lifecycle history** button (history icon,
   id `btnShowLifecycleStateChangeLogModal`) and click it. Use `find` if it isn't obvious.
3. Take a screenshot of the modal. It has a table with columns Timestamp | From | To | Changed By.
4. Look at the pagination under the table. If there is more than one page, click **Next** until it
   is disabled, so you are on the last page, and take a screenshot after each click.
5. On the last page, read the timestamp of the **last** row where From = `StagingRequested` and
   To = `Staging` (e.g. `Oct 3, 2026 4:58:13 PM`). Duplicate rows are common and harmless. If a
   timestamp is hard to read, use `zoom`.
6. If no `StagingRequested → Staging` row exists, record "no staging timestamp" for that update.
7. Close the modal (its close button or ×) before moving on.

Only ever click the Lifecycle history button, the modal's Next/Previous, and its close button.
Never click anything else on UMT (Promote, Demote, Save, Update, ...).

**PR merge order (for the same updates).** For each update in a conflict group:

1. Get its PR URLs from the 2b API result (`prs`). If the API failed, read them from the
   update's `viewUpdate` page: "Pull Request Analysis Results" → **Pull Requests** (screenshot,
   or `find` the list).
2. For each PR, run
   `gh pr view <pr-url> --json mergedAt,baseRefName,state -q '{mergedAt,baseRefName,state}'`.
   This works for the `wso2-support/*` repos (e.g. `carbon-apimgt`, `apim-apps`).
3. The update's **merge time** is the latest `mergedAt` among its PRs, because the update is only
   complete when its last PR has merged. Keep the repo and branch (`baseRefName`) of each PR for
   the report.
4. A PR that isn't `MERGED` has no merge time. Flag it, because that update's merge order can't be
   decided.

Within a group, merge order is strongest when the PRs are in the **same repo and branch**: the
later merge then contains the earlier change. PRs in different repos or branches don't strictly
order each other. Still show their merge times, but mark the comparison as "different branches"
so the user can weigh it.

### 5c. Report (goes in the README)

Every ⚠️ below (orders differ, missing timestamp or merge time) is also a Verify item.

- **One table per conflict group:** shared file/portal | update ID | staging timestamp | PR merge
  time (repo@branch) | manual files? Sort it by staging timestamp. Under the table, say whether
  the **PR merge order matches the staging order**:
  - ✅ "Staging order and PR merge order agree", or
  - ⚠️ **"Orders differ"**, showing both orders side by side (e.g.
    `staging: 20028 → 20324` vs `merged: 20324 → 20028`). Tell the user that the suggested order
    below follows staging, and that they should decide before promoting. Mention when the
    disagreeing PRs are on different repos/branches, because that makes the merge order weaker
    evidence.
- **Suggested promotion order:** every update in any conflict group, sorted by staging timestamp.
  Both orders come from the same timestamps, so an update that is in two groups still gets one
  position that suits both. If any group's orders differ, repeat the ⚠️ next to the order.
- **Mark the updates that have manual files** (non-jar Additional Files) with 📄 in the
  suggested order, e.g.

  ```
  1. 20028 📄 manual files: promote, get the manual files approved, and wait until it reaches UATStaging
  2. 20324
  3. 20311 📄 manual files: promote, get approval, wait for UATStaging
  ```

  The reason: on UMT an update with manual files goes to **UATStaging approval** first, while one
  without manual files moves straight to UATStaging. If you promote several at once, a later
  update without manual files can overtake an earlier one that's still waiting for approval. So
  after promoting a 📄 update, wait for its approval before promoting the next one in the order.
- Then add: "The rest can be promoted in any order: …". Mark 📄 on those too, for awareness.
- Flag any update in a group with no staging timestamp or no merge time, because its order can't
  be fully checked.

## 6. Trigger TestGrid builds

**APIP: skip this step** (see "API Platform (APIP) products").

The last step. Trigger the staging UI and profile test builds, and the migration tests where they
apply, then post the run links on the issue.

`<v>` is the full version (e.g. `4.3.0`). `<vd>` is the same without dots (e.g. `430`).

| Test | Job URL (`<job>`) | When |
| --- | --- | --- |
| UI tests | `https://testgrid.wso2.com/job/U2/job/UI-Tests/job/product-apim/job/Staging/job/apim-<v>-ui-integration-staging-testgrid-pipeline/` | always |
| Profile tests | `https://testgrid.wso2.com/job/Kubernetes-deployments/job/APIM/job/APIM<vd>/` | always |
| Migration tests | `https://testgrid.wso2.com/job/U2/job/Integration-Tests/job/product-apim/job/migration/job/apim-<v>-migration-testgrid-pipeline/` | only if major.minor is `4.2`, or the version is ≥ 4.5.0 (`sort -V`, as in the DS check) |

1. **CHECKPOINT 3 (no approval).** Trigger the 2 or 3 jobs straight away. Record in the README
   which jobs were triggered.
2. Use one Chrome tab. Load `tabs_context_mcp`, `tabs_create_mcp`, `navigate`, `computer`
   (screenshots and `zoom`), `find` and `tabs_close_mcp` in one ToolSearch call. Then, for each job
   in order (UI, Profile, Migration):
   1. **Record the next build number before triggering.** Navigate to
      `<job>api/json?tree=nextBuildNumber,lastBuild[number]` and read it from a screenshot
      (`zoom` if it's small). `get_page_text` is permission-denied on testgrid.wso2.com, but
      screenshots work.
      If you get a 404, a login page, or "Permission denied for this action on this domain" (the
      Chrome extension has no access to testgrid.wso2.com), skip **that** job and add it to the
      Verify list with the job URL, so the user can trigger it by hand. Don't guess another URL,
      and don't work around the permission (no `curl` and no JS `fetch` to trigger builds).
   2. **Trigger.** Navigate to `<job>build?delay=0sec` and take a screenshot.
      - If a parameters form appears, leave every value at its default.
      - `find` the **Build** button and click it. This is the only click allowed on TestGrid.
      - If the page asks for anything unexpected, don't click. Skip that job and add it to the
        Verify list.
   3. **Confirm the run started.** Wait a few seconds, then reload
      `<job>api/json?tree=lastBuild[number,url]` until `lastBuild.number` ≥ the recorded
      `nextBuildNumber`. The build may sit in the queue first, so try for up to about a minute.
      - The run link is `<job><number>/`.
      - Open it and check that it says "Started by user" with the user's name. If someone else
        started a build at the same moment, find the user's own run in the build history.
3. **Post one comment** with `gh issue comment <ref> --body-file <file>`, without asking first.
   Include only the jobs that actually started. If none did, don't post.

   ```
   UI tests: <ui run link>
   Profile tests: <profile run link>
   Migration tests: <migration run link>
   ```

   Only include the `Migration tests:` line for 4.2.x and for 4.5.0 and above.
4. Don't wait for the builds to finish. Close the tab.

## Results mode: `/peer-test <issue> results`

Run this later, once the TestGrid builds from step 6 have had time to finish (UI and profile runs
take about 30 minutes or more). In this mode, skip every other step.

1. Fetch the issue's comments and find the user's `UI tests:` / `Profile tests:` /
   `Migration tests:` comment from step 6. Take the run links from it. If there isn't one, say so
   and stop.
2. Use one Chrome tab (load `tabs_context_mcp`, `tabs_create_mcp`, `navigate`, `computer`, and
   `tabs_close_mcp`). For each run, navigate to `<run>api/json?tree=result,building,duration`
   and read it from a screenshot. `get_page_text` is permission-denied on testgrid.wso2.com.
   - `"building": true`: report that it's still running and stop. The user can run results
     mode again later.
   - `"result": "SUCCESS"`: ✅.
   - `FAILURE` / `UNSTABLE` / `ABORTED`: classify it before reporting, as below.
3. **Classifying a failed run.** A red build isn't automatically a product failure. Look at
   `<run>testReport/api/json?tree=passCount,failCount,skipCount` (if there is one) and at the end
   of `<run>consoleText`. Take screenshots, scroll to the end, and `zoom` in.
   - **Harness crash (UI):** Cypress dies with `Cannot read properties of null (reading 'reading')`
     in `NetworkProxy.setHttpBuffer`. No assertion fails, and the remaining specs never run.
     Report how many specs actually ran out of the total. A partial run gives no coverage, so it
     needs a re-run, not a "pass".
   - **Shared-cluster teardown (profile):** `kubectl wait … timed out` on every pod, then cleanup
     reports that the Helm release / Fargate profile created earlier in the same build no longer
     exists. Someone else's profile test tore the shared cluster down. It needs a re-run once the
     cluster is free.
   - **Anything else:** list the failing tests or specs and treat it as a possible real
     regression.
4. **CHECKPOINT (no approval).** If **every** triggered test passed, post right away in the
   user's format (from #19435), with one line per test that was triggered, in this order:

   ```
   ✅ UI tests passed
   ✅ Migration tests passed
   ✅ Profile tests passed
   ```

   Never post ✅ for a test that didn't pass. If any failed, crashed or is still running, post
   nothing. Put the results table (test | run link | result | classification) in the README
   and add a Verify item saying what's needed (e.g. a re-run). Close the tab, then write the
   README (see "Finish: README", results-mode variant).

## Finish: README

Write the README at the end of every run, including a run that stopped on an error. Build it
from `$SCRATCH/readme-notes.md`:

`~/Code/APIM-packs-patches/peer-tests/APIM-<version>-<issue>/README.md`

(create the folder). Results mode writes `RESULTS.md` in the same folder, using the same
structure. Write it for someone who wasn't watching the run, in plain sentences. Never include
signed UMT `downloadURL`s.

```markdown
# Peer Test APIM <version>: #<issue>

**Status:** ✅ Nothing to verify / ⚠️ <n> items need your verification

## Verify
<!-- The most important part. One numbered item per decision or check the user must make.
     Each item says what was found, why it matters, and exactly what to do, with links. -->
1. ⚠️ **20344 is in Staging but not in the issue.** UMT: <link>. Confirm whether it belongs in
   this peer test. If yes, add it to the issue description. It's in the matrix because it's in
   Staging.
2. ⚠️ **20519 is a security update with no security advisory.** UMT: <editUpdate link>,
   security issue: <security-internals link>. Add the advisory (WSO2-YYYY-NNNN) in the edit
   view's Security Advisories section before promoting.
3. ...

## What I did
<!-- One short line per step, in order: what ran, what it found, and the comment link if
     something was posted. Mark skipped steps as skipped, with the reason. -->
- Created issue / used #<issue>
- Built the staging packs (AIO[, ACP, UGW, TM])
- Posted the applied lines + staging matrix: <link>
- Posted the UAT / UATStaging list (<n> updates): <link>
- UMT checks: <n> to promote, all statuses Successful / <flags>
- Security updates: <n> (<ids>); <m> without a security advisory (<ids>) / none
- Jar check: posted "All modified jars are present[, and there are no manual file diffs]": <link>
  / not posted: <why>
- Manual file diffs: posted <link> / none / not posted: <why>
- Promotion order: <no conflicts / suggested order>
- TestGrid: UI <link>, Profile <link>, Migration <link> / skipped: <why>

## Update classification
<the 2b table, plus the To promote list and the UAT/UATStaging count>

## Jar / war check
<per-update ✅/❌, supersession notes, changelog reverse-check notes>

## Suggested promotion order
<5c output>

## Next
- Run `/peer-test <issue> results` once the TestGrid builds finish (~30 min+).
```

- **Verify** lists every ⚠️ / ❌ / skipped item from the run, and only those. If there are none,
  say "Nothing to verify" in the Status line, and keep the section with "None".
- Then tell the user the README path. Repeat the Status line and the Verify items in the chat
  reply, so they don't have to open the file to see what needs attention.
