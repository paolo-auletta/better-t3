import { textDirection } from "~/textDirection";

const PREFIX =
  /^(?:(?:feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(?:\([^)]*\))?!?:|\[[^\]]+\]:?)\s+(?=\S)/i;

/** A title as its author wrote it, with a leading `fix(web):` or `[Bug]:` set back. */
export function WorkTitle({ title }: { title: string }) {
  const prefix = textDirection(title) === "rtl" ? undefined : PREFIX.exec(title)?.[0];
  if (prefix === undefined) return title;
  return (
    <>
      <span className="text-muted-foreground/75">{prefix}</span>
      {title.slice(prefix.length)}
    </>
  );
}
