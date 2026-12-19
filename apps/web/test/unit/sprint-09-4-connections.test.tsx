import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { AiConnection, AiStatusResponse } from "@the-plan/contracts";
import type { AgentPermissionsResponse } from "@the-plan/contracts/agent";
import { Connections } from "../../src/jarvis/Connections";
import { connectionCapabilities, effectivePermission } from "../../src/jarvis/connectionCapabilities";

/** Sprint 09.4 · C · Connessioni: account in uso, capacità effettive per account, altri account, nessuna finestra del browser. */
const base: AiConnection = {
  id: "studio", provider: "mock", label: "Studio", accountEmail: null, status: "connected", statusDetail: null, scopes: [],
  planUsageAuthorized: true, active: true, keyHint: null, hasAdminKey: false,
  modes: { rapida: { model: "mock-rapido" }, bilanciata: { model: "mock-bilanciato" }, approfondita: { model: null } },
  createdAt: "", updatedAt: "", lastUsedAt: null,
};

const keys = ["read.missions", "share.missions", "propose.missions", "read.body", "share.body", "propose.body", "read.calendar", "share.calendar", "propose.planning"] as const;
const permissions = {
  environment: "personal",
  defaults: Object.fromEntries(keys.map((key) => [key, !key.startsWith("propose.")])),
  grants: [
    { permission: "propose.missions", granted: true, connectionId: null },
    { permission: "propose.body", granted: true, connectionId: "lavoro" },
  ],
  descriptions: {}, categories: [],
} as unknown as AgentPermissionsResponse;

describe("capacità per account", () => {
  it("permesso effettivo: account, poi tutte le connessioni, poi predefinito", () => {
    expect(effectivePermission(permissions, "lavoro", "propose.body")).toBe(true);
    expect(effectivePermission(permissions, "studio", "propose.body")).toBe(false);
    expect(effectivePermission(permissions, "studio", "propose.missions")).toBe(true);
    expect(effectivePermission(permissions, "studio", "read.missions")).toBe(true);
  });

  it("una capacità è concessa solo con tutti i suoi permessi; quelle assenti nell'ambiente non compaiono", () => {
    const studio = connectionCapabilities(permissions, "studio");
    expect(studio.map((item) => item.id)).toEqual(["missions", "missions-propose", "calendar", "planning", "body"]);
    expect(studio.find((item) => item.id === "body")).toMatchObject({ granted: false, missing: ["propose.body"] });
    expect(studio.find((item) => item.id === "missions-propose")!.granted).toBe(true);
    expect(connectionCapabilities(permissions, "lavoro").find((item) => item.id === "body")!.granted).toBe(true);
  });
});

describe("vista Connessioni", () => {
  const status = (connections: AiConnection[]) => ({
    environment: "test", connections, providers: [{ id: "mock", enabled: true }, { id: "openai-chatgpt-plan", enabled: false, disabledReason: "Solo simulatore in test." }],
  }) as unknown as AiStatusResponse;
  const render = (connections: AiConnection[]) => renderToStaticMarkup(<Connections status={status(connections)} mode="bilanciata" switching={false} run={null} catalogNote={null}
    onBackToChat={() => undefined} onUse={async () => undefined} onRefreshCatalog={() => undefined} onOpenPermissions={() => undefined}
    onChanged={async () => undefined} onError={() => undefined} />);

  it("account in uso in alto, altri account in breve, collegamento sempre disponibile", () => {
    const html = render([base, { ...base, id: "lavoro", label: "Lavoro", active: false, status: "credentials_expired" }]);
    expect(html).toContain("Account in uso");
    expect(html).toContain("Cosa può fare JARVIS con questo account");
    expect(html).toContain("Altri account");
    expect(html).toContain("Mostra Lavoro");
    expect(html).toContain("Collega un account");
    expect(html).toContain("Scollega");
    expect(html).toContain("Rimuovi");
    // Gli strumenti non sono più qui: stanno nel Dock.
    expect(html).not.toContain("Strumenti");
    expect(html.indexOf("Account in uso")).toBeLessThan(html.indexOf("Altri account"));
  });

  it("senza account: un solo invito chiaro a collegarne uno", () => {
    const html = render([]);
    expect(html).toContain("Nessun account collegato");
    expect(html).toContain("Collega un account");
    expect(html).not.toContain("Altri account");
  });
});
