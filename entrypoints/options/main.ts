import { t, useLanguage } from "../../src/i18n";
import { renderOptions } from "../../src/options";

useLanguage(browser.i18n.getUILanguage());
document.documentElement.lang = t().lang;
document.title = t().settingsPage;
void renderOptions(document.getElementById("app")!);
