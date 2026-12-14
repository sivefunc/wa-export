import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain script without types
import { amoMetadata } from "../scripts/release/amo-metadata.mjs";

describe("amoMetadata", () => {
  it("sends the release notes to users and only the notes below the line to reviewers", () => {
    const doc = readFileSync("docs/amo-reviewer-notes.md", "utf8");
    const { version } = amoMetadata("- Fixed a thing\n", doc);
    expect(version.release_notes).toEqual({ "en-US": "- Fixed a thing" });
    expect(version.approval_notes).toMatch(/^\*\*What it does\.\*\*/);
    expect(version.approval_notes).not.toContain("Paste the section below");
  });

  it("stops the release when either text is missing", () => {
    expect(() => amoMetadata(" \n", "intro\n---\nnotes")).toThrow(/empty/);
    expect(() => amoMetadata("notes", "no line here")).toThrow(/nothing below/);
  });
});
