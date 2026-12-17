import { readFileSync, writeFileSync } from "node:fs";
import process from "node:process";

// Only the eight named static declarations plus the route table are read.
// Inert parsing: no script execution, browser context, DOM parsing, or imported HTML.
const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error("Usage: node tools/break/extract-legacy-catalog.mjs INPUT.html OUTPUT.ts");
const source = readFileSync(input, "utf8");
const exportedState = source.match(/<script id="embedded-state" type="application\/json">([\s\S]*?)<\/script>/u);
if (!exportedState || Object.keys(JSON.parse(exportedState[1])).length) {
  throw new Error("Use only an original with a verified empty embedded state.");
}

function parseDeclaration(name) {
  const marker = "\nconst " + name + "=";
  const start = source.indexOf(marker);
  if (start < 0 || source.indexOf(marker, start + marker.length) >= 0) throw new Error("Missing/duplicate declaration: " + name);
  let cursor = start + marker.length;
  const whitespace = () => { while (/\s/u.test(source[cursor] ?? "")) cursor++; };
  const error = () => { throw new Error("Unsupported literal in " + name + " near byte " + cursor); };
  function eat(char) {
    whitespace();
    if (source[cursor] !== char) return false;
    cursor++;
    return true;
  }
  function string() {
    const quote = source[cursor++];
    let value = "";
    while (cursor < source.length) {
      const char = source[cursor++];
      if (char === quote) return value;
      if (char === "\n" || char === "\r") return error();
      if (char !== "\\") value += char;
      else {
        const escape = source[cursor++];
        if (escape === "'" || escape === '"' || escape === "\\") value += escape;
        else if (escape === "n") value += "\n";
        else if (escape === "t") value += "\t";
        else return error();
      }
    }
    return error();
  }
  function list(terminator, next) {
    const values = [];
    while (!eat(terminator)) {
      values.push(next());
      if (eat(terminator)) break;
      if (!eat(",")) return error();
    }
    return values;
  }
  function literal(depth = 0) {
    if (depth > 20) return error();
    whitespace();
    if (eat("[")) return list("]", () => literal(depth + 1));
    if (eat("{")) {
      const entries = list("}", () => {
        whitespace();
        if (!["'", '"'].includes(source[cursor])) return error();
        const key = string();
        if (["__proto__", "constructor", "prototype"].includes(key) || !eat(":")) return error();
        return [key, literal(depth + 1)];
      });
      if (new Set(entries.map(([key]) => key)).size !== entries.length) return error();
      return Object.fromEntries(entries);
    }
    if (["'", '"'].includes(source[cursor])) return string();
    const number = /^\d{1,4}\b/u.exec(source.slice(cursor, cursor + 5));
    if (number) {
      cursor += number[0].length;
      return Number(number[0]);
    }
    for (const helper of ["yt", "cover"]) {
      if (!source.startsWith(helper + "(", cursor)) continue;
      cursor += helper.length + 1;
      const argument = literal(depth + 1);
      if (typeof argument !== "string" || !eat(")")) return error();
      if (helper === "yt") return "https://www.youtube.com/results?search_query=" + encodeURIComponent(argument);
      if (!/^\d{13}$/u.test(argument)) return error();
      return "https://covers.openlibrary.org/b/isbn/" + argument + "-M.jpg?default=false";
    }
    return error();
  }
  const value = literal();
  if (!eat(";")) return error();
  return value;
}

function safeUrl(input) {
  if (!input) return "";
  const url = new URL(input);
  if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || !url.hostname.includes(".") || /^(?:127\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.)|(?:\.local|\.internal)$/iu.test(url.hostname)) {
    throw new Error("Non-public or unsupported catalog URL.");
  }
  for (const name of url.searchParams.keys()) {
    if (/(?:token|signature|secret|credential|api.?key|password)/iu.test(name)) throw new Error("Sensitive URL parameter.");
  }
  return input;
}

const entries = (name, project) => parseDeclaration(name).map(project);
const collections = (name, prefix) => entries(name, ([title, artist, year, description], index) => ({ id: prefix + index, title, artist, year, description }));
const catalog = {
  source: "THE_BREAK_v1.2.html",
  disciplines: entries("disciplines", ([id, title, description]) => ({ id, title, description })),
  modules: entries("curriculum", ([title, weeks], mi) => ({
    id: "m" + mi, title, weeks: weeks.map(([title, goal, tasks], wi) => {
      const id = "w" + mi + "-" + wi;
      return { id, title, goal, tasks: tasks.map((text, ti) => ({ id: id + "-t" + ti, text })) };
    }),
  })),
  periods: entries("history", ([period, title, description], index) => ({ id: "period" + index, period, title, description })),
  resources: entries("rawResources", ([type, title, author, description, url, image], index) => ({
    id: "r" + index, type, title, author, description, url: safeUrl(url), image: safeUrl(image),
  })),
  albums: collections("albumData", "a"),
  assignments: collections("trackData", "track"),
  workflow: entries("workflow", ([title, tools]) => ({ title, tools })),
  glossary: Object.entries(parseDeclaration("vocab")).flatMap(([category, definitions], categoryIndex) =>
    Object.entries(definitions).map(([term, definition], termIndex) => ({ id: "term" + categoryIndex + "-" + termIndex, category, term, definition }))),
  routes: entries("pageTracks", ([id, title, description]) => ({ id, title, description })),
};
writeFileSync(output, '// Estratto dichiarativo del catalogo THE BREAK v1.2. Vedi docs/worlds/break/sprint-07-break-legacy.md.\nimport type { BreakLegacyCatalog } from "@the-plan/contracts/world-break-catalog";\n\nexport const legacyCatalog: BreakLegacyCatalog = ' + JSON.stringify(catalog, null, 2) + ';\n');
console.log({
  embeddedStateEmpty: true,
  disciplines: catalog.disciplines.length,
  modules: catalog.modules.length,
  weeks: catalog.modules.flatMap((m) => m.weeks).length,
  activities: catalog.modules.flatMap((m) => m.weeks.flatMap((w) => w.tasks)).length,
  periods: catalog.periods.length,
  resources: catalog.resources.length,
  albums: catalog.albums.length,
  assignments: catalog.assignments.length,
  glossary: catalog.glossary.length,
  routes: catalog.routes.length,
});
