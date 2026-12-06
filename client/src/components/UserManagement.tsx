import { useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError } from "../api/client";
import { displayName } from "../lib/nameSearch";
import { PersonSearch } from "./PersonSearch";
import { StudentReports } from "./StudentReports";
import { useAuth } from "../context/AuthContext";
import { ToolTableCell } from "./ToolTableCell";

interface OrgUser {
  id: number;
  email: string;
  firstName: string;
  lastName: string;
  preferredName: string | null;
  role: "STUDENT" | "SUPERVISOR" | "ADMIN";
  payType: "BIWEEKLY" | "MONTHLY";
  hourlyRate: string | null;
  isActive: boolean;
  department: { id: number; name: string; code: string } | null;
  chargeAccount: { id: number; code: string; name: string } | null;
  supervisors: { id: number; name: string }[];
  jobs: { id: number; title: string; chargeAccount: { id: number; code: string; name: string } | null }[];
}

interface Department {
  id: number;
  code: string;
  name: string;
  isActive: boolean;
  college: { id: number; name: string } | null;
}

interface ChargeAccount {
  id: number;
  code: string;
  name: string;
  isActive: boolean;
}

interface EditDraft {
  preferredName: string;
  departmentId: string;
  supervisorIds: number[];
  hourlyRate: string;
}

function usesHourlyRate(role: OrgUser["role"], payType: OrgUser["payType"]) {
  return role !== "ADMIN" || payType === "BIWEEKLY";
}

