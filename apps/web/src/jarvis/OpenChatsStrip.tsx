import { memo, useEffect, useRef, useState, type RefObject } from "react";
import { History, Plus, X } from "lucide-react";
import type { OpenChatTab } from "./openChats";

export interface OpenChatsStripProps {
  tabs: readonly OpenChatTab[];
  activeId: string | null;
  canCreate: boolean;
  historyOpen: boolean;
  totalHistoryCount: number;
  compact: boolean;
  historyButtonRef: RefObject<HTMLButtonElement | null>;
  onSelect: (conversationId: string) => void;
  onCloseTab: (conversationId: string) => void;
  onNewChat: () => void;
  onToggleHistory: () => void;
}

/**
 * Striscia orizzontale delle conversazioni aperte sotto il composer (memorizzata per non ridisegnare ai token).
 * Distingue chat aperte dalla cronologia completa; «Nuova chat» compare una sola volta in questo contesto.
 */
export const OpenChatsStrip = memo(function OpenChatsStrip({
  tabs,
  activeId,
  canCreate,
  historyOpen,
  totalHistoryCount,
  compact,
  historyButtonRef,
  onSelect,
  onCloseTab,
  onNewChat,
  onToggleHistory,
}: OpenChatsStripProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [overflowRight, setOverflowRight] = useState(false);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    function updateOverflow() {
      if (!el) return;
      setOverflowRight(el.scrollWidth - el.scrollLeft - el.clientWidth > 6);
    }
    updateOverflow();
    const observer = new ResizeObserver(updateOverflow);
    observer.observe(el);
    el.addEventListener("scroll", updateOverflow, { passive: true });
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", updateOverflow);
    };
  }, [tabs.length, activeId]);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el || !activeId) return;
    el.querySelector<HTMLElement>(".jv-b-tab[data-active='true']")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeId, tabs.length]);

  return (
    <div className="jv-b-strip" aria-label="Conversazioni aperte">
      <div
        ref={scrollerRef}
        className="jv-b-strip__tabs"
        data-overflow-right={overflowRight}
        role="list"
      >
        {tabs.map((tab) => {
          const isCurrent = activeId === tab.id;
          return (
            <div key={tab.id} className="jv-b-tab" data-active={isCurrent} role="listitem">
              <button
                type="button"
                className="jv-b-tab__select"
                aria-current={isCurrent ? "true" : undefined}
                title={tab.generating ? `${tab.title} · risposta in corso` : tab.title}
                onClick={() => onSelect(tab.id)}
              >
                {tab.generating && (
                  <span className="jv-b-tab__busy" aria-label="risposta in corso" />
                )}
                <span className="jv-b-tab__title">{tab.title}</span>
              </button>
              <button
                type="button"
                className="jv-b-tab__close"
                aria-label={`Chiudi «${tab.title}» dalla striscia (resta nella cronologia)`}
                title="Chiudi dalla striscia (resta nella cronologia)"
                onClick={() => onCloseTab(tab.id)}
              >
                <X size={12} strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>

      <div className="jv-b-strip__actions">
        <button
          type="button"
          className="jv-b-strip__new"
          disabled={!canCreate}
          onClick={onNewChat}
          title={canCreate ? "Inizia una nuova conversazione" : "Collega un account per iniziare"}
        >
          <Plus size={14} strokeWidth={2} aria-hidden="true" />
          <span>{compact ? "Nuova" : "Nuova chat"}</span>
        </button>

        <button
          ref={historyButtonRef}
          type="button"
          className="jv-b-strip__history"
          aria-expanded={historyOpen}
          aria-controls="jarvis-history-popover"
          onClick={onToggleHistory}
          title={`Cronologia completa${totalHistoryCount ? ` (${totalHistoryCount})` : ""}`}
        >
          <History size={14} strokeWidth={1.8} aria-hidden="true" />
          {!compact && <span>Cronologia</span>}
        </button>
      </div>
    </div>
  );
});
