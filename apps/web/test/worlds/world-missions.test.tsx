import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { TaskDetail, TaskSummary } from "@the-plan/contracts";
import { buildMissionHierarchy, descendantIdsOf } from "../../src/missions/missionHierarchy";
import {
  InlineChildComposer,
  InlinePriorityPill,
  InlineStatusPill,
  ParentCompletePrompt,
} from "../../src/missions/MissionInlineControls";
import { manifest as breakManifest } from "../../src/worlds/break/manifest";
import { WorldMissionsView, worldMissionHref } from "../../src/worlds/shell/WorldMissionsView";
import {
  buildMissionPatchPayload,
  formatLinkLabel,
  normalizeWebLink,
  WorldMissionSheet,
} from "../../src/worlds/shell/WorldMissionSheet";

function makeSummary(overrides: Partial<TaskSummary> & Pick<TaskSummary, "id" | "title">): TaskSummary {
  return {
    description: "",
    notes: "",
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
    dueOn: null,
    dueAt: null,
    scheduledOn: null,
    startsAt: null,
    endsAt: null,
    estimatedMinutes: null,
    actualMinutes: null,
    autoCompleteChildren: false,
    version: 1,
    createdAt: "2026-12-17T10:00:00.000Z",
    updatedAt: "2026-12-17T10:00:00.000Z",
    completedAt: null,
    deletedAt: null,
    overdue: false,
    tags: [],
    childCount: 0,
    completedChildren: 0,
    ...overrides,
  };
}

