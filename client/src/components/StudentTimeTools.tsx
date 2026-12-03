import { useEffect, useState, type FormEvent } from "react";
import { api, ApiError } from "../api/client";
import { notifyWorkChanged, useWorkChanged } from "../lib/work";
import { DateField } from "./DateField";
import type { Job } from "./ClockWidget";

interface TimeEntryOption {
  id: number;
  clockIn: string;
  clockOut: string | null;
  needsCorrection?: boolean;
  rejectionReason?: string | null;
}

interface CorrectionRequest {
  id: number;
  timeEntryId: number | null;
  requestedClockIn: string;
  requestedClockOut: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  waitingOn: string[];
}

const shiftDate = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", dateStyle: "medium", timeStyle: "short" });

function toLocalInput(value: string): string {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function StudentTimeTools({ entries, onSubmitted }: { entries: TimeEntryOption[]; onSubmitted: () => void | Promise<void> }) {
  const [hourlyRate, setHourlyRate] = useState<string | null>(null);
  const [requests, setRequests] = useState<CorrectionRequest[]>([]);
  const [target, setTarget] = useState("new");
  const [clockIn, setClockIn] = useState("");
  const [clockOut, setClockOut] = useState("");
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [jobId, setJobId] = useState("");
  const [supervisors, setSupervisors] = useState<string[] | null>(null);
  const [supervisorsError, setSupervisorsError] = useState(false);
  const [resolving, setResolving] = useState<number | null>(null);
  const rejectedEntries = entries.filter(entry => entry.needsCorrection);
  const pendingRequests = requests.filter(request => request.status === "PENDING");

  async function loadRequests() {
    const data = await api.get<CorrectionRequest[]>("/timeclock/correction-requests/mine?status=PENDING");
    setRequests(data);
    return data;
  }

  useWorkChanged(() => {
    void loadRequests().catch(() => setMessage("Could not refresh correction requests. Refresh the page to try again."));
  });

  useEffect(() => {
    api.get<{ hourlyRate: string | null }>("/users/me/pay-rate")
      .then((data) => setHourlyRate(data.hourlyRate))
      .catch(() => setHourlyRate(null));
    loadRequests().catch(() => setMessage("Could not load correction requests."));
    api.get<Job[]>("/timeclock/my-jobs").then(setJobs).catch(() => setJobs([]));
  }, []);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setSupervisors(null);
    setSupervisorsError(false);
    api.get<{ supervisors: string[] }>("/users/me/approvers").then((data) => {
      if (!cancelled) setSupervisors(data.supervisors);
    }).catch(() => { if (!cancelled) setSupervisorsError(true); });
    return () => { cancelled = true; };
  }, [open]);

  function closeForm() {
    setOpen(false);
    setTarget("new");
    setClockIn("");
    setClockOut("");
    setReason("");
    setJobId("");
  }

  function chooseShift(value: string) {
    setTarget(value);
    if (value === "new") {
      setClockIn("");
      setClockOut("");
      return;
    }
    const entry = entries.find((item) => item.id === Number(value));
    if (entry) {
      setClockIn(toLocalInput(entry.clockIn));
      setClockOut(entry.clockOut ? toLocalInput(entry.clockOut) : "");
    }
  }

  function correctRejectedShift(id: number) {
    chooseShift(String(id));
    setMessage("");
    setOpen(true);
    window.requestAnimationFrame(() => document.getElementById("correction-shift")?.focus());
  }

  async function acknowledgeRejection(id: number) {
    setResolving(id);
    setMessage("");
    let resolved = false;
    try {
      await api.patch(`/timeclock/my-entries/${id}/acknowledge-rejection`, { acknowledged: true });
      resolved = true;
      notifyWorkChanged();
      await onSubmitted();
      setMessage("Rejected time resolved. No additional time was claimed. You can still request a correction later.");
      document.getElementById("time-help-heading")?.focus();
    } catch (error) {
      setMessage(resolved ? "Rejected time resolved, but the updated list could not be loaded. Refresh the page to see its status."
        : error instanceof ApiError ? error.message : "Could not resolve rejected time. Try again.");
    } finally {
      setResolving(null);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setMessage("");
    if (!clockIn || !clockOut || !reason.trim()) {
      setMessage("Enter the corrected clock-in, clock-out, and reason.");
      return;
    }
    if (target === "new" && jobs.length > 1 && !jobId) {
      setMessage("Choose which job the missed shift was for.");
      return;
    }
    setBusy(true);
    let submitted = false;
    try {
      const created = await api.post<{ id: number }>("/timeclock/correction-requests", {
        timeEntryId: target === "new" ? null : Number(target),
        ...(target === "new" && jobId ? { jobId: Number(jobId) } : {}),
        clockIn: new Date(clockIn).toISOString(),
        clockOut: new Date(clockOut).toISOString(),
        reason: reason.trim(),
      });
      submitted = true;
      notifyWorkChanged();
      await onSubmitted();
      setMessage("Correction sent for approval.");
      closeForm();
      const updatedRequests = await loadRequests();
      const approvers = updatedRequests.find((request) => request.id === created.id)?.waitingOn;
      if (approvers) setMessage(approvers.length
        ? `Correction sent to ${approvers.join(", ")} for approval.${approvers.length > 1 ? " Any assigned supervisor can approve it." : ""}`
        : "Correction sent to a payroll administrator for approval.");
    } catch (error) {
      setMessage(submitted ? "Correction sent for approval, but the updated request could not be loaded. Refresh the page to see its status."
        : error instanceof ApiError ? error.message : "Could not submit the correction.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card student-time-tools" aria-labelledby="time-help-heading">
      <h2 id="time-help-heading" tabIndex={-1}>Pay &amp; Time Corrections</h2>
      <p className="student-pay-rate">Your hourly pay rate: <strong>{hourlyRate === null ? "Not set" : `$${hourlyRate} per hour`}</strong></p>
      <section className="rejected-time" aria-labelledby="rejected-time-heading">
        <h3 id="rejected-time-heading">Rejected time needing action</h3>
        <p>Send the correct times for a shift you worked. If no time should be claimed, select “No correction needed” to resolve it. Opening this category does not resolve rejected time.</p>
        {rejectedEntries.length === 0 ? <p>No rejected time needs action.</p> : <ul>
          {rejectedEntries.map(entry => <li key={entry.id}>
            <strong>{new Date(entry.clockIn).toLocaleString()} – {entry.clockOut ? new Date(entry.clockOut).toLocaleString() : "No clock-out"}</strong>
            <span>Reason for rejection: {entry.rejectionReason || "No reason provided."}</span>
            <div className="button-row">
              <button type="button" onClick={() => correctRejectedShift(entry.id)} disabled={busy || resolving !== null}>Correct this shift</button>
              <button type="button" className="button--secondary" onClick={() => acknowledgeRejection(entry.id)} disabled={busy || resolving !== null}>{resolving === entry.id ? "Resolving…" : "No correction needed"}</button>
            </div>
          </li>)}
        </ul>}
      </section>
      {!open && (
        <button type="button" className="student-time-tools__open" onClick={() => { setOpen(true); setMessage(""); }} aria-expanded={false} aria-controls="correction-card">
          Fix a missed clock-in or clock-out
        </button>
      )}
      {open && <form id="correction-card" onSubmit={submit} className="student-time-tools__card">
        <h3>Missed a clock-in or clock-out?</h3>
        <p>Choose a shift to edit, or request a completely missed shift. One of your supervisors must approve every change.</p>
        <div className="form-row">
          <label htmlFor="correction-shift">Shift to correct</label>
          <select id="correction-shift" value={target} onChange={(event) => chooseShift(event.target.value)} autoFocus>
            <option value="new">New missed shift</option>
            {entries.map((entry) => <option key={entry.id} value={entry.id}>{new Date(entry.clockIn).toLocaleString()}{entry.needsCorrection ? " — rejected, needs action" : ""}</option>)}
          </select>
        </div>
        {target === "new" && jobs.length > 1 && (
          <div className="form-row">
            <label htmlFor="correction-job">Job</label>
            <select id="correction-job" value={jobId} onChange={(event) => setJobId(event.target.value)} required>
              <option value="">Choose a job</option>
              {jobs.map((job) => <option key={job.id} value={job.id}>{job.title}</option>)}
            </select>
          </div>
        )}
        <div className="form-row-group">
          <DateField id="requested-clock-in" label="Correct clock-in" type="datetime-local" value={clockIn} onChange={setClockIn} commitLabel="Send for approval" required />
          <DateField id="requested-clock-out" label="Correct clock-out" type="datetime-local" value={clockOut} onChange={setClockOut} commitLabel="Send for approval" required />
        </div>
        <div className="form-row">
          <label htmlFor="correction-reason">Reason for the correction</label>
          <textarea id="correction-reason" value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} required placeholder="Example: I forgot to clock out at the end of my shift." />
        </div>
        <p className="correction-recipient" aria-live="polite">
          {supervisorsError ? "Could not load your assigned supervisor. Your request will still be available to your assigned supervisors and admins."
            : supervisors === null ? "Loading assigned supervisor…"
            : supervisors.length ? <>Sent to: <strong>{supervisors.join(", ")}</strong>{supervisors.length > 1 && ". Any assigned supervisor can approve."}</>
            : "No supervisor assigned. An admin can review your request."}
        </p>
        <div className="button-row">
          <button type="submit" disabled={busy || resolving !== null}>{busy ? "Sending…" : "Send for approval"}</button>
          <button type="button" className="button--danger" onClick={closeForm}>Cancel</button>
        </div>
      </form>}
      <p className="status-message" role="status" aria-live="polite">{message}</p>
      {pendingRequests.length > 0 && <section className="pending-corrections" aria-labelledby="pending-corrections-heading">
        <h3 id="pending-corrections-heading">Pending corrections</h3>
        <ul aria-label="Pending corrections">
          {pendingRequests.map((request) => <li key={request.id}>
            <span><strong>{request.timeEntryId ? "Shift correction" : "Missed shift"}</strong> · Pending review</span>
            <span><time dateTime={request.requestedClockIn}>{shiftDate.format(new Date(request.requestedClockIn))}</time>
              {" – "}<time dateTime={request.requestedClockOut}>{shiftDate.format(new Date(request.requestedClockOut))}</time> CT</span>
            <span className="pending-corrections__approvers">{request.waitingOn.length === 1
              ? `Waiting for ${request.waitingOn[0]}’s approval.`
              : request.waitingOn.length > 1 ? `Waiting for approval from ${request.waitingOn.join(", ")}. Any assigned supervisor can approve.`
              : "Waiting for an admin’s approval. No supervisor is assigned."}</span>
          </li>)}
        </ul>
      </section>}
    </section>
  );
}
