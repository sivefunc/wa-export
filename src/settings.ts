import { storage } from "wxt/utils/storage";
import { DEFAULT_ORDERING, orderings } from "./export/orderings";
import { DEFAULT_WRITER, isWriterId } from "./export/writers/catalog";
import { t } from "./i18n";
import type { Choice } from "./i18n/types";

export type LongImages = "single" | "split";

export type Quality = "best" | "balanced" | "small" | "custom";

export interface Settings {
  format: string;
  order: string;
  longImages: LongImages; // PNG/JPEG: one whole image, or parts in a ZIP when too long for one
  quality: Quality; // PDF/PNG/JPEG: resolution and JPEG compression
  customQuality: number; // percent, 10–100, used when quality is "custom"
  theme: Theme; // HTML/PDF/images: light, dark, or auto
}

export type Theme = "auto" | "light" | "dark";

type Choices<K extends string> = Record<K, Choice & { id: K }>;

/** One entry per option, whose texts are read when shown, in the language chosen by then. */
function choices<K extends string>(ids: K[], texts: () => Record<K, Choice>): Choices<K> {
  const entry = (id: K) => ({
    id,
    get label() {
      return texts()[id].label;
    },
    get shortLabel() {
      return texts()[id].shortLabel;
    },
    get hint() {
      return texts()[id].hint;
    },
  });
  return Object.fromEntries(ids.map((id) => [id, entry(id)])) as Choices<K>;
}

export const themeChoices: Choices<Theme> = choices(["auto", "light", "dark"], () => t().themes);

export const qualityChoices: Choices<Quality> = choices(["best", "balanced", "small", "custom"], () => t().qualities);

export const CUSTOM_QUALITY = { min: 10, max: 100, step: 5, fallback: 75 };

export const clampQuality = (n: unknown) =>
  typeof n === "number" && Number.isFinite(n)
    ? Math.round(Math.min(CUSTOM_QUALITY.max, Math.max(CUSTOM_QUALITY.min, n)))
    : CUSTOM_QUALITY.fallback;

export const longImageChoices: Choices<LongImages> = choices(["single", "split"], () => t().longImageChoices);

export const DEFAULT_SETTINGS: Settings = {
  format: DEFAULT_WRITER,
  order: DEFAULT_ORDERING,
  longImages: "single",
  quality: "best",
  customQuality: CUSTOM_QUALITY.fallback,
  theme: "auto",
};

export const settingsItem = storage.defineItem<Settings>("sync:settings", { fallback: DEFAULT_SETTINGS });

/** Stored settings, with any id this version doesn't know replaced by its default. */
export async function loadSettings(): Promise<Settings> {
  const s = await settingsItem.getValue();
  return {
    format: isWriterId(s?.format) ? s.format : DEFAULT_SETTINGS.format,
    order: orderings[s?.order] ? s.order : DEFAULT_SETTINGS.order,
    longImages: longImageChoices[s?.longImages] ? s.longImages : DEFAULT_SETTINGS.longImages,
    quality: qualityChoices[s?.quality] ? s.quality : DEFAULT_SETTINGS.quality,
    customQuality: clampQuality(s?.customQuality),
    theme: themeChoices[s?.theme] ? s.theme : DEFAULT_SETTINGS.theme,
  };
}
