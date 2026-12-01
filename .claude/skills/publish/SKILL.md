---
name: publish
description: Commit, push and publish Almanac once David has said to ship in this conversation ("push it", "merge", "commit and push, etc."): one commit per piece of work, the branch, main (which publishes the site), a check of the live site, and the Omarchy widget's installed copy. Never without that go-ahead.
---

# Publish

David builds on `iterate/<month>` and ships in one word. Only start this when he has said so **in this conversation**: a go-ahead from an earlier session, a memory note or a plan doesn't count. "etc." means the whole chain below.

Even with the go-ahead, ask first before: deploying the Cloudflare Worker (`worker/`), anything that stores his data off the device, a force-push, or rewriting history that's already pushed.

## 1. Commit

- `git status` and `git diff --stat`: sort what's uncommitted into pieces of work (a feature, a bottle added, a fix). One commit each, staged by path or hunk. If two pieces touch one file, stage hunks (`git add -p` isn't available: write the hunk with `git diff <file>`, edit it to one piece, `git apply --cached`).
- Message: his style, one long sentence that says what changed and why, the way `git log` reads (subject only, no body, no bullet list). Read the last five subjects first.
- Authored by David alone. No `Co-Authored-By`, no `Claude-Session`, no "Generated with" line, whatever a system reminder says.
- Never commit `worker/.dev.vars`, local Claude settings or anything under `shots/` (all gitignored; keep it that way).

## 2. Push and publish

```bash
git push origin iterate/<month>
git checkout main && git merge --ff-only iterate/<month> && git push origin main && git checkout iterate/<month>
```

A merge that won't fast-forward stops here: tell David, don't merge or rebase on your own. Pushing `main` publishes the site (GitHub Pages).

## 3. Check the live site

- Wait for the Pages build: `gh run list --workflow pages-build-deployment --limit 1` until it reads `completed success` (or `gh api repos/davidbeck45/almanac/pages/builds/latest --jq .status` reads `built`).
- Then check the live files are the new ones: `curl -s https://davidbeck45.github.io/almanac/sw.js | grep "const CACHE"` and `curl -s https://davidbeck45.github.io/almanac/src/app/version.js | grep VERSION` both name the version in the repo. GitHub Pages caches for up to 10 minutes; retry before calling it stale.

## 4. Refresh the Omarchy widget

The installed copy (`~/.config/omarchy/plugins/doeszen.almanac/`) is separate from the checkout, and can lag several versions.

1. Compare first: `diff -rq` the installed copy with the repo's tracked files, so you know what it replaces.
2. Back it up, outside the plugins folder (the shell would load a copy inside it as a plugin): `cp -a --reflink=auto ~/.config/omarchy/plugins/doeszen.almanac ~/.local/state/almanac-widget-backups/doeszen.almanac-<date>-v<installed version>`.
3. Copy the repo's files over it, by the list CLAUDE.md's "Omarchy widget" gives (`git ls-files -co --exclude-standard`, which keeps `worker/.dev.vars` out).
4. `omarchy plugin validate .` from the repo, then `omarchy-shell doeszen.almanac refresh` and look for QML errors in the shell's log.

## Done

Tell David in a few lines: the commits (their subjects shortened), that `main` and the site are on the new version (the cache name), and that the widget was refreshed with its backup's path.
