import { t } from "./i18n";
import type { SelectAnswer } from "./select-request";
import { clampQuality, CUSTOM_QUALITY, loadSettings, settingsItem, type Settings } from "./settings";
import { builder, type Builder } from "./ui/dom";
import { settingsFor } from "./ui/setting-list";

export interface PopupDeps {
  /** Turn on Select messages in the tab the popup was opened on. */
  selectMode(): Promise<SelectAnswer>;
  openWhatsApp(): void;
  version: string; // the add-on's own
}

const NEXT_STEP: Record<SelectAnswer, () => string> = {
  on: () => t().popupReady,
  no_chat: () => t().popupNoChat,
  unavailable: () => t().popupUnavailable,
  not_whatsapp: () => t().popupNotWhatsApp,
};

/** One row per setting that matters for the format, with the ⚙ menu's names and choices. */
function fields(el: Builder, s: Settings): HTMLElement[] {
  const rows = settingsFor(s).map(({ name, choices }) =>
    el("label", {}, t()[name], el("select", { name }, choices(s).map((c) => el("option", { value: c.id, selected: c.id === s[name], title: c.hint }, c.text)))),
  );
  const custom = s.quality === "custom" && rows.some((row) => row.querySelector('[name="quality"]'));
  if (custom) {
    const { min, max, step } = CUSTOM_QUALITY;
    rows.push(el("label", {}, t().customQualityField, el("input", { type: "number", name: "customQuality", min, max, step, value: s.customQuality })));
  }
  return rows;
}

/** Draw the toolbar icon's popup: it turns on Select messages, says what to do next and shows the export settings. */
export async function renderPopup(root: HTMLElement, deps: PopupDeps): Promise<void> {
  const selecting = deps.selectMode(); // first, so the chat is ready as soon as possible
  let settings = await loadSettings();
  const el = builder(root.ownerDocument);
  const status = el("p", { role: "status" });
  const form = el("div", { class: "fields" }, fields(el, settings));
  root.replaceChildren(el("h1", {}, el("img", { src: "/icon/48.png", alt: "" }), "WA Export"), status, form, el("p", { class: "version" }, `v${deps.version}`));

  form.addEventListener("change", async (event) => {
    const { name, value } = event.target as HTMLSelectElement;
    settings = { ...settings, [name]: name === "customQuality" ? clampQuality(Number(value || NaN)) : value };
    // The format decides which other settings show.
    form.replaceChildren(...fields(el, settings));
    form.querySelector<HTMLElement>(`[name="${name}"]`)?.focus();
    await settingsItem.setValue(settings);
  });

  const answer = await selecting;
  status.textContent = NEXT_STEP[answer]();
  if (answer !== "not_whatsapp") return;
  const open = el("button", { type: "button" }, t().openWhatsApp);
  open.addEventListener("click", deps.openWhatsApp);
  status.after(open);
}
