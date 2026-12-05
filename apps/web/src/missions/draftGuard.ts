import { useCallback, useEffect, useRef, useSyncExternalStore, type FormEvent, type RefObject } from "react";

type Draft = { save: (leaving: boolean) => Promise<boolean>; pending: () => boolean };
const drafts = new Map<HTMLFormElement, Draft>();
let deciding = false;
const subscribers = new Set<() => void>();
function subscribe(notify: () => void) {
  subscribers.add(notify);
  return () => { subscribers.delete(notify); };
}
export function hasDrafts() { return drafts.size > 0; }
export function useHasDrafts() { return useSyncExternalStore(subscribe, hasDrafts); }
/** Sprint 03.4.4 · unsaved changes inside one editor only, so missions open side by side stay independent. */
export function hasDraftsIn(scope: ParentNode) { return [...drafts.keys()].some((form) => scope.contains(form)); }
export function useHasDraftsIn(scope: RefObject<HTMLElement | null>) {
  return useSyncExternalStore(subscribe, () => !!scope.current && hasDraftsIn(scope.current));
}

function onUnload(event: BeforeUnloadEvent) {
  event.preventDefault();
  event.returnValue = "";
}

function forget(form: HTMLFormElement) {
  if (!drafts.delete(form)) return;
  if (!drafts.size) window.removeEventListener("beforeunload", onUnload);
  for (const notify of subscribers) notify();
}

// A native modal stays above the area editor's own dialog and traps keyboard focus.
function ask(): Promise<"save" | "discard" | "cancel"> {
  const dialog = document.createElement("dialog");
  dialog.className = "draft-dialog";
  dialog.setAttribute("aria-labelledby", "draft-question");
  dialog.innerHTML = `<form method="dialog"><h2 id="draft-question">Modifiche non salvate</h2>
    <p>Vuoi salvare prima di uscire?</p><div>
    <button value="save">Salva</button><button value="discard">Scarta</button>
    <button value="cancel" autofocus>Annulla</button></div></form>`;
  document.body.append(dialog);
  return new Promise((resolve) => {
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(dialog.returnValue === "save" ? "save" : dialog.returnValue === "discard" ? "discard" : "cancel");
    }, { once: true });
    dialog.showModal();
  });
}

export async function leaveEditor(action: () => void, scope: ParentNode = document) {
  if (deciding) return false;
  const affected = [...drafts].filter(([form]) => scope.contains(form));
  if (affected.length) {
    deciding = true;
    try {
      const choice = await ask();
      if (choice === "cancel") return false;
      for (const [form, draft] of affected) {
        if ((choice === "save" || draft.pending()) && !await draft.save(true)) return false;
        forget(form);
      }
    } finally { deciding = false; }
  }
  action();
  return true;
}

/** Saves a dirty form outside a submit event, e.g. after the user resolved a conflict. */
export function saveDraft(form: HTMLFormElement | null) {
  const draft = form ? drafts.get(form) : undefined;
  return draft ? draft.save(false) : Promise.resolve(false);
}

export function saveDraftIfDirty(form: HTMLFormElement | null) {
  return form && drafts.has(form) ? saveDraft(form) : Promise.resolve(true);
}

/** Drops a form's unsaved changes after the user explicitly chose to discard them. */
export function discardDraft(form: HTMLFormElement | null) {
  if (form) forget(form);
}

export function useDraftForm(write: (form: HTMLFormElement, leaving: boolean) => Promise<boolean>) {
  const formRef = useRef<HTMLFormElement>(null);
  const saving = useRef<Promise<boolean> | null>(null);
  const latest = useRef(write);
  useEffect(() => { latest.current = write; });
  const attach = useCallback((form: HTMLFormElement | null) => {
    if (formRef.current && formRef.current !== form) forget(formRef.current);
    formRef.current = form;
  }, []);

  function save(leaving: boolean): Promise<boolean> {
    if (saving.current) return saving.current;
    const form = formRef.current;
    if (!form || (!form.noValidate && !form.reportValidity())) return Promise.resolve(false);
    form.inert = true;
    saving.current = latest.current(form, leaving).then((ok) => {
      if (ok) forget(form);
      return ok;
    }).finally(() => { saving.current = null; form.inert = false; });
    return saving.current;
  }
  return {
    ref: attach,
    onChange: () => {
      if (!formRef.current) return;
      const wasClean = !drafts.size;
      const known = drafts.has(formRef.current);
      drafts.set(formRef.current, { save, pending: () => !!saving.current });
      if (wasClean) window.addEventListener("beforeunload", onUnload);
      if (!known) for (const notify of subscribers) notify();
    },
    onSubmit: (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); void save(false); },
  };
}
