import { useState } from "react";
import type { ChildrenOrderResult, TaskDetail, TaskStatus, TaskSummary } from "@the-plan/contracts";
import { ArrowDown, ArrowUp, Check, GripVertical, Plus } from "lucide-react";
import { mutateMission, RequestError } from "./missionClient";
import "./mission-steps-list.css";

interface MissionStepsListProps {
  task: TaskDetail;
  areaId: string | null;
  recurring?: boolean;
  onOpenMission: (taskId: string) => void;
  onNotice?: (message: string) => void;
}

export function MissionStepsList({
  task,
  areaId,
  recurring = false,
  onOpenMission,
  onNotice,
}: MissionStepsListProps) {
  const children = task.children.filter((c) => c.status !== "CANCELLED");
  const [newStep, setNewStep] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function toggleChild(child: TaskSummary) {
    if (busyId) return;
    setBusyId(child.id);
    setError("");
    const nextStatus: TaskStatus = child.status === "COMPLETED" ? "TODO" : "COMPLETED";
    try {
      await mutateMission(`/tasks/${child.id}`, "PATCH", {
        version: child.version,
        status: nextStatus,
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Aggiornamento del passo non riuscito.");
    } finally {
      setBusyId(null);
    }
  }

  async function reorder(move: { taskId: string; direction?: "up" | "down"; beforeId?: string; afterId?: string }) {
    if (busyId) return;
    setBusyId(move.taskId);
    setError("");
    try {
      await mutateMission<ChildrenOrderResult>(`/tasks/${task.id}/children/order`, "PUT", {
        move,
        ...(task.childrenOrderToken ? { expectedOrderToken: task.childrenOrderToken } : {}),
      });
      onNotice?.("Ordine dei passi aggiornato.");
    } catch (reason) {
      if (reason instanceof RequestError && reason.status === 409) {
        setError(reason.message || "L'ordine dei passi è cambiato altrove: lista aggiornata.");
        window.dispatchEvent(new Event("the-plan:data-change"));
      } else {
        setError(reason instanceof Error ? reason.message : "Riordino non riuscito.");
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleAddStep() {
    const clean = newStep.trim();
    if (!clean || adding) return;
    setAdding(true);
    setError("");
    try {
      await mutateMission<TaskSummary>("/tasks", "POST", {
        title: clean,
        parentId: task.id,
        areaId: task.areaId ?? areaId,
        ...(task.projectId ? { projectId: task.projectId } : {}),
      });
      setNewStep("");
      onNotice?.("Passo aggiunto.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Aggiunta del passo non riuscita.");
    } finally {
      setAdding(false);
    }
  }

  function handleDrop(targetId: string) {
    const sourceId = dragId;
    setDragId(null);
    setOverId(null);
    if (!sourceId || sourceId === targetId) return;
    const fromIdx = children.findIndex((c) => c.id === sourceId);
    const toIdx = children.findIndex((c) => c.id === targetId);
    if (fromIdx < 0 || toIdx < 0) return;
    void reorder(fromIdx < toIdx ? { taskId: sourceId, afterId: targetId } : { taskId: sourceId, beforeId: targetId });
  }

  const completedCount = children.filter((c) => c.status === "COMPLETED").length;

  return (
    <section className="msl" aria-label={recurring ? "Struttura dei passi della serie" : "Passi e sottomissioni"}>
      <div className="msl__head">
        <h3 className="msl__title">{recurring ? "Passi della serie (struttura)" : "Passi / Sottomissioni"}</h3>
        {children.length > 0 && (
          <span className="msl__count">
            {recurring ? `${children.length} ${children.length === 1 ? "passo" : "passi"}` : `${completedCount}/${children.length}`}
          </span>
        )}
      </div>

      {recurring && children.length > 0 && (
        <p className="msl__hint">
          Qui gestisci l&apos;ordine e i passi delle prossime sedute. Lo storico delle sedute passate resta intatto; spunta i passi della giornata nella scheda Seduta sopra.
        </p>
      )}

      {children.length > 0 && (
        <ol className="msl__list">
          {children.map((child, index) => {
            const done = child.status === "COMPLETED";
            const disabled = busyId !== null;
            return (
              <li
                key={child.id}
                className={`msl__item${done && !recurring ? " is-done" : ""}${dragId === child.id ? " is-dragging" : ""}${overId === child.id && dragId !== child.id ? " is-drop-target" : ""}`}
                draggable={!disabled && children.length > 1}
                onDragStart={() => setDragId(child.id)}
                onDragOver={(event) => {
                  if (!dragId || dragId === child.id) return;
                  event.preventDefault();
                  if (overId !== child.id) setOverId(child.id);
                }}
                onDragLeave={() => { if (overId === child.id) setOverId(null); }}
                onDrop={(event) => {
                  event.preventDefault();
                  handleDrop(child.id);
                }}
                onDragEnd={() => { setDragId(null); setOverId(null); }}
                data-step-id={child.id}
              >
                <span className="msl__grip" aria-hidden="true" title="Trascina per riordinare">
                  <GripVertical size={15} />
                </span>

                {recurring ? (
                  <span className="msl__index" aria-hidden="true">{index + 1}</span>
                ) : (
                  <button
                    type="button"
                    className={`msl__check${done ? " is-done" : ""}`}
                    disabled={disabled}
                    aria-pressed={done}
                    aria-label={done ? `Riapri ${child.title}` : `Completa ${child.title}`}
                    onClick={() => void toggleChild(child)}
                  >
                    {done && <Check size={13} strokeWidth={2.4} />}
                  </button>
                )}

                <button
                  type="button"
                  className="msl__name"
                  onClick={() => onOpenMission(child.id)}
                >
                  {child.title}
                </button>

                {children.length > 1 && (
                  <div className="msl__controls" role="group" aria-label={`Riordina ${child.title}`}>
                    <button
                      type="button"
                      className="msl__move"
                      disabled={disabled || index === 0}
                      aria-label={`Sposta su ${child.title}`}
                      title="Sposta su"
                      onClick={() => void reorder({ taskId: child.id, direction: "up" })}
                    >
                      <ArrowUp size={14} />
                    </button>
                    <button
                      type="button"
                      className="msl__move"
                      disabled={disabled || index === children.length - 1}
                      aria-label={`Sposta giù ${child.title}`}
                      title="Sposta giù"
                      onClick={() => void reorder({ taskId: child.id, direction: "down" })}
                    >
                      <ArrowDown size={14} />
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}

      <div className="msl__add">
        <input
          type="text"
          value={newStep}
          onChange={(event) => setNewStep(event.target.value)}
          placeholder={recurring ? "+ Aggiungi un passo alle prossime sedute…" : "+ Aggiungi passo / sottomissione…"}
          aria-label="Nuovo passo"
          maxLength={200}
          disabled={adding}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void handleAddStep();
            }
          }}
        />
        <button
          type="button"
          className="msl__add-btn"
          disabled={adding || !newStep.trim()}
          onClick={() => void handleAddStep()}
        >
          <Plus size={15} /> Aggiungi
        </button>
      </div>

      {error && <p className="msl__error" role="alert">{error}</p>}
    </section>
  );
}
