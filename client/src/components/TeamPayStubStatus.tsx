import { useEffect, useMemo, useState } from "react";
import { api, ApiError } from "../api/client";
import { payPeriodLabel } from "../lib/timecards";
import { downloadBlob, notifyWorkChanged } from "../lib/work";
import { PersonSearch } from "./PersonSearch";
import { ToolTableCell } from "./ToolTableCell";

interface TeamStub {
  id: number;
  employeeId: number;
  employeeName: string;
  firstName: string;
  lastName: string;
  preferredName: string | null;
  department: string | null;
  chargeAccount: string | null;
  hourlyRate: string | null;
  regularHours: string;
  overtimeHours: string;
  totalHours: string;
  regularPay: string;
  overtimePay: string;
  grossPay: string;
  status: "DRAFT" | "FINALIZED" | "PAID";
  reviewStatus: "PENDING" | "APPROVED" | "REJECTED";
  reviewedBy: string | null;
  reviewReason: string | null;
  flag: { note: string; open: boolean; flaggedBy: string | null; resolution: string | null } | null;
  payPeriod: { id: number; type: "BIWEEKLY" | "MONTHLY"; startDate: string; endDate: string; payDate: string };
}

type Form = { kind: "reject" | "resolve"; id: number } | null;

const FORM_COPY = {
  reject: { label: "Reason for rejection", submit: "Submit rejection", placeholder: "Explain what needs to be corrected." },
  resolve: { label: "Answer", submit: "Mark answered", placeholder: "Explain what was found or fixed." },
} as const;

const date = (value: string) => new Date(value).toLocaleDateString();

