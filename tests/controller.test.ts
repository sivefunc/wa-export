import { describe, expect, it } from "vitest";
import type { CollectResult } from "../src/export/collect";
import type { Writer } from "../src/export/writers";
import { zipWriter } from "../src/export/writers/zip";
import { createExportController } from "../src/ui/controller";
import type { UiState } from "../src/ui/state";
import { record } from "./fixtures/messages";

function setup(result: CollectResult | (() => Promise<CollectResult>), write?: Writer["write"], selected: number | null = null) {
  const states: UiState[] = [];
  const saved: string[] = [];
  const collected: any[] = [];
  let confirmAnswer: ((ok: boolean) => void) | null = null;
  const c = createExportController({
    setState: (s) => states.push(s),
    selectedInWhatsApp: () => selected,
    loadSettings: async () => ({ format: "zip", order: "date", longImages: "split", quality: "best", customQuality: 75, theme: "auto" }),
    collect: async (o) => {
      collected.push(o);
      if (typeof result === "function") return result();
      o.onProgress({ stage: "downloading", done: 1, total: 2 });
      return result;
    },
    getWriter: () => ({
      id: "zip",
      label: "ZIP",
      fileType: "ZIP",
      description: "d",
      limits: { warnBytes: 1, maxBytes: 2, hint: "h" },
      write:
        write ??
        (async (_b, onProgress) => {
          onProgress?.(50);
          return { blob: new Blob(["z"]), filename: "chat.zip" };
        }),
    }),
    save: (_blob, name) => saved.push(name),
  });
  return { c, states, saved, collected, last: () => states.at(-1)!, answer: (ok: boolean) => confirmAnswer?.(ok), setConfirm: (fn: any) => (confirmAnswer = fn) };
}

const okResult = (): CollectResult => ({
  ok: true,
  bundle: { chat: { jid: null, name: "Team" }, exportedAt: new Date(), records: [record(), record()], media: new Map(), problems: [] },
});