export function UserManagement() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<OrgUser[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [accounts, setAccounts] = useState<ChargeAccount[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [filter, setFilter] = useState<number[]>([]);
  const [comparing, setComparing] = useState(false);
  const [reportStudentIds, setReportStudentIds] = useState<number[]>([]);

  const [email, setEmail] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [preferredName, setPreferredName] = useState("");
  const [role, setRole] = useState<"STUDENT" | "SUPERVISOR" | "ADMIN">("STUDENT");
  const [payType, setPayType] = useState<"BIWEEKLY" | "MONTHLY">("BIWEEKLY");
  const [departmentId, setDepartmentId] = useState("");
  const [chargeAccountId, setChargeAccountId] = useState("");
  const [supervisorIds, setSupervisorIds] = useState<number[]>([]);
  const [rate, setRate] = useState("");
  const isHourly = usesHourlyRate(role, payType);
  const [jobTitle, setJobTitle] = useState("");
  const [newJob, setNewJob] = useState({ title: "", chargeAccountId: "" });

  const [editingId, setEditingId] = useState<number | null>(null);
  const [draft, setDraft] = useState<EditDraft | null>(null);
  const [changingStatus, setChangingStatus] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const removeButtonRef = useRef<HTMLButtonElement>(null);

  async function load() {
    const [u, d, a] = await Promise.all([
      api.get<OrgUser[]>("/users"),
      api.get<Department[]>("/org/departments"),
      api.get<ChargeAccount[]>("/org/charge-accounts"),
    ]);
    setUsers(u);
    setDepartments(d);
    setAccounts(a);
  }

  useEffect(() => {
    load().catch(() => setMessage("Could not load users."));
  }, []);

  const people = useMemo(() => users.map((user) => ({ ...user, detail: [user.role.toLowerCase(), user.department?.name].filter(Boolean).join(" · ") })), [users]);
  const supervisorChoices = useMemo(() => people.filter((user) => user.isActive && user.role !== "STUDENT"), [people]);
  const studentChoices = people.filter((user) => user.role === "STUDENT");
  const activeDepartments = departments.filter((d) => d.isActive);
  const activeAccounts = accounts.filter((a) => a.isActive);
  const shown = filter.length ? users.filter((user) => filter.includes(user.id)) : users;

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    try {
      const payload: Record<string, unknown> = {
        email,
        firstName,
        lastName,
        preferredName: preferredName.trim() || undefined,
        role,
        payType,
        departmentId: departmentId ? Number(departmentId) : undefined,
        chargeAccountId: chargeAccountId ? Number(chargeAccountId) : undefined,
        jobTitle: role === "STUDENT" && jobTitle.trim() ? jobTitle.trim() : undefined,
        supervisorIds: role === "STUDENT" ? supervisorIds : undefined,
      };
      if (isHourly) payload.hourlyRate = Number(rate);
      else payload.annualSalary = Number(rate);

      const result = await api.post<{ email: string; tempPassword: string }>("/users", payload);
      setMessage(`Created ${result.email}. Temporary password: ${result.tempPassword} (share securely, one time only)`);
      setEmail("");
      setFirstName("");
      setLastName("");
      setPreferredName("");
      setRate("");
      setSupervisorIds([]);
      setJobTitle("");
      await load();
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : "Could not create user.");
    }
  }

  function startEdit(user: OrgUser) {
    setConfirmRemove(false);
    setEditingId(user.id);
    setDraft({
      preferredName: user.preferredName ?? "",
      departmentId: user.department ? String(user.department.id) : "",
      supervisorIds: user.supervisors.map((supervisor) => supervisor.id),
      hourlyRate: user.hourlyRate ?? "",
    });
    setNewJob({ title: "", chargeAccountId: "" });
    setMessage(null);
  }

  async function addJob(user: OrgUser) {
    if (!newJob.title.trim()) {
      setMessage("Enter a job title.");
      return;
    }
    try {
      await api.post(`/users/${user.id}/jobs`, { title: newJob.title.trim(), chargeAccountId: newJob.chargeAccountId ? Number(newJob.chargeAccountId) : null });
      setMessage(`Added ${newJob.title.trim()} for ${displayName(user)}.`);
      setNewJob({ title: "", chargeAccountId: "" });
      await load();
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : "Could not add the job.");
    }
  }

  async function endJob(user: OrgUser, job: OrgUser["jobs"][number]) {
    try {
      await api.patch(`/users/${user.id}/jobs/${job.id}`, { isActive: false });
      setMessage(`Ended ${job.title} for ${displayName(user)}. Past shifts keep it.`);
      await load();
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : "Could not end the job.");
    }
  }

  async function saveEdit(user: OrgUser) {
    if (!draft) return;
    setMessage(null);
    try {
      await api.patch(`/users/${user.id}`, {
        preferredName: draft.preferredName.trim() || null,
        departmentId: draft.departmentId ? Number(draft.departmentId) : null,
        ...(user.role === "STUDENT" ? { supervisorIds: draft.supervisorIds } : {}),
        ...(user.role === "SUPERVISOR" && draft.hourlyRate && draft.hourlyRate !== user.hourlyRate
          ? { hourlyRate: Number(draft.hourlyRate) } : {}),
      });
      setMessage(`Saved changes for ${displayName({ ...user, preferredName: draft.preferredName })}.`);
      setEditingId(null);
      setDraft(null);
      await load();
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : "Could not save the changes.");
    }
  }

  async function changeActiveStatus(user: OrgUser) {
    if (changingStatus) return;
    setChangingStatus(true);
    setMessage(null);
    try {
      await api.patch(`/users/${user.id}/${user.isActive ? "deactivate" : "reactivate"}`);
      setMessage(`${user.isActive ? "Deactivated" : "Reactivated"} ${displayName(user)}.`);
      await load();
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : "Could not change the user's active status.");
    } finally {
      setChangingStatus(false);
    }
  }

  async function removeUser(user: OrgUser) {
    if (changingStatus) return;
    setChangingStatus(true);
    setMessage(null);
    try {
      await api.delete(`/users/${user.id}`);
      setUsers((current) => current.filter((person) => person.id !== user.id));
      setFilter((current) => current.filter((id) => id !== user.id));
      setReportStudentIds((current) => current.filter((id) => id !== user.id));
      setEditingId(null);
      setDraft(null);
      setConfirmRemove(false);
      setMessage(`Removed ${displayName(user)}.`);
      searchRef.current?.querySelector<HTMLInputElement>("input")?.focus();
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : "Could not remove the user.");
    } finally {
      setChangingStatus(false);
    }
  }

  const departmentOptions = (
    <>
      <option value="">None</option>
      {activeDepartments.map((d) => (
        <option key={d.id} value={d.id}>
          {d.code} - {d.name}
          {d.college ? ` (${d.college.name})` : ""}
        </option>
      ))}
    </>
  );
  const accountOptions = (
    <>
      <option value="">None</option>
      {activeAccounts.map((a) => <option key={a.id} value={a.id}>{a.code} - {a.name}</option>)}
    </>
  );

  return (
    <section aria-labelledby="users-heading" className="card user-management">
      <h2 id="users-heading">User Management</h2>
      <button type="button" aria-expanded={comparing} aria-controls="student-reports" onClick={() => setComparing(!comparing)}>
        {comparing ? "Back to user list" : "Student Reports"}
      </button>
      <div id="student-reports" hidden={!comparing}>
        {comparing && <StudentReports students={studentChoices} selected={reportStudentIds} onChange={setReportStudentIds} />}
      </div>
      <div hidden={comparing}>
      <form onSubmit={handleCreate} className="form-row-group user-management__form">
        <div className="form-row">
          <label htmlFor="new-email">Email</label>
          <input id="new-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        <div className="form-row">
          <label htmlFor="new-first">First name</label>
          <input id="new-first" value={firstName} onChange={(e) => setFirstName(e.target.value)} required />
        </div>
        <div className="form-row">
          <label htmlFor="new-preferred">Preferred name (optional)</label>
          <input id="new-preferred" value={preferredName} onChange={(e) => setPreferredName(e.target.value)} maxLength={60} placeholder="e.g. Sophie" />
        </div>
        <div className="form-row">
          <label htmlFor="new-last">Last name</label>
          <input id="new-last" value={lastName} onChange={(e) => setLastName(e.target.value)} required />
        </div>
        <div className="form-row">
          <label htmlFor="new-role">Role</label>
          <select id="new-role" value={role} onChange={(e) => {
            const nextRole = e.target.value as typeof role;
            if (usesHourlyRate(nextRole, payType) !== isHourly) setRate("");
            setRole(nextRole);
          }}>
            <option value="STUDENT">Student</option>
            <option value="SUPERVISOR">Supervisor</option>
            <option value="ADMIN">Admin</option>
          </select>
        </div>
        <div className="form-row">
          <label htmlFor="new-paytype">Pay type</label>
          <select id="new-paytype" value={payType} onChange={(e) => {
            const nextPayType = e.target.value as typeof payType;
            if (usesHourlyRate(role, nextPayType) !== isHourly) setRate("");
            setPayType(nextPayType);
          }}>
            <option value="BIWEEKLY">Biweekly (hourly)</option>
            <option value="MONTHLY">{role !== "ADMIN" ? "Monthly (hourly)" : "Monthly (salary)"}</option>
          </select>
        </div>
        <div className="form-row">
          <label htmlFor="new-dept">Home department</label>
          <select id="new-dept" value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>{departmentOptions}</select>
        </div>
        {role === "STUDENT" && (
          <div className="form-row">
            <label htmlFor="new-job-title">Job title</label>
            <input id="new-job-title" value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} maxLength={80} placeholder="e.g. Lab Assistant" />
          </div>
        )}
        <div className="form-row">
          <label htmlFor="new-account">Charge account (index)</label>
          <select id="new-account" value={chargeAccountId} onChange={(e) => setChargeAccountId(e.target.value)}>{accountOptions}</select>
        </div>
        <div className="form-row">
          <label htmlFor="new-rate">{isHourly ? "Starting hourly rate ($)" : "Annual salary ($)"}</label>
          <input id="new-rate" type="number" min="0" step="0.01" value={rate} onChange={(e) => setRate(e.target.value)} required />
        </div>
        {role === "STUDENT" && (
          <div className="user-management__supervisors">
            <PersonSearch label="Supervisors" people={supervisorChoices} value={supervisorIds} onChange={setSupervisorIds} multiple hint="Any of them can approve this student's time." />
          </div>
        )}
        <button type="submit">Create user</button>
      </form>
      <p className="form-help">Change hourly rates later in Time Entry Approvals → Student Hourly Pay Rates.</p>

      <div className="user-management__search" ref={searchRef}>
        <PersonSearch label="Find people" people={people} value={filter} onChange={setFilter} multiple />
      </div>

      <div className="tool-table" role="region" aria-label="All users">
        <table role="table">
          <caption className="sr-only">All users</caption>
          <thead role="rowgroup">
            <tr role="row">
              <th scope="col">Name</th>
              <th scope="col">Email</th>
              <th scope="col">Role</th>
              <th scope="col">Home department</th>
              <th scope="col">Title</th>
              <th scope="col">Supervisors</th>
              <th scope="col">Active</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {shown.map((u) => editingId === u.id && draft ? (
              <tr role="row" key={u.id} className="user-management__editing">
                <th scope="row" role="rowheader">{displayName(u)}</th>
                <td role="cell" colSpan={7}>
                  <div className="user-management__edit">
                    <div className="form-row">
                      <label htmlFor={`edit-preferred-${u.id}`}>Preferred name</label>
                      <input id={`edit-preferred-${u.id}`} value={draft.preferredName} maxLength={60} onChange={(e) => setDraft({ ...draft, preferredName: e.target.value })} />
                    </div>
                    <div className="form-row">
                      <label htmlFor={`edit-dept-${u.id}`}>Home department</label>
                      <select id={`edit-dept-${u.id}`} value={draft.departmentId} onChange={(e) => setDraft({ ...draft, departmentId: e.target.value })}>{departmentOptions}</select>
                    </div>
                    {u.role === "SUPERVISOR" && <div className="form-row">
                      <label htmlFor={`edit-rate-${u.id}`}>Hourly rate ($)</label>
                      <input id={`edit-rate-${u.id}`} type="number" min="0.01" max="1000" step="0.01" value={draft.hourlyRate}
                        onChange={(e) => setDraft({ ...draft, hourlyRate: e.target.value })} />
                      {!u.hourlyRate && <p className="form-help">Set the approved hourly rate before generating this supervisor’s payroll.</p>}
                    </div>}
                    {u.role === "STUDENT" && (
                      <fieldset className="user-management__jobs">
                        <legend>Jobs</legend>
                        <p className="form-help">With two or more jobs, the student picks one each time they clock in.</p>
                        <ul>
                          {u.jobs.map((job) => (
                            <li key={job.id}>
                              <span><strong>{job.title}</strong> · {job.chargeAccount ? `${job.chargeAccount.code} – ${job.chargeAccount.name}` : "No charge account"}</span>
                              <button type="button" className="button--secondary" onClick={() => endJob(u, job)} aria-label={`End job ${job.title}`}>End job</button>
                            </li>
                          ))}
                          {u.jobs.length === 0 && <li>No current jobs.</li>}
                        </ul>
                        <div className="user-management__new-job">
                          <div className="form-row">
                            <label htmlFor={`new-job-title-${u.id}`}>New job title</label>
                            <input id={`new-job-title-${u.id}`} value={newJob.title} maxLength={80} onChange={(e) => setNewJob({ ...newJob, title: e.target.value })} />
                          </div>
                          <div className="form-row">
                            <label htmlFor={`new-job-account-${u.id}`}>New job charge account</label>
                            <select id={`new-job-account-${u.id}`} value={newJob.chargeAccountId} onChange={(e) => setNewJob({ ...newJob, chargeAccountId: e.target.value })}>{accountOptions}</select>
                          </div>
                          <button type="button" onClick={() => addJob(u)}>Add job</button>
                        </div>
                      </fieldset>
                    )}
                    {u.role === "STUDENT" && (
                      <PersonSearch label="Supervisors" people={supervisorChoices} value={draft.supervisorIds} onChange={(ids) => setDraft({ ...draft, supervisorIds: ids })} multiple />
                    )}
                    <div className="button-row">
                      <button type="button" disabled={changingStatus} onClick={() => saveEdit(u)}>Save changes</button>
                      <button type="button" disabled={changingStatus} className="button--secondary" onClick={() => { setEditingId(null); setDraft(null); }}>Cancel</button>
                    </div>
                    <fieldset className="user-management__account-actions">
                      <legend>Account access</legend>
                      <p>{u.isActive ? "Active. Deactivating prevents sign-in and keeps payroll history." : "Inactive. Reactivating allows this user to sign in again."}</p>
                      {u.id === currentUser?.id && <p>You cannot deactivate or remove your own account.</p>}
                      <div className="button-row">
                        <button type="button" className={u.isActive ? "button--danger" : "button--secondary"}
                          disabled={changingStatus || u.id === currentUser?.id} onClick={() => changeActiveStatus(u)}>
                          {u.isActive ? "Deactivate" : "Reactivate"}
                        </button>
                        <button type="button" ref={removeButtonRef} className="button--danger" disabled={changingStatus || u.id === currentUser?.id}
                          aria-expanded={confirmRemove} aria-controls={`remove-user-${u.id}`} onClick={() => setConfirmRemove(true)}>Remove</button>
                      </div>
                      <div id={`remove-user-${u.id}`} hidden={!confirmRemove}>
                        <p>Permanently remove {displayName(u)}? This cannot be undone. Accounts with payroll or administrative history cannot be removed.</p>
                        <div className="button-row">
                          <button type="button" className="button--danger" disabled={changingStatus} onClick={() => removeUser(u)}>Permanently remove</button>
                          <button type="button" className="button--secondary" disabled={changingStatus} onClick={() => { setConfirmRemove(false); removeButtonRef.current?.focus(); }}>Cancel removal</button>
                        </div>
                      </div>
                    </fieldset>
                  </div>
                </td>
              </tr>
            ) : (
              <tr role="row" key={u.id}>
                <th scope="row" role="rowheader">{displayName(u)}</th>
                <ToolTableCell label="Email">{u.email}</ToolTableCell>
                <ToolTableCell label="Role">{u.role}</ToolTableCell>
                <ToolTableCell label="Home department">{u.department?.name ?? "—"}</ToolTableCell>
                <ToolTableCell label="Title">{u.role === "STUDENT" && u.jobs.length
                  ? u.jobs.map((job) => <span key={job.id} className="user-management__job">{job.title}{job.chargeAccount ? ` (${job.chargeAccount.code})` : ""}</span>)
                  : <span title={u.chargeAccount?.name}>{u.chargeAccount?.code ?? "—"}</span>}</ToolTableCell>
                <ToolTableCell label="Supervisors">{u.role === "STUDENT" ? (u.supervisors.map((s) => s.name).join(", ") || "None assigned") : "—"}</ToolTableCell>
                <ToolTableCell label="Active">{u.isActive ? "Yes" : "No"}</ToolTableCell>
                <ToolTableCell label="Actions" className="tool-table__full">
                  <div className="button-row">
                    <button type="button" onClick={() => startEdit(u)} aria-label={`Edit ${displayName(u)}`}>Edit</button>
                  </div>
                </ToolTableCell>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </div>
      <p role="status" aria-live="polite" className="status-message">
        {message}
      </p>
    </section>
  );
}
