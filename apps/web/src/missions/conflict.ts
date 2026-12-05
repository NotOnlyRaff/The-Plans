// Compares the version an editor was opened with and the version now stored,
// so a rejected save (409) can tell the user what changed elsewhere.
export type FieldReaders<T> = Record<string, (value: T) => unknown>;

export function changedFields<T>(opened: T, stored: T, readers: FieldReaders<T>): string[] {
  return Object.entries(readers)
    .filter(([, read]) => JSON.stringify(read(opened) ?? null) !== JSON.stringify(read(stored) ?? null))
    .map(([label]) => label);
}

export function describeChangedFields(fields: readonly string[]) {
  return fields.length
    ? `Cambiati altrove: ${fields.join(", ")}.`
    : "Nessuno dei campi di questo modulo risulta diverso: è cambiato solo lo stato interno, per esempio figli, checklist o collegamenti.";
}
