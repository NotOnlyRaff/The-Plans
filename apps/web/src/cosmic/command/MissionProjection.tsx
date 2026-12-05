import { useCallback, type MouseEvent } from "react";
import { TaskDetail } from "../../missions/TaskDetail";
import { projectionRouteTask } from "../../missions/navigationContext";

const missionLink = /^#\/task\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

/**
 * Sprint 03.4.4 · Holographic Mission Architect. The same Mission Architect as the mission page (TaskDetail, with its
 * modules, validation, saving, 409 conflicts and draft guard), shown inside a Command Center projection.
 * Links to another mission (parent, subtask, prerequisite) open that mission as another projection instead of
 * leaving the holographic environment; every other link behaves as usual.
 */
export function MissionProjection({ taskId, onOpenMission, onTitle }: {
  taskId: string;
  onOpenMission: (taskId: string) => void;
  onTitle: (taskId: string, title: string) => void;
}) {
  const reportTitle = useCallback((title: string) => onTitle(taskId, title), [onTitle, taskId]);
  function followMissionLink(event: MouseEvent<HTMLDivElement>) {
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
    if (!link || link.target || link.hasAttribute("download")) return;
    const href = link.getAttribute("href") ?? "";
    const target = missionLink.exec(href)?.[1] ?? projectionRouteTask(href);
    if (!target) return;
    event.preventDefault();
    onOpenMission(target);
  }
  return <div className="cc-architect" onClick={followMissionLink}>
    <TaskDetail id={taskId} surface="projection" onTitle={reportTitle} />
  </div>;
}
