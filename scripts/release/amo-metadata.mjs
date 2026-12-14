// Writes the notes Firefox Add-ons gets with a new version: docs/releases/<version>.md for users, and the
// part of docs/amo-reviewer-notes.md below its --- line for Mozilla's reviewers.
// Usage: node scripts/release/amo-metadata.mjs <out.json>   (run from the repo root)
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** Firefox Add-ons refuses the version if either text is longer (error 400, seen 2026-12-14). */
const MAX_CHARS = 3000;

/** The JSON `wxt submit --firefox-amo-metadata-file` sends; fields: https://mozilla.github.io/addons-server/topics/api/addons.html#version-create */
export function amoMetadata(releaseNotes, reviewerDoc) {
  const [, ...below] = reviewerDoc.split(/^---$/m);
  const reviewerNotes = below.join("---").trim();
  if (!releaseNotes.trim()) throw new Error("The release notes are empty");
  if (!reviewerNotes) throw new Error("docs/amo-reviewer-notes.md has nothing below its --- line");
  for (const [name, text] of [["release notes", releaseNotes.trim()], ["reviewer notes", reviewerNotes]]) {
    if (text.length > MAX_CHARS) throw new Error(`The ${name} have ${text.length} characters; Firefox Add-ons allows ${MAX_CHARS}`);
  }
  return { version: { release_notes: { "en-US": releaseNotes.trim() }, approval_notes: reviewerNotes } };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { version } = JSON.parse(readFileSync("package.json", "utf8"));
  const metadata = amoMetadata(readFileSync(`docs/releases/${version}.md`, "utf8"), readFileSync("docs/amo-reviewer-notes.md", "utf8"));
  writeFileSync(process.argv[2], JSON.stringify(metadata, null, 2));
  console.log(`Notes for ${version} written to ${process.argv[2]}`);
}