/** Student pay stubs for individual review. */
export function TeamPayStubStatus() {
  const [stubs, setStubs] = useState<TeamStub[]>([]);
  const [periods, setPeriods] = useState<TeamStub["payPeriod"][]>([]);
  const [message, setMessage] = useState("");
  const [form, setForm] = useState<Form>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [people, setPeople] = useState<number[]>([]);
  const [periodId, setPeriodId] = useState("");
  const [showDone, setShowDone] = useState(false);

  async function load() {
    setStubs(await api.get<TeamStub[]>("/payroll/team-stubs"));
  }

  useEffect(() => {
    load().catch(() => setMessage("Could not load student pay stubs."));
    api.get<TeamStub["payPeriod"][]>("/payroll/periods").then(setPeriods)
      .catch(() => setMessage("Could not load pay periods."));
  }, []);

  const students = useMemo(() => {
    const map = new Map<number, { id: number; firstName: string; lastName: string; preferredName: string | null; detail: string | null }>();
    for (const stub of stubs) map.set(stub.employeeId, { id: stub.employeeId, firstName: stub.firstName, lastName: stub.lastName, preferredName: stub.preferredName, detail: stub.department });
    return [...map.values()];
  }, [stubs]);
  const shown = stubs.filter((stub) =>
    (showDone || stub.reviewStatus === "PENDING" || stub.flag?.open) &&
    (!people.length || people.includes(stub.employeeId)) &&
    (!periodId || stub.payPeriod.id === Number(periodId))
  );

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    setMessage("");
    try {
      await action();
      setForm(null);
      setText("");
      await load();
      notifyWorkChanged();
      setMessage(success);
    } catch (error) {
      setMessage(error instanceof ApiError ? error.message : "Could not save the pay stub review.");
    } finally {
      setBusy(false);
    }
  }

  function approve(stub: TeamStub) {
    return run(() => api.patch(`/payroll/team-stubs/${stub.id}/review`, { status: "APPROVED" }), `Approved the pay stub for ${stub.employeeName}.`);
  }

  function submitForm(stub: TeamStub) {
    if (!form) return;
    if (text.trim().length < 3) {
      setMessage(`${FORM_COPY[form.kind].label} needs at least a few words.`);
      return;
    }
    const body = text.trim();
    if (form.kind === "reject") return run(() => api.patch(`/payroll/team-stubs/${stub.id}/review`, { status: "REJECTED", reason: body }), `Rejected the pay stub for ${stub.employeeName}.`);
    return run(() => api.post(`/payroll/stubs/${stub.id}/resolve-flag`, { resolution: body }), `Marked the question on ${stub.employeeName}'s pay stub as answered.`);
  }

  async function downloadPdf(stub: TeamStub) {
    try {
      const blob = await api.get<Blob>(`/payroll/stubs/${stub.id}/pdf`);
      downloadBlob(blob, `paystub-${stub.lastName.toLowerCase()}-${stub.payPeriod.payDate.slice(0, 10)}.pdf`);
      setMessage(`Downloaded ${stub.employeeName}'s pay stub.`);
    } catch (error) {
      setMessage(error instanceof ApiError ? error.message : "Could not download the pay stub.");
    }
  }

  function openForm(kind: NonNullable<Form>["kind"], id: number) {
    setForm({ kind, id });
    setText("");
    setMessage("");
  }

  return (
    <section className="card team-pay-stubs" aria-labelledby="team-paystubs-heading">
      <h2 id="team-paystubs-heading" tabIndex={-1}>Student Pay Stub Review</h2>
      <div className="stub-review__filters">
        <PersonSearch label="Students" people={students} value={people} onChange={setPeople} multiple />
        <div className="form-row">
          <label htmlFor="stub-review-period">Pay period</label>
          <select id="stub-review-period" value={periodId} onChange={(event) => setPeriodId(event.target.value)}>
            <option value="">All pay periods</option>
            {periods.map((period) => <option key={period.id} value={period.id}>{payPeriodLabel(period)}</option>)}
          </select>
        </div>
        <label className="stub-review__toggle"><input type="checkbox" checked={showDone} onChange={(event) => setShowDone(event.target.checked)} /> Show reviewed stubs</label>
      </div>
      <div className="tool-table" role="region" aria-label="Student pay stub review">
        <table role="table">
          <caption className="sr-only">Student pay stubs</caption>
          <thead role="rowgroup">
            <tr role="row">
              <th scope="col">Student</th>
              <th scope="col">Pay period</th>
              <th scope="col">Rate</th>
              <th scope="col" className="numeric">Reg hrs</th>
              <th scope="col" className="numeric">Reg pay</th>
              <th scope="col" className="numeric">OT hrs</th>
              <th scope="col" className="numeric">OT pay</th>
              <th scope="col" className="numeric">Gross pay</th>
              <th scope="col">Review</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {shown.length === 0 && <tr role="row"><td role="cell" colSpan={10}>No student pay stubs match the selected filters.</td></tr>}
            {shown.map((stub) => (
              <tr role="row" key={stub.id}>
                <th scope="row" role="rowheader">
                  {stub.employeeName}
                  <small className="stub-review__meta">{[stub.department, stub.chargeAccount].filter(Boolean).join(" · ")}</small>
                  {stub.flag && (
                    <small className={`stub-flag${stub.flag.open ? " stub-flag--open" : ""}`}>
                      <strong>{stub.flag.open ? "Question" : "Answered"}{stub.flag.flaggedBy ? ` from ${stub.flag.flaggedBy}` : ""}:</strong> {stub.flag.note}
                      {stub.flag.resolution && <> <strong>Answer:</strong> {stub.flag.resolution}</>}
                    </small>
                  )}
                </th>
                <ToolTableCell label="Pay period">{date(stub.payPeriod.startDate)} – {date(stub.payPeriod.endDate)}<small className="stub-review__meta">Pay date {date(stub.payPeriod.payDate)}</small></ToolTableCell>
                <ToolTableCell label="Rate">{stub.hourlyRate === null ? "Salary" : `$${stub.hourlyRate}`}</ToolTableCell>
                <ToolTableCell label="Regular hours" className="numeric">{stub.regularHours}</ToolTableCell>
                <ToolTableCell label="Regular pay" className="numeric">${stub.regularPay}</ToolTableCell>
                <ToolTableCell label="Overtime hours" className="numeric">{stub.overtimeHours}</ToolTableCell>
                <ToolTableCell label="Overtime pay" className="numeric">${stub.overtimePay}</ToolTableCell>
                <ToolTableCell label="Gross pay" className="numeric">${stub.grossPay}</ToolTableCell>
                <ToolTableCell label="Review" className="review-status">
                  <strong className={`decision ${stub.reviewStatus === "APPROVED" ? "approved" : stub.reviewStatus === "REJECTED" ? "rejected" : ""}`}>{stub.reviewStatus}</strong>
                  {stub.reviewedBy && <small className="stub-review-reason">by <span className="talon-action-signature">{stub.reviewedBy}</span></small>}
                  {stub.reviewReason && <small className="stub-review-reason">{stub.reviewReason}</small>}
                </ToolTableCell>
                <ToolTableCell label="Actions" className="tool-table__full">
                  <div className="button-row stub-review__actions">
                    {stub.reviewStatus === "PENDING" && <>
                      <button type="button" className="approval-queue__approve" disabled={busy} onClick={() => approve(stub)} aria-label={`Approve pay stub for ${stub.employeeName}`}>Approve</button>
                      <button type="button" className="button--danger" disabled={busy} onClick={() => openForm("reject", stub.id)} aria-label={`Reject pay stub for ${stub.employeeName}`}>Reject</button>
                    </>}
                    {stub.flag?.open && <button type="button" className="button--secondary" disabled={busy} onClick={() => openForm("resolve", stub.id)} aria-label={`Answer question on ${stub.employeeName}'s pay stub`}>Answer question</button>}
                    <button type="button" className="button--secondary" onClick={() => downloadPdf(stub)} aria-label={`Download PDF of ${stub.employeeName}'s pay stub`}>PDF</button>
                  </div>
                  {form?.id === stub.id && (
                    <div className="stub-rejection-form">
                      <label htmlFor={`stub-form-${stub.id}`}>{FORM_COPY[form.kind].label}</label>
                      <textarea id={`stub-form-${stub.id}`} value={text} maxLength={500} autoFocus onChange={(event) => setText(event.target.value)} placeholder={FORM_COPY[form.kind].placeholder} />
                      <div className="button-row">
                        <button type="button" className={form.kind === "reject" ? "button--danger" : undefined} disabled={busy} onClick={() => submitForm(stub)}>{FORM_COPY[form.kind].submit}</button>
                        <button type="button" className="button--secondary" onClick={() => setForm(null)}>Cancel</button>
                      </div>
                    </div>
                  )}
                </ToolTableCell>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="status-message" role="status" aria-live="polite">{message}</p>
    </section>
  );
}
