import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain script without types
import { amoMetadata, parseListing, readListings } from "../scripts/release/amo-metadata.mjs";
import { SITE_URL } from "../scripts/site/build.mjs";
import { languages } from "../src/i18n";

const reviewerDoc = readFileSync("docs/amo-reviewer-notes.md", "utf8");

describe("amoMetadata", () => {
  it("sends the release notes to users and only the notes below the line to reviewers", () => {
    const { version } = amoMetadata("- Fixed a thing\n", reviewerDoc);
    expect(version.release_notes).toEqual({ "en-US": "- Fixed a thing" });
    expect(version.approval_notes).toMatch(/^\*\*What it does\.\*\*/);
    expect(version.approval_notes).not.toContain("paste it");
  });

  it("stops the release when a text is missing or longer than Firefox Add-ons allows", () => {
    expect(() => amoMetadata(" \n", "intro\n---\nnotes")).toThrow(/empty/);
    expect(() => amoMetadata("notes", "no line here")).toThrow(/empty/);
    expect(() => amoMetadata("notes", `intro\n---\n${"x".repeat(3001)}`)).toThrow(/3001/);
    expect(() => amoMetadata("x".repeat(3001), "intro\n---\nnotes")).toThrow(/3001/);
    expect(() => parseListing("xx", `# ${"x".repeat(51)}\n\nsummary\n\ntext`)).toThrow(/xx: the name has 51/);
    expect(() => parseListing("xx", `# name\n\n${"x".repeat(251)}\n\ntext`)).toThrow(/xx: the summary has 251/);
    expect(() => parseListing("xx", "# name\n\nsummary")).toThrow(/xx: the description is empty/);
  });

  it("fills the store page in every language the add-on speaks, Spanish in each of Mozilla's regions", () => {
    const listings = readListings();
    expect(Object.keys(listings).sort()).toEqual(Object.values(languages).map((l) => (l.lang === "en" ? "en-US" : l.lang)).sort());
    const page = amoMetadata("notes", reviewerDoc, listings);
    const locales = ["de", "en-US", "es-AR", "es-CL", "es-ES", "es-MX", "fr", "it", "pt-BR"];
    for (const field of ["name", "summary", "description", "homepage"]) expect([field, Object.keys(page[field]).sort()]).toEqual([field, locales]);
    for (const name of Object.values<string>(page.name)) expect(name).toMatch(/^WA Export\s?: .*WhatsApp Web.*/);
    expect(page.homepage["en-US"]).toBe(`${SITE_URL}/`);
    expect(page.homepage["es-MX"]).toBe(`${SITE_URL}/es/`);
    expect(page.tags).toContain("whatsapp");
  });
});
