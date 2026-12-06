import { useState, type ComponentProps } from "react";
import { goTo, goToTodo } from "../lib/goTo";
import { RoleCalendar } from "./RoleCalendar";
import { WorkQueue, type TodoItem } from "./WorkQueue";
import { ClockWidget } from "./ClockWidget";
import { SupervisorTools } from "./SupervisorTools";

/** Keep the clock and calendar beside the supervisor's tasks and categories. */
export function SupervisorOrganizer({ onClockChange, entries }: {
  onClockChange: () => void;
  entries: ComponentProps<typeof SupervisorTools>["entries"];
}) {
  const [selected, setSelected] = useState<string | null>(null);

  function openTodo(item: TodoItem) {
    if (item.key === "time-entries" || item.key === "corrections") {
      setSelected("supervisor-approvals");
      goTo("#approvals-heading", ".supervisor-section-bar");
    } else if (item.key === "pay-stubs" || item.key === "stub-questions" || item.key === "report-ready") {
      setSelected(item.key === "report-ready" ? "supervisor-reports" : "supervisor-stubs");
      goToTodo(item);
    }
  }

  return (
    <div className="supervisor-organizer">
      <div className="supervisor-clock-column">
        <ClockWidget onChange={onClockChange} />
        <section className="supervisor-calendar" aria-label="Supervisor calendar">
          <RoleCalendar role="supervisor" />
        </section>
      </div>
      <div className="supervisor-work-column">
        <WorkQueue title="To-Dos" className="supervisor-todos" onOpen={openTodo} />
        <SupervisorTools entries={entries} selected={selected} onSelect={setSelected} />
      </div>
    </div>
  );
}
