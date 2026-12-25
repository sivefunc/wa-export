// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { checkedState, isSelectionModeActive, selectedInWhatsApp, SelectionTracker, type SelectionSnapshot } from "../src/dom/selection-tracker";

type Box = { top: number; height: number };
const boxes = new WeakMap<Element, Box>();

function setBox(el: Element, box: Box) {
  boxes.set(el, box);
}

beforeEach(() => {
  Element.prototype.getBoundingClientRect = function (this: Element) {
    const b = boxes.get(this);
    if (!b) return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON() {} } as DOMRect;
    return { top: b.top, bottom: b.top + b.height, left: 0, right: 20, width: 20, height: b.height, x: 0, y: b.top, toJSON() {} } as DOMRect;
  };
  document.body.innerHTML = '<div id="main"></div>';
});

afterEach(() => {
  document.body.innerHTML = "";
});

const main = () => document.getElementById("main")!;

/** A message row with the checkbox nested inside it. */
function nestedRow(id: string, checked: boolean, top: number) {
  const row = document.createElement("div");
  row.dataset.id = id;
  row.dataset.testid = `conv-msg-${id}`;
  // Live markup (2026-10-24): <input type="checkbox" aria-checked> nested in the message element.
  const box = document.createElement("input");
  box.type = "checkbox";
  box.setAttribute("aria-checked", String(checked));
  row.append("hello", box);
  main().append(row);
  setBox(row, { top, height: 50 });
  setBox(box, { top: top + 15, height: 20 });
  return { row, box };
}

/** Photos WhatsApp grouped into one row (live 2026-12-25): one checkbox, and an id no message has. */
function photoGroup(id: string, checked: boolean, top: number) {
  const { row, box } = nestedRow(id, checked, top);
  row.dataset.testid = "image-album";
  return { row, box };
}

/** WhatsApp's "N selected" in the selection toolbar. */
function counter(text: string) {
  const span = document.createElement("span");
  span.setAttribute("aria-live", "polite");
  span.textContent = text;
  main().append(span);
  return span;
}

/** A message row whose checkbox is a sibling, matched by vertical position. */
function siblingRow(id: string, checked: boolean, top: number) {
  const wrap = document.createElement("div");
  const box = document.createElement("span");
  box.setAttribute("role", "checkbox");
  box.setAttribute("aria-checked", String(checked));
  const row = document.createElement("div");
  row.dataset.id = id;
  row.dataset.testid = `conv-msg-${id}`;
  wrap.append(box, row);
  main().append(wrap);
  setBox(row, { top, height: 50 });
  setBox(box, { top: top + 15, height: 20 });
  return { row, box };
}

function tracker() {
  const changes: SelectionSnapshot[] = [];
  const t = new SelectionTracker(document, (s) => changes.push(s));
  return { t, changes };
}

describe("checkedState", () => {
  it("reads aria-checked, then input.checked, else null", () => {
    const a = document.createElement("span");
    a.setAttribute("aria-checked", "true");
    expect(checkedState(a)).toBe(true);
    a.setAttribute("aria-checked", "false");
    expect(checkedState(a)).toBe(false);
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = true;
    expect(checkedState(input)).toBe(true);
    expect(checkedState(document.createElement("div"))).toBeNull();
  });
});

describe("isSelectionModeActive", () => {
  it("is false without visible checkboxes and true with one", () => {
    expect(isSelectionModeActive(document)).toBe(false);
    nestedRow("A", false, 100);
    expect(isSelectionModeActive(document)).toBe(true);
  });

  it("a poll's option checkboxes in one message don't count as select mode", () => {
    for (const [i, id] of ["A", "B", "C", "D"].entries()) {
      const row = document.createElement("div");
      row.dataset.id = id;
      row.dataset.testid = `conv-msg-${id}`;
      main().append(row);
      setBox(row, { top: 100 + i * 60, height: 50 });
    }
    const pollRow = main().querySelector('[data-id="B"]')!;
    for (const k of [0, 1]) {
      const opt = document.createElement("input");
      opt.type = "checkbox";
      opt.setAttribute("aria-checked", "true");
      pollRow.append(opt);
      setBox(opt, { top: 165 + k * 10, height: 10 });
    }
    expect(isSelectionModeActive(document)).toBe(false);
  });

  // Live 2026-11-06: WhatsApp draws checkboxes only on rows near the screen (14 of 48 loaded rows
  // after scrolling), so select mode looked gone, the selection was cleared and Export disappeared.
  it("only rows on screen count: off-screen rows without checkboxes don't end select mode", () => {
    for (let i = 0; i < 40; i++) {
      const row = document.createElement("div");
      row.dataset.id = `OLD${i}`;
      row.dataset.testid = `conv-msg-OLD${i}`;
      main().append(row);
      setBox(row, { top: -5000 + i * 100, height: 50 });
    }
    nestedRow("A", true, 100);
    nestedRow("B", false, 200);
    expect(isSelectionModeActive(document)).toBe(true);
  });

  it("ignores checkboxes outside #main, like the login page's", () => {
    document.body.innerHTML = '<label><input type="checkbox" aria-checked="true"></label>';
    setBox(document.querySelector("input")!, { top: 10, height: 20 });
    expect(isSelectionModeActive(document)).toBe(false);
  });
});

