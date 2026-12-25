# Releasing

`.github/workflows/release.yml` publishes to Firefox Add-ons (AMO) and, once it's set up, the Chrome Web
Store. Pushing a `v*` tag does four things:

1. Runs every CI check (`ci.yml`): typecheck, build, unit tests on Node 22/24/26, Firefox and Chromium.
2. Checks that the tag matches `version` in `package.json`.
3. Uploads the Firefox zip and the Firefox sources zip with `wxt submit`, plus the Chrome zip if the
   `CHROME_EXTENSION_ID` variable is set, and sends them for review.
4. Creates a GitHub Release with the same three zips attached.

## Release a version

First write `docs/releases/<version>.md`: what changed, in plain words. Firefox Add-ons shows it to users and
the GitHub Release starts with it. The store page (name, summary and description in every language) comes from `store/<language>.md` and is
updated with each release. Mozilla's reviewers get the notes from
[amo-reviewer-notes.md](amo-reviewer-notes.md), so update those if the bundled libraries changed. Commit, then:

```sh
pnpm version patch -m "chore: release v%s"   # or minor / major: bumps package.json, commits, tags vX.Y.Z
git push --follow-tags
```

Then approve the run in the `stores` environment (Actions → the run → Review deployments). Store
review takes from hours to a few days; the stores email you the result.

## One-time setup

You can start with Firefox only and skip every Chrome step below. Until `CHROME_EXTENSION_ID` is set,
releases skip the Chrome Web Store with a notice; the Chrome zip is still attached to each GitHub
Release. To add Chrome later, do its steps and set that variable.

### 1. Submit the first version by hand

Neither store lets you create a new listing through the API, so the first version is uploaded manually.
Run `pnpm build && pnpm zip`, then:

- **Chrome:** in the [developer dashboard](https://chrome.google.com/webstore/devconsole) (US$5
  one-time registration), add an item, upload `.output/wa-export-<version>-chrome.zip`, and fill in the
  listing and Privacy tabs. Copy the 32-letter item ID, and the publisher ID from the dashboard's URL:
  `https://chrome.google.com/webstore/devconsole/<publisher-id>`.
- **Firefox:** at [AMO](https://addons.mozilla.org/developers/), submit a new add-on on the **listed**
  channel. Upload `.output/wa-export-<version>-firefox.zip`, then the sources zip when asked, with the
  notes from [amo-reviewer-notes.md](amo-reviewer-notes.md) in **Notes to Reviewer**. For screenshots,
  use the fictional ones in `docs/images/` (`whatsapp-menu-*.png`, `html-export-*.png`). The add-on ID is the
  gecko `id` in `wxt.config.ts`.

### 2. Get API keys

- **Chrome:** releases use version 2 of the Chrome Web Store API, with a Google Cloud service account
  ([Google's guide](https://developer.chrome.com/docs/webstore/service-accounts)):
  1. In the [Google Cloud Console](https://console.cloud.google.com/), create a project and enable the
     **Chrome Web Store API**.
  2. Create a [service account](https://console.cloud.google.com/iam-admin/serviceaccounts). It needs no
     roles.
  3. In the Chrome developer dashboard, under **Settings → Service account**, add the service account's
     email. A publisher can have only one.
  4. Back in the Cloud Console, create a **JSON** key for the service account and download it. Keep it out
     of this repo.
- **Firefox:** create a key at https://addons.mozilla.org/developers/addon/api/key/. The JWT issuer
  looks like `user:12345:678`. The same key works for `pnpm sign:firefox`.

### 3. Store them on GitHub

Settings → Environments → **New environment** `stores`:

- **Required reviewers:** add yourself, so a pushed tag waits for your approval before uploading.
- **Deployment branches and tags:** "Selected branches and tags", rule `v*` (tags only).
- **Environment variables** (IDs are not secret): `CHROME_EXTENSION_ID`, `CHROME_PUBLISHER_ID`,
  `CHROME_SERVICE_ACCOUNT_CLIENT_EMAIL` (`client_email` in the JSON key), `FIREFOX_EXTENSION_ID`.
- **Environment secrets:** `CHROME_SERVICE_ACCOUNT_PRIVATE_KEY`, `FIREFOX_JWT_ISSUER`, `FIREFOX_JWT_SECRET`.

Set the Chrome key from the file, so its line breaks stay intact, then delete the file:

```sh
jq -r .private_key key.json | gh secret set CHROME_SERVICE_ACCOUNT_PRIVATE_KEY --env stores
```

Set `CHROME_EXTENSION_ID` last: it's what makes releases include Chrome.

### 4. Check the keys

Actions → **Release** → **Run workflow** on `main`. A manual run is always a dry run: it builds and
checks that the keys work, but uploads nothing and creates no release. Add `main` to the environment's
deployment rule while you test this, or the run can't read the keys.

## If something fails

- **Tag doesn't match package.json:** delete the tag (`git push --delete origin vX.Y.Z`,
  `git tag -d vX.Y.Z`), fix the version, and tag again.
- **A store rejects the upload:** the other store may already have the new version, and no GitHub
  Release is created. Fix the problem and release a new patch version, because both stores refuse
  the same version twice.
- **Chrome refuses the key:** check that the service account's email is still listed in the developer
  dashboard under **Settings → Service account**, and that its key wasn't deleted in the Cloud Console. If
  it was, create a new JSON key and set the secret again.
