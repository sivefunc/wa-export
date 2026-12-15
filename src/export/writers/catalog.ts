import { t } from "../../i18n";

/**
 * What each export format is called, without its code (texts in src/i18n/, read when shown). Settings and the settings page read this,
 * so they don't bundle the writers (and their ZIP, PDF and image code); each writer spreads its
 * own entry.
 */
export interface WriterInfo {
  id: string;
  label: string;
  fileType: string; // short name for progress and the settings menu, e.g. "ZIP"
  description: string; // one line under fileType in the settings menu
}

export type WriterId = "zip" | "html" | "pdf" | "png" | "jpeg";

export const writerCatalog: Record<WriterId, WriterInfo & { id: WriterId }> = {
  zip: { id: "zip", fileType: "ZIP", get label() { return t().formats.zip.label; }, get description() { return t().formats.zip.description; } },
  html: { id: "html", fileType: "HTML", get label() { return t().formats.html.label; }, get description() { return t().formats.html.description; } },
  pdf: { id: "pdf", fileType: "PDF", get label() { return t().formats.pdf.label; }, get description() { return t().formats.pdf.description; } },
  png: { id: "png", fileType: "PNG", get label() { return t().formats.png.label; }, get description() { return t().formats.png.description; } },
  jpeg: { id: "jpeg", fileType: "JPEG", get label() { return t().formats.jpeg.label; }, get description() { return t().formats.jpeg.description; } },
};

export const DEFAULT_WRITER: WriterId = "zip";

/** True for an id in the catalog (a stored setting may name a format that no longer exists). */
export const isWriterId = (id: unknown): id is WriterId => typeof id === "string" && Object.hasOwn(writerCatalog, id);
