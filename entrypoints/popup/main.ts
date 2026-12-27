import { t, useLanguage } from "../../src/i18n";
import { renderPopup } from "../../src/popup";
import { requestSelectMode } from "../../src/select-request";

useLanguage(browser.i18n.getUILanguage());
document.documentElement.lang = t().lang;
void renderPopup(document.getElementById("app")!, {
  selectMode: requestSelectMode,
  version: browser.runtime.getManifest().version,
  openWhatsApp: () => void browser.tabs.create({ url: "https://web.whatsapp.com/" }).then(() => window.close()),
});
