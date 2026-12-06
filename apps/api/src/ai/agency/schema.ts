/**
 * Sprint 05.3 · validatori minimi per i parametri degli strumenti (nessuna dipendenza esterna).
 * Ogni oggetto rifiuta i campi non dichiarati: il modello non può aggiungere parametri imprevisti.
 */

export class SchemaError extends Error {
  constructor(readonly path: string, message: string) { super(path ? `${path}: ${message}` : message); }
}

export interface Schema<T> {
  readonly describe: string;
  readonly optional: boolean;
  parse(value: unknown, path: string): T;
}

function make<T>(describe: string, parse: (value: unknown, path: string) => T): Schema<T> {
  return { describe, optional: false, parse };
}

export const s = {
  string(options: { max: number; min?: number; pattern?: RegExp; describe?: string }): Schema<string> {
    return make(options.describe ?? `testo (max ${options.max})`, (value, path) => {
      if (typeof value !== "string" || value.includes("\0")) throw new SchemaError(path, "atteso testo");
      const text = value.trim();
      if (text.length > options.max || text.length < (options.min ?? 0)) throw new SchemaError(path, `lunghezza fra ${options.min ?? 0} e ${options.max}`);
      if (options.pattern && !options.pattern.test(text)) throw new SchemaError(path, "formato non valido");
      return text;
    });
  },
  enum<const T extends string>(values: readonly T[]): Schema<T> {
    return make(values.join("|"), (value, path) => {
      if (typeof value !== "string" || !values.includes(value as T)) throw new SchemaError(path, `valori ammessi: ${values.join(", ")}`);
      return value as T;
    });
  },
  int(min: number, max: number): Schema<number> {
    return make(`intero ${min}–${max}`, (value, path) => {
      if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) throw new SchemaError(path, `intero fra ${min} e ${max}`);
      return value;
    });
  },
  bool(): Schema<boolean> {
    return make("true|false", (value, path) => {
      if (typeof value !== "boolean") throw new SchemaError(path, "atteso true o false");
      return value;
    });
  },
  uuid(): Schema<string> {
    return make("uuid", (value, path) => {
      if (typeof value !== "string" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/iu.test(value)) throw new SchemaError(path, "identificativo UUID non valido");
      return value.toLowerCase();
    });
  },
  date(): Schema<string> {
    return make("AAAA-MM-GG", (value, path) => {
      if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) throw new SchemaError(path, "data AAAA-MM-GG");
      const date = new Date(value + "T00:00:00Z");
      if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new SchemaError(path, "data inesistente");
      return value;
    });
  },
  /** Riferimento temporaneo a una missione creata nella stessa proposta. */
  ref(): Schema<`$${string}`> {
    return make("$riferimento", (value, path) => {
      if (typeof value !== "string" || !/^\$[A-Za-z0-9_-]{1,32}$/u.test(value)) throw new SchemaError(path, "riferimento temporaneo $nome");
      return value as `$${string}`;
    });
  },
  nullable<T>(inner: Schema<T>): Schema<T | null> {
    return make(`${inner.describe}|null`, (value, path) => value === null ? null : inner.parse(value, path));
  },
  optional<T>(inner: Schema<T>): Schema<T | undefined> {
    return { describe: `${inner.describe} (facoltativo)`, optional: true, parse: (value, path) => value === undefined ? undefined : inner.parse(value, path) };
  },
  union<A, B>(a: Schema<A>, b: Schema<B>): Schema<A | B> {
    return make(`${a.describe}|${b.describe}`, (value, path) => {
      try { return a.parse(value, path); } catch { return b.parse(value, path); }
    });
  },
  array<T>(item: Schema<T>, max: number, min = 0): Schema<T[]> {
    return make(`[${item.describe}] (max ${max})`, (value, path) => {
      if (!Array.isArray(value) || value.length > max || value.length < min) throw new SchemaError(path, `elenco di ${min}–${max} elementi`);
      return value.map((entry, index) => item.parse(entry, `${path}[${index}]`));
    });
  },
  object<Shape extends Record<string, Schema<unknown>>>(shape: Shape): Schema<{ [K in keyof Shape]: ReturnType<Shape[K]["parse"]> }> {
    const describe = `{ ${Object.entries(shape).map(([key, schema]) => `${key}${schema.optional ? "?" : ""}: ${schema.describe}`).join("; ")} }`;
    return make(describe, (value, path) => {
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new SchemaError(path, "atteso oggetto");
      const record = value as Record<string, unknown>;
      for (const key of Object.keys(record)) if (!Object.hasOwn(shape, key)) throw new SchemaError(path, `campo non ammesso «${key.slice(0, 40)}»`);
      const out: Record<string, unknown> = {};
      for (const [key, schema] of Object.entries(shape)) {
        const parsed = schema.parse(record[key], path ? `${path}.${key}` : key);
        if (parsed !== undefined) out[key] = parsed;
        else if (!schema.optional) throw new SchemaError(path ? `${path}.${key}` : key, "obbligatorio");
      }
      return out as { [K in keyof Shape]: ReturnType<Shape[K]["parse"]> };
    });
  },
  /** Sprint 06.5 · oggetto libero (max `maxChars` in JSON): il contenuto è validato dopo dal servizio canonico dell'entità. */
  record(maxChars: number): Schema<Record<string, unknown>> {
    return make(`oggetto (validato dal servizio canonico)`, (value, path) => {
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new SchemaError(path, "atteso oggetto");
      if (JSON.stringify(value).length > maxChars) throw new SchemaError(path, `oggetto troppo grande (max ${maxChars} caratteri)`);
      return value as Record<string, unknown>;
    });
  },
  /** Oggetto con discriminante `op`: ogni variante ha il proprio schema chiuso. */
  tagged<T>(field: string, variants: Record<string, Schema<unknown>>): Schema<T> {
    return make(Object.entries(variants).map(([tag, schema]) => `${field}=${tag} ${schema.describe}`).join(" | "), (value, path) => {
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new SchemaError(path, "atteso oggetto");
      const tag = (value as Record<string, unknown>)[field];
      if (typeof tag !== "string" || !Object.hasOwn(variants, tag)) throw new SchemaError(path, `${field} ammessi: ${Object.keys(variants).join(", ")}`);
      const { [field]: _tag, ...rest } = value as Record<string, unknown>;
      void _tag;
      return { [field]: tag, ...(variants[tag]!.parse(rest, path) as object) } as T;
    });
  },
};
