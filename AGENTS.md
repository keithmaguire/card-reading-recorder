# Agent Instructions

This project uses **bd** (beads) for issue tracking. Run `bd onboard` to get started.

## Quick Reference

```bash
bd ready              # Find available work
bd show <id>          # View issue details
bd update <id> --claim  # Claim work atomically
bd close <id>         # Complete work
bd prime              # Refresh Beads context
```

## Non-Interactive Shell Commands

**ALWAYS use non-interactive flags** with file operations to avoid hanging on confirmation prompts.

Shell commands like `cp`, `mv`, and `rm` may be aliased to include `-i` (interactive) mode on some systems, causing the agent to hang indefinitely waiting for y/n input.

**Use these forms instead:**
```bash
# Force overwrite without prompting
cp -f source dest           # NOT: cp source dest
mv -f source dest           # NOT: mv source dest
rm -f file                  # NOT: rm file

# For recursive operations
rm -rf directory            # NOT: rm -r directory
cp -rf source dest          # NOT: cp -r source dest
```

**Other commands that may prompt:**
- `scp` - use `-o BatchMode=yes` for non-interactive
- `ssh` - use `-o BatchMode=yes` to fail instead of prompting
- `apt-get` - use `-y` flag
- `brew` - use `HOMEBREW_NO_AUTO_UPDATE=1` env var

<!-- BEGIN BEADS INTEGRATION -->
## Issue Tracking with bd (beads)

**IMPORTANT**: This project uses **bd (beads)** for ALL issue tracking. Do NOT use markdown TODOs, task lists, or other tracking methods.

### Why bd?

- Dependency-aware: Track blockers and relationships between issues
- Version-controlled: Built on Dolt with cell-level merge
- Agent-optimized: JSON output, ready work detection, discovered-from links
- Prevents duplicate tracking systems and confusion

### Quick Start

**Check for ready work:**

```bash
bd ready --json
```

**Create new issues:**

```bash
bd create "Issue title" --description="Detailed context" -t bug|feature|task -p 0-4 --json
bd create "Issue title" --description="What this issue is about" -p 1 --deps discovered-from:bd-123 --json
```

**Claim and update:**

```bash
bd update <id> --claim --json
bd update bd-42 --priority 1 --json
```

**Complete work:**

```bash
bd close bd-42 --reason "Completed" --json
```

### Issue Types

- `bug` - Something broken
- `feature` - New functionality
- `task` - Work item (tests, docs, refactoring)
- `epic` - Large feature with subtasks
- `chore` - Maintenance (dependencies, tooling)

### Priorities

- `0` - Critical (security, data loss, broken builds)
- `1` - High (major features, important bugs)
- `2` - Medium (default, nice-to-have)
- `3` - Low (polish, optimization)
- `4` - Backlog (future ideas)

### Workflow for AI Agents

1. **Check ready work**: `bd ready` shows unblocked issues
2. **Claim your task atomically**: `bd update <id> --claim`
3. **Work on it**: Implement, test, document
4. **Discover new work?** Create linked issue:
   - `bd create "Found bug" --description="Details about what was found" -p 1 --deps discovered-from:<parent-id>`
5. **Complete**: `bd close <id> --reason "Done"`

### Git Remote and Beads Synchronization

The repository has a GitHub remote:

- `origin`: `https://github.com/keithmaguire/card-reading-recorder.git`
- The primary branch is `master`, tracking `origin/master`.
- Verify the actual checkout, branch, upstream and remote with `git status -sb`, `git branch --show-current` and `git remote -v`; do not assume a worker branch is the primary branch.
- The old local-only/no-remote restriction no longer applies. Normal authorized Git integration and pushes use `origin` and the current branch's configured upstream.
- Remote availability is not blanket commit/push permission. The conservative profile remains active: commit, pull/rebase, push and remote issue sync require user/orchestrator authority. Never force-push, rewrite published history or create/delete remote branches without specific authorization.

Beads synchronization is separate from code synchronization:

