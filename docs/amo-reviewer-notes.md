# Notes for Firefox Add-ons reviewers

The release workflow sends the section below to Mozilla's reviewers with each version (by hand: paste it
into **Notes to Reviewer**). Update the version numbers when WA-JS or fflate change.

---

**What it does.** In WhatsApp Web's own "Select messages" mode, the add-on adds an Export button. It
reads only the selected messages and their files and saves them as one file: a ZIP, an HTML page, a
PDF or an image. Everything runs locally. It has no background script and no analytics, and its only
permission is `storage` (export settings). Selected media that WhatsApp Web hasn't cached yet is
downloaded by WhatsApp Web's own code (through WA-JS), as when you open it. The add-on's only request
of its own: for the HTML, PDF, PNG and JPEG
formats (not ZIP), the page-world code fetches the small profile pictures of the chat and of the
selected messages' senders, the ones WhatsApp Web shows in its chat list. `src/page/handlers.ts`
(`GET_AVATARS`) only fetches `https://` URLs on `whatsapp.net` or its subdomains, without cookies or
referrer, with a 10-second timeout and a 1 MB limit per picture. Source:
https://github.com/sivefunc/wa-export

**Build from the attached sources** (Node 22.12+, pnpm 10.29.2 through `corepack enable`):

    pnpm install --frozen-lockfile
    pnpm exec wxt build -b firefox

The output is `.output/firefox-mv3/`, which matches the uploaded package.

**Third-party code:**

- `vendor/wppconnect-wa.js` is `dist/wppconnect-wa.js` from `@wppconnect/wa-js` 4.8.7-alpha.0
  (Apache-2.0, https://github.com/wppconnect-team/wa-js), copied by `wxt.config.ts` with two changes.
  That version is the project's nightly build of commit `0ecf8f6821717e9b8c0bb2ff094587939601da66`, not
  an npm release: it has a fix (their #3832) that no release has yet. The nightly download is replaced on
  every upstream push, so the sources include the exact package, unmodified:
  `vendor/wppconnect-wa-js-4.8.7-alpha.0-0ecf8f68.tgz`
  (SHA-256 `7d78ad643f55fac10bf5ee4ae574f43e8f943563228602ddb77715ef057a6ac8`). The changes:
  a line above the bundle sets `window.WPPConfig.disableGoogleAnalytics`, WA-JS's own switch for the usage
  pings it otherwise sends to its authors; and
  `scripts/build/vendor-wa-js.ts` replaces a Node-only `eval("require")("stream")` in its file-type
  detection with the `ReferenceError` that eval throws in a browser, so behaviour is unchanged and the
  file has no eval. A notice at the top of the file says so. It runs in the
  page (MAIN world) because it reads WhatsApp Web's internal message store, which is the only way to
  get the selected messages and their media without scraping or re-downloading them. Our page-world
  code (`src/page/`) answers read-only requests from the content script and blocks WhatsApp's request
  to re-upload expired media.
- `fflate` 0.8.3 (MIT) builds the ZIP files.

**Validator warnings:** none. `tests/no-eval.test.ts` and `tests/bundle.test.ts` keep it that way.

**No HTML parsing into the page.** Nothing assigns `innerHTML`. The Export button and settings page
build their DOM with `createElement` and text nodes (`src/ui/dom.ts`). The PNG/PDF export lays the
chat out from the same renderer as the HTML export (`src/export/render-chat-html.ts`), which escapes
all message text (`src/export/wa-html.ts`). It parses that HTML with `DOMParser` into an inert
document and sanitizes it (`src/export/raster/safe-html.ts`) before importing it into a closed,
offscreen shadow root to measure it.

- The sanitizer removes scripts, frames, forms, SVG animation elements and every event handler attribute.
- Sources may only be raster `data:image/` URLs or `#fragments`, so the layout loads nothing.
- Links may only be relative, `#`, http(s), `mailto:` or `tel:`.
- `srcset` and form actions are removed, as is CSS (inline or in `<style>`) with `@import`, `url()`,
  `image-set()` or CSS escapes.
- `tests/bundle.test.ts` fails if a shipped file assigns `innerHTML` or `outerHTML` (dot or bracket
  access, `=` or compound `+=`).

**Testing.** WhatsApp Web needs a WhatsApp account on a phone, so we can't provide test credentials.
With any account: open https://web.whatsapp.com, open a chat, choose ⋮ → Select messages, tick a few
messages, and click Export next to Forward. The ⚙ button next to it picks the format. Without an
account, `pnpm test:firefox` runs the writers inside a Firefox content script on a fictional demo chat.
