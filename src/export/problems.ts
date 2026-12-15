import { en, type Messages } from "../i18n";
import type { ExportProblem, MediaKind } from "../types";

/** Plain language for people; the code and detail go to messages.json. */
export function problemText(p: ExportProblem, m: Messages = en): string {
  return m.problems[p.code];
}

export function mediaKindLabel(kind: MediaKind | null | undefined, m: Messages = en): string {
  return m.kinds[kind ?? "document"];
}
