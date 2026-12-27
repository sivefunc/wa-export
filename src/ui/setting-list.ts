import { orderings } from "../export/orderings";
import { writerCatalog } from "../export/writers/catalog";
import { t } from "../i18n";
import { longImageChoices, qualityChoices, themeChoices, type Settings } from "../settings";

/** A setting picked from a list; its name is t()[name]. The custom quality is a number beside Quality. */
export type SettingName = Exclude<keyof Settings, "customQuality">;

export interface SettingChoice {
  id: string;
  text: string;
  hint: string;
}

interface SettingEntry {
  name: SettingName;
  choices: (s: Settings) => SettingChoice[];
  value?: (s: Settings, current: SettingChoice) => string; // the item's value text, when not just the choice's
  when?: (s: Settings) => boolean;
}

const IMAGE_FORMATS = new Set(["png", "jpeg"]);
const RASTER_FORMATS = new Set(["pdf", "png", "jpeg"]);
const LOOK_FORMATS = new Set(["html", "pdf", "png", "jpeg"]); // formats with the WhatsApp look

const SETTINGS: SettingEntry[] = [
  { name: "format", choices: () => Object.values(writerCatalog).map((w) => ({ id: w.id, text: w.fileType, hint: w.description })) },
  { name: "order", choices: () => Object.values(orderings).map((o) => ({ id: o.id, text: o.shortLabel, hint: o.label })) },
  {
    name: "theme",
    choices: () => Object.values(themeChoices).map((c) => ({ id: c.id, text: c.shortLabel, hint: c.hint })),
    when: (s) => LOOK_FORMATS.has(s.format),
  },
  {
    name: "longImages",
    choices: () => Object.values(longImageChoices).map((c) => ({ id: c.id, text: c.shortLabel, hint: c.hint })),
    when: (s) => IMAGE_FORMATS.has(s.format),
  },
  {
    name: "quality",
    choices: (s) =>
      Object.values(qualityChoices).map((c) => ({ id: c.id, text: c.shortLabel, hint: c.id === "custom" ? `${t().percent(s.customQuality)} · ${c.hint}` : c.hint })),
    value: (s, current) => (s.quality === "custom" ? t().customPercent(s.customQuality) : current.text),
    when: (s) => RASTER_FORMATS.has(s.format),
  },
];

/** The settings that matter for the chosen format, for the ⚙ menu and the toolbar popup. */
export const settingsFor = (s: Settings): SettingEntry[] => SETTINGS.filter((entry) => !entry.when || entry.when(s));
