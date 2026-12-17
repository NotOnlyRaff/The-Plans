/**
 * Sprint 07.12 · addresses of the sections removed from THE CYPHER (bookmarks, history, old links): each one leads to the
 * place where that work lives now. Returns the new sub-path (query included), or null when the address is current.
 */
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const current = new Set(["", "pen", "rhetoric", "missioni"]);

export function retiredRoute(path: string, query: URLSearchParams): string | null {
  const [section = "", first = "", second = ""] = path.split("/");
  if (section === "pen") return !first && query.get("mode") === "ideas" ? "pen/barre" : null;
  if (section === "rhetoric") return first === "percorso" ? "rhetoric" : null;
  if (current.has(section)) return null;
  const textId = query.get("textId") ?? query.get("text") ?? "";
  switch (section) {
    case "mic": case "flow": return uuid.test(textId) ? `pen/${textId}` : "pen";
    case "freestyle": return "pen";
    case "journal": return "pen/barre?tipo=diario";
    case "artist": return first === "projects" && uuid.test(second) ? `pen/progetti/${second}` : first === "projects" ? "pen/progetti" : "pen";
    case "lexicon": return "rhetoric";
    default: return "";
  }
}
