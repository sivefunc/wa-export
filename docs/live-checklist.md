# Live checklist

WhatsApp Web 2.3000.1051605128 · WA-JS 4.7.2 · tested 2026-10-24 on the owner's self-chat.

| Case | Chromium | Firefox | Evidence |
|---|---|---|---|
| WA-JS loads and the bridge answers | ✅ | ✅ | HEALTH ready, GET_CHAT → `+1 555-0100` |
| Select mode detected, ticks tracked | ✅ | ✅ | tracked count matches WhatsApp's "N selected" (3, 4, 5, 6) |
| Selection spanning a long scroll | ✅ | | 5 ids tracked after scrolling up 12 screens |
| Selection survives scrolling with 48 rows loaded | ✅ | | 2026-11-06: 14 ticked (images, voice notes, a document, texts); 90 samples while scrolling, WhatsApp's "14 selected" = "Export 14" every time; ZIP with 11 media files, no problems |
| Escape in the settings menu keeps the selection | ✅ | | 2026-11-06: WhatsApp has keydown capture listeners on window and document. Escape closes the submenu, then the menu, with "1 selected" kept; with the menu closed, Escape cancels the selection as before |
| Toolbar icon turns on Select messages | ✅ | | 2026-12-27, WhatsApp 2.3000.1060895399, self-chat: on in 0.1–0.4 s; ticks kept when it was already on; two quick clicks; with the chat's ⋮ menu or the chat list's menu already open; no chat open; WhatsApp loaded before the extension. The popup page was opened as a background tab, not by pressing the icon. Groups and channels pending |
| Leaving select mode clears | ✅ | | "Cancel selection" → `{active:false, ids:[]}` |
| Export button placement | ✅ | ✅ | in the toolbar right after Forward; summary panel above it |
| Export button placement with a forwarded message on screen | ✅ | ✅ | 2026-12-14, WhatsApp 2.3000.1058925602: after Forward (fix: the label changed and the message's own forward icon was picked first) |
| Nothing selected | ✅ | | "Select at least one message first." |
| Own messages | ✅ | ✅ | rendered as "You" |
| Plain text with a link | ✅ | | text verbatim in chat.md |
| Nothing leaves WhatsApp's own servers | ✅ | ✅ | 2026-12-14, WA-JS 4.8.7-alpha.0: 3 loads, two typed links and an export, no request outside `whatsapp.com`, `whatsapp.net`, `fbcdn.net` and `facebook.com` |
| Typing a link keeps the chat open | ✅ | ✅ | 2026-12-14, WhatsApp 2.3000.1058925602, WA-JS 4.8.7-alpha.0: typed or restored as a draft on 5 loads, never sent; WhatsApp's own preview shows. With 4.7.2 the chat went blank |
| Document not downloaded yet | ✅ | ✅ | 2026-12-14, WA-JS 4.8.7-alpha.0: ZIP with the 25 222-byte file, no problems |
| Forwarded message | ✅ | ✅ | `_↪ Forwarded_` label |
| Image with caption | ✅ | ✅ | caption above `![](media/001-photo.jpg)`; 972×646 JPEG, 102 764 bytes |
| Voice note | ✅ | ✅ | `🎤 [voice note, 0:03]`; valid Ogg/Opus, 7 623 bytes |
| Album | ✅ | | one selected row → both photos exported (fix: album expansion) |
| Missing file named | ✅ | | `⚠️ File missing (report.pdf): expired on WhatsApp, not re-requested` |
| Expired media (Aug/Sep) | ✅ | | 5 files reported "expired on WhatsApp, not re-requested"; ZIP still produced; REMOTE_NEED_UPLOAD count unchanged (guard blocked every re-upload request) |
| PDF that downloads | ✅ | ✅ | fresh 21.9 MB PDF, valid `PDF document, version 1.4`, original filename kept |
| Formatted text | ✅ | ✅ | `*Hola*` → `**Hola**`, `_Hola_` unchanged |
| Reply (quoted) | ✅ | ✅ | quote of own text → "Replying to **You**" + quoted text; quote of a video → `_(Video)_` (fixes: quoted fromMe + kind) |
| Video | ✅ | ✅ | MP4 2.8 MB, valid ISO Media |
| `<a download>` save | ✅ | ✅ | ZIP downloaded via the anchor |
| Group chat, other members' messages | ✅ | | senders with `@lid` ids resolved to their profile names; received image at full size; long formatted message intact |
| 1:1 chat with an unsaved contact | ✅ | | name from their WhatsApp profile name; links kept as text |
| Edited message | ✅ | | final text exported (no "edited" mark yet) |
| HTML format: page opens, media shows and plays | ✅ | | 2026-12-25, WhatsApp 2.3000.1060750762, 0.2.0: texts, 10 photos and 3 documents; no network request when opened. Voice notes, videos and stickers still pending; fictional sample checked in Chromium (light, dark, print to PDF) |
| HTML format: Save as PDF | | | pending live run |
| PDF, PNG, JPEG export in WhatsApp | ✅ | | 2026-12-25, WhatsApp 2.3000.1060750762, 0.2.0: 11 messages (texts, photos, documents); A4 pages with searchable text, light and dark, small quality. Voice notes, videos, stickers and replies still pending; demo chat checked in Chromium (test:chromium) and a Firefox content script (test:firefox) |
| Messages sent in the same second | ✅ | | 2026-12-25, WhatsApp 2.3000.1060750762: ten messages in seconds of 3, 3 and 4, ticked from the bottom up and in a mixed order; ZIP, and HTML for the first, match the screen (fix: ties follow the open chat's message list). 0.2.0 kept the ticking order |
| Photos WhatsApp groups by itself | ✅ | | 2026-12-25, WhatsApp 2.3000.1060750762: consecutive photos without a caption become one row, `data-testid="image-album"` with `data-id="album-<first id>-<last id>-<count>"`, and one checkbox, with no "album" message behind it. 0.2.0 left them out silently. Fixed: a group of 5, and two groups with a captioned photo and a text (11 messages), export complete and in order; both counters match, also after unticking and scrolling |
| A kind of row the extension doesn't know | ✅ | | 2026-12-25, WhatsApp 2.3000.1060750762: a group's id renamed on the page, ticked with a text: "6 selected" against "Export 1", and the summary, `chat.md` and `messages.json` say that messages are missing |
| Profile pictures (GET_AVATARS over the real bridge) | ✅ | | 8 of 9 jids (`@c.us`, `@lid`, `@g.us`) → JPEG 2–6 KB from `*.whatsapp.net`; an unknown number → left out |

## Firefox notes

- 2026-12-14, Firefox 161.0.1, 0.1.1 (never published; same code as 0.1.2 except the icon): no request outside WhatsApp's servers on 2 loads. 0.1.0 (WA-JS 4.7.2) in the same session contacted analytics.google.com on 1 of 3.
- The owner's Firefox export (2026-10-24 11:53) gave 10 messages and 0 problems. Media: 1280×963 + 972×646 JPEG, 2 Ogg/Opus voice notes, a 2.8 MB MP4, a 21.9 MB PDF.
- Found and fixed in Firefox:
  - the button floated on the first tick
  - the "5/5" progress counted messages and files together
  - ZIP creation stalled at 33%: JSZip hit page-compartment buffers. Reproduced in headless Firefox 158; fixed with a structuredClone copy.
