/** Where the site is published. Every absolute link to the site is built from this one value. */
export declare const SITE_URL: string;
/** Builds the site into `outDir` (.output/site by default), replacing whatever was there. Returns `outDir`. */
export declare function buildSite(outDir?: string): string;
/** Maps a request URL to a file in the built site: 400 for a malformed path, 403 for one leaving the site. */
export declare function resolveRequest(base: string, url: string): { status: 200; file: string } | { status: 400 | 403 };
/** Language codes in switcher order; each has site/i18n/<code>.json. English is at the root. */
export declare const LANGUAGES: string[];
/** The texts of one language of the website. */
export type SiteTexts = Record<string, string> & { name: string; hreflang: string; path: string; pdfSlug: string };
/** Every page, where it lives in a given language, and which texts are its title and description. */
export declare const PAGES: { id: string; template: string; path(t: SiteTexts): string; title: string; description: string }[];
/** The texts of every language, by code. */
export declare function readLanguages(source?: string): Record<string, SiteTexts>;
