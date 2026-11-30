import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, ApiError } from "../../api/client";
import { DateField } from "../DateField";
import { PersonSearch, type SearchablePerson } from "../PersonSearch";

interface AuditEvent {
  id: number;
  createdAt: string;
  action: string;
  entityType: string;
  entityId: number | null;
  /** The account's name when the record is a user. */
  entityName: string | null;
  metadata: Record<string, unknown> | null;
  ipAddress: string | null;
  actor: { id: number; name: string; role: Role } | null;
}

interface AuditPage { page: number; pageSize: number; total: number; events: AuditEvent[] }
type Role = "STUDENT" | "SUPERVISOR" | "ADMIN";
interface Person extends SearchablePerson { role: Role }
interface Filters { actorId: number[]; action: string; entityType: string; from: string; to: string }

const EMPTY: Filters = { actorId: [], action: "", entityType: "", from: "", to: "" };
const PAGE_SIZE = 25;
const COMMIT = "Apply filters";
const NO_ACTOR = "No account recorded";

/** Readable names for the actions Talon records. Unknown ones fall back to a tidied code. */
const ACTION_LABELS: Record<string, string> = {
  APPROVAL_REMINDERS_SEND: "Approval reminders sent",
  AUDIT_LOG_VIEW: "Audit log viewed",
  CHARGE_ACCOUNT_CREATE: "Charge account created",
  CHARGE_ACCOUNT_UPDATE: "Charge account updated",
  CLOCK_IN: "Clocked in",
  CLOCK_OUT: "Clocked out",
  COLLEGE_CREATE: "College created",
  DEPARTMENT_CREATE: "Department created",
  DEPARTMENT_UPDATE: "Department updated",
  HOURLY_RATE_UPDATE: "Hourly rate changed",
  LOGIN: "Signed in",
  NOTIFICATION_SETTINGS_UPDATE: "Email notification settings changed",
  PASSWORD_CHANGE: "Password changed",
  PASSWORD_RESET: "Password reset",
  PASSWORD_RESET_REQUEST: "Password reset requested",
  PAYROLL_CALENDAR_UPDATE: "Payroll calendar changed",
  PAY_PERIOD_CREATE: "Pay period created",
  PAY_PERIOD_FINALIZE: "Pay period finalized",
  PAY_PERIOD_UPDATE: "Pay period dates changed",
  PAY_STUBS_GENERATE: "Pay stubs generated",
  PAY_STUB_APPROVED: "Pay stub approved",
  PAY_STUB_REJECTED: "Pay stub rejected",
  PAY_STUB_BATCH_APPROVED: "Pay stubs approved in bulk",
  PAY_STUB_DOWNLOAD: "Pay stub downloaded",
  PAY_STUB_FLAG: "Pay stub flagged",
  PAY_STUB_FLAG_RESOLVE: "Pay stub flag resolved",
  PROFILE_PHOTO_REMOVE: "Profile photo removed",
  PROFILE_PHOTO_UPDATE: "Profile photo changed",
  STUDENT_JOB_CREATE: "Student job added",
  STUDENT_JOB_UPDATE: "Student job changed",
  TIME_CORRECTION_REQUEST: "Time correction requested",
  TIME_CORRECTION_APPROVED: "Time correction approved",
  TIME_CORRECTION_REJECTED: "Time correction denied",
  TIME_ENTRY_APPROVED: "Time entry approved",
  TIME_ENTRY_REJECTED: "Time entry denied",
  TIME_ENTRY_CHARGE_ACCOUNT: "Time entry charge account changed",
  TIME_ENTRY_CORRECT: "Time entry corrected",
  TIME_ENTRY_JOB_CHANGE: "Time entry job changed",
  TIME_REJECTION_ACKNOWLEDGED: "Denied time resolved",
  USER_CREATE: "Account created",
  USER_DEACTIVATE: "Account deactivated",
  USER_REACTIVATE: "Account reactivated",
  USER_REMOVE: "Account removed",
  USER_UPDATE: "Account updated",
};

const ENTITY_LABELS: Record<string, string> = {
  AppSetting: "App setting",
  AuditLog: "Audit log",
  ChargeAccount: "Charge account",
  PayPeriod: "Pay period",
  PayStub: "Pay stub",
  StudentJob: "Student job",
  TimeEntry: "Time entry",
  TimeEntryChangeRequest: "Time correction",
  User: "Account",
};

const ROLE_LABELS = { STUDENT: "Student", SUPERVISOR: "Supervisor", ADMIN: "Admin" } as const;

export function actionLabel(action: string) {
  return ACTION_LABELS[action] ?? action.toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
}

function entityLabel(type: string) {
  return ENTITY_LABELS[type] ?? type.replace(/([a-z])([A-Z])/g, "$1 $2");
}

const when = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", dateStyle: "medium", timeStyle: "medium" });

function details(metadata: AuditEvent["metadata"]) {
  if (!metadata || Object.keys(metadata).length === 0) return "—";
  return Object.entries(metadata)
    .map(([key, value]) => `${key}: ${typeof value === "string" ? value : JSON.stringify(value)}`)
    .join("; ");
}

function queryString(filters: Filters, page: number) {
  const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (filters.actorId[0]) params.set("actorId", String(filters.actorId[0]));
  if (filters.action) params.set("action", filters.action);
  if (filters.entityType) params.set("entityType", filters.entityType);
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  return params.toString();
}

/**
 * Admin-only Settings tab: a read-only list of audited actions, newest first.
 * There is no way to edit or delete events here or in the API.
 */