describe("SelectionTracker", () => {
  it("nested aria-checked=true row is selected", () => {
    nestedRow("A", true, 100);
    nestedRow("B", false, 200);
    const { t } = tracker();
    t.reconcile();
    expect(t.snapshot()).toEqual({ active: true, ids: ["A"] });
  });

  it("a ticked row of grouped photos is selected, and a message beside it isn't", () => {
    const { box } = nestedRow("A", false, 100);
    box.remove(); // not drawn yet: it must not read the group's checkbox instead
    photoGroup("album-P1-P5-5", true, 150);
    nestedRow("B", false, 200);
    const { t } = tracker();
    t.reconcile();
    expect(t.snapshot()).toEqual({ active: true, ids: ["album-P1-P5-5"] });
  });

  it("a group that gets another photo replaces the old one instead of counting twice", () => {
    const { row } = photoGroup("album-P1-P5-5", true, 100);
    photoGroup("album-P7-P9-3", true, 200);
    const { t } = tracker();
    t.reconcile();
    row.dataset.id = "album-P1-P6-6";
    t.reconcile();
    expect(t.snapshot().ids).toEqual(["album-P7-P9-3", "album-P1-P6-6"]);
  });

  it("sibling checkbox matched by geometry", () => {
    siblingRow("A", false, 100);
    siblingRow("B", true, 200);
    const { t } = tracker();
    t.reconcile();
    expect(t.snapshot().ids).toEqual(["B"]);
  });

  it("unchecking removes the id", () => {
    const { box } = nestedRow("A", true, 100);
    const { t } = tracker();
    t.reconcile();
    box.setAttribute("aria-checked", "false");
    t.reconcile();
    expect(t.snapshot().ids).toEqual([]);
  });

  it("row removed from DOM stays selected", () => {
    const { row } = nestedRow("A", true, 100);
    nestedRow("B", false, 200);
    const { t } = tracker();
    t.reconcile();
    row.remove();
    t.reconcile();
    expect(t.snapshot().ids).toEqual(["A"]);
  });

  it("leaving selection mode clears", () => {
    nestedRow("A", true, 100);
    const { t } = tracker();
    t.reconcile();
    main().querySelectorAll("input[type=checkbox], [role=checkbox]").forEach((b) => b.remove());
    t.reconcile();
    expect(t.snapshot()).toEqual({ active: false, ids: [] });
  });

  it("a new #main element (chat switch) clears the set", () => {
    nestedRow("A", true, 100);
    const { t } = tracker();
    t.reconcile();
    document.body.innerHTML = '<div id="main"></div>';
    nestedRow("X", false, 100);
    t.reconcile();
    expect(t.snapshot()).toEqual({ active: true, ids: [] });
  });

  it("ids keep first-checked order", () => {
    const a = nestedRow("A", false, 100);
    nestedRow("B", true, 200);
    const { t } = tracker();
    t.reconcile();
    a.box.setAttribute("aria-checked", "true");
    t.reconcile();
    expect(t.snapshot().ids).toEqual(["B", "A"]);
  });

  it("calls onTick after every pass, even without a change (for re-placing the UI)", () => {
    nestedRow("A", false, 100);
    let ticks = 0;
    const t = new SelectionTracker(document, () => {}, () => ticks++);
    t.reconcile();
    t.reconcile();
    expect(ticks).toBe(2);
  });

  it("reports changes through onChange only when the snapshot changes", () => {
    const { box } = nestedRow("A", false, 100);
    const { t, changes } = tracker();
    t.reconcile();
    t.reconcile();
    box.setAttribute("aria-checked", "true");
    t.reconcile();
    expect(changes.map((c) => c.ids)).toEqual([[], ["A"]]);
  });
});

describe("selectedInWhatsApp", () => {
  it("reads WhatsApp's counter in any language", () => {
    const span = counter("0 selected");
    expect(selectedInWhatsApp(document)).toBe(0);
    for (const [text, n] of [["5 selected", 5], ["6 seleccionados", 6], ["Ausgewählt: 1.234", 1234]] as const) {
      span.textContent = text;
      expect(selectedInWhatsApp(document)).toBe(n);
    }
  });

  it("is null without a counter it can be sure of", () => {
    expect(selectedInWhatsApp(document)).toBeNull();
    const { row } = nestedRow("A", true, 100);
    row.append(counter("7 votes")); // inside a message
    expect(selectedInWhatsApp(document)).toBeNull();
    counter("5 selected");
    expect(selectedInWhatsApp(document)).toBe(5);
    counter("2 new messages");
    expect(selectedInWhatsApp(document)).toBeNull();
  });
});

it("searches the chat the same number of times however many messages it has", () => {
  const searches = (rows: number) => {
    main().replaceChildren();
    for (let i = 0; i < rows; i++) {
      const { box } = nestedRow(`M${i}`, i === 0, i * 50);
      if (i > 15) box.remove(); // WhatsApp draws checkboxes only near the screen
    }
    const original = Element.prototype.querySelectorAll;
    let count = 0;
    Element.prototype.querySelectorAll = function (this: Element, selector: string) {
      count++;
      return original.call(this, selector);
    } as typeof original;
    try {
      const { t } = tracker();
      t.reconcile();
      expect(t.snapshot()).toEqual({ active: true, ids: ["M0"] });
    } finally {
      Element.prototype.querySelectorAll = original;
    }
    return count;
  };
  expect(searches(200)).toBe(searches(20));
});
