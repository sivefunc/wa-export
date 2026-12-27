import { isSelectionModeActive } from "./selection-tracker";
import { SEL } from "./selectors";

/** on: the messages have checkboxes. no_chat: no chat is open. unavailable: WhatsApp's menu wasn't as expected. */
export type SelectModeResult = "on" | "no_chat" | "unavailable";

const POLL_MS = 50;

/** The first thing `find` returns, asked again until it does or the time is up. */
async function waitFor<T>(find: () => T | null | undefined | false, timeoutMs: number): Promise<T | null> {
  for (const end = Date.now() + timeoutMs; ; ) {
    const found = find();
    if (found) return found;
    if (Date.now() >= end) return null;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

/** The elements matching `selector` that show the WhatsApp icon called `title`. */
function withIcon(root: ParentNode, selector: string, title: string): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(selector)].filter((el) => [...el.querySelectorAll("svg title")].some((t) => t.textContent?.trim() === title));
}

/**
 * Do what the user does with ⋮ → Select messages in the open chat. It presses nothing else in WhatsApp, and
 * nothing at all when select mode is already on, so messages already ticked stay ticked.
 */
export async function enterSelectMode(doc: Document, timeoutMs = 3000): Promise<SelectModeResult> {
  const chat = doc.querySelector(SEL.chatRoot);
  if (!chat) return "no_chat";
  if (isSelectionModeActive(doc)) return "on";

  const menuButton = withIcon(chat, SEL.chatHeaderButton, SEL.menuIconTitle)[0];
  if (!menuButton) return "unavailable";
  const items = () => withIcon(doc, SEL.menuItem, SEL.selectIconTitle);
  // "Select chats", in the chat list's menu, has the same icon, so items from another open menu don't count.
  // WhatsApp shows one menu at a time: if the chat's is already open, its item is there and ⋮ would close it.
  const others = new Set<HTMLElement>();
  if (menuButton.getAttribute("aria-expanded") !== "true") {
    for (const item of items()) others.add(item);
    menuButton.click();
  }
  const item = await waitFor(() => items().find((el) => !others.has(el)), timeoutMs);
  // Never press Escape to close the menu: WhatsApp closes the whole chat with it.
  if (!item) return "unavailable";
  item.click();
  return (await waitFor(() => isSelectionModeActive(doc), timeoutMs)) ? "on" : "unavailable";
}
