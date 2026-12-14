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
export const SEL = {
  messageRow: ['[data-testid^="conv-msg-"][data-id]', '[data-id^="true_"]', '[data-id^="false_"]'].join(","),
  checkbox: ['input[type="checkbox"]', '[role="checkbox"]'].join(","),
  chatRoot: "#main",
  forwardButton: ["Forward messages", "Forward"].flatMap((l) => [`button[aria-label="${l}"]`, `[role="button"][aria-label="${l}"]`]).join(","),
  forwardIconTitle: "ic-fast-forward",
};
