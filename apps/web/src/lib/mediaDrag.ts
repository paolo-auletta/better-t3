import { randomUUID } from "./utils";

export const MEDIA_DRAG_TYPE = "application/x-t3code-media";

type MediaReader = () => Promise<File>;

// Only a token crosses the drag boundary. Signed URLs and the authenticated reader stay here.
let active: { id: string; readFile: MediaReader } | null = null;

export function startMediaDrag(
  transfer: Pick<DataTransfer, "clearData" | "effectAllowed" | "setData">,
  name: string,
  readFile: MediaReader,
) {
  active = { id: randomUUID(), readFile };
  transfer.clearData();
  transfer.effectAllowed = "copy";
  transfer.setData(MEDIA_DRAG_TYPE, active.id);
  transfer.setData("text/plain", name);
}

export function endMediaDrag() {
  active = null;
}

export function takeMediaDrag(id: string): MediaReader | null {
  if (active?.id !== id) return null;
  const { readFile } = active;
  endMediaDrag();
  return readFile;
}
