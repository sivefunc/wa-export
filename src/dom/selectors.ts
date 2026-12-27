// Every WhatsApp Web DOM selector lives here, so a WhatsApp update means patching one file.
//
// Live markup facts, observed 2026-10-24 on WhatsApp Web 2.3000.1051605128:
// - #main is the open chat; it's replaced when switching chats.
// - A message is <div data-id="<bare msg id>" data-testid="conv-msg-<bare msg id>"> inside [role=row].
//   The bare id has no chat/sender prefix; the page side resolves it through MsgStore.
// - In "Select messages" mode each message gets a nested
//   <input type="checkbox" aria-checked="true|false" aria-label="Checkbox, unselected , ">.
//   2026-11-06: WhatsApp draws these only on rows near the screen (14 checkboxes for 48 loaded rows).
// - The selection toolbar has buttons aria-label "Cancel selection", "Star", "Delete",
//   "Forward messages", "Download"; icons are <svg><title>ic-fast-forward</title></svg>, not data-icon.
//   2026-12-14 (2.3000.1058925602): the label is now "Forward", and a forwarded message's "Forwarded" mark
//   has the same icon, so look outside message rows.
// - The "N selected" counter is a leaf <span aria-live="polite">.
// - Consecutive photos without a caption are drawn as one row, with one checkbox for all of them:
//   <div data-testid="image-album" data-id="album-<first id>-<last id>-<count>">. No message has that id;
//   the photos are ordinary messages. 2026-12-25 (2.3000.1060750762).
// - The chat's ⋮ is a button in #main's header with the icon ic-more-vert. Its menu is drawn outside #main, and
//   "Select messages" is <button role="menuitem"> with the icon ic-check-box. Their labels are localized, and
//   WhatsApp's own test ids for them (conversation-menu-button, mi-select-messages) are left out of the page.
//   "Select chats", in the chat list's menu, has the same icon. While a menu is open its button has
//   aria-expanded="true", and opening another menu closes it. 2026-12-27 (2.3000.1060895399).
export const SEL = {
  messageRow: ['[data-testid^="conv-msg-"][data-id]', '[data-id^="true_"]', '[data-id^="false_"]', '[data-id^="album-"]'].join(","),
  checkbox: ['input[type="checkbox"]', '[role="checkbox"]'].join(","),
  chatRoot: "#main",
  forwardButton: ["Forward messages", "Forward"].flatMap((l) => [`button[aria-label="${l}"]`, `[role="button"][aria-label="${l}"]`]).join(","),
  forwardIconTitle: "ic-fast-forward",
  selectedCounter: 'span[aria-live="polite"]',
  chatHeaderButton: 'header button, header [role="button"]',
  menuIconTitle: "ic-more-vert",
  menuItem: '[role="menuitem"]',
  selectIconTitle: "ic-check-box",
};

export interface PhotoGroup {
  first: string; // bare id of the first photo
  last: string;
  count: number;
}

/** The photos behind the data-id of a row WhatsApp grouped; null for an ordinary message's id. */
export function parsePhotoGroup(domId: string): PhotoGroup | null {
  const m = /^album-([^-]+)-([^-]+)-(\d+)$/.exec(domId);
  return m && { first: m[1]!, last: m[2]!, count: Number(m[3]) };
}

/** How many messages the selected rows stand for: a grouped row counts as its photos, as in WhatsApp. */
export function countMessages(domIds: string[]): number {
  return domIds.reduce((n, id) => n + (parsePhotoGroup(id)?.count ?? 1), 0);
}