describe("export controller", () => {
  it("shows the count while select mode is active and hides otherwise", () => {
    const { c, last } = setup(okResult());
    c.selectionChanged({ active: true, ids: ["a", "b"] });
    expect(last()).toEqual({ kind: "idle", count: 2 });
    c.selectionChanged({ active: false, ids: [] });
    expect(last()).toEqual({ kind: "hidden" });
  });

  it("counts every photo of a row WhatsApp grouped, and tells collect what WhatsApp's counter says", async () => {
    const { c, last, collected } = setup(okResult(), undefined, 6);
    c.selectionChanged({ active: true, ids: ["album-P1-P5-5", "A"] });
    expect(last()).toEqual({ kind: "idle", count: 6 });
    await c.exportNow();
    expect(collected[0].selectedCount).toBe(6);
  });

  it("exports, saves the file and reports done", async () => {
    const { c, states, saved, last } = setup(okResult());
    c.selectionChanged({ active: true, ids: ["a", "b"] });
    await c.exportNow();
    expect(states).toContainEqual({ kind: "working", stage: "downloading", done: 1, total: 2 });
    expect(states).toContainEqual({ kind: "working", stage: "writing", fileType: "ZIP", done: 50, total: 100 });
    expect(saved).toEqual(["chat.zip"]);
    expect(last()).toEqual({ kind: "done", messages: 2, problems: [] });
  });

  it("gives the writer the settings", async () => {
    let got: unknown;
    const { c } = setup(okResult(), async (_b, _p, settings) => {
      got = settings;
      return { blob: new Blob(["z"]), filename: "chat.png" };
    });
    c.selectionChanged({ active: true, ids: ["a"] });
    await c.exportNow();
    expect(got).toEqual({ format: "zip", order: "date", longImages: "split", quality: "best", customQuality: 75, theme: "auto" });
  });

  it("problems a writer finds (a photo it can't draw) reach the summary", async () => {
    const res = okResult();
    const r = res.ok ? res.bundle.records[0] : null!;
    const { c, last } = setup(res, async (b) => {
      const problem = { messageId: r.id, code: "media_error" as const, detail: "couldn't be drawn in the image" };
      b.records[0].media = { kind: "image", mime: "image/jpeg", filename: null, size: 1, durationSec: null };
      b.records[0].problems.push(problem);
      b.problems.push(problem);
      return { blob: new Blob(["z"]), filename: "chat.png" };
    });
    c.selectionChanged({ active: true, ids: ["a"] });
    await c.exportNow();
    expect(last()).toMatchObject({ kind: "done", problems: [expect.stringContaining("Image could not be exported")] });
  });

  it("passes the chosen writer's limits to collect", async () => {
    const { c, collected } = setup(okResult());
    c.selectionChanged({ active: true, ids: ["a"] });
    await c.exportNow();
    expect(collected[0].limits).toEqual({ warnBytes: 1, maxBytes: 2, hint: "h" });
    expect(collected[0].avatars).toBe(false);
  });

  it("a fatal collect result shows its message and saves nothing", async () => {
    const { c, saved, last } = setup({ ok: false, error: { code: "not_ready", message: "Can't read WhatsApp's messages. The extension needs an update." } });
    c.selectionChanged({ active: true, ids: ["a"] });
    await c.exportNow();
    expect(saved).toEqual([]);
    expect(last()).toEqual({ kind: "error", message: "Can't read WhatsApp's messages. The extension needs an update." });
  });

  it("a writer failure is reported", async () => {
    const { c, last } = setup(okResult(), async () => {
      throw new Error("out of memory");
    });
    c.selectionChanged({ active: true, ids: ["a"] });
    await c.exportNow();
    expect(last()).toEqual({ kind: "error", message: "Couldn't create the export file: out of memory" });
  });

  it("an unexpected collect crash is reported, not swallowed", async () => {
    const { c, last } = setup(async () => {
      throw new Error("boom");
    });
    c.selectionChanged({ active: true, ids: ["a"] });
    await c.exportNow();
    expect(last()).toEqual({ kind: "error", message: "Export failed: boom" });
  });

  it("done stays visible through selection changes until dismissed", async () => {
    const { c, last } = setup(okResult());
    c.selectionChanged({ active: true, ids: ["a"] });
    await c.exportNow();
    c.selectionChanged({ active: false, ids: [] });
    expect(last().kind).toBe("done");
    c.dismiss();
    expect(last()).toEqual({ kind: "hidden" });
  });

  it("a new selection after an export replaces the summary with Export N", async () => {
    const { c, last } = setup(okResult());
    c.selectionChanged({ active: true, ids: ["a", "b"] });
    await c.exportNow();
    c.selectionChanged({ active: false, ids: [] }); // user leaves select mode; summary stays
    expect(last().kind).toBe("done");
    c.selectionChanged({ active: true, ids: [] }); // enters select mode again
    expect(last().kind).toBe("done");
    c.selectionChanged({ active: true, ids: ["x"] }); // ticks a message
    expect(last()).toEqual({ kind: "idle", count: 1 });
  });

  it("the exported selection itself doesn't dismiss the summary", async () => {
    const { c, last } = setup(okResult());
    c.selectionChanged({ active: true, ids: ["a", "b"] });
    await c.exportNow();
    c.selectionChanged({ active: true, ids: ["a", "b"] });
    expect(last().kind).toBe("done");
  });

  it("asks before a large export and passes the answer through", async () => {
    let resolveCollect!: (r: CollectResult) => void;
    const states: UiState[] = [];
    let answer: boolean | null = null;
    const c = createExportController({
      setState: (s) => states.push(s),
      selectedInWhatsApp: () => null,
      loadSettings: async () => ({ format: "zip", order: "date", longImages: "split", quality: "best", customQuality: 75, theme: "auto" }),
      collect: async (o) => {
        answer = await o.confirmLargeExport(600 * 1024 * 1024);
        return new Promise((r) => (resolveCollect = r));
      },
      getWriter: () => ({ ...zipWriter, write: async () => ({ blob: new Blob([]), filename: "x.zip" }) }),
      save: () => {},
    });
    c.selectionChanged({ active: true, ids: ["a"] });
    const running = c.exportNow();
    await new Promise((r) => setTimeout(r, 0));
    expect(states.at(-1)).toEqual({ kind: "confirm", bytes: 600 * 1024 * 1024 });
    c.confirm(false);
    await new Promise((r) => setTimeout(r, 0));
    expect(answer).toBe(false);
    resolveCollect({ ok: false, error: { code: "cancelled", message: "Export cancelled." } });
    await running;
    expect(states.at(-1)).toEqual({ kind: "error", message: "Export cancelled." });
  });

  it("ignores a second export click while one is running", async () => {
    let calls = 0;
    const { c } = setup(async () => {
      calls++;
      await new Promise((r) => setTimeout(r, 5));
      return okResult();
    });
    c.selectionChanged({ active: true, ids: ["a"] });
    await Promise.all([c.exportNow(), c.exportNow()]);
    expect(calls).toBe(1);
  });
});
