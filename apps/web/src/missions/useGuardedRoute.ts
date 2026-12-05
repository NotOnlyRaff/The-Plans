import { useEffect, useState } from "react";
import { hasDrafts, leaveEditor } from "./draftGuard";
import { staysInCommandCenter } from "./navigationContext";

let replaceCommitted: ((hash: string) => void) | undefined;

/** Sprint 03.4.4 · replaces the current entry (e.g. a consumed `#/?proiezione=` request) and keeps the guard in step. */
export function replaceRoute(hash: string) {
  if (replaceCommitted) replaceCommitted(hash);
  else history.replaceState(history.state, "", hash);
}

// Keep the rendered route committed until back/forward or a hash change is accepted.
export function useGuardedRoute() {
  const [route, setRoute] = useState(() => location.hash);
  useEffect(() => {
    let committed = location.href;
    let position = history.state?.planPosition ?? 0;
    history.replaceState({ ...history.state, planPosition: position }, "");
    let restoring = false;
    replaceCommitted = (hash) => {
      history.replaceState(history.state, "", hash);
      committed = location.href;
      setRoute(location.hash);
    };
    async function changed() {
      const destination = location.href;
      if (restoring && destination === committed) { restoring = false; return; }
      if (destination === committed) return;
      const next = history.state?.planPosition ?? position + 1;
      history.replaceState({ ...history.state, planPosition: next }, "");
      const commit = () => {
        committed = destination;
        position = next;
        setRoute(new URL(destination).hash);
      };
      // Sprint 03.4.4 · opening a mission projection from Home keeps every open editor mounted: nothing to ask.
      if (staysInCommandCenter(new URL(committed).hash, new URL(destination).hash)) { commit(); return; }
      const allowed = await leaveEditor(() => {
        committed = destination;
        position = next;
        setRoute(new URL(destination).hash);
      });
      if (!allowed && destination === location.href) {
        if (next !== position) { restoring = true; history.go(position - next); }
        else history.replaceState(history.state, "", committed);
      }
    }
    function follow(event: MouseEvent) {
      if (!hasDrafts() || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || link.target || link.hasAttribute("download") || !link.hash || link.origin !== location.origin ||
          link.pathname !== location.pathname || link.search !== location.search || link.href === committed ||
          staysInCommandCenter(new URL(committed).hash, link.hash)) return;
      event.preventDefault();
      void leaveEditor(() => location.assign(link.href));
    }
    document.addEventListener("click", follow);
    window.addEventListener("hashchange", changed);
    return () => {
      replaceCommitted = undefined;
      document.removeEventListener("click", follow);
      window.removeEventListener("hashchange", changed);
    };
  }, []);
  return route;
}
