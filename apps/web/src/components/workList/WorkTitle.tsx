import { textDirection } from "~/textDirection";

const PREFIX = /^(?:[a-z]+(?:\([^)]*\))?!?:|\[[^\]]+\]:?)\s+(?=\S)/i;

/** A pull request or issue title, with a leading `fix(web):` or `[Bug]:` set back so the words after it lead. */
export function WorkTitle({ title }: { title: string }) {
  const prefix = PREFIX.exec(title)?.[0];
  if (prefix === undefined || textDirection(title) === "rtl") return title;
  return (
    <>
      <span className="text-muted-foreground/75">{prefix}</span>
      {title.slice(prefix.length)}
    </>
  );
}
