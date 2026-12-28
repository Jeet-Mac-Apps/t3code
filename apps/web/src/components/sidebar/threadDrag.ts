import type { ScopedThreadRef } from "@t3tools/contracts/environment";

/** Drag payload type for a sidebar chat dropped onto the open chat to split the view. */
export const THREAD_DRAG_TYPE = "application/x-t3-sidebar-thread";

export function writeThreadDrag(transfer: DataTransfer, ref: ScopedThreadRef): void {
  transfer.setData(THREAD_DRAG_TYPE, JSON.stringify(ref));
  transfer.effectAllowed = "linkMove";
}

export function readThreadDrag(transfer: DataTransfer): ScopedThreadRef | null {
  const raw = transfer.getData(THREAD_DRAG_TYPE);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as ScopedThreadRef;
  } catch {
    return null;
  }
}
