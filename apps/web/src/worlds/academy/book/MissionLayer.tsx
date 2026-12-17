import { useEffect, useRef } from "react";
import type { AcademySubject, AcademyTopic } from "@the-plan/contracts/world-academy";
import { replaceRoute } from "../../../missions/useGuardedRoute";
import { WorldMissionSheet } from "../../shell/WorldMissionSheet";
import { useAcademy } from "../api";
import { manifest } from "../manifest";
import { Loading } from "../ui";

export function missionRoute(hash: string, task?: string, topic?: string) {
  const [path, search] = hash.split("?");
  const params = new URLSearchParams(search);
  params.delete("task");
  params.delete("daArgomento");
  if (task) params.set("task", task);
  if (task === "new" && topic) params.set("daArgomento", topic);
  return path + (params.size ? "?" + params.toString() : "");
}

export function openMission(task: string, topic?: string) {
  const source = window.location.hash;
  window.location.hash = missionRoute(source, task, topic);
  window.history.replaceState({ ...window.history.state, academySource: source }, "");
}

/** Keep the book, its controls and the selected week mounted underneath the shared sheet. */
export function MissionLayer({ query, subject }: { query: URLSearchParams; subject?: AcademySubject }) {
  const task = query.get("task");
  const topicId = task === "new" ? query.get("daArgomento") : null;
  const topic = useAcademy<AcademyTopic>(topicId ? `/topics/${encodeURIComponent(topicId)}` : null);
  const returnTo = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const remember = () => {
      if (!task && document.activeElement instanceof HTMLElement) returnTo.current = document.activeElement;
    };
    if (!task && returnTo.current) {
      returnTo.current.focus({ preventScroll: true });
      returnTo.current = null;
    }
    window.addEventListener("popstate", remember, true);
    return () => window.removeEventListener("popstate", remember, true);
  }, [task]);

  if (!task) return null;
  const close = () => {
    const source = missionRoute(window.location.hash);
    if (window.history.state?.academySource === source) window.history.back();
    else replaceRoute(source);
  };
  if (topicId && topic.loading) return <span className="academy-wait" role="status">Apertura della missione…</span>;
  if (topicId && (!topic.data || topic.data.subjectId !== subject?.id)) {
    return <div role="alert" className="academy-state">
      <Loading error={topic.error ?? (topic.data ? "Argomento non disponibile per questa materia." : undefined)} />
      <button type="button" onClick={close}>Torna alla materia</button>
    </div>;
  }
  const title = topic.data ? `Ripassare ${topic.data.title}` : subject ? `Studiare ${subject.title}` : "";
  return <WorldMissionSheet
    world={manifest}
    taskParam={task}
    initialTopicId={topicId}
    initialTitle={title.slice(0, 200)}
    onClose={close}
    onOpenTask={(id) => replaceRoute(missionRoute(window.location.hash, id))}
  />;
}
