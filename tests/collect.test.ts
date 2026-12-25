import { describe, expect, it } from "vitest";
import { RpcError, type OpName, type Ops } from "../src/bridge/protocol";
import type { PageRpc } from "../src/bridge/rpc";
import { collect, type CollectOptions } from "../src/export/collect";
import type { WaMessage } from "../src/types";
import { media, msg } from "./fixtures/messages";

type Fake = { [K in OpName]?: (req: Ops[K]["req"]) => Promise<Ops[K]["res"]> };

function fakeRpc(messages: WaMessage[], overrides: Fake = {}) {
  const calls: { op: OpName; req: unknown; timeoutMs: number }[] = [];
  let inFlightMedia = 0;
  const stats = { maxInFlightMedia: 0 };
  const byId = new Map(messages.map((m) => [m.id, m]));
  const handlers: Fake = {
    HEALTH: async () => ({ ready: true, missing: [], waJsVersion: "4.7.2" }),
    GET_CHAT: async () => ({ jid: "1@g.us", name: "Team" }),
    GET_MESSAGES: async ({ ids }) => ({
      messages: ids.filter((id) => byId.has(id)).map((id) => byId.get(id)!),
      failures: ids.filter((id) => !byId.has(id)).map((id) => ({ id, code: "message_not_found" as const, detail: "msg_not_found" })),
    }),
    GET_MEDIA: async ({ id }) => {
      inFlightMedia++;
      stats.maxInFlightMedia = Math.max(stats.maxInFlightMedia, inFlightMedia);
      await new Promise((r) => setTimeout(r, 5));
      inFlightMedia--;
      return { mime: "image/jpeg", buffer: new TextEncoder().encode(`bytes of ${id}`).buffer as ArrayBuffer };
    },
    ...overrides,
  };
  const rpc: PageRpc = {
    async call(op, req, timeoutMs) {
      calls.push({ op, req, timeoutMs });
      return (handlers[op] as any)(req);
    },
  };
  return { rpc, calls, stats };
}

function options(rpc: PageRpc, ids: string[], extra: Partial<CollectOptions> = {}): CollectOptions {
  return {
    ids,
    rpc,
    orderingId: "date",
    confirmLargeExport: async () => true,
    onProgress: () => {},
    now: () => new Date("2026-10-24T12:00:00Z"),
    ...extra,
  };
}

const image = (overrides: Partial<WaMessage> = {}) => msg({ media: media("image", { mime: "image/jpeg", size: 1000 }), ...overrides });