- Beads stores issues and history in the local Dolt database. `.beads/issues.jsonl` is a passive export, not the database, a complete backup or a cross-machine sync protocol.
- At this update, Git `origin` is configured but `bd dolt remote list --json` is empty. A successful `git push` does not mean the Beads database was synchronized.
- Inspect `bd dolt remote list --json` before issue sync. Do not use the obsolete `bd sync` workflow or commit the local Dolt database into Git.
- This GitHub repository is public. Beads operational records contain private issue context and MUST NOT be replicated to this public remote. Do not follow a CLI auto-repair suggestion to add the public GitHub URL as a Dolt remote. Configure replication only to a separate private destination, with explicit user approval and verification of its visibility/access controls. Then use authorized `bd dolt pull` / `bd dolt push` according to the installed CLI's guidance.
- Report unconfigured or failed Dolt sync separately from Git push status. Do not silently configure remotes, discard issue history, or claim remote backup from the JSONL export alone.
- Beads JSONL records and interaction logs are private, ignored local files; automatic issue export is disabled. Do not force-add them or enable auto-export/public replication to make Git appear synchronized. The local Dolt database remains authoritative and ignored; preserve it and use an explicitly approved private backup destination.
- Use a GitHub noreply author email for future repository commits (the repository-local identity is configured). Do not change global Git identity or rewrite existing public history without explicit authorization. Never put credentials, private readings, exports, backups or agent transcripts under `web/` or its deck folders, even if Git-ignored: those directories may become deployment inputs.

### Important Rules

- ✅ Use bd for ALL task tracking
- ✅ Always use `--json` flag for programmatic use
- ✅ Link discovered work with `discovered-from` dependencies
- ✅ Check `bd ready` before asking "what should I work on?"
- ❌ Do NOT create markdown TODO lists
- ❌ Do NOT use external issue trackers
- ❌ Do NOT duplicate tracking systems

For more details, see README.md and docs/QUICKSTART.md.

## Landing the Plane (Session Completion)

**When ending a work session**, distinguish implementation completion, local commits, Git publication and Beads replication.

1. **File issues for remaining work** - Create issues for anything that needs follow-up.
2. **Run quality gates** (if code changed) - Tests, linters, builds; include new files in whitespace checks.
3. **Update issue status** - Close genuinely completed work and record remaining blockers honestly.
4. **Inspect local changes** - Run `git status -sb` and review the complete diff. Preserve unrelated changes and stashes.
5. **Integrate/publish when authorized** - The parent/integrating agent owns staging, logical commits and remote operations. Inspect/fetch the upstream before integration when authorized. With a clean worktree, use `git pull --rebase` if needed; stop on conflicts rather than discarding changes. Push to the configured upstream with `git push` (or set an upstream only when authorized). Never publish worker branches or unreviewed changes merely to make the tree clean.
6. **Handle Beads replication separately** - When configured and authorized, synchronize the Dolt remote using `bd dolt pull` / `bd dolt push`; otherwise report that issue history remains local. Do not substitute Git push or JSONL export for this step.
7. **Verify and hand off** - Report changed files, validation, issue status, current branch/commit, Git push result and Beads sync result. After an authorized push, verify with a fresh authorized fetch and `git status -sb`; report any ahead/behind state. If publication was requested but failed, report the exact command/error and do not call it published. If publication was not authorized, report the uncommitted/unpushed state rather than pushing automatically.

**CRITICAL RULES:**
- `origin` exists; do not repeat stale claims that this repository has no Git remote.
- Do not commit, pull/rebase, push or run Dolt remote sync without active authority. Never infer push permission from a request to edit files alone.
- Delegated workers/reviewers do not stage, commit, sync or push unless explicitly assigned that authority; the parent owns integration.
- Do not clear stashes, alter other worktrees or discard unrelated changes.
- A requested publish/sync is incomplete until verified successful; a permission-gated local handoff must clearly say what has not been published.

<!-- END BEADS INTEGRATION -->
