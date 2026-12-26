# Publishing checklist — GitHub and the DSH Plugin Marketplace

Nothing in this file has been run: the repository is prepared **locally only**
(one commit, no remote, no push) as of 2026-12-26. Creating the GitHub
repository, pushing, and tagging need your GitHub account and are deliberately
left unexecuted.

## 1. Before you push

- [ ] `node .verify/cordis-inspect-safe.test.mjs` is green (12 checks).
- [ ] `npm pack --dry-run` lists `index.js`, `cordis.patch.yml`, `locale/en.json`,
      `icon.svg`, `README.md`, `LICENSE`, `docs/` — and none of `STATE.md`,
      `.verify/` (see `files` in `package.json`).
      Inside the DSH sandbox npm cannot write its global cache; use `--cache <temp dir>`.
- [ ] `locale/en.json` → `meta.detail` points at `docs/DETAIL.md`, which is exactly
      one image line (`preview.svg`, 640 × 300, no text).
- [ ] `package.json` → `repository`, `homepage`, `bugs` match the repo you create.
      They assume `github.com/schicker108/dsh-cordis-inspect-safe`; change them if
      you use another name or account.
- [ ] `docs/UPSTREAM-ISSUE.md` is the draft for the upstream fix (attach
      `docs/upstream-fix.patch` — apply-verified against 0.2.2-rc.5); file it at
      `deepseek-ai/deepseek-harness` **before** publishing, so the plugin page can
      reference the open issue.

## 2. Create the repository and push

```powershell
cd D:\DeepseekHarness\_plugins\cordis-inspect-safe
# the repository was already initialised and has one commit; if not:
#   git init -b main; git add -A; git commit -m "cordis-inspect-safe 0.1.0"
gh repo create schicker108/dsh-cordis-inspect-safe --public --source . --remote origin --description "DeepSeek Harness: tolerant Cordis inspect tools — parameterized Service/Config/Slot queries that accept object or JSON-string input (fixes the built-in \"input must be an object\" dead end)" --push
gh repo edit schicker108/dsh-cordis-inspect-safe --add-topic dsh-plugin --add-topic deepseek-harness --add-topic cordis --add-topic inspection
git tag v0.1.0
git push origin v0.1.0
```

Without the GitHub CLI: create an empty public repo `dsh-cordis-inspect-safe` in the
web UI, then `git remote add origin https://github.com/schicker108/dsh-cordis-inspect-safe.git && git push -u origin main`, and add the topics under *About → Topics*.

## 3. Marketplace

The [DSH Plugin Marketplace](https://github.com/bradeGithub/DSH-Plugins-Marketplace)
lists repositories by the GitHub topic **`dsh-plugin`** — adding that topic (step 2)
is the listing. Direct install via *Plugins → Add plugin*:

```
git+https://github.com/schicker108/dsh-cordis-inspect-safe.git
```

The package is `"private": true` on purpose: that only blocks an accidental
`npm publish`; git-URL installs are unaffected (same as the sibling plugins).

## 4. After the first release

- Install it once from the git URL on a clean profile and open a **new** session
  (bundle tools mount at session creation); run
  `cordis_inspect_query_safe {platform:"host", provider:"Service", method:"listService", input:"{\"service\":\"sessionPersistence\"}"}`
  — the exact contract must come back, and the same call with a real object too.
- Retirement condition: when an upstream DSH release fixes the built-in
  `cordis_inspect_query` (see `docs/UPSTREAM-ISSUE.md`), remove this bundle from the
  profile via the plugin manager and archive the repo with a pointer to the fix.
