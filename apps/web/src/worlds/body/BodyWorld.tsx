import type { WorldProps } from "../registry";

export default function BodyWorld({ path }: WorldProps) {
  return <main className="body-world"><h1 id="page-title" tabIndex={-1}>THE BODY</h1><p>{path}</p></main>;
}
