// Writes what Firefox Add-ons gets with a new version: the store page in every language (store/*.md), the
// release notes (docs/releases/<version>.md), and the notes for Mozilla's reviewers (docs/amo-reviewer-notes.md,
// below its --- line).
// Usage: node scripts/release/amo-metadata.mjs <out.json>   (run from the repo root)
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** Firefox Add-ons refuses the version if a text is longer (the notes: error 400, seen 2026-12-14). */
const MAX = { name: 50, summary: 250, notes: 3000 };

/** Firefox Add-ons has no plain "Spanish": the same text goes to each regional one. */
const LOCALES = { es: ["es-ES", "es-MX", "es-AR", "es-CL"] };

/** The website's page in each language; English is at the root. */
const HOMEPAGE = "https://wa-export.joan.engineer/";
const PATHS = { es: "es/", fr: "fr/", "pt-BR": "pt-br/", de: "de/", it: "it/" };

/** From Mozilla's fixed list: https://addons.mozilla.org/api/v5/addons/tags/ */
const TAGS = ["whatsapp", "chat", "download", "privacy"];

function check(label, text, max) {
  if (!text?.trim()) throw new Error(`${label} is empty`);
  if (text.length > max) throw new Error(`${label} has ${text.length} characters; Firefox Add-ons allows ${max}`);
  return text;
}

/** A store/<language>.md file: "# name", then the one-paragraph summary, then the description. */
export function parseListing(code, markdown) {
  const [title, summary, ...rest] = markdown.trim().split(/\n{2,}/);
  return {
    name: check(`${code}: the name`, title.replace(/^# /, ""), MAX.name),
    summary: check(`${code}: the summary`, summary, MAX.summary),
    description: check(`${code}: the description`, rest.join("\n\n"), Infinity),
  };
}

/**
 * The JSON for `wxt submit --firefox-amo-metadata-file`; fields:
 * https://mozilla.github.io/addons-server/topics/api/addons.html
 * @param {Record<string, string>} listings store/*.md by language code
 */
export function amoMetadata(releaseNotes, reviewerDoc, listings = {}) {
  const [, ...below] = reviewerDoc.split(/^---$/m);
  const reviewerNotes = check("docs/amo-reviewer-notes.md, below its --- line,", below.join("---").trim(), MAX.notes);
  const version = { release_notes: { "en-US": check("The release notes file", releaseNotes.trim(), MAX.notes) }, approval_notes: reviewerNotes };
  if (!Object.keys(listings).length) return { version };
  const page = { name: {}, summary: {}, description: {}, homepage: {} };
  for (const [code, markdown] of Object.entries(listings)) {
    const texts = { ...parseListing(code, markdown), homepage: HOMEPAGE + (PATHS[code] ?? "") };
    for (const locale of LOCALES[code] ?? [code]) for (const field of Object.keys(page)) page[field][locale] = texts[field];
  }
  return { ...page, tags: TAGS, version };
}

/** store/*.md by language code. */
export const readListings = (dir = "store") =>
  Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith(".md")).map((f) => [f.slice(0, -3), readFileSync(`${dir}/${f}`, "utf8")]));

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { version } = JSON.parse(readFileSync("package.json", "utf8"));
  const metadata = amoMetadata(readFileSync(`docs/releases/${version}.md`, "utf8"), readFileSync("docs/amo-reviewer-notes.md", "utf8"), readListings());
  writeFileSync(process.argv[2], JSON.stringify(metadata, null, 2));
  console.log(`Store page in ${Object.keys(metadata.name).join(", ")} and notes for ${version} written to ${process.argv[2]}`);
}
