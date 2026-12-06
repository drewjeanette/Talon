interface TimeEntry {
  id: number;
  clockIn: string;
  clockOut: string | null;
  status: "PENDING" | "APPROVED" | "REJECTED";
  reviewedBy?: string | null;
  rejectionReason?: string | null;
}
import { ToolTableCell } from "./ToolTableCell";

function formatHours(entry: TimeEntry): string {
  if (!entry.clockOut) return "—";
  const hours = (new Date(entry.clockOut).getTime() - new Date(entry.clockIn).getTime()) / 3_600_000;
  return hours.toFixed(2);
}

export function TimesheetTable({ entries, caption }: { entries: TimeEntry[]; caption: string }) {
  return (
    <div className="timesheet tool-table" role="region" aria-label={caption}>
      <table role="table">
        <caption>{caption}</caption>
        <thead role="rowgroup">
          <tr role="row">
            <th scope="col">Clock In</th>
            <th scope="col">Clock Out</th>
            <th scope="col">Hours</th>
            <th scope="col">Status</th>
            <th scope="col">Reviewed By</th>
            <th scope="col">Decision Reason</th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {entries.length === 0 && (
            <tr role="row">
              <td role="cell" colSpan={6}>No time entries have been recorded yet.</td>
            </tr>
          )}
          {entries.map((entry) => (
            <tr role="row" key={entry.id}>
              <ToolTableCell label="Clock In">{new Date(entry.clockIn).toLocaleString()}</ToolTableCell>
              <ToolTableCell label="Clock Out">{entry.clockOut ? new Date(entry.clockOut).toLocaleString() : "In progress"}</ToolTableCell>
              <ToolTableCell label="Hours">{formatHours(entry)}</ToolTableCell>
              <ToolTableCell label="Status">{entry.status}</ToolTableCell>
              <ToolTableCell label="Reviewed By">{entry.reviewedBy ? <span className="talon-action-signature">{entry.reviewedBy}</span> : "—"}</ToolTableCell>
              <ToolTableCell label="Decision Reason">{entry.rejectionReason ?? "—"}</ToolTableCell>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
