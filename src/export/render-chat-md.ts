import { en, type Messages } from "../i18n";
import type { ExportBundle, ExportRecord } from "../types";
import { whatsappToMarkdown } from "./markdown";
import { mediaKindLabel, problemText } from "./problems";

const pad = (n: number) => String(n).padStart(2, "0");

export function formatLocal(tsSeconds: number | null, m: Messages = en): string {
  if (tsSeconds == null) return m.unknownTime;
  const d = new Date(tsSeconds * 1000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const senderOf = (r: ExportRecord, m: Messages = en) => (r.fromMe ? m.you : r.sender.name || r.sender.jid || m.unknown);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const quote = (text: string) => text.split("\n").map((line) => (line ? `> ${line}` : ">")).join("\n");

function formatSize(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${(bytes / 1024).toFixed(1)} KB`;
}

function formatDuration(sec: number): string {
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${pad(s % 60)}`;
}

function mediaLine(r: ExportRecord): string | null {
  const m = r.exportedMedia;
  if (!m || !r.media) return null;
  switch (r.media.kind) {
    case "image":
    case "sticker":
      return `![](${m.path})`;
    case "voice": {
      const label = r.media.durationSec != null ? `voice note, ${formatDuration(r.media.durationSec)}` : "voice note";
      return `🎤 [${label}](${m.path})`;
    }
    default: {
      const name = m.filename ?? m.path.split("/").pop()!;
      const type = name.match(/\.([A-Za-z0-9]{1,8})$/)?.[1]?.toUpperCase() ?? mediaKindLabel(r.media.kind);
      return `📎 [${name}](${m.path}) (${type}, ${formatSize(m.size)})`;
    }
  }
}

/** For documents WhatsApp stores the filename as the caption; don't print it twice. */
function visibleText(r: ExportRecord): string {
  if (r.media?.kind === "document" && r.text === r.media.filename) return "";
  return r.text;
}

function renderMessage(r: ExportRecord): string {
  const parts = [`## ${senderOf(r)} — ${formatLocal(r.timestamp)}`];
  if (r.isForwarded) parts.push("_↪ Forwarded_");
  if (r.quoted) {
    const who = r.quoted.fromMe ? "You" : (r.quoted.senderName ?? "Unknown");
    const when = r.quoted.timestamp != null ? ` — ${formatLocal(r.quoted.timestamp)}` : "";
    const body = r.quoted.text
      ? whatsappToMarkdown(r.quoted.text)
      : r.quoted.kind
        ? `_(${mediaKindLabel(r.quoted.kind)})_`
        : "_(no text)_";
    parts.push(`> Replying to **${who}**${when}\n>\n${quote(body)}`);
  } else if (r.quotedUnavailable) {
    parts.push("> Replying to a message that isn't available");
  }
  const text = visibleText(r);
  if (text) parts.push(whatsappToMarkdown(text));
  const line = mediaLine(r);
  if (line) parts.push(line);
  const file = r.media?.filename ? ` (${r.media.filename})` : "";
  const mediaProblems = r.problems.filter((p) => p.code !== "unsupported_type");
  for (const p of mediaProblems) parts.push(`⚠️ ${mediaKindLabel(r.media?.kind)} missing${file}: ${problemText(p)}`);
  if (r.type === "revoked") parts.push("_(deleted message)_");
  else if (!text && !r.media && !mediaProblems.length) parts.push(`_(unsupported message type: ${r.type})_`);
  return parts.join("\n\n");
}

/**
 * One plain-language line per problem, for chat.md (always English: programs read it), and in the user's
 * language for the summary in WhatsApp and the HTML, PDF and image exports.
 */
export function problemLines(b: ExportBundle, m: Messages = en): string[] {
  const byId = new Map(b.records.map((r) => [r.id, r]));
  return b.problems.map((p) => {
    if (p.code === "selection_incomplete") return m.problems.selection_incomplete;
    const r = p.messageId ? byId.get(p.messageId) : undefined;
    if (!r) return m.problemUnknownMessage(p.messageId ?? "unknown", problemText(p, m));
    const [who, when] = [senderOf(r, m), formatLocal(r.timestamp, m)];
    if (p.code === "unsupported_type") return m.problemUnsupported(who, when, p.detail ?? r.type, problemText(p, m));
    const file = r.media?.filename ? ` ${r.media.filename}` : "";
    return m.problemMedia(who, when, mediaKindLabel(r.media?.kind, m), file, problemText(p, m));
  });
}

export function renderChatMd(b: ExportBundle): string {
  const exported = formatLocal(Math.floor(b.exportedAt.getTime() / 1000));
  const header = [
    `# WhatsApp export: ${b.chat.name || "Unknown chat"}`,
    `Exported: ${exported} · ${plural(b.records.length, "message")}`,
  ];
  if (b.problems.length) {
    header.push(`## Export problems\n\n${problemLines(b).map((line) => `- ${line}`).join("\n")}`);
  }
  return `${header.join("\n\n")}\n\n---\n\n${b.records.map(renderMessage).join("\n\n")}\n`;
}
