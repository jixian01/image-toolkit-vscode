# Publishing to the VS Code Marketplace

This guide takes you from this repo to a live listing at
`https://marketplace.visualstudio.com/items?itemName=<publisher>.image-toolkit-vscode`.

## 1. One-time setup: publisher account + token

The Marketplace is backed by Azure DevOps.

1. Create a free **Azure DevOps organization**: <https://azure.microsoft.com/services/devops/> → sign in with any Microsoft account → "Create new organization" (any name, e.g. `myname`).
2. Create a **Personal Access Token (PAT)**: <https://dev.azure.com/<org>/_usersSettings/tokens> → **New Token**:
   - Name: e.g. `vsce-publish`
   - Organization: **All accessible organizations**
   - Expiration: as you like (90 days default; tokens expire — you'll re-login then)
   - Scopes: click **Custom defined** → under *Marketplace* set **Manage** → ✅
   - Copy the token — it is shown only once.
3. Create and login your publisher (lowercase id, this is part of your extension ID):

   ```bash
   npx @vscode/vsce create-publisher <your-publisher-id>   # paste the PAT when asked
   npx @vscode/vsce login <your-publisher-id>
   ```

   (Alternative: <https://marketplace.visualstudio.com/manage> → "Create publisher".)

## 2. Fill in the required identity fields

In `package.json` replace the placeholders:

```jsonc
{
  "publisher": "<your-publisher-id>",           // REQUIRED before publishing
  "version": "0.4.0",
  "repository": {                               // strongly recommended —
    "type": "git",                              // shown on the listing, and
    "url": "https://github.com/<you>/image-toolkit-vscode"  // vsce warns without it
  },
  "bugs":    { "url": "https://github.com/<you>/image-toolkit-vscode/issues" },
  "homepage": "https://github.com/<you>/image-toolkit-vscode#readme"
}
```

Push the repo to GitHub first (it's already a clean git repo):

```bash
git remote add origin https://github.com/<you>/image-toolkit-vscode.git
git push -u origin master        # or: git branch -M main && git push -u origin main
```

## 3. Pre-publish checklist (already done in this repo ✅)

| Item | Status |
| --- | --- |
| `icon.png` 128×128 | ✅ included |
| `README.md` (listing page) + screenshot | ✅ `docs/screenshot.png` |
| `CHANGELOG.md` (shown under "Changelog" tab) | ✅ |
| `LICENSE` (MIT) | ✅ |
| `engines.vscode` | ✅ `^1.74.0` |
| `galleryBanner` color + dark theme | ✅ |
| No runtime `node_modules` (nothing to bundle) | ✅ plain CommonJS `extension.js` |
| Tests green | ✅ `npm test` (47 checks) |
| `.vscodeignore` excludes `test/`, `samples/`, `.test-userdata/` | ✅ |

Before every publish, sanity-check the package locally:

```bash
npm test
npx @vscode/vsce ls          # review exactly which files go into the vsix
npx @vscode/vsce package     # (after repository is set, --allow-missing-repository is no longer needed)
code --install-extension image-toolkit-vscode-<version>.vsix
# → reload window, click a PNG, click an image in a markdown preview
```

## 4. Publish 🚀

```bash
npx @vscode/vsce publish                # publishes current version
# or bump automatically:
npx @vscode/vsce publish patch          # 0.4.0 -> 0.4.1
npx @vscode/vsce publish minor          # 0.4.0 -> 0.5.0
npx @vscode/vsce publish major          # 0.4.0 -> 1.0.0
```

The command also creates the git tag `v<version>` if a `repository` is set — push it:

```bash
git push --tags
```

The listing appears within a few minutes; VS Code users can find it by searching
`image-toolkit-vscode` (or "Image Toolkit"). Manage it at <https://marketplace.visualstudio.com/manage>.

**Users then install:**

- Extensions view → search **"Image Toolkit"** → Install, or
- Command line: `code --install-extension <publisher>.image-toolkit-vscode`

## 5. Update later

1. Make changes, run `npm test`
2. Update `CHANGELOG.md` (add a section for the new version)
3. `npx @vscode/vsce publish <patch|minor|major>` — done. VS Code auto-updates users
   (extensions update silently in the background).

## 6. Optional: publish from CI (GitHub Actions)

Store the PAT as the repo secret `VSCE_PAT`, then:

```yaml
# .github/workflows/publish.yml
name: Publish
on:
  push:
    tags: ['v*']
jobs:
  publish:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20 }
      - run: npm ci && npm test
      - run: npx @vscode/vsce publish -p ${{ secrets.VSCE_PAT }}
```

Then releasing = `npx @vscode/vsce publish patch && git push --tags`.

## 7. Optional: Open VSX (VSCodium, GitLab Web IDE, etc.)

```bash
npx ovsx create-publisher <publisher> -p <token>   # token from open-vsx.org (free)
npx ovsx publish -p <token>
```

## Gotchas & tips

- **PAT expired?** → `npx @vscode/vsce login <publisher>` again with a fresh token.
- `repository` missing → vsce refuses/warns and the listing shows no source link (bad for trust).
- The README on the Marketplace is rendered from the vsix — relative image paths (`docs/screenshot.png`) work because the file is packaged. If you later host screenshots elsewhere, use absolute URLs.
- Don't edit the version in `package.json` by hand and publish — prefer `vsce publish patch/minor/major` so the tag matches.
- The `publisher: "local"` currently in `package.json` is a dev placeholder — step 2 replaces it.
- Keep `--allow-missing-repository` OUT of your normal workflow once `repository` is set, so vsce validates it.