const sampleTask: TaskDetail = {
  ...makeSummary({
    id: "11111111-2222-3333-4444-555555555555",
    title: "Follow a YouTube video on: how to make a beat",
    description: "Analizza struttura e drum groove",
    notes: "Annota BPM e swing",
    dueOn: "2026-12-20",
    estimatedMinutes: 30,
    version: 3,
    tags: ["beatmaking"],
  }),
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

describe("Sprint 07.11.1 / 08.1 · WorldMissionsView, WorldMissionSheet e Gerarchia Missioni", () => {
  it("non renderizza il link «Progetti e area» e apre «+ Nuova con dettagli» nella rotta overlay del mondo", () => {
    const html = renderToStaticMarkup(createElement(WorldMissionsView, { world: breakManifest }));
    expect(html).not.toContain("Progetti e area");
    expect(html).not.toContain("#/settori/");
    expect(html).toContain("+ Nuova con dettagli");
    expect(html).toContain('href="#/mondo/break/missioni?task=new"');
    expect(html).toContain('data-world-missions="break"');
  });

  it("apre WorldMissionSheet in overlay con selettore Missione padre e banner genitore quando preimpostato", () => {
    const parent = makeSummary({ id: "aaaaaaaa-1111-2222-3333-444444444444", title: "Progetto album" });
    const html = renderToStaticMarkup(
      createElement(WorldMissionSheet, {
        world: breakManifest,
        taskParam: "new",
        initialParentId: parent.id,
        candidateTasks: [parent],
        onClose: () => undefined,
        onOpenTask: () => undefined,
      }),
    );
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('data-wms-world="break"');
    expect(html).toContain("THE BREAK · NUOVA MISSIONE");
    expect(html).toContain("Missione padre");
    expect(html).toContain("Nessuna (missione principale)");
    expect(html).toContain("Progetto album");
    expect(html).toContain("Apri missione padre");
    expect(worldMissionHref("break", sampleTask.id)).toBe(`#/mondo/break/missioni?task=${sampleTask.id}`);
    expect(worldMissionHref("break", "new", parent.id)).toBe(`#/mondo/break/missioni?task=new&parent=${parent.id}`);
  });

  it("normalizza e formatta i link esterni rifiutando protocolli non web", () => {
    expect(normalizeWebLink("youtube.com/watch?v=abc")).toBe("https://youtube.com/watch?v=abc");
    expect(normalizeWebLink("https://www.youtube.com/watch?v=abc")).toBe("https://www.youtube.com/watch?v=abc");
    expect(normalizeWebLink("javascript:alert(1)")).toBeNull();
    expect(normalizeWebLink("not a url")).toBeNull();
    expect(formatLinkLabel("https://www.youtube.com/watch?v=abc")).toBe("youtube.com/watch");
  });

  it("costruisce il payload PATCH gestendo versione, date e modifica/rimozione di parentId", () => {
    const parentId = "aaaaaaaa-1111-2222-3333-444444444444";
    const unchanged = buildMissionPatchPayload(
      {
        title: "Titolo aggiornato",
        description: sampleTask.description,
        notes: sampleTask.notes,
        status: "IN_PROGRESS",
        priority: "HIGH",
        parentId: null,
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
    expect(unchanged.version).toBe(3);
    expect(unchanged.priority).toBe("HIGH");
    expect(unchanged.parentId).toBeUndefined();
    expect(unchanged.dueOn).toBeUndefined();
    expect(unchanged.scheduledOn).toBeUndefined();

    const reparented = buildMissionPatchPayload(
      {
        title: "Titolo aggiornato",
        description: "",
        notes: "",
        status: "TODO",
        priority: "MEDIUM",
        parentId,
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
    expect(reparented.version).toBe(4);
    expect(reparented.parentId).toBe(parentId);
    expect(reparented.dueOn).toBe("2026-12-24");
    expect(reparented.dueAt).toBeNull();
    expect(reparented.scheduledOn).toBe("2026-12-21");
    expect(reparented.startsAt).toBeNull();

    const detached = buildMissionPatchPayload(
      {
        title: "Staccata",
        description: "",
        notes: "",
        status: "TODO",
        priority: "MEDIUM",
        parentId: null,
        dueOn: "",
        scheduledOn: "",
        links: [],
        tags: [],
        otherAreaIds: [],
        estimatedMinutes: "",
      },
      { ...sampleTask, parentId },
      "musica",
    );
    expect(detached.parentId).toBeNull();

    const createdChild = buildMissionPatchPayload(
      {
        title: "Nuova figlia",
        description: "",
        notes: "",
        status: "TODO",
        priority: "HIGH",
        parentId,
        dueOn: "",
        scheduledOn: "",
        links: [],
        tags: [],
        otherAreaIds: [],
        estimatedMinutes: "",
      },
      null,
      "musica",
    );
    expect(createdChild.areaId).toBe("musica");
    expect(createdChild.parentId).toBe(parentId);
  });

  it("raggruppa Padre → Figlie ordinando stabilmente le figlie e proteggendo da cicli", () => {
    const parent = makeSummary({ id: "p1", title: "Padre", childCount: 2, completedChildren: 1 });
    const childB = makeSummary({ id: "c2", title: "Seconda", parentId: "p1", sortOrder: 2 });
    const childA = makeSummary({ id: "c1", title: "Prima", parentId: "p1", sortOrder: 1 });
    const grand = makeSummary({ id: "g1", title: "Nipote", parentId: "c1", sortOrder: 0 });
    const cycleA = makeSummary({ id: "cyc-a", title: "Ciclo A", parentId: "cyc-b" });
    const cycleB = makeSummary({ id: "cyc-b", title: "Ciclo B", parentId: "cyc-a" });

    const tree = buildMissionHierarchy({ visibleTasks: [parent, childB, childA, grand, cycleA, cycleB] });
    expect(tree[0]?.task.id).toBe("p1");
    expect(tree[0]?.children.map((n) => n.task.id)).toEqual(["c1", "c2"]);
    expect(tree[0]?.children[0]?.children.map((n) => n.task.id)).toEqual(["g1"]);
    expect(tree[0]?.children[0]?.children[0]?.depth).toBe(2);

    // Neither node in the pure cycle is lost and traversal terminates cleanly.
    const allRenderedIds: string[] = [];
    const collect = (nodes: typeof tree) => {
      for (const n of nodes) {
        allRenderedIds.push(n.task.id);
        collect(n.children);
      }
    };
    collect(tree);
    expect(allRenderedIds).toContain("cyc-a");
    expect(allRenderedIds).toContain("cyc-b");

    const forbidden = descendantIdsOf("p1", [parent, childA, childB, grand, cycleA, cycleB]);
    expect([...forbidden].sort()).toEqual(["c1", "c2", "g1", "p1"]);
  });

  it("non fa mai sparire una figlia attiva con padre completato o fuori area e preserva il ramo in ricerca", () => {
    const completedParent = makeSummary({ id: "p-done", title: "Padre chiuso", status: "COMPLETED" });
    const orphanChild = makeSummary({ id: "c-live", title: "Figlia attiva", parentId: "p-done", status: "TODO" });
    const otherAreaChild = makeSummary({ id: "c-ext", title: "Figlia esterna", parentId: "missing-parent", status: "IN_PROGRESS" });

    const activeTree = buildMissionHierarchy({
      visibleTasks: [orphanChild, otherAreaChild],
      poolTasks: [orphanChild, otherAreaChild],
      allTasks: [completedParent, orphanChild, otherAreaChild],
    });
    expect(activeTree.map((n) => n.task.id)).toEqual(["c-live", "c-ext"]);
    expect(activeTree[0]?.orphanedParent).toBe(true);
    expect(activeTree[0]?.parentTitle).toBe("Padre chiuso");
    expect(activeTree[1]?.orphanedParent).toBe(true);
    expect(activeTree[1]?.parentTitle).toBeNull();

    // Search matching only the child pulls in its active parent as contextOnly.
    const activeParent = makeSummary({ id: "p-act", title: "Studio armonia", status: "TODO" });
    const matchingChild = makeSummary({ id: "c-match", title: "Inversioni al piano", parentId: "p-act", status: "TODO" });
    const searchTree = buildMissionHierarchy({
      visibleTasks: [matchingChild],
      poolTasks: [activeParent, matchingChild],
      allTasks: [activeParent, matchingChild],
      searchQuery: "inversioni",
    });
    expect(searchTree).toHaveLength(1);
    expect(searchTree[0]?.task.id).toBe("p-act");
    expect(searchTree[0]?.contextOnly).toBe(true);
    expect(searchTree[0]?.children.map((c) => c.task.id)).toEqual(["c-match"]);
  });

  it("renderizza i controlli inline accessibili per Stato, Priorità, conferma Padre e creazione Figlia", () => {
    const statusHtml = renderToStaticMarkup(
      createElement(InlineStatusPill, {
        status: "IN_PROGRESS",
        taskTitle: "Mix batteria",
        onChange: () => undefined,
      }),
    );
    expect(statusHtml).toContain('aria-haspopup="listbox"');
    expect(statusHtml).toContain("In corso");

    const priorityHtml = renderToStaticMarkup(
      createElement(InlinePriorityPill, {
        priority: "HIGH",
        taskTitle: "Mix batteria",
        onChange: () => undefined,
      }),
    );
    expect(priorityHtml).toContain('aria-haspopup="listbox"');
    expect(priorityHtml).toContain("Alta");

    const promptHtml = renderToStaticMarkup(
      createElement(ParentCompletePrompt, {
        taskTitle: "Mix batteria",
        activeCount: 2,
        onCompleteParentOnly: () => undefined,
        onCompleteWithChildren: () => undefined,
        onCancel: () => undefined,
      }),
    );
    expect(promptHtml).toContain("Solo la missione padre");
    expect(promptHtml).toContain("Padre e figlie attive (2)");
    expect(promptHtml).toContain("Annulla");

    const composerHtml = renderToStaticMarkup(
      createElement(InlineChildComposer, {
        parentTitle: "Mix batteria",
        onSubmit: () => undefined,
        onCancel: () => undefined,
      }),
    );
    expect(composerHtml).toContain("Titolo della missione figlia");
    expect(composerHtml).toContain("Aggiungi");
  });
});
