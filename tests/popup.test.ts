// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { useLanguage } from "../src/i18n";
import { renderPopup, type PopupDeps } from "../src/popup";
import { answerSelectRequests, requestSelectMode } from "../src/select-request";
import { settingsItem } from "../src/settings";
import { spyOnHtmlParsing } from "./helpers/no-html-parsing";

beforeEach(() => {
  fakeBrowser.reset();
  document.body.innerHTML = '<main id="app"></main>';
});

afterEach(() => {
  useLanguage("en");
  vi.restoreAllMocks();
});

const root = () => document.getElementById("app")!;
const select = (name: string) => root().querySelector<HTMLSelectElement>(`select[name="${name}"]`);
const status = () => root().querySelector("[role=status]")!.textContent;
const shown = () => [...root().querySelectorAll<HTMLSelectElement>("select, input")].map((f) => f.name);

function open(result: Awaited<ReturnType<PopupDeps["selectMode"]>> = "on") {
  const deps = { selectMode: vi.fn(async () => result), openWhatsApp: vi.fn(), version: "1.2.3" };
  return renderPopup(root(), deps).then(() => deps);
}

function change(name: string, value: string) {
  const field = root().querySelector<HTMLSelectElement>(`[name="${name}"]`)!;
  field.value = value;
  field.dispatchEvent(new Event("change", { bubbles: true }));
}

describe("popup", () => {
  it("turns on Select messages as soon as it opens, and says what to do next", async () => {
    const deps = await open();
    expect(deps.selectMode).toHaveBeenCalledOnce();
    expect(status()).toBe("Tick the messages you want, then click Export.");
    expect(root().querySelector("button")).toBeNull();
  });

  it.each([
    ["no_chat", "Open a chat first"],
    ["unavailable", "⋮ → Select messages"],
    ["not_whatsapp", "reload it"],
  ] as const)("explains %s", async (result, text) => {
    await open(result);
    expect(status()).toContain(text);
  });

  it("offers WhatsApp Web only when this tab isn't it", async () => {
    const deps = await open("not_whatsapp");
    const button = root().querySelector("button")!;
    expect(button.textContent).toBe("Open WhatsApp Web");
    button.click();
    expect(deps.openWhatsApp).toHaveBeenCalledOnce();
  });

  it("shows the settings that matter for the format, like the ⚙ menu", async () => {
    await open();
    expect(shown()).toEqual(["format", "order"]);
    change("format", "png");
    await vi.waitFor(() => expect(shown()).toEqual(["format", "order", "theme", "longImages", "quality"]));
    change("quality", "custom");
    await vi.waitFor(() => expect(shown()).toEqual(["format", "order", "theme", "longImages", "quality", "customQuality"]));
  });

  it("saves each change without touching the settings it doesn't show", async () => {
    await settingsItem.setValue({ format: "png", order: "date", longImages: "split", quality: "custom", customQuality: 40, theme: "dark" });
    await open();
    change("format", "zip");
    await vi.waitFor(async () => expect(await settingsItem.getValue()).toEqual({ format: "zip", order: "date", longImages: "split", quality: "custom", customQuality: 40, theme: "dark" }));
  });

  it("keeps the custom quality within its limits", async () => {
    await settingsItem.setValue({ format: "png", order: "date", longImages: "single", quality: "custom", customQuality: 40, theme: "auto" });
    await open();
    change("customQuality", "500");
    await vi.waitFor(async () => expect((await settingsItem.getValue()).customQuality).toBe(100));
    expect(root().querySelector<HTMLInputElement>("[name=customQuality]")!.value).toBe("100");
  });

  it("keeps the focus on the setting just changed", async () => {
    await open();
    select("format")!.focus();
    change("format", "pdf");
    await vi.waitFor(() => expect(shown()).toContain("quality"));
    expect(document.activeElement).toBe(select("format"));
  });

  it.each(["on", "not_whatsapp"] as const)("ends with the add-on's version (%s)", async (result) => {
    await open(result);
    expect(root().lastElementChild!.textContent).toBe("v1.2.3");
  });

  it("speaks the browser's language", async () => {
    useLanguage("es");
    await open();
    expect(status()).toBe("Marca los mensajes que quieras y haz clic en Exportar.");
  });

  it("builds the page without parsing HTML (Firefox Add-ons flags innerHTML)", async () => {
    const parsing = spyOnHtmlParsing();
    await open("not_whatsapp");
    expect(parsing.calls()).toBe(0);
    parsing.restore();
  });
});

