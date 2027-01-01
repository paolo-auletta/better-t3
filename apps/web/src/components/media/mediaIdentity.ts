import { sha256 } from "@noble/hashes/sha2";
import * as Hex from "effect/encoding/Hex";
import type { MediaActionSource } from "./MediaActions";

/**
 * Tells media apart when it has the same name and size, and stays the same when it is opened again.
 * An asset's own address is no use for that: it is signed anew each time.
 */
export function mediaIdentity(
  { src, asset, reference }: Pick<MediaActionSource, "src" | "asset" | "reference">,
  attachmentId?: string,
): string | undefined {
  if (attachmentId) return attachmentId;
  if (asset) {
    const { resource, environmentId, revision } = asset;
    if (resource._tag === "attachment") return resource.attachmentId;
    return JSON.stringify([environmentId, resource, revision]);
  }
  if (reference?.kind === "url") return reference.url;
  // Its bytes are the address, which is too long for a key.
  if (src?.startsWith("data:")) return Hex.encode(sha256(new TextEncoder().encode(src)));
  return src ?? undefined;
}
