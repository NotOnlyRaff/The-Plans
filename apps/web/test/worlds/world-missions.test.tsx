import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { TaskDetail } from "@the-plan/contracts";
import { manifest as breakManifest } from "../../src/worlds/break/manifest";
import { WorldMissionsView, worldMissionHref } from "../../src/worlds/shell/WorldMissionsView";
import { buildMissionPatchPayload, formatLinkLabel, normalizeWebLink } from "../../src/worlds/shell/WorldMissionSheet";

const sampleTask: TaskDetail = {
  id: "11111111-2222-3333-4444-555555555555",
  title: "Follow a YouTube video on: how to make a beat",
  description: "Analizza struttura e drum groove",
  notes: "Annota BPM e swing",
  label: "",
  areaId: "musica",
  projectId: null,
  goalId: null,
  topicId: null,
  parentId: null,
  status: "TODO",
  priority: "MEDIUM",
  importance: null,
  priorityMode: "MANUAL",
  essential: null,
  sortOrder: 0,
  dueOn: "2026-12-20",
  dueAt: null,
  scheduledOn: null,
  startsAt: null,
  endsAt: null,
  estimatedMinutes: 30,
  actualMinutes: null,
  autoCompleteChildren: false,
  version: 3,
  createdAt: "2026-12-17T00:00:00.000Z",
  updatedAt: "2026-12-17T00:00:00.000Z",
  completedAt: null,
  deletedAt: null,
  overdue: false,
  tags: ["beatmaking"],
  childCount: 0,
  completedChildren: 0,
  otherAreaIds: [],
  links: ["https://www.youtube.com/watch?v=dQw4w9WgXcQ"],
  resources: [],
  children: [],
  checklist: [],
  blocking: [],
  dependents: [],
  attachments: [],
  history: [],
  dependenciesToken: "",
};

describe("Sprint 07.11.1 · WorldMissionsView e WorldMissionSheet", () => {
  it("non renderizza il link «Progetti e area» e apre «+ Nuova con dettagli» nella rotta overlay del mondo", () => {
    const html = renderToStaticMarkup(createElement(WorldMissionsView, { world: breakManifest }));
    expect(html).not.toContain("Progetti e area");
    expect(html).not.toContain("#/settori/");
    expect(html).toContain("+ Nuova con dettagli");
    expect(html).toContain('href="#/mondo/break/missioni?task=new"');
    expect(html).toContain('data-world-missions="break"');
  });

  it("apre WorldMissionSheet in overlay sopra la lista quando activeTask è valorizzato", () => {
    const html = renderToStaticMarkup(createElement(WorldMissionsView, { world: breakManifest, activeTask: "new" }));
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('data-wms-world="break"');
    expect(html).toContain("THE BREAK · NUOVA MISSIONE");
    expect(html).toContain("Crea missione");
    expect(html).toContain("Opzioni avanzate");
    expect(worldMissionHref("break", sampleTask.id)).toBe(`#/mondo/break/missioni?task=${sampleTask.id}`);
  });

  it("normalizza e formatta i link esterni rifiutando protocolli non web", () => {
    expect(normalizeWebLink("youtube.com/watch?v=abc")).toBe("https://youtube.com/watch?v=abc");
    expect(normalizeWebLink("https://www.youtube.com/watch?v=abc")).toBe("https://www.youtube.com/watch?v=abc");
    expect(normalizeWebLink("javascript:alert(1)")).toBeNull();
    expect(normalizeWebLink("not a url")).toBeNull();
    expect(formatLinkLabel("https://www.youtube.com/watch?v=abc")).toBe("youtube.com/watch");
  });

  it("costruisce il payload PATCH preservando la versione e inviando dueOn/scheduledOn solo se modificati", () => {
    const unchangedDates = buildMissionPatchPayload(
      {
        title: "Titolo aggiornato",
        description: sampleTask.description,
        notes: sampleTask.notes,
        status: "IN_PROGRESS",
        priority: "HIGH",
        dueOn: "2026-12-20",
        scheduledOn: "",
        links: sampleTask.links,
        tags: ["beatmaking", "studio"],
        otherAreaIds: ["rap"],
        estimatedMinutes: "45",
      },
      sampleTask,
      "musica",
    );
    expect(unchangedDates.version).toBe(3);
    expect(unchangedDates.priority).toBe("HIGH");
    expect(unchangedDates.dueOn).toBeUndefined();
    expect(unchangedDates.scheduledOn).toBeUndefined();

    const changedDue = buildMissionPatchPayload(
      {
        title: "Titolo aggiornato",
        description: "",
        notes: "",
        status: "TODO",
        priority: "MEDIUM",
        dueOn: "2026-12-24",
        scheduledOn: "2026-12-21",
        links: [],
        tags: [],
        otherAreaIds: [],
        estimatedMinutes: "",
      },
      sampleTask,
      "musica",
      4,
    );
    expect(changedDue.version).toBe(4);
    expect(changedDue.dueOn).toBe("2026-12-24");
    expect(changedDue.dueAt).toBeNull();
    expect(changedDue.scheduledOn).toBe("2026-12-21");
    expect(changedDue.startsAt).toBeNull();
  });
});
