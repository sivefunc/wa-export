import { parsePhotoGroup, SEL } from "./selectors";

export interface SelectionSnapshot {
  active: boolean;
  ids: string[]; // in first-checked order
}

const GEOMETRY_SLACK_PX = 24;

/** A checkbox's state from aria-checked, else from a native input; null if it shows neither. */
export function checkedState(el: Element): boolean | null {
  const aria = el.getAttribute("aria-checked");
  if (aria === "true") return true;
  if (aria === "false") return false;
  if (el instanceof HTMLInputElement && el.type === "checkbox") return el.checked;
  return null;
}

/** Rendered with a size and not hidden by display or visibility. Off-screen elements count as visible. */
function isVisible(el: Element): boolean {
  if (!el.isConnected) return false;
  const r = el.getBoundingClientRect();
  if (!r.width && !r.height) return false;
  const style = el.ownerDocument.defaultView?.getComputedStyle(el);
  return style?.display !== "none" && style?.visibility !== "hidden";
}

/** Has a size and overlaps the window vertically, so it is at least partly on screen. */
function isOnScreen(el: Element, doc: Document): boolean {
  const r = el.getBoundingClientRect();
  const height = doc.defaultView?.innerHeight ?? 0;
  return (r.width > 0 || r.height > 0) && r.bottom > 0 && r.top < height;
}

/** The chat's visible checkboxes, read once per pass: searching the chat again for every message gets slow. */
interface Checkboxes {
  byRow: Map<Element, Element>; // the first one inside each message
  beside: { el: Element; rect: DOMRect }[]; // those outside any message
}

function readCheckboxes(root: Element): Checkboxes {
  const boxes: Checkboxes = { byRow: new Map(), beside: [] };
  for (const el of root.querySelectorAll(SEL.checkbox)) {
    if (!isVisible(el)) continue;
    let row = el.closest(SEL.messageRow);
    if (!row) boxes.beside.push({ el, rect: el.getBoundingClientRect() });
    for (; row; row = row.parentElement?.closest(SEL.messageRow) ?? null) {
      if (!boxes.byRow.has(row)) boxes.byRow.set(row, el);
    }
  }
  return boxes;
}

/**
 * Select mode exists only inside an open chat (the login page's checkbox doesn't count), and gives
 * every message a checkbox. A poll's option checkboxes sit inside one message, so require most
 * visible messages to have one, unless checkboxes sit beside the messages rather than inside them.
 */
export function isSelectionModeActive(doc: Document): boolean {
  const root = doc.querySelector(SEL.chatRoot);
  return !!root && hasSelectMode(doc, root, readCheckboxes(root));
}

function hasSelectMode(doc: Document, root: Element, boxes: Checkboxes): boolean {
  if (boxes.beside.length) return true;
  if (!boxes.byRow.size) return false;
  // WhatsApp draws checkboxes only on rows near the screen, so judge by the rows on screen.
  const all = [...root.querySelectorAll(SEL.messageRow)];
  const onScreen = all.filter((row) => isOnScreen(row, doc));
  const rows = onScreen.length ? onScreen : all;
  const withBox = rows.filter((row) => boxes.byRow.has(row)).length;
  return withBox / rows.length >= 0.5;
}

/** The number in WhatsApp's own "N selected"; null when it can't be read for sure. */
export function selectedInWhatsApp(doc: Document): number | null {
  const counters = [...(doc.querySelector(SEL.chatRoot)?.querySelectorAll(SEL.selectedCounter) ?? [])]
    .filter((el) => !el.children.length && !el.closest(SEL.messageRow))
    .flatMap((el) => el.textContent?.match(/\d+(?:[.,\s]\d{3})*/) ?? []);
  return counters.length === 1 ? Number(counters[0]!.replace(/\D/g, "")) : null;
}

/** The row's checkbox: nested inside it, else the nearest visible one beside it on screen. */
function findControlForRow(row: Element, boxes: Checkboxes): Element | null {
  const nested = boxes.byRow.get(row);
  if (nested || !boxes.beside.length) return nested ?? null;

  const rr = row.getBoundingClientRect();
  const center = (rr.top + rr.bottom) / 2;
  let best: { el: Element; distance: number } | null = null;
  for (const { el, rect: r } of boxes.beside) {
    if (r.bottom < rr.top - GEOMETRY_SLACK_PX || r.top > rr.bottom + GEOMETRY_SLACK_PX) continue;
    const distance = Math.abs((r.top + r.bottom) / 2 - center);
    if (!best || distance < best.distance) best = { el, distance };
  }
  return best?.el ?? null;
}

export class SelectionTracker {
  private ids = new Set<string>();
  private active = false;
  private root: Element | null = null;
  private last = "";
  private frame = 0;
  private observer: MutationObserver | null = null;
  private readonly onClick = () => this.schedule();

  constructor(
    private doc: Document,
    private onChange: (s: SelectionSnapshot) => void,
    /** Called after every pass, so the UI can follow WhatsApp re-rendering its toolbar. */
    private onTick: () => void = () => {},
  ) {
    this.last = JSON.stringify(this.snapshot());
  }

  start(): void {
    // Observe the whole body: WhatsApp replaces #main when switching chats.
    this.doc.addEventListener("click", this.onClick, true);
    this.observer = new MutationObserver(() => this.schedule());
    this.observer.observe(this.doc.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["aria-checked", "aria-selected", "data-icon", "class"],
    });
    this.schedule();
  }

  stop(): void {
    this.doc.removeEventListener("click", this.onClick, true);
    this.observer?.disconnect();
    this.observer = null;
    cancelAnimationFrame(this.frame);
  }

  snapshot(): SelectionSnapshot {
    return { active: this.active, ids: [...this.ids] };
  }

  /** Read the visible rows' checkbox state into the persistent selection. */
  reconcile(): void {
    const root = this.doc.querySelector(SEL.chatRoot);
    const boxes = root && readCheckboxes(root);
    this.active = !!root && !!boxes && hasSelectMode(this.doc, root, boxes);
    // WhatsApp replaces #main on chat switch, so a new element means a new chat.
    if (!this.active || root !== this.root) this.ids.clear();
    this.root = root;
    if (this.active && root && boxes) {
      const rows = [...root.querySelectorAll<HTMLElement>(SEL.messageRow)];
      for (const row of rows) {
        const id = row.dataset.id;
        const control = id ? findControlForRow(row, boxes) : null;
        const state = control ? checkedState(control) : null;
        if (state === true) this.add(id!);
        else if (state === false) this.ids.delete(id!);
      }
    }
    this.emitIfChanged();
    this.onTick();
  }

  private add(id: string): void {
    // A group's id changes when photos join it: the new one replaces the old one instead of adding to it.
    const group = parsePhotoGroup(id);
    if (group && !this.ids.has(id)) {
      for (const other of this.ids) {
        const old = parsePhotoGroup(other);
        if (old && (old.first === group.first || old.last === group.last)) this.ids.delete(other);
      }
    }
    this.ids.add(id);
  }

  private schedule(): void {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.reconcile());
  }

  private emitIfChanged(): void {
    const snap = this.snapshot();
    const key = JSON.stringify(snap);
    if (key === this.last) return;
    this.last = key;
    if (import.meta.env.DEV) this.doc.documentElement.dataset.waExportSelection = key;
    this.onChange(snap);
  }
}
