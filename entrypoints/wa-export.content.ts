import { createRpcClient, windowTransport } from "../src/bridge/rpc";
import { enterSelectMode } from "../src/dom/select-mode";
import { selectedInWhatsApp, SelectionTracker } from "../src/dom/selection-tracker";
import { collect } from "../src/export/collect";
import { getWriter } from "../src/export/writers";
import { useLanguage } from "../src/i18n";
import { answerSelectRequests } from "../src/select-request";
import { loadSettings, settingsItem } from "../src/settings";
import { createExportController } from "../src/ui/controller";
import { mountExportUi } from "../src/ui/export-ui";
import { saveBlob } from "../src/ui/save";

export default defineContentScript({
  matches: ["https://web.whatsapp.com/*"],
  runAt: "document_idle",
  main(ctx) {
    useLanguage(browser.i18n.getUILanguage());
    const rpc = createRpcClient(windowTransport("content"));
    const ui = mountExportUi(document, { load: loadSettings, save: (s) => settingsItem.setValue(s) });
    const controller = createExportController({
      setState: ui.setState,
      loadSettings,
      selectedInWhatsApp: () => selectedInWhatsApp(document),
      collect: (o) => collect({ ...o, rpc }),
      getWriter,
      save: saveBlob,
    });
    ui.onExport(() => void controller.exportNow());
    ui.onConfirm(controller.confirm);
    ui.onDismiss(controller.dismiss);

    const tracker = new SelectionTracker(document, controller.selectionChanged, ui.place);
    tracker.start();
    ui.setState({ kind: "hidden" });
    answerSelectRequests(() => enterSelectMode(document)); // the toolbar icon's popup

    ctx.onInvalidated(() => {
      tracker.stop();
      ui.destroy();
    });
  },
});