export function AuditLogSettings() {
  const [people, setPeople] = useState<Person[]>([]);
  const [options, setOptions] = useState<{ actions: string[]; entityTypes: string[] }>({ actions: [], entityTypes: [] });
  const [draft, setDraft] = useState<Filters>(EMPTY);
  const [applied, setApplied] = useState<Filters>(EMPTY);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AuditPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    api.get<Person[]>("/users").then(setPeople).catch(() => setPeople([]));
    api.get<{ actions: string[]; entityTypes: string[] }>("/audit-logs/filters").then(setOptions).catch(() => undefined);
  }, []);

  const load = useCallback(async (filters: Filters, nextPage: number) => {
    setLoading(true);
    setError("");
    try {
      setData(await api.get<AuditPage>(`/audit-logs?${queryString(filters, nextPage)}`));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load the audit log.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(applied, page); }, [load, applied, page]);

  function apply(event: FormEvent) {
    event.preventDefault();
    if (draft.from && draft.to && draft.from > draft.to) {
      setError("The start date must be on or before the end date.");
      return;
    }
    setPage(1);
    setApplied(draft);
  }

  function clear() {
    setDraft(EMPTY);
    setPage(1);
    setApplied(EMPTY);
  }

  const total = data?.total ?? 0;
  const first = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const last = Math.min(page * PAGE_SIZE, total);
  const lastPage = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const summary = loading ? "Loading audit events..." : total === 0 ? "No audit events match these filters." : `Showing ${first}–${last} of ${total} audit events, newest first.`;
  const actions = Array.from(new Set([...options.actions, applied.action].filter(Boolean)));
  const entityTypes = Array.from(new Set([...options.entityTypes, applied.entityType].filter(Boolean)));

  return (
    <section className="card settings-card audit-log" aria-labelledby="audit-log-heading">
      <h2 id="audit-log-heading">Audit Log</h2>
      <p className="form-help">
        Who did what in Talon, newest first. This list is read-only: Talon never deletes audit events. Sign-ins and
        password resets happen before anyone is signed in, and removed accounts keep their events, so both show
        “{NO_ACTOR}” as the person. Times are US Central. Opening this log is recorded too.
      </p>

      <form className="audit-log__filters" onSubmit={apply} aria-label="Filter audit events">
        <PersonSearch
          label="Person who acted"
          people={people.map((p) => ({ ...p, detail: ROLE_LABELS[p.role] }))}
          value={draft.actorId}
          onChange={(actorId) => setDraft({ ...draft, actorId })}
        />
        <div className="form-row">
          <label htmlFor="audit-action">Action</label>
          <select id="audit-action" value={draft.action} onChange={(e) => setDraft({ ...draft, action: e.target.value })}>
            <option value="">All actions</option>
            {actions.map((action) => <option key={action} value={action}>{actionLabel(action)}</option>)}
          </select>
        </div>
        <div className="form-row">
          <label htmlFor="audit-entity">Record type</label>
          <select id="audit-entity" value={draft.entityType} onChange={(e) => setDraft({ ...draft, entityType: e.target.value })}>
            <option value="">All record types</option>
            {entityTypes.map((type) => <option key={type} value={type}>{entityLabel(type)}</option>)}
          </select>
        </div>
        <DateField id="audit-from" label="From" value={draft.from} max={draft.to || undefined} onChange={(from) => setDraft({ ...draft, from })} commitLabel={COMMIT} />
        <DateField id="audit-to" label="To" value={draft.to} min={draft.from || undefined} onChange={(to) => setDraft({ ...draft, to })} commitLabel={COMMIT} />
        <div className="button-row audit-log__actions">
          <button type="submit">{COMMIT}</button>
          <button type="button" className="button--secondary" onClick={clear}>Clear filters</button>
        </div>
      </form>

      {error && <p role="alert" className="form-error">{error}</p>}
      <p role="status" aria-live="polite" className="settings-card__status">{summary}</p>

      <div className="table-scroll" role="region" aria-label="Audit events" tabIndex={0}>
        <table className="audit-log__table">
          <caption className="sr-only">Audit events, newest first</caption>
          <thead>
            <tr>
              <th scope="col">When</th>
              <th scope="col">Person</th>
              <th scope="col">Action</th>
              <th scope="col">Record</th>
              <th scope="col">Details</th>
              <th scope="col">IP address</th>
            </tr>
          </thead>
          <tbody>
            {data && data.events.length === 0 && <tr><td colSpan={6}>No audit events match these filters.</td></tr>}
            {data?.events.map((event) => (
              <tr key={event.id}>
                <td><time dateTime={event.createdAt}>{when.format(new Date(event.createdAt))}</time></td>
                <td>{event.actor ? <>{event.actor.name} <span className="audit-log__role">({ROLE_LABELS[event.actor.role]})</span></> : NO_ACTOR}</td>
                <th scope="row">{actionLabel(event.action)}</th>
                <td>{entityLabel(event.entityType)}{event.entityId !== null ? ` #${event.entityId}` : ""}{event.entityName ? ` (${event.entityName})` : ""}</td>
                <td className="audit-log__details">{details(event.metadata)}</td>
                <td>{event.ipAddress ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <nav className="button-row audit-log__pages" aria-label="Audit log pages">
        <button type="button" className="button--secondary" disabled={loading || page <= 1} onClick={() => setPage(page - 1)}>Newer events</button>
        <span>Page {page} of {lastPage}</span>
        <button type="button" className="button--secondary" disabled={loading || page >= lastPage} onClick={() => setPage(page + 1)}>Older events</button>
      </nav>
    </section>
  );
}