describe("collect", () => {
  it("empty ids → nothing_selected, no rpc calls", async () => {
    const { rpc, calls } = fakeRpc([]);
    const res = await collect(options(rpc, []));
    expect(res).toEqual({ ok: false, error: { code: "nothing_selected", message: "Select at least one message first." } });
    expect(calls).toEqual([]);
  });

  it("HEALTH not ready → not_ready, no GET_MESSAGES", async () => {
    const { rpc, calls } = fakeRpc([msg()], { HEALTH: async () => ({ ready: false, missing: ["chat.downloadMedia"], waJsVersion: "4.7.2" }) });
    const res = await collect(options(rpc, ["x"]));
    expect(res).toEqual({ ok: false, error: { code: "not_ready", message: "Can't read WhatsApp's messages. The extension needs an update." } });
    expect(calls.map((c) => c.op)).toEqual(["HEALTH"]);
  });

  it("a HEALTH call that fails also means not_ready", async () => {
    const { rpc } = fakeRpc([], {
      HEALTH: async () => {
        throw new RpcError("timeout", "no answer");
      },
    });
    const res = await collect(options(rpc, ["x"]));
    expect(res.ok === false && res.error.code).toBe("not_ready");
  });

  it("all ids fail → nothing_readable", async () => {
    const { rpc } = fakeRpc([]);
    const res = await collect(options(rpc, ["a", "b"]));
    expect(res).toEqual({
      ok: false,
      error: { code: "nothing_readable", message: "None of the selected messages could be read. The extension may need an update." },
    });
  });

  it("one of three media fails → ok, problem on the record and in the bundle, other two downloaded", async () => {
    const [a, b, c] = [image(), image(), image()];
    const { rpc } = fakeRpc([a, b, c], {
      GET_MEDIA: async ({ id }) => {
        if (id === b.id) throw new RpcError("media_not_found", "Media not found");
        return { mime: "image/jpeg", buffer: new Uint8Array([1, 2, 3]).buffer };
      },
    });
    const res = await collect(options(rpc, [a.id, b.id, c.id]));
    if (!res.ok) throw new Error("expected ok");
    const { records, media: files, problems } = res.bundle;
    expect([...files.keys()]).toEqual(["media/001-photo.jpg", "media/003-photo.jpg"]);
    expect(records[1].exportedMedia).toBeNull();
    expect(records[1].problems).toEqual([{ messageId: b.id, code: "media_not_found", detail: "Media not found" }]);
    expect(problems).toEqual(records[1].problems);
    expect(records[0].exportedMedia).toEqual({ path: "media/001-photo.jpg", mime: "image/jpeg", filename: null, size: 3, source: "wa-js" });
  });

  it.each([
    ["view_once", "view_once_skipped"],
    ["media_expired", "media_expired"],
    ["timeout", "media_timeout"],
    ["internal", "media_error"],
  ])("maps a %s media error to %s", async (rpcCode, problemCode) => {
    const a = image();
    const { rpc } = fakeRpc([a], {
      GET_MEDIA: async () => {
        throw new RpcError(rpcCode, "detail text");
      },
    });
    const res = await collect(options(rpc, [a.id]));
    if (!res.ok) throw new Error("expected ok");
    expect(res.bundle.problems).toEqual([{ messageId: a.id, code: problemCode, detail: "detail text" }]);
  });

  it("an unsupported message type becomes a problem on the record and in the bundle", async () => {
    const poll = msg({ type: "poll_creation", text: "" });
    const res = await collect(options(fakeRpc([poll]).rpc, [poll.id]));
    if (!res.ok) throw new Error("expected ok");
    expect(res.bundle.problems).toEqual([{ messageId: poll.id, code: "unsupported_type", detail: "poll_creation" }]);
    expect(res.bundle.records[0].problems).toEqual(res.bundle.problems);
  });

  it("deleted messages and plain text are not problems", async () => {
    const [del, text] = [msg({ type: "revoked", text: "" }), msg()];
    const res = await collect(options(fakeRpc([del, text]).rpc, [del.id, text.id]));
    expect(res.ok && res.bundle.problems).toEqual([]);
  });

  it("gives big files more time: the media timeout grows with the file size", async () => {
    const big = image({ media: media("video", { mime: "video/mp4", size: 400 * 1024 * 1024 }) });
    const { rpc, calls } = fakeRpc([big]);
    await collect(options(rpc, [big.id]));
    expect(calls.find((c) => c.op === "GET_MEDIA")!.timeoutMs).toBeGreaterThan(10 * 60_000);
  });

  it("message_not_found failures go only in bundle.problems", async () => {
    const a = msg();
    const { rpc } = fakeRpc([a]);
    const res = await collect(options(rpc, [a.id, "GONE"]));
    if (!res.ok) throw new Error("expected ok");
    expect(res.bundle.records.map((r) => r.id)).toEqual([a.id]);
    expect(res.bundle.problems).toEqual([{ messageId: "GONE", code: "message_not_found", detail: "msg_not_found" }]);
  });

  it("a failing GET_MESSAGES batch becomes message_not_found problems for its ids", async () => {
    const many = Array.from({ length: 60 }, () => msg());
    let call = 0;
    const base = fakeRpc(many);
    const { rpc } = fakeRpc(many, {
      GET_MESSAGES: async (req) => {
        if (call++ === 1) throw new RpcError("timeout", "No answer");
        return (await base.rpc.call("GET_MESSAGES", req, 1)) as any;
      },
    });
    const res = await collect(options(rpc, many.map((m) => m.id)));
    if (!res.ok) throw new Error("expected ok");
    expect(res.bundle.records).toHaveLength(50);
    expect(res.bundle.problems).toHaveLength(10);
    expect(res.bundle.problems[0]).toEqual({ messageId: many[50].id, code: "message_not_found", detail: "No answer" });
  });

  it("records are ordered by timestamp regardless of selection order", async () => {
    const late = msg({ timestamp: 300 });
    const early = image({ timestamp: 100 });
    const { rpc } = fakeRpc([late, early]);
    const res = await collect(options(rpc, [late.id, early.id]));
    if (!res.ok) throw new Error("expected ok");
    expect(res.bundle.records.map((r) => r.id)).toEqual([early.id, late.id]);
  });

  it("never more than 3 GET_MEDIA in flight", async () => {
    const images = Array.from({ length: 10 }, () => image());
    const { rpc, stats } = fakeRpc(images);
    const res = await collect(options(rpc, images.map((m) => m.id)));
    expect(res.ok).toBe(true);
    expect(stats.maxInFlightMedia).toBe(3);
  });

  it("total size 600 MB asks to confirm; declined → cancelled, no GET_MEDIA", async () => {
    const big = image({ media: media("video", { mime: "video/mp4", size: 600 * 1024 * 1024 }) });
    const asked: number[] = [];
    const { rpc, calls } = fakeRpc([big]);
    const res = await collect(options(rpc, [big.id], { confirmLargeExport: async (bytes) => (asked.push(bytes), false) }));
    expect(asked).toEqual([600 * 1024 * 1024]);
    expect(res).toEqual({ ok: false, error: { code: "cancelled", message: "Export cancelled." } });
    expect(calls.some((c) => c.op === "GET_MEDIA")).toBe(false);
  });

  it("total size 600 MB confirmed → downloads", async () => {
    const big = image({ media: media("video", { mime: "video/mp4", size: 600 * 1024 * 1024 }) });
    const { rpc } = fakeRpc([big]);
    const res = await collect(options(rpc, [big.id], { confirmLargeExport: async () => true }));
    expect(res.ok && res.bundle.media.size).toBe(1);
  });

  it("total size 1.6 GB → too_large", async () => {
    const big = image({ media: media("video", { mime: "video/mp4", size: 1.6 * 1024 ** 3 }) });
    const { rpc } = fakeRpc([big]);
    const res = await collect(options(rpc, [big.id]));
    expect(res).toEqual({
      ok: false,
      error: { code: "too_large", message: "This export is 1.6 GB, over the 1.5 GB limit. Select fewer large files." },
    });
  });

  it("a writer's own limits replace the defaults", async () => {
    const limits = { warnBytes: 200 * 1024 * 1024, maxBytes: 500 * 1024 * 1024, hint: "Select fewer large files, or export as ZIP." };
    const mid = image({ media: media("video", { mime: "video/mp4", size: 300 * 1024 * 1024 }) });
    const asked: number[] = [];
    const { rpc } = fakeRpc([mid]);
    await collect(options(rpc, [mid.id], { limits, confirmLargeExport: async (bytes) => (asked.push(bytes), true) }));
    expect(asked).toEqual([300 * 1024 * 1024]);

    const big = image({ media: media("video", { mime: "video/mp4", size: 600 * 1024 * 1024 }) });
    const res = await collect(options(fakeRpc([big]).rpc, [big.id], { limits }));
    expect(res).toEqual({
      ok: false,
      error: { code: "too_large", message: "This export is 600 MB, over the 500 MB limit. Select fewer large files, or export as ZIP." },
    });
  });

  it("uses the open chat from GET_CHAT; a failure leaves the name null", async () => {
    const a = msg();
    const ok = await collect(options(fakeRpc([a]).rpc, [a.id]));
    expect(ok.ok && ok.bundle.chat).toEqual({ jid: "1@g.us", name: "Team" });
    const failing = fakeRpc([a], {
      GET_CHAT: async () => {
        throw new RpcError("internal", "x");
      },
    });
    const res = await collect(options(failing.rpc, [a.id]));
    expect(res.ok && res.bundle.chat).toEqual({ jid: null, name: null });
  });

  it("fetches messages in batches of 50", async () => {
    const many = Array.from({ length: 120 }, () => msg());
    const { rpc, calls } = fakeRpc(many);
    await collect(options(rpc, many.map((m) => m.id)));
    expect(calls.filter((c) => c.op === "GET_MESSAGES").map((c) => (c.req as any).ids.length)).toEqual([50, 50, 20]);
  });

  it("photos sent in the same second keep the chat's order however they were ticked, across batches", async () => {
    // Live 2026-12-25: ten photos ticked from the bottom up came out reversed within each second.
    const photos = Array.from({ length: 60 }, (_, position) => image({ timestamp: 100, position }));
    const { rpc } = fakeRpc(photos);
    const res = await collect(options(rpc, photos.map((m) => m.id).reverse()));
    if (!res.ok) throw new Error(res.error.message);
    expect(res.bundle.records.map((r) => r.id)).toEqual(photos.map((m) => m.id));
    expect(res.bundle.records.some((r) => "position" in r)).toBe(false); // messages.json writes every field
  });

  describe("compared with what WhatsApp says is selected", () => {
    const withCount = async (selectedCount: number | null, ids: (m: WaMessage[]) => string[] = (m) => m.map((x) => x.id)) => {
      const messages = [msg(), msg()];
      const res = await collect(options(fakeRpc(messages).rpc, ids(messages), { selectedCount }));
      if (!res.ok) throw new Error(res.error.message);
      return res.bundle.problems.map((p) => [p.code, p.detail]);
    };

    it("reading fewer is a problem in the export, never silent", async () => {
      expect(await withCount(7)).toEqual([["selection_incomplete", "7 selected in WhatsApp, 2 read"]]);
    });

    it("the same number, more (an album's photos) or no number isn't", async () => {
      expect([await withCount(2), await withCount(1), await withCount(null)]).toEqual([[], [], []]);
    });

    it("a message already reported as missing isn't reported twice", async () => {
      expect(await withCount(3, (m) => [...m.map((x) => x.id), "GONE"])).toEqual([["message_not_found", "msg_not_found"]]);
    });

    it("nothing readable while WhatsApp has messages selected doesn't ask to select one", async () => {
      const res = await collect(options(fakeRpc([]).rpc, [], { selectedCount: 5 }));
      expect(!res.ok && res.error.code).toBe("nothing_readable");
    });
  });

  it("uses 30 s timeouts for message ops and about 60 s for a small file", async () => {
    const a = image(); // 1000 bytes
    const { rpc, calls } = fakeRpc([a]);
    await collect(options(rpc, [a.id]));
    expect(calls.find((c) => c.op === "GET_MESSAGES")!.timeoutMs).toBe(30_000);
    const media = calls.find((c) => c.op === "GET_MEDIA")!.timeoutMs;
    expect(media).toBeGreaterThanOrEqual(60_000);
    expect(media).toBeLessThan(61_000);
  });

  it("reports progress in stages: reading messages, then downloading files", async () => {
    const [a, b, c] = [msg(), image(), image()];
    const seen: unknown[] = [];
    const { rpc } = fakeRpc([a, b, c]);
    await collect(options(rpc, [a.id, b.id, c.id], { onProgress: (p) => seen.push(p) }));
    expect(seen[0]).toEqual({ stage: "reading", done: 0, total: 3 });
    expect(seen).toContainEqual({ stage: "downloading", done: 0, total: 2 });
    expect(seen.at(-1)).toEqual({ stage: "downloading", done: 2, total: 2 });
  });

  it("reports no download stage when nothing has media", async () => {
    const seen: any[] = [];
    const a = msg();
    await collect(options(fakeRpc([a]).rpc, [a.id], { onProgress: (p) => seen.push(p) }));
    expect(seen.every((p) => p.stage === "reading")).toBe(true);
  });

  it("stamps the bundle with the export time", async () => {
    const a = msg();
    const res = await collect(options(fakeRpc([a]).rpc, [a.id]));
    expect(res.ok && res.bundle.exportedAt.toISOString()).toBe("2026-10-24T12:00:00.000Z");
  });
});

