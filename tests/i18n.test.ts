// @vitest-environment jsdom
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { en, languages, t, useLanguage } from "../src/i18n";
import { renderChatHtml } from "../src/export/render-chat-html";
import { renderChatMd } from "../src/export/render-chat-md";
import { writerCatalog } from "../src/export/writers/catalog";
import { themeChoices } from "../src/settings";
import { mountExportUi } from "../src/ui/export-ui";
import { buttonLabel } from "../src/ui/state";
import type { ExportBundle } from "../src/types";
import { record } from "./fixtures/messages";

afterEach(() => {
  useLanguage("en");
  document.body.innerHTML = "";
});

/** Every text of a language by path; functions are called with markers ‹0›, ‹1›… as arguments. */
function texts(value: unknown, path = ""): [string, string][] {
  if (typeof value === "string") return [[path, value]];
  if (typeof value === "function") return [[path, value(...Array.from({ length: value.length }, (_, i) => `‹${i}›`))]];
  return Object.entries(value as object).flatMap(([k, v]) => texts(v, path ? `${path}.${k}` : k));
}

// Words that are the same in both languages, and file names.
const SAME = /^(formats\.zip\.label|ok|kinds\.\w+|format|themes\.auto\.shortLabel|problemCount|problemUnknownMessage|size|percent|qualities\.\w+\.shortLabel)$/;

describe("languages", () => {
  it("picks the language of a regional tag, and English when it isn't translated", () => {
    for (const [tag, lang] of [["es-CR", "es"], ["pt", "pt-BR"], ["pt_PT", "pt-BR"], ["DE", "de"], ["ja", "en"], ["", "en"], [undefined, "en"]] as const) {
      useLanguage(tag);
      expect([tag, t().lang]).toEqual([tag, lang]);
    }
  });

  it.each(Object.keys(languages).filter((l) => l !== "en"))("%s translates every text and keeps every value in it", (code) => {
    const english = new Map(texts(en));
    const translated = texts(languages[code]);
    expect(translated.map(([path]) => path).sort()).toEqual([...english.keys()].sort());
    for (const [path, text] of translated) {
      expect([path, text.trim() !== ""]).toEqual([path, true]);
      if (!SAME.test(path)) expect([path, text]).not.toEqual([path, english.get(path)]);
      const values = (s: string) => [...new Set(s.match(/‹\d›/g) ?? [])].sort();
      // French writes the unit itself (Mo, Go), so only the number has to survive there.
      if (path === "size") expect(text).toContain("‹0›");
      else expect([path, values(text)]).toEqual([path, values(english.get(path)!)]);
    }
  });

  it("has a store name and description for every language, within the stores' limits", () => {
    const folders = readdirSync("public/_locales").sort();
    expect(folders).toEqual(Object.values(languages).map((l) => l.lang.replace("-", "_")).sort());
    for (const folder of folders) {
      const { extName, extDescription } = JSON.parse(readFileSync(`public/_locales/${folder}/messages.json`, "utf8"));
      expect(extName.message).toMatch(/^WA Export .+ WhatsApp Web$/);
      expect(extName.message.length).toBeLessThanOrEqual(45);
      expect(extDescription.message.length).toBeLessThanOrEqual(132);
    }
    for (const target of ["chrome-mv3", "firefox-mv3"]) expect(existsSync(`.output/${target}/_locales/es/messages.json`)).toBe(true);
  });
});

describe("in Spanish", () => {
  const message = (): ExportBundle => ({
    chat: { jid: "1@c.us", name: "Ana" },
    exportedAt: new Date("2026-10-24T12:00:00Z"),
    records: [record({ fromMe: true, text: "Hola", isForwarded: true })],
    media: new Map(),
    problems: [],
  });

  it("the button, menu and settings follow the language chosen before they are shown", () => {
    useLanguage("es-CR");
    expect(buttonLabel({ kind: "idle", count: 4 })).toBe("Exportar 4");
    expect(writerCatalog.pdf.description).toContain("buscar");
    expect(themeChoices.dark.shortLabel).toBe("Oscuro");
    const ui = mountExportUi(document);
    ui.setState({ kind: "confirm", bytes: 600 * 1024 * 1024 });
    const buttons = [...document.querySelector("wa-export-ui")!.shadowRoot!.querySelectorAll("button")].map((b) => b.textContent);
    expect(buttons).toEqual(["Cancelar", "Continuar"]);
  });

  it("the HTML export is in Spanish", () => {
    useLanguage("es");
    const html = renderChatHtml(message()).filter((p) => typeof p === "string").join("");
    expect(html).toContain('<html lang="es">');
    expect(html).toContain("Guardar como PDF");
    expect(html).toContain("Reenviado");
    expect(html).not.toMatch(/Forwarded|Save as PDF|exported/);
  });

  it("chat.md stays in English, because programs read it", () => {
    const english = renderChatMd(message());
    useLanguage("es");
    expect(renderChatMd(message())).toBe(english);
    expect(english).toContain("## You");
  });
});

describe("sizes and percentages", () => {
  it("use each language's decimal mark and units", async () => {
    const { formatBytes } = await import("../src/export/collect");
    const size = 1.5 * 1024 ** 3;
    expect(formatBytes(size)).toBe("1.5 GB");
    useLanguage("fr");
    expect(formatBytes(size)).toBe("1,5 Go");
    expect(formatBytes(600 * 1024 * 1024)).toBe("600 Mo");
    useLanguage("de");
    expect(formatBytes(size)).toBe("1,5 GB");
    expect(t().percent(40)).toBe("40 %");
  });
});
