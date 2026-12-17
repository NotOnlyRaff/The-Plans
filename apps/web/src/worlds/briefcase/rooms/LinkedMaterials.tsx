import type { TaskDetail } from "@the-plan/contracts";
import { useState } from "react";
import { TaskMaterials } from "../../../missions/TaskMaterials";
import { useMissionData } from "../../../missions/missionClient";

export function LinkedMaterials({ taskId }: { taskId: string }) {
  const [open, setOpen] = useState(false);
  const task = useMissionData<TaskDetail>(open ? `/tasks/${encodeURIComponent(taskId)}` : null);
  return <details onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>Documenti della missione associata</summary>
    {task.loading && <p role="status">Caricamento…</p>}
    {task.error && <p role="alert">{task.error}</p>}
    {task.data && <TaskMaterials task={task.data} />}
  </details>;
}