describe("select request", () => {
  const inTab = (sendMessage: (id: number, message: unknown) => Promise<unknown>) => {
    vi.spyOn(fakeBrowser.tabs, "query").mockResolvedValue([{ id: 7 }] as never);
    return vi.spyOn(fakeBrowser.tabs, "sendMessage").mockImplementation(sendMessage as never);
  };

  it("goes to the tab the popup was opened on, and brings back its answer", async () => {
    const send = inTab(async () => "no_chat");
    expect(await requestSelectMode()).toBe("no_chat");
    expect(fakeBrowser.tabs.query).toHaveBeenCalledWith({ active: true, currentWindow: true });
    expect(send.mock.calls[0]![0]).toBe(7);
  });

  it("is not_whatsapp when nobody answers in that tab", async () => {
    inTab(async () => {
      throw new Error("Could not establish connection. Receiving end does not exist.");
    });
    expect(await requestSelectMode()).toBe("not_whatsapp");
  });

  it("the page answers its own request and ignores other messages", async () => {
    let listener!: (message: unknown, sender: unknown, respond: (r: unknown) => void) => unknown;
    vi.spyOn(fakeBrowser.runtime.onMessage, "addListener").mockImplementation(((fn: typeof listener) => (listener = fn)) as never);
    const run = vi.fn(async () => "on" as const);
    answerSelectRequests(run);
    const respond = vi.fn();
    expect(listener({ type: "other" }, {}, respond)).toBeFalsy();
    expect(run).not.toHaveBeenCalled();

    const send = inTab(async () => "on");
    await requestSelectMode();
    expect(listener(send.mock.calls[0]![1], {}, respond)).toBe(true); // true: the answer comes later
    await vi.waitFor(() => expect(respond).toHaveBeenCalledWith("on"));
  });

  it("answers unavailable, not silence, if turning it on throws", async () => {
    let listener!: (message: unknown, sender: unknown, respond: (r: unknown) => void) => unknown;
    vi.spyOn(fakeBrowser.runtime.onMessage, "addListener").mockImplementation(((fn: typeof listener) => (listener = fn)) as never);
    answerSelectRequests(async () => {
      throw new Error("boom");
    });
    const send = inTab(async () => "on");
    await requestSelectMode();
    const respond = vi.fn();
    listener(send.mock.calls[0]![1], {}, respond);
    await vi.waitFor(() => expect(respond).toHaveBeenCalledWith("unavailable"));
  });

  it("two quick clicks share one attempt, and a later one starts again", async () => {
    let listener!: (message: unknown, sender: unknown, respond: (r: unknown) => void) => unknown;
    vi.spyOn(fakeBrowser.runtime.onMessage, "addListener").mockImplementation(((fn: typeof listener) => (listener = fn)) as never);
    let finish!: (r: "on") => void;
    const run = vi.fn(() => new Promise<"on">((resolve) => (finish = resolve)));
    answerSelectRequests(run);
    const send = inTab(async () => "on");
    await requestSelectMode();
    const message = send.mock.calls[0]![1];
    const respond = vi.fn();
    listener(message, {}, respond);
    listener(message, {}, respond);
    expect(run).toHaveBeenCalledOnce();
    finish("on");
    await vi.waitFor(() => expect(respond).toHaveBeenCalledTimes(2));
    listener(message, {}, respond);
    expect(run).toHaveBeenCalledTimes(2);
  });
});
