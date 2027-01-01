import { describe, expect, it } from "@effect/vitest";
import { MEDIA_DRAG_TYPE, startMediaDrag } from "../../lib/mediaDrag";
import { makeWorkspaceFileDropHandlers, splitTransferredFiles } from "./workspaceFileDrop";

describe("splitTransferredFiles", () => {
  it("separates copied folders from files before attachment validation", () => {
    const folder = new File([], "photos.png");
    const emptyFile = new File([], "empty.txt");
    const image = new File(["image"], "photo.png", { type: "image/png" });

    expect(
      splitTransferredFiles({
        files: [folder, emptyFile, image],
        items: [
          {
            kind: "string",
            getAsFile: () => null,
            webkitGetAsEntry: () => null,
          },
          {
            kind: "file",
            getAsFile: () => folder,
            webkitGetAsEntry: () => ({ isDirectory: true }),
          },
          {
            kind: "file",
            getAsFile: () => emptyFile,
            webkitGetAsEntry: () => ({ isDirectory: false }),
          },
          {
            kind: "file",
            getAsFile: () => image,
            webkitGetAsEntry: () => null,
          },
        ],
      }),
    ).toEqual({ files: [emptyFile, image], folders: [folder], unreadyImages: 0 });
  });
});

it("hands an internal video to the chat once without letting a file-only drop target consume it", () => {
  const values = new Map<string, string>();
  const transfer = {
    effectAllowed: "all" as const,
    types: [MEDIA_DRAG_TYPE],
    files: [],
    dropEffect: "none",
    clearData: () => values.clear(),
    setData: (k: string, v: string) => values.set(k, v),
    getData: (k: string) => values.get(k) ?? "",
  };
  const readFile = async () => new File(["clip"], "clip.webm");
  startMediaDrag(transfer, "clip.webm", readFile);
  const event = {
    dataTransfer: transfer,
    relatedTarget: null,
    currentTarget: { contains: () => false },
    preventDefault: () => {},
  };
  const host = { setDragActive: () => {}, addFiles: () => {}, addFolders: () => {} };
  makeWorkspaceFileDropHandlers(host).onDrop(event);
  const received: Array<() => Promise<File>> = [];
  const chat = makeWorkspaceFileDropHandlers({
    ...host,
    addMedia: (reader) => received.push(reader),
  });
  chat.onDrop(event);
  chat.onDrop(event);
  expect(received).toEqual([readFile]);
});
