import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { TaskDetail } from "@the-plan/contracts";
import type { JarvisProposal } from "@the-plan/contracts/jarvis-experience";
import type { MissionOperation } from "@the-plan/contracts/proposals";
import { MissionDraftCard } from "../../src/jarvis/MissionDraftCard";
import { draftTree } from "../../src/jarvis/missionDraft";
import { MissionStepsList } from "../../src/missions/MissionStepsList";
import { computeRecurrencePreview, describeMoveScope, formatCivilDate } from "../../src/missions/recurrencePreview";

const recurringOps: MissionOperation[] = [
  {
    op: "create",
    ref: "$serie",
    fields: {
      title: "Sessione di allenamento ricorrente",
      description: "Serie ricorrente con completamento separato per ogni giornata.",
      areaId: "allenamento-fisico",
      priority: "CRITICAL",
    },
  },
  { op: "create", ref: "$p1", parentRef: "$serie", fields: { title: "Riscaldamento e mobilità", areaId: "allenamento-fisico", priority: "CRITICAL" } },
  { op: "create", ref: "$p2", parentRef: "$serie", fields: { title: "Blocco principale di lavoro", areaId: "allenamento-fisico", priority: "CRITICAL" } },
  { op: "create", ref: "$p3", parentRef: "$serie", fields: { title: "Defaticamento e registro", areaId: "allenamento-fisico", priority: "CRITICAL" } },
  {
    op: "setRecurrence",
    task: "$serie",
    rule: { kind: "weekly", anchorDate: "2026-12-21", interval: 1, weekdays: [1, 3, 5], endDate: "2027-01-10" },
  },
];

const sampleProposal: JarvisProposal = {
  id: "22222222-2222-4222-8222-222222222222",
  kind: "missions",
  status: "awaiting_confirmation",
  title: "Sessione di allenamento ricorrente",
  rationale: "Ogni giornata si completa separatamente.",
  revision: 1,
  hash: "a".repeat(64),
  preview: [],
  sources: [],
  conflicts: [],
  expiresAt: null,
  error: null,
  operations: recurringOps,
  result: null,
  conversationId: "conv-1",
  anchorMessageId: "msg-1",
  createdAt: "2026-12-19T08:00:00.000Z",
  updatedAt: "2026-12-19T08:00:00.000Z",
};

describe("Sprint 09.1 · Anteprima ricorrenza, bozza JARVIS e riordino passi", () => {
  it("calcola esattamente 9 occorrenze Lun/Mer/Ven dal 21 dic 2026 al 10 gen 2027 senza includere il 10 gen", () => {
    const preview = computeRecurrencePreview({
      kind: "weekly",
      anchorDate: "2026-12-21",
      interval: 1,
      weekdays: [1, 3, 5],
      endDate: "2027-01-10",
    });
    expect(preview).not.toBeNull();
    expect(preview!.totalCount).toBe(9);
    expect(preview!.firstDate).toBe("2026-12-21");
    expect(preview!.lastDate).toBe("2027-01-08");
    expect(preview!.dates).toEqual([
      "2026-12-21", "2026-12-23", "2026-12-25",
      "2026-12-28", "2026-12-30", "2027-01-01",
      "2027-01-04", "2027-01-06", "2027-01-08",
    ]);
  });

  it("gestisce il passaggio di ora legale Europe/Rome senza spostare le date civili", () => {
    const preview = computeRecurrencePreview({
      kind: "daily",
      anchorDate: "2027-03-27",
      interval: 1,
      endDate: "2027-03-30",
    });
    expect(preview!.dates).toEqual(["2027-03-27", "2027-03-28", "2027-03-29", "2027-03-30"]);
    expect(formatCivilDate("2027-01-08", { weekday: "long", longMonth: true })).toBe("venerdì 8 gennaio");
  });

  it("genera la frase concreta di anteprima prima dello spostamento di una seduta", () => {
    expect(describeMoveScope("2027-01-08", "2027-01-09", "single")).toBe(
      "Sposti la seduta di venerdì 8 gennaio a sabato 9 gennaio. Le altre date restano come previste.",
    );
  });

  it("MissionDraftCard mostra mondo, priorità, frequenza, 9 occorrenze, prima e ultima seduta e passi", () => {
    const tree = draftTree(sampleProposal);
    expect(tree.roots[0]!.recurrence?.preview?.totalCount).toBe(9);

    const html = renderToStaticMarkup(
      <MissionDraftCard
        proposal={sampleProposal}
        change={null}
        busy={false}
        locked={null}
        notice={null}
        onCreate={() => undefined}
        onDiscard={() => undefined}
        onEdit={() => undefined}
        onOpenMission={() => undefined}
      />,
    );
    expect(html).toContain("9 occorrenze");
    expect(html).toContain("Lun 21 dic 2026");
    expect(html).toContain("Ven 8 gen 2027");
    expect(html).toContain("Priorità Critica");
    expect(html).toContain("Riscaldamento e mobilità");
    expect(html).toContain("Crea missione con 3 sotto-missioni");
  });

  it("MissionStepsList espone controlli accessibili Sposta su / Sposta giù e mantiene i passi completati al loro posto", () => {
    const task: TaskDetail = {
      id: "parent-1",
      title: "Missione 3 passi",
      description: "",
      notes: "",
      label: "",
      areaId: "allenamento-fisico",
      otherAreaIds: [],
      projectId: null,
      goalId: null,
      topicId: null,
      parentId: null,
      status: "TODO",
      priority: "HIGH",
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
      completedAt: null,
      deletedAt: null,
      version: 1,
      autoCompleteChildren: false,
      createdAt: "2026-12-19T08:00:00.000Z",
      updatedAt: "2026-12-19T08:00:00.000Z",
      childCount: 3,
      completedChildren: 1,
      overdue: false,
      nextScheduledDate: null,
      plannedSessionCount: 0,
      hasRecurrence: false,
      childrenOrderToken: "token-abc",
      links: [],
      tags: [],
      attachments: [],
      dependenciesToken: "",
      checklist: [],
      resources: [],
      blocking: [],
      dependents: [],
      history: [],
      children: [
        { ...({} as TaskDetail), id: "c1", title: "Primo passo", status: "TODO", version: 1, sortOrder: 10 } as TaskDetail,
        { ...({} as TaskDetail), id: "c2", title: "Secondo completato", status: "COMPLETED", version: 1, sortOrder: 20 } as TaskDetail,
        { ...({} as TaskDetail), id: "c3", title: "Terzo passo", status: "TODO", version: 1, sortOrder: 30 } as TaskDetail,
      ],
    };

    const html = renderToStaticMarkup(
      <MissionStepsList task={task} areaId="allenamento-fisico" onOpenMission={() => undefined} />,
    );
    expect(html).toContain('aria-label="Sposta su Primo passo"');
    expect(html).toContain('aria-label="Sposta giù Terzo passo"');
    expect(html.indexOf("Secondo completato")).toBeGreaterThan(html.indexOf("Primo passo"));
    expect(html.indexOf("Secondo completato")).toBeLessThan(html.indexOf("Terzo passo"));
  });
});
