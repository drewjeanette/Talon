import { useEffect, useRef, useState } from "react";
import { api } from "../api/client";
import { goTo } from "../lib/goTo";
import { useWorkChanged } from "../lib/work";

interface TimeNotice { id: number; type: string; title: string; body: string; senderName: string; action: string | null }

export function StudentTimeNotifications() {
  const [notices, setNotices] = useState<TimeNotice[]>([]);
  const [message, setMessage] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [dismissFailed, setDismissFailed] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);
  const dismissed = useRef(new Set<number>());

  async function load() {
    try {
      const items = await api.get<TimeNotice[]>("/notifications");
      setNotices(items.filter((item) => !dismissed.current.has(item.id) && /^TIME_(ENTRY|CORRECTION)_(APPROVED|REJECTED)$/.test(item.type)));
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    }
  }
  useEffect(() => { load(); }, []);
  useWorkChanged(load);

  async function dismiss(item: TimeNotice, index: number, moveFocus: boolean) {
    const { id } = item;
    setBusy(id);
    setMessage("");
    setDismissFailed(false);
    dismissed.current.add(id);
    setNotices((current) => current.filter((notice) => notice.id !== id));
    if (moveFocus) window.requestAnimationFrame(() => {
      const heading = document.getElementById("time-updates-heading") ?? document.getElementById("clock-heading");
      heading?.focus({ preventScroll: true });
    });
    try {
      await api.patch(`/notifications/${id}`, { read: true, dismissed: true });
      setMessage("Time request update dismissed.");
    } catch {
      dismissed.current.delete(id);
      setNotices((current) => current.some((notice) => notice.id === id)
        ? current : [...current.slice(0, index), item, ...current.slice(index)]);
      setDismissFailed(true);
    } finally {
      setBusy(null);
    }
  }

  return <>
    <p className="sr-only" role="status">{loadFailed ? "Could not load your time request updates." : message}</p>
    {notices.length > 0 && <section className="card student-time-notifications" aria-labelledby="time-updates-heading">
      <h2 id="time-updates-heading" tabIndex={-1}>Time request updates</h2>
      <p className="status-message" role="status">{dismissFailed ? "Could not dismiss this update. Please try again." : ""}</p>
      <ul aria-live="polite" aria-relevant="additions">
        {notices.map((item, index) => {
          const denied = item.type === "TIME_CORRECTION_REJECTED";
          const entryId = item.type === "TIME_CORRECTION_APPROVED" ? /^time-entry:(\d+)$/.exec(item.action ?? "")?.[1] : undefined;
          return <li key={item.id}>
            <h3>{item.title}</h3>
            <p>{item.body}</p>
            <p>Reviewed by {item.senderName}</p>
            {denied && <p>If the shift still needs correcting, you can submit a new request.</p>}
            <div className="button-row">
              {denied && <button type="button" onClick={() => goTo("#time-help-heading")}>Open Correction Requests</button>}
              {entryId && <button type="button" onClick={() => {
                const entry = `#student-time-entry-${entryId}`;
                goTo(document.querySelector(entry) ? entry : "#talon-current-timecard-heading");
              }}>View timecard</button>}
              <button type="button" className="button--secondary" disabled={busy !== null}
                onClick={(event) => dismiss(item, index, document.activeElement === event.currentTarget)}
                aria-label={`Dismiss ${item.title.toLowerCase()} update`}>Dismiss</button>
            </div>
          </li>;
        })}
      </ul>
    </section>}
  </>;
}
