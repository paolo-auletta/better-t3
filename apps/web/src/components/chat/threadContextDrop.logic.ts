import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { threadContextRecord } from "@t3tools/shared/composerContextReferences";

export type ThreadContextDropRef = ScopedThreadRef & { readonly title?: string };

export function droppedThreadContextRecord(
  ref: ThreadContextDropRef,
  shell: { readonly title: string } | null,
  /** Names a thread this window has not loaded, such as an old search result. */
  untitled: string,
) {
  return threadContextRecord(ref, ref.title?.trim() || shell?.title.trim() || untitled);
}
