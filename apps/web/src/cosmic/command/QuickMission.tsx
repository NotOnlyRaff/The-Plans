import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import type { TaskSummary } from "@the-plan/contracts";
import { ArrowUpRight, Check, Loader2, Plus, X } from "lucide-react";
import { foldMissionText } from "../../missions/missionHierarchy";
import { mutateMission } from "../../missions/missionClient";

export interface QuickMissionProps {
  id: string;
  open: boolean;
  onClose: () => void;
  onOpenMission: (taskId: string) => void;
  onCreated?: (task: TaskSummary) => void;
  onDraftChange?: (hasDraft: boolean) => void;
  searchQuery?: string;
  onClearSearch?: () => void;
}

export function buildQuickMissionPayload(rawTitle: string): { title: string; areaId: null } | null {
  const title = rawTitle.trim();
  if (!title) return null;
  return { title, areaId: null };
}

export function isCreatedHiddenBySearch(createdTitle: string, searchQuery: string): boolean {
  const normalized = foldMissionText(searchQuery.trim());
  if (!normalized) return false;
  return !foldMissionText(createdTitle).includes(normalized);
}

export function QuickMission({
  id,
  open,
  onClose,
  onOpenMission,
  onCreated,
  onDraftChange,
  searchQuery = "",
  onClearSearch,
}: QuickMissionProps) {
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<{ id: string; title: string } | null>(null);
  const pendingRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const errorId = `${id}-error`;

  useEffect(() => {
    if (!open) return;
    const input = inputRef.current;
    if (!input) return;
    input.focus({ preventScroll: true });
    const end = input.value.length;
    input.setSelectionRange(end, end);
  }, [open]);

  function updateDraft(next: string) {
    setDraft(next);
    if (error) setError("");
    onDraftChange?.(next.trim().length > 0);
  }

  function handleDiscard() {
    if (busy) return;
    setDraft("");
    setError("");
    onDraftChange?.(false);
    inputRef.current?.focus({ preventScroll: true });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingRef.current) return;
    const payload = buildQuickMissionPayload(draft);
    if (!payload) {
      setError("Scrivi un titolo per creare la missione.");
      inputRef.current?.focus({ preventScroll: true });
      return;
    }
    pendingRef.current = true;
    setBusy(true);
    setError("");
    try {
      const task = await mutateMission<TaskSummary>("/tasks", "POST", payload);
      setDraft("");
      onDraftChange?.(false);
      setCreated({ id: task.id, title: task.title });
      onCreated?.(task);
      requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Creazione non riuscita. Riprova.");
      requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
    } finally {
      pendingRef.current = false;
      setBusy(false);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    if (!busy) onClose();
  }

  const hiddenBySearch = Boolean(created && isCreatedHiddenBySearch(created.title, searchQuery));
  const hasDraft = draft.trim().length > 0;

  if (!open && !created) return null;

  return (
    <div className="cc-quick-region">
      {open && (
        <form
          id={id}
          className="cc-composer"
          noValidate
          onSubmit={(event) => void handleSubmit(event)}
          onKeyDown={handleKeyDown}
        >
          <div className="cc-composer__row">
            <input
              ref={inputRef}
              name="title"
              type="text"
              value={draft}
              onChange={(event) => updateDraft(event.target.value)}
              readOnly={busy}
              maxLength={200}
              autoComplete="off"
              aria-label="Titolo della nuova missione"
              aria-invalid={Boolean(error)}
              aria-describedby={error ? errorId : undefined}
              placeholder="Titolo della nuova missione…"
            />
            <button
              type="submit"
              className="cc-composer__submit"
              disabled={busy}
              aria-busy={busy}
            >
              {busy ? (
                <Loader2 size={15} strokeWidth={2} className="cc-spin" aria-hidden="true" />
              ) : (
                <Plus size={15} strokeWidth={2.1} aria-hidden="true" />
              )}
              <span>{busy ? "Creazione…" : "Crea"}</span>
            </button>
            <button
              type="button"
              className="cc-composer__close"
              disabled={busy}
              onClick={onClose}
              aria-label={hasDraft ? "Chiudi e conserva la bozza" : "Chiudi creazione"}
              title={hasDraft ? "Chiudi e conserva la bozza (Esc)" : "Chiudi (Esc)"}
            >
              <X size={15} strokeWidth={1.8} aria-hidden="true" />
            </button>
          </div>
          {error ? (
            <p id={errorId} className="cc-composer__error" role="alert">
              {error}
            </p>
          ) : hasDraft ? (
            <div className="cc-composer__draft-note">
              <span>Invio crea senza area · Esc conserva la bozza</span>
              <button
                type="button"
                className="cc-composer__discard"
                disabled={busy}
                onClick={handleDiscard}
              >
                Scarta
              </button>
            </div>
          ) : null}
        </form>
      )}

      {created && (
        <div className="cc-created-bar" role="status" aria-live="polite">
          <div className="cc-created-bar__body">
            <Check size={14} strokeWidth={2.2} className="cc-created-bar__icon" aria-hidden="true" />
            <span className="cc-created-bar__text">
              Creata <strong>«{created.title}»</strong>
              {hiddenBySearch && (
                <span className="cc-created-bar__hidden"> · nascosta dalla ricerca attiva</span>
              )}
            </span>
          </div>
          <div className="cc-created-bar__actions">
            <button
              type="button"
              className="cc-created-bar__dossier"
              onClick={() => {
                onOpenMission(created.id);
                setCreated(null);
              }}
            >
              <span>Apri Dossier</span>
              <ArrowUpRight size={13} strokeWidth={2} aria-hidden="true" />
            </button>
            {hiddenBySearch && onClearSearch && (
              <button
                type="button"
                className="cc-created-bar__clear"
                onClick={onClearSearch}
              >
                Mostra tutte
              </button>
            )}
            <button
              type="button"
              className="cc-created-bar__dismiss"
              aria-label="Chiudi conferma"
              onClick={() => setCreated(null)}
            >
              <X size={13} strokeWidth={1.9} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
