import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

function readManifest(target: string) {
  return JSON.parse(readFileSync(`.output/${target}/manifest.json`, "utf8"));
}

describe.each(["chrome-mv3", "firefox-mv3"])("%s manifest", (target) => {
  it("declares only the storage permission and no extra host access", () => {
    const m = readManifest(target);
    expect(m.manifest_version).toBe(3);
    expect(m.permissions).toEqual(["storage"]);
    expect(m.host_permissions ?? []).toEqual([]);
  });

  it("includes every extension icon size and its packaged file", () => {
    const m = readManifest(target);
    for (const size of [16, 32, 48, 96, 128]) {
      expect(m.icons?.[size]).toBe(`icon/${size}.png`);
      expect(existsSync(`.output/${target}/${m.icons[size]}`)).toBe(true);
    }
  });

  it("loads bundled WA-JS first in the MAIN world at document_start", () => {
    const m = readManifest(target);
    const main = m.content_scripts.find((c: any) => c.world === "MAIN");
    expect(main.run_at).toBe("document_start");
    expect(main.js[0]).toBe("vendor/wppconnect-wa.js");
    expect(main.matches).toEqual(["https://web.whatsapp.com/*"]);
    expect(existsSync(`.output/${target}/vendor/wppconnect-wa.js`)).toBe(true);
  });

  it("runs the isolated scripts only on WhatsApp Web: the key guard first, the UI when idle", () => {
    const m = readManifest(target);
    const isolated = m.content_scripts.filter((c: any) => c.world !== "MAIN");
    // Manifest order doesn't matter between scripts with different run_at.
    expect(Object.fromEntries(isolated.map((c: any) => [c.js.join(), c.run_at]))).toEqual({
      "content-scripts/wa-keys.js": "document_start",
      "content-scripts/wa-export.js": "document_idle",
    });
    for (const c of isolated) expect(c.matches).toEqual(["https://web.whatsapp.com/*"]);
  });

  it("opens the popup from the toolbar icon, with no background script", () => {
    const m = readManifest(target);
    expect(m.action.default_popup).toBe("popup.html");
    expect(m.action.default_title).toBe("WA Export");
    expect(existsSync(`.output/${target}/popup.html`)).toBe(true);
    expect(m.background).toBeUndefined();
  });

  it("does not start its name with WhatsApp", () => {
    expect(readManifest(target).name.startsWith("WhatsApp")).toBe(false);
  });
});

describe("browser-specific keys", () => {
  it("chrome requires Chrome 111", () => {
    expect(readManifest("chrome-mv3").minimum_chrome_version).toBe("111");
  });

  it("firefox has a fixed id and requires Firefox 140 (data_collection_permissions)", () => {
    const gecko = readManifest("firefox-mv3").browser_specific_settings.gecko;
    expect(gecko.id).toBe("sivefunc@gmail.com");
    expect(gecko.strict_min_version).toBe("140.0");
  });

  it("firefox for android requires 142, where data_collection_permissions arrived", () => {
    expect(readManifest("firefox-mv3").browser_specific_settings.gecko_android).toEqual({ strict_min_version: "142.0" });
  });

  it("firefox declares that no data is collected", () => {
    const gecko = readManifest("firefox-mv3").browser_specific_settings.gecko;
    expect(gecko.data_collection_permissions).toEqual({ required: ["none"] });
  });
});
