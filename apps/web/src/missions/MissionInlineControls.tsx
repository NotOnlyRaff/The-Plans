import { useEffect, useId, useRef, useState } from "react";
import type { TaskPriority, TaskStatus } from "@the-plan/contracts";
import {
  INLINE_PRIORITY_OPTIONS,
  INLINE_STATUS_OPTIONS,
  MISSION_PRIORITY_LABELS,
  MISSION_STATUS_LABELS,
} from "./missionHierarchy";
import "./mission-inline.css";

interface PillOption<T extends string> {
  value: T;
  label: string;
  dataAttr: string;
}

function InlinePillSelect<T extends string>({
  value,
  displayLabel,
  ariaLabel,
  kind,
  options,
  disabled,
  compact,
  onChange,
}: {
  value: T;
  displayLabel: string;
  ariaLabel: string;
  kind: "status" | "priority";
  options: readonly PillOption<T>[];
  disabled?: boolean;
  compact?: boolean;
  onChange: (next: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const [alignEnd, setAlignEnd] = useState(false);
  const [activeIndex, setActiveIndex] = useState(() => Math.max(0, options.findIndex((opt) => opt.value === value)));
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listId = useId();

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open]);

  function openMenu() {
    if (disabled) return;
    const rect = wrapRef.current?.getBoundingClientRect();
    if (rect) {
      // Flip menu right-aligned if opening to the right would risk clipping the viewport.
      setAlignEnd(window.innerWidth - rect.left < 170);
    }
    const currentIdx = options.findIndex((opt) => opt.value === value);
    setActiveIndex(currentIdx >= 0 ? currentIdx : 0);
    setOpen(true);
  }

  function toggleMenu() {
    if (open) setOpen(false);
    else openMenu();
  }

  function pick(next: T) {
    setOpen(false);
    if (next !== value) onChange(next);
    triggerRef.current?.focus();
  }

  function handleKeyDown(event: React.KeyboardEvent) {
    if (disabled) return;
    if (!open) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        openMenu();
      }
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % options.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + options.length) % options.length);
    } else if (event.key === "Home") {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === "End") {
      event.preventDefault();
      setActiveIndex(options.length - 1);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      const target = options[activeIndex];
      if (target) pick(target.value);
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  }

  return (
    <div
      ref={wrapRef}
      className={`mic-pill-wrap ${compact ? "mic-pill-wrap--compact" : ""}`}
      data-open={open ? "true" : undefined}
    >
      <button
        ref={triggerRef}
        type="button"
        className={`mic-pill mic-pill--${kind}`}
        data-value={value.toLowerCase()}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={(event) => {
          event.stopPropagation();
          toggleMenu();
        }}
        onKeyDown={handleKeyDown}
      >
        <span className="mic-pill__dot" aria-hidden="true" />
        <span className="mic-pill__label">{displayLabel}</span>
        <span className="mic-pill__caret" aria-hidden="true">▾</span>
      </button>

      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label={ariaLabel}
          className={`mic-menu ${alignEnd ? "mic-menu--end" : ""}`}
        >
          {options.map((option, idx) => {
            const selected = option.value === value;
            const highlighted = idx === activeIndex;
            return (
              <li key={option.value} role="none">
                <button
                  type="button"
                  role="option"
                  aria-selected={selected}
                  className={`mic-menu__item mic-menu__item--${kind} ${highlighted ? "is-focused" : ""}`}
                  data-value={option.dataAttr}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={(event) => {
                    event.stopPropagation();
                    pick(option.value);
                  }}
                >
                  <span className="mic-pill__dot" aria-hidden="true" />
                  <span>{option.label}</span>
                  {selected && <span className="mic-menu__check" aria-hidden="true">✓</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

const statusMenuOptions: readonly PillOption<TaskStatus>[] = INLINE_STATUS_OPTIONS.map((opt) => ({
  value: opt.value,
  label: opt.label,
  dataAttr: opt.value.toLowerCase(),
}));

const priorityMenuOptions: readonly PillOption<TaskPriority>[] = INLINE_PRIORITY_OPTIONS.map((opt) => ({
  value: opt.value,
  label: opt.label,
  dataAttr: opt.value.toLowerCase(),
}));

export function InlineStatusPill({
  status,
  taskTitle,
  disabled,
  compact,
  onChange,
}: {
  status: TaskStatus;
  taskTitle: string;
  disabled?: boolean;
  compact?: boolean;
  onChange: (next: TaskStatus) => void;
}) {
  if (status === "COMPLETED") {
    return (
      <span className={`mic-static-pill ${compact ? "mic-static-pill--compact" : ""}`} data-value="completed">
        <span className="mic-pill__dot" aria-hidden="true" />
        {MISSION_STATUS_LABELS.COMPLETED}
      </span>
    );
  }
  return (
    <InlinePillSelect
      value={status}
      displayLabel={MISSION_STATUS_LABELS[status]}
      ariaLabel={`Cambia stato di ${taskTitle} (attuale: ${MISSION_STATUS_LABELS[status]})`}
      kind="status"
      options={statusMenuOptions}
      disabled={disabled}
      compact={compact}
      onChange={onChange}
    />
  );
}

export function InlinePriorityPill({
  priority,
  taskTitle,
  disabled,
  compact,
  onChange,
}: {
  priority: TaskPriority;
  taskTitle: string;
  disabled?: boolean;
  compact?: boolean;
  onChange: (next: TaskPriority) => void;
}) {
  return (
    <InlinePillSelect
      value={priority}
      displayLabel={MISSION_PRIORITY_LABELS[priority]}
      ariaLabel={`Cambia priorità di ${taskTitle} (attuale: ${MISSION_PRIORITY_LABELS[priority]})`}
      kind="priority"
      options={priorityMenuOptions}
      disabled={disabled}
      compact={compact}
      onChange={onChange}
    />
  );
}

export function ParentCompletePrompt({
  taskTitle,
  activeCount,
  busy,
  compact,
  onCompleteParentOnly,
  onCompleteWithChildren,
  onCancel,
}: {
  taskTitle: string;
  activeCount: number;
  busy?: boolean;
  compact?: boolean;
  onCompleteParentOnly: () => void;
  onCompleteWithChildren: () => void;
  onCancel: () => void;
}) {
  return (
    <div
      className={`mic-confirm ${compact ? "mic-confirm--compact" : ""}`}
      role="group"
      aria-label={`Conferma completamento di ${taskTitle}`}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onCancel();
        }
      }}
    >
      <p className="mic-confirm__text">
        {activeCount === 1
          ? "Questa missione ha 1 missione figlia attiva."
          : `Questa missione ha ${activeCount} missioni figlie attive.`}
      </p>
      <div className="mic-confirm__actions">
        <button type="button" className="mic-confirm__btn" disabled={busy} onClick={onCompleteParentOnly}>
          Solo la missione padre
        </button>
        <button type="button" className="mic-confirm__btn mic-confirm__btn--primary" disabled={busy} onClick={onCompleteWithChildren}>
          Padre e figlie attive ({activeCount})
        </button>
        <button type="button" className="mic-confirm__btn mic-confirm__btn--ghost" disabled={busy} onClick={onCancel}>
          Annulla
        </button>
      </div>
    </div>
  );
}

export function InlineChildComposer({
  parentTitle,
  busy,
  compact,
  onSubmit,
  onCancel,
}: {
  parentTitle: string;
  busy?: boolean;
  compact?: boolean;
  onSubmit: (title: string) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  return (
    <form
      className={`mic-child-form ${compact ? "mic-child-form--compact" : ""}`}
      aria-label={`Aggiungi missione figlia a ${parentTitle}`}
      onSubmit={(event) => {
        event.preventDefault();
        const clean = title.trim();
        if (!clean || busy) return;
        onSubmit(clean);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onCancel();
        }
      }}
    >
      <input
        ref={inputRef}
        type="text"
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        placeholder="Titolo della missione figlia…"
        aria-label={`Titolo della missione figlia per ${parentTitle}`}
        maxLength={200}
        disabled={busy}
        required
      />
      <div className="mic-child-form__actions">
        <button type="submit" className="mic-child-form__submit" disabled={busy || !title.trim()}>
          {busy ? "…" : "Aggiungi"}
        </button>
        <button type="button" className="mic-child-form__cancel" disabled={busy} onClick={onCancel}>
          Annulla
        </button>
      </div>
    </form>
  );
}
