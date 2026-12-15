// The add-on's language. Add one: copy en.ts, translate it, list it here, and add public/_locales/<code>/.
import { de } from "./de";
import { en } from "./en";
import { es } from "./es";
import { fr } from "./fr";
import { it } from "./it";
import { pt } from "./pt";
import type { Messages } from "./types";

export type { Messages };
export { en };

export const languages: Record<string, Messages> = { en, es, fr, pt, de, it };

let current: Messages = en;

/** The texts in the chosen language. Call it when showing a text, not when loading a module. */
export const t = (): Messages => current;

/** Use the language of a tag like "es-CR", or English if it isn't translated. */
export function useLanguage(tag: string | undefined): void {
  current = languages[tag?.toLowerCase().split(/[-_]/)[0] ?? ""] ?? en;
}
