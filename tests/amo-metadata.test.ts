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

  it("stops the release when Firefox Add-ons would refuse a text for its length", () => {
    expect(() => amoMetadata("notes", `intro\n---\n${"x".repeat(3001)}`)).toThrow(/reviewer notes have 3001/);
    expect(() => amoMetadata("x".repeat(3001), "intro\n---\nnotes")).toThrow(/release notes have 3001/);
    expect(() => amoMetadata("notes", `intro\n---\n${"x".repeat(3000)}`)).not.toThrow();
  });
});
