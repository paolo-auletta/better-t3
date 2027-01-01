import type { Mark, Region } from "./marks";

/** Everything annotated on one thing that the chat's draft can still show. */
export interface SavedDrawing {
  readonly marks: ReadonlyArray<Mark>;
  /** The marks already in the chat, each with the annotations whose pictures show it. */
  readonly sent: ReadonlyMap<Mark, ReadonlyArray<string>>;
  /** Where each comment in the chat was made, by annotation. */
  readonly pins: ReadonlyMap<string, Region>;
}

interface StoredDrawing {
  readonly at: number;
  readonly marks: ReadonlyArray<Mark>;
  readonly sent: ReadonlyArray<ReadonlyArray<string>>;
  readonly pins: ReadonlyArray<readonly [string, Region]>;
}

// One entry each, so two windows do not overwrite each other's drawings.
const PREFIX = "t3code.drawing.v1:";
const MAX_STORED = 30;
const EMPTY: SavedDrawing = { marks: [], sent: new Map(), pins: new Map() };

// Storage can be full, and a drawing still has to survive closing the tools.
const drawings = new Map<string, SavedDrawing>();

let lastMarkId = 0;
export const nextMarkId = () => (lastMarkId += 1);

function readStored(key: string): StoredDrawing | null {
  try {
    return JSON.parse(localStorage.getItem(PREFIX + key) ?? "null") as StoredDrawing | null;
  } catch {
    return null;
  }
}

/** What was drawn before, without what left the draft since: sent, or removed there. */
export function readDrawing(key: string, isDrafted: (id: string) => boolean): SavedDrawing {
  let saved = drawings.get(key);
  if (!saved) {
    const stored = readStored(key);
    if (!stored) return EMPTY;
    saved = {
      marks: stored.marks,
      sent: new Map(
        stored.marks.flatMap((mark, index) => {
          const ids = stored.sent[index] ?? [];
          return ids.length > 0 ? [[mark, ids] as const] : [];
        }),
      ),
      pins: new Map(stored.pins),
    };
    for (const { id } of stored.marks) lastMarkId = Math.max(lastMarkId, id);
  }
  return {
    marks: saved.marks.filter((mark) => saved.sent.get(mark)?.some(isDrafted) ?? true),
    sent: saved.sent,
    pins: new Map([...saved.pins].filter(([id]) => isDrafted(id))),
  };
}

export function writeDrawing(key: string, drawing: SavedDrawing) {
  const { marks, sent, pins } = drawing;
  if (marks.length === 0 && pins.size === 0) return deleteDrawing(key);
  drawings.set(key, drawing);
  if (localStorage.getItem(PREFIX + key) === null) trimDrawings();
  const stored: StoredDrawing = {
    at: Date.now(),
    marks,
    sent: marks.map((mark) => sent.get(mark) ?? []),
    pins: [...pins],
  };
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(stored));
  } catch {
    localStorage.removeItem(PREFIX + key);
  }
}

export function deleteDrawing(key: string) {
  drawings.delete(key);
  localStorage.removeItem(PREFIX + key);
}

/** Makes room for one more by dropping the oldest, since nothing else tells when one is not coming back. */
function trimDrawings() {
  const keys = Object.keys(localStorage).filter((key) => key.startsWith(PREFIX));
  if (keys.length < MAX_STORED) return;
  const byAge = keys
    .map((key) => ({ key, at: readStored(key.slice(PREFIX.length))?.at ?? 0 }))
    .sort((a, b) => b.at - a.at);
  for (const { key } of byAge.slice(MAX_STORED - 1)) localStorage.removeItem(key);
}
