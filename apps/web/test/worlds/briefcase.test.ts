import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import BriefcaseWorld from "../../src/worlds/briefcase/BriefcaseWorld";
import { fold, forms, href, missionHref, newMissionHref, periodLabel, projectStates, recordTone } from "../../src/worlds/briefcase/config";
import { retiredRoute } from "../../src/worlds/briefcase/routes";
import { parseWorldRoute, worldForArea } from "../../src/worlds/registry";
import { WorldShell } from "../../src/worlds/shell/WorldShell";

const id = "0b9f2c1e-1111-4222-8333-444455556666";
const world = worldForArea("lavoro")!;
const render = (path: string) => renderToStaticMarkup(createElement(BriefcaseWorld, { path, query: new URLSearchParams(), route: href(path) }));

describe("THE BRIEFCASE 07.14 · registro e barra", () => {
  it("è il mondo dell'area lavoro, con nome e accento oro", () => {
    expect(world.id).toBe("briefcase");
    expect(world.codename).toBe("THE BRIEFCASE");
    expect(world.accent).toBe("#e6b983");
  });

  it("ha quattro destinazioni, con Missioni una sola volta nella barra", () => {
    expect(world.sections.map(({ path, label }) => [path, label])).toEqual([
      ["", "Valigetta"], ["projects", "Progetti"], ["career", "Carriera & Finanze"], ["missioni", "Missioni"],
    ]);
    const html = renderToStaticMarkup(createElement(WorldShell, { world, path: "missioni" } as Parameters<typeof WorldShell>[0]));
    expect(html.match(/<a /gu)).toHaveLength(5); // marchio + quattro voci
    expect(html.match(/#\/mondo\/briefcase\/missioni/gu)).toHaveLength(1);
  });
});

describe("THE BRIEFCASE 07.14 · indirizzi", () => {
  it("lascia intatti quelli attuali", () => {
    for (const path of ["", "projects", `projects/${id}`, `projects/${id}/missions`, `projects/${id}/finance`, "career", "career/finance", "career/projects"]) {
      expect(retiredRoute(path), path).toBeNull();
    }
  });

  it("porta quelli ritirati nel posto giusto, senza catene di reindirizzamenti", () => {
    const moved: Record<string, string> = {
      skills: "", "skills/evidence": "", [`knowledge/${id}`]: "", toolkit: "", opportunities: "", portfolio: "", enterprise: "", sconosciuta: "",
      "career/settings": "career", "career/experience": "career", [`career/role/${id}`]: "career",
      "projects/finance": "career/projects", "projects/non-un-id": "projects",
      [`projects/${id}/roadmap`]: `projects/${id}`, [`projects/${id}/docs`]: `projects/${id}`, [`projects/${id}/config`]: `projects/${id}`, [`projects/${id}/phase/${id}`]: `projects/${id}`,
    };
    for (const [from, to] of Object.entries(moved)) {
      expect(retiredRoute(from), from).toBe(to);
      expect(retiredRoute(to), to).toBeNull();
    }
  });

  it("apre le missioni nella scheda del mondo, già legate al progetto", () => {
    expect(missionHref(id)).toBe(`#/mondo/briefcase/missioni?task=${id}`);
    const { path, query } = parseWorldRoute(newMissionHref(id))!;
    expect(path).toBe("missioni");
    expect([query.get("task"), query.get("project"), query.get("progetto")]).toEqual(["new", id, id]);
  });
});

describe("THE BRIEFCASE 07.14 · Valigetta", () => {
  it("offre le tre destinazioni anche da chiusa, senza i blocchi ritirati", () => {
    const html = render("");
    for (const path of ["projects", "career", "missioni"]) expect(html).toContain(`href="${href(path)}"`);
    expect(html).toContain("Apri la valigetta");
    expect(html).toContain("briefcase-closed");
    expect(html).not.toMatch(/Vista compatta|Strumenti professionali|Cerca un modulo/u);
  });
});

describe("THE BRIEFCASE 07.14 · moduli ed etichette", () => {
  it("non chiede più di scrivere a mano i riquadri da nascondere e tiene pochi campi in vista", () => {
    for (const form of Object.values(forms)) {
      expect([...form.fields, ...(form.more ?? [])].some(({ name }) => name === "hidden" || name === "accent")).toBe(false);
      expect(form.fields.filter(({ legacy }) => !legacy).length).toBeLessThanOrEqual(6);
    }
  });

  it("cerca senza accenti e descrive periodi e stati", () => {
    expect(fold("Attività PERCHÉ")).toBe("attivita perche");
    expect(periodLabel("2026-01-10", "2026-03-05")).toBe("10 gen 2026 – 5 mar 2026");
    expect(periodLabel(null, "2026-03-05")).toBe("Entro 5 mar 2026");
    expect(periodLabel("2026-01-10", "")).toBe("Dal 10 gen 2026");
    expect(periodLabel("", "")).toBe("");
    expect(Object.values(projectStates).map(({ plural }) => plural)).toEqual(["Attivi", "Pianificati", "Sospesi", "Completati"]);
    expect(["Attiva", "Conclusa", "Da pianificare", "In pausa"].map(recordTone)).toEqual(["active", "done", "planned", "quiet"]);
  });
});
