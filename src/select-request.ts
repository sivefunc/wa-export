import { browser } from "wxt/browser";
import type { SelectModeResult } from "./dom/select-mode";

/** What the popup learns: how it went in the page, or that this tab isn't WhatsApp Web (or loaded before the extension). */
export type SelectAnswer = SelectModeResult | "not_whatsapp";

const SELECT_REQUEST = "wa-export:select-messages";

/** From the popup: ask the tab it was opened on to turn on Select messages. */
export async function requestSelectMode(): Promise<SelectAnswer> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) return "not_whatsapp";
  try {
    return (await browser.tabs.sendMessage(tab.id, { type: SELECT_REQUEST })) ?? "unavailable";
  } catch {
    return "not_whatsapp"; // our content script, which only runs in WhatsApp Web, isn't there to answer
  }
}

/** In WhatsApp's page: answer the popup with the result of `run`. */
export function answerSelectRequests(run: () => Promise<SelectModeResult>): void {
  let running: Promise<SelectModeResult> | null = null; // two quick clicks on the icon share one attempt
  browser.runtime.onMessage.addListener((message: { type?: string } | undefined, _sender, respond: (answer: SelectModeResult) => void) => {
    if (message?.type !== SELECT_REQUEST) return;
    running ??= run()
      .catch(() => "unavailable" as const)
      .finally(() => (running = null));
    void running.then(respond);
    return true; // the answer comes later
  });
}
