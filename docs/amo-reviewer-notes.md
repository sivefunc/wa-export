# Notes for Firefox Add-ons reviewers

The release workflow sends the section below to Mozilla's reviewers with each version (by hand: paste it
into **Notes to Reviewer**). Update the version numbers when WA-JS or fflate change.
Mozilla allows 3,000 characters below the line; the release stops if it's longer.

---

**What it does.** In WhatsApp Web's "Select messages" mode, the add-on adds an Export button. The toolbar icon's
popup turns that mode on in the open chat, by clicking WhatsApp's own menu, and shows the settings. It reads only
the selected messages and their files and saves them as one file (ZIP, HTML, PDF or image), locally. No
background script, no analytics; the only permission is `storage` (export settings).

**Network.** Selected media that isn't cached yet is downloaded by WhatsApp Web's own code, as when you open
it. The add-on's only request of its own (HTML, PDF and image formats) is for the small profile pictures
WhatsApp Web already shows: `GET_AVATARS` in `src/page/handlers.ts` only fetches `https://` URLs on
`whatsapp.net`, without cookies or referrer.

**Build from the attached sources** (Node 22.12+, pnpm 10.29.2 through `corepack enable`):

    pnpm install --frozen-lockfile
    pnpm exec wxt build -b firefox

`.output/firefox-mv3/` matches the uploaded package.

**Third-party code**

- `vendor/wppconnect-wa.js` is WA-JS 4.8.7-alpha.0 (Apache-2.0, https://github.com/wppconnect-team/wa-js). It
  runs in the page because it reads WhatsApp Web's message store, the only way to get the selected messages.
  It is the project's nightly build of commit `0ecf8f6821717e9b8c0bb2ff094587939601da66`, because it has a fix
  (their #3832) no release has yet. The exact package is in the sources:
  `vendor/wppconnect-wa-js-4.8.7-alpha.0-0ecf8f68.tgz`, SHA-256
  `7d78ad643f55fac10bf5ee4ae574f43e8f943563228602ddb77715ef057a6ac8`.
- `scripts/build/vendor-wa-js.ts` makes two changes to it: a line above the bundle turns off WA-JS's own usage
  pings (`disableGoogleAnalytics`), and a Node-only `eval("require")("stream")` becomes the `ReferenceError`
  it throws in a browser, so the file has no eval.
- `fflate` 0.8.3 (MIT) builds the ZIP files.

**No innerHTML.** The UI is built with `createElement`. For PNG and PDF, the escaped HTML is parsed with
`DOMParser`, sanitized (`src/export/raster/safe-html.ts`) and measured in a closed, offscreen shadow root. It
loads nothing. `tests/no-eval.test.ts` and `tests/bundle.test.ts` enforce this.

**Testing.** WhatsApp Web needs an account on a phone, so we can't provide credentials. With any account: open a
chat, click the add-on's icon (or ⋮ → Select messages), tick a few, and click Export next to Forward. Without one,
`pnpm test:firefox` runs the writers in a Firefox content script on a fictional chat.
