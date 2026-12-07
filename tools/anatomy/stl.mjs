import { readFileSync } from "node:fs";
export function readStl(path) {
  const b = readFileSync(path);
  const n = b.readUInt32LE(80);
  if (84 + n * 50 === b.length) {
    const pos = new Float32Array(n * 9);
    for (let i = 0; i < n; i++) for (let k = 0; k < 9; k++) pos[i * 9 + k] = b.readFloatLE(84 + i * 50 + 12 + k * 4);
    return pos;
  }
  const t = b.toString("ascii"); const v = [...t.matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)].flatMap(m => [+m[1], +m[2], +m[3]]);
  return Float32Array.from(v);
}
