// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enterSelectMode } from "../src/dom/select-mode";

beforeEach(() => {
  // Give everything a size, so the checkboxes count as visible.
  Element.prototype.getBoundingClientRect = () => ({ top: 0, bottom: 20, left: 0, right: 20, width: 20, height: 20, x: 0, y: 0, toJSON() {} }) as DOMRect;
});

afterEach(() => {
  document.body.innerHTML = "";
});

const icon = (title: string) => `<svg><title>${title}</title></svg>`;

/**
 * WhatsApp Web with an open chat: ⋮ in its header opens a menu outside #main, whose "Select messages"
 * gives every message a checkbox. No test ids and a Spanish label: production drops the first and translates the second.
 */
function whatsapp({ item = true, opens = true, works = true } = {}) {
  document.body.innerHTML = `
    <div id="side"><header><button id="list-menu" aria-label="Menú">${icon("ic-more-vert")}</button></header></div>
    <div id="main">
      <header><button aria-label="Buscar">${icon("ic-search")}</button><button id="chat-menu" aria-label="Menú">${icon("ic-more-vert")}</button></header>
      <div data-testid="conv-msg-A1" data-id="A1">hola<button id="in-message">${icon("ic-more-vert")}</button></div>
    </div>`;
  const clicks: string[] = [];
  document.addEventListener("click", (e) => clicks.push((e.target as Element).closest("button")?.id ?? ""), { signal: AbortSignal.timeout(5000) });
  document.getElementById("chat-menu")!.addEventListener("click", () => {
    if (!opens) return;
    setTimeout(() => {
      const menu = document.createElement("div");
      menu.innerHTML = `<button role="menuitem" id="search">${icon("ic-search")}Buscar</button>${item ? `<button role="menuitem" id="select">${icon("ic-check-box")}Seleccionar mensajes</button>` : ""}`;
      document.body.append(menu);
      document.getElementById("select")?.addEventListener("click", () => {
        menu.remove();
        if (works) setTimeout(() => document.querySelector("[data-id=A1]")!.insertAdjacentHTML("beforeend", '<input type="checkbox" aria-checked="false">'), 20);
      });
    }, 20);
  });
  return clicks;
}

describe("enterSelectMode", () => {
  it("opens the chat's own menu, chooses Select messages and waits for the checkboxes", async () => {
    const clicks = whatsapp();
    expect(await enterSelectMode(document)).toBe("on");
    expect(clicks).toEqual(["chat-menu", "select"]);
    expect(document.querySelectorAll("#main input")).toHaveLength(1);
  });

  it("touches nothing when select mode is already on, so ticks are kept", async () => {
    const clicks = whatsapp();
    document.querySelector("[data-id=A1]")!.insertAdjacentHTML("beforeend", '<input type="checkbox" aria-checked="true">');
    expect(await enterSelectMode(document)).toBe("on");
    expect(clicks).toEqual([]);
  });

  it("says so when no chat is open", async () => {
    document.body.innerHTML = '<div id="side"></div>';
    expect(await enterSelectMode(document)).toBe("no_chat");
  });

  it("never clicks Select chats, which has the same icon in a menu that was already open", async () => {
    const clicks = whatsapp({ item: false });
    document.body.insertAdjacentHTML("beforeend", `<div><button role="menuitem" id="select-chats">${icon("ic-check-box")}Seleccionar chats</button></div>`);
    expect(await enterSelectMode(document, 100)).toBe("unavailable");
    expect(clicks).not.toContain("select-chats");
  });

  it.each([
    ["the menu doesn't open", { opens: false }],
    ["the menu has no Select messages", { item: false }],
    ["choosing it does nothing", { works: false }],
  ])("gives up when %s", async (_case, broken) => {
    whatsapp(broken);
    expect(await enterSelectMode(document, 100)).toBe("unavailable");
  });

  it("gives up when the chat has no menu", async () => {
    document.body.innerHTML = '<div id="main"><header></header></div>';
    expect(await enterSelectMode(document, 100)).toBe("unavailable");
  });

  it("uses the chat's menu when the user already had it open, because pressing ⋮ again would close it", async () => {
    const clicks = whatsapp();
    const chatMenu = document.getElementById("chat-menu")!;
    chatMenu.click();
    await vi.waitFor(() => expect(document.getElementById("select")).not.toBeNull());
    chatMenu.setAttribute("aria-expanded", "true");
    expect(await enterSelectMode(document)).toBe("on");
    expect(clicks).toEqual(["chat-menu", "select"]); // the first one is the user's
  });

  it("sends WhatsApp no keys when it gives up: Escape closes the chat (seen live 2026-12-27)", async () => {
    whatsapp({ item: false });
    const keys = vi.fn();
    document.addEventListener("keydown", keys, { capture: true, signal: AbortSignal.timeout(5000) });
    expect(await enterSelectMode(document, 100)).toBe("unavailable");
    expect(keys).not.toHaveBeenCalled();
  });
});
