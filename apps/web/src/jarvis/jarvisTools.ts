/**
 * Sprint 09.4 · strumenti di JARVIS: un solo elenco per la finestra Connessioni e per il menu Strumenti del Dock.
 * Il file è leggero apposta: il Dock lo importa senza caricare la console di JARVIS.
 */
export type JarvisTool = "briefing" | "memory" | "imports" | "permissions" | "usage" | "settings" | "strategy";

export const jarvisToolLabels: Record<JarvisTool, string> = {
  briefing: "Briefing", memory: "Memoria", imports: "Import", permissions: "Autorizzazioni", usage: "Consumi", settings: "Impostazioni", strategy: "Consulenza strategica",
};

export const jarvisToolOrder: JarvisTool[] = ["briefing", "memory", "imports", "permissions", "usage", "settings", "strategy"];

/** Richiesta di aprire uno strumento dall'esterno della console (Dock, riquadro di un permesso mancante). */
export interface JarvisToolRequest {
  tool: JarvisTool | null;
  /** Solo per Autorizzazioni: account da mostrare e riga da evidenziare. */
  connectionId?: string | null;
  highlight?: string[];
  tick: number;
}
