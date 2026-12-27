import type { LongImages, Quality, Theme } from "../settings";
import type { WriterId } from "../export/writers/catalog";
import type { MediaKind, ProblemCode } from "../types";

/**
 * Every text people see in the add-on and in HTML, PDF and image exports. chat.md and messages.json always
 * use English (en.ts): programs and coding agents read them. A language missing a text doesn't typecheck.
 */
export interface Messages {
  lang: string; // BCP 47, for <html lang>

  // The Export button and its panels
  exportButton(selected: number): string;
  reading(messages: number): string;
  downloading(done: number, total: number): string;
  creating(fileType: string, percent: number): string;
  confirmLarge(size: string): string;
  exported(messages: number): string;
  problemCount(n: number): string;
  ok: string;
  size(value: string, unit: "MB" | "GB"): string; // value already formatted for the language
  percent(value: number | string): string;
  cancel: string;
  continue: string;

  // Why an export stopped
  nothingSelected: string;
  notReady: string;
  nothingReadable: string;
  cancelled: string;
  tooLarge(size: string, limit: string, hint: string): string;
  fewerFiles: string;
  fewerFilesOrZip: string;
  tooLongForImage: string;
  createFailed(error: string): string;
  exportFailed(error: string): string;

  // Settings: the ⚙ menu and the settings page
  settings: string;
  settingsPage: string;
  settingsNote: string;
  saved: string;
  format: string;
  order: string;
  theme: string;
  longImages: string;
  quality: string;
  customQuality: string;
  customPercent(percent: number | string): string;
  formatField: string;
  orderField: string;
  themeField: string;
  longImagesField: string;
  qualityField: string;
  customQualityField: string;
  formats: Record<WriterId, { label: string; description: string }>;
  orders: Record<"date", { label: string; shortLabel: string }>;
  themes: Record<Theme, Choice>;
  qualities: Record<Quality, Choice>;
  longImageChoices: Record<LongImages, Choice>;

  // The toolbar icon's popup: what to do next once it turned on Select messages, or why it couldn't
  popupReady: string;
  popupNoChat: string;
  popupUnavailable: string;
  popupNotWhatsApp: string;
  openWhatsApp: string;

  // Exported pages, PDFs and images
  you: string;
  unknown: string;
  forwarded: string;
  kinds: Record<MediaKind, string>;
  download: string;
  noText: string;
  quoteUnavailable: string;
  deleted: string;
  missing(kind: string, file: string, problem: string): string;
  unsupported(type: string, problem: string): string;
  chatTitle: string; // when the chat has no name
  subtitle(messages: number, date: string): string;
  saveAsPdf: string;
  saveAsPdfHint: string;
  problemsTitle: string;
  end: string;

  // One line per problem, in the summary and in exports
  problems: Record<ProblemCode, string>;
  unknownTime: string;
  problemUnknownMessage(id: string, problem: string): string;
  problemUnsupported(who: string, when: string, type: string, problem: string): string;
  problemMedia(who: string, when: string, kind: string, file: string, problem: string): string;
}

export interface Choice {
  label: string; // settings page
  shortLabel: string; // ⚙ menu
  hint: string; // second line in the ⚙ menu
}
