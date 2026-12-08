/** Confronto riga per riga (LCS): righe uguali, aggiunte e rimosse. Nessuna dipendenza esterna. */
export type DiffLine = { kind: "same" | "add" | "del"; text: string };

export function diffLines(before: string[], after: string[]): DiffLine[] {
  const n = before.length;
  const m = after.length;
  if (n * m > 4_000_000) {
    return [...before.map((text) => ({ kind: "del" as const, text })), ...after.map((text) => ({ kind: "add" as const, text }))];
  }
  const table: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      table[i]![j] = before[i] === after[j] ? table[i + 1]![j + 1]! + 1 : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
    }
  }
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (before[i] === after[j]) { out.push({ kind: "same", text: before[i]! }); i += 1; j += 1; }
    else if (table[i + 1]![j]! >= table[i]![j + 1]!) { out.push({ kind: "del", text: before[i]! }); i += 1; }
    else { out.push({ kind: "add", text: after[j]! }); j += 1; }
  }
  while (i < n) out.push({ kind: "del", text: before[i++]! });
  while (j < m) out.push({ kind: "add", text: after[j++]! });
  return out;
}

export function flatten(sections: { label: string; kind: string; lines: string[] }[]) {
  return sections.flatMap((s) => [`[${s.label || s.kind}]`, ...s.lines]);
}
