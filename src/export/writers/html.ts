import { t } from "../../i18n";
import { exportFilename } from "../naming";
import { renderChatHtml, type HtmlPart } from "../render-chat-html";
import { writerCatalog } from "./catalog";
import type { Writer } from "./index";

// Base64 per block: a multiple of 3 bytes so blocks concatenate, and small enough that no single string
// (in this script or in the page that decodes it) comes near browser string limits.
const BLOCK_BYTES = 6 * 1024 * 1024;

function base64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export const htmlWriter: Writer = {
  ...writerCatalog.html,
  wantsAvatars: true,
  // Base64 adds a third, and the browser opening the page holds all of it in memory.
  limits: { warnBytes: 200 * 1024 * 1024, maxBytes: 500 * 1024 * 1024, get hint() { return t().fewerFilesOrZip; } },
  /** One self-contained HTML page: the chat in the chosen theme, with media and profile pictures inlined as base64. */
  async write(b, onProgress, settings) {
    const parts = renderChatHtml(b, { theme: settings?.theme });
    const blobOf = (p: Exclude<HtmlPart, string>) => (p.from === "media" ? b.media : b.avatars)?.get(p.key);
    const blobs = parts.flatMap((p) => (typeof p === "string" ? [] : (blobOf(p) ?? [])));
    const total = blobs.reduce((sum, blob) => sum + blob.size, 0);
    let done = 0;
    let last = -1;
    const report = (pct: number) => {
      if (pct > last) onProgress?.((last = pct));
    };
    report(0);

    const out: BlobPart[] = [];
    for (const p of parts) {
      if (typeof p === "string") {
        out.push(p);
        continue;
      }
      const blob = blobOf(p);
      if (!blob) continue;
      // Firefox content scripts: page-world bytes deny `.constructor`; a structuredClone made here is our own.
      const bytes = new Uint8Array(structuredClone(await blob.arrayBuffer()));
      for (let i = 0; i < bytes.length; i += BLOCK_BYTES) {
        const block = bytes.subarray(i, i + BLOCK_BYTES);
        out.push(`<script type="application/octet-stream" data-for="${p.id}">`, base64(block), "</script>\n");
        done += block.length;
        report(total ? Math.floor((done / total) * 99) : 0);
      }
    }
    report(100);
    return { blob: new Blob(out, { type: "text/html;charset=utf-8" }), filename: exportFilename(b.chat.name, b.exportedAt, "html") };
  },
};
