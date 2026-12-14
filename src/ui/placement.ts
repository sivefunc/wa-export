import { SEL } from "../dom/selectors";

const BUTTONS = 'button, [role="button"]';

/** Forward's outermost wrapper inside the toolbar row (the first ancestor whose parent holds other buttons). */
export function toolbarSlot(forward: HTMLElement): HTMLElement {
  let slot = forward;
  while (slot.parentElement && slot.parentElement.querySelectorAll(BUTTONS).length < 2) slot = slot.parentElement;
  return slot;
}

/**
 * The selection toolbar's Forward button: by label first, then by its icon (labels are localized).
 * Messages are skipped: a forwarded one shows the same icon.
 */
export function findForwardButton(doc: Document): HTMLElement | null {
  const inMessage = (el: Element) => !!el.closest(SEL.messageRow);
  const byLabel = [...doc.querySelectorAll<HTMLElement>(SEL.forwardButton)].find((b) => !inMessage(b));
  if (byLabel) return byLabel;
  for (const title of doc.querySelectorAll("svg title")) {
    if (title.textContent?.trim() !== SEL.forwardIconTitle) continue;
    const button = title.closest<HTMLElement>(BUTTONS);
    if (button && !inMessage(button)) return button;
  }
  return null;
}