describe("collect avatars", () => {
  const ana = { jid: "123@lid", name: "Ana" };
  const luis = { jid: "456@lid", name: "Luis" };
  const pic = (jid: string) => ({ jid, mime: "image/jpeg", buffer: new TextEncoder().encode(`pic ${jid}`).buffer as ArrayBuffer });

  it("asks for the chat's and the other senders' pictures only when the writer wants them", async () => {
    const msgs = [msg({ sender: ana }), msg({ sender: ana }), msg({ sender: luis }), msg({ fromMe: true, sender: { jid: "999@c.us", name: null } })];
    const { rpc, calls } = fakeRpc(msgs, { GET_AVATARS: async ({ jids }) => ({ avatars: jids.filter((j) => j !== "456@lid").map(pic) }) });
    const res = await collect(options(rpc, msgs.map((m) => m.id), { avatars: true }));
    const req = calls.find((c) => c.op === "GET_AVATARS")!.req as { jids: string[] };
    expect(req.jids).toEqual(["1@g.us", "123@lid", "456@lid"]);
    expect(res.ok && [...res.bundle.avatars!.keys()]).toEqual(["1@g.us", "123@lid"]);
    expect(res.ok && (await res.bundle.avatars!.get("123@lid")!.text())).toBe("pic 123@lid");
    expect(res.ok && res.bundle.avatars!.get("123@lid")!.type).toBe("image/jpeg");

    const { rpc: rpc2, calls: calls2 } = fakeRpc(msgs);
    const res2 = await collect(options(rpc2, msgs.map((m) => m.id)));
    expect(calls2.some((c) => c.op === "GET_AVATARS")).toBe(false);
    expect(res2.ok && res2.bundle.avatars).toBeUndefined();
  });

  it("a failed picture lookup still exports, without pictures", async () => {
    const m = msg({ sender: ana });
    const { rpc } = fakeRpc([m], {
      GET_AVATARS: async () => {
        throw new Error("boom");
      },
    });
    const res = await collect(options(rpc, [m.id], { avatars: true }));
    expect(res.ok && res.bundle.avatars!.size).toBe(0);
  });
});
