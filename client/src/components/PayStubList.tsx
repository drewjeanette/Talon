import { useEffect, useState } from "react";
import { api, ApiError } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { downloadBlob } from "../lib/work";

interface PayStub {
  id: number;
  regularHours: string;
  overtimeHours: string;
  totalHours: string;
  hourlyRate: string | null;
  grossPay: string;
  status: "DRAFT" | "FINALIZED" | "PAID";
  payPeriod: { startDate: string; endDate: string; payDate: string };
}

const date = (value: string) => new Date(value).toLocaleDateString();

/** The signed-in person's own pay stubs: a plain list to view or download. No review actions. */
export function PayStubList() {
  const { user } = useAuth();
  const isStudent = user?.role === "STUDENT";
  const isSupervisor = user?.role === "SUPERVISOR";
  const [stubs, setStubs] = useState<PayStub[]>([]);
  const [message, setMessage] = useState("");

  useEffect(() => {
    api.get<PayStub[]>("/payroll/my-stubs").then(setStubs).catch(() => setMessage("Could not load your pay stubs."));
  }, []);

  async function download(stub: PayStub) {
    try {
      const blob = await api.get<Blob>(`/payroll/stubs/${stub.id}/pdf`);
      downloadBlob(blob, `paystub-${stub.payPeriod.payDate.slice(0, 10)}.pdf`);
      setMessage(`Downloaded the pay stub for ${date(stub.payPeriod.payDate)}.`);
    } catch (error) {
      setMessage(error instanceof ApiError ? error.message : "Could not download the pay stub.");
    }
  }

  function downloadButton(stub: PayStub) {
    return <button type="button" className="pay-stubs__download" onClick={() => download(stub)} aria-label={`Download PDF of pay stub paid ${date(stub.payPeriod.payDate)}`}>Download PDF</button>;
  }

  return (
    <section aria-labelledby="paystubs-heading" className="card pay-stubs">
      <h2 id="paystubs-heading" tabIndex={-1}>My Pay Stubs</h2>
      {isStudent && (stubs.length ? (
        <ul className="student-pay-stubs" role="list" aria-label="Pay stub history">
          {stubs.map((stub) => (
            <li key={stub.id} className="student-pay-stubs__stub">
              <h3 className="student-pay-stubs__period">
                Pay period <span>{date(stub.payPeriod.startDate)} – {date(stub.payPeriod.endDate)}</span>
              </h3>
              <dl className="student-pay-stubs__summary">
                <div><dt>Pay date</dt><dd>{date(stub.payPeriod.payDate)}</dd></div>
                <div><dt>Rate</dt><dd>{stub.hourlyRate === null ? "Salary" : `$${stub.hourlyRate}`}</dd></div>
                <div><dt>Gross pay</dt><dd>{`$${stub.grossPay}`}</dd></div>
                <div><dt>Status</dt><dd className="student-pay-stubs__status">{stub.status.toLowerCase()}</dd></div>
              </dl>
              <div className="student-pay-stubs__footer">
                <dl className="student-pay-stubs__hours">
                  <div><dt>Regular hours</dt><dd>{stub.regularHours}</dd></div>
                  <div><dt>Overtime hours</dt><dd>{stub.overtimeHours}</dd></div>
                </dl>
                {downloadButton(stub)}
              </div>
            </li>
          ))}
        </ul>
      ) : <p>No pay stubs are available yet.</p>)}
      {isSupervisor && stubs.some(stub => stub.hourlyRate === null) && <p>Salary stubs show the originally recorded amounts.</p>}
      {!isStudent && <div className="table-scroll" role="region" aria-label="Pay stub history" tabIndex={0}>
        <table>
          <caption className="sr-only">Pay stub history</caption>
          <thead>
            <tr>
              <th scope="col">Pay period</th>
              <th scope="col">Pay date</th>
              <th scope="col">Rate</th>
              <th scope="col" className="numeric">Regular hrs</th>
              <th scope="col" className="numeric">Overtime hrs</th>
              <th scope="col" className="numeric">Gross pay</th>
              <th scope="col">Status</th>
              <th scope="col">Download</th>
            </tr>
          </thead>
          <tbody>
            {stubs.length === 0 && (
              <tr>
                <td colSpan={8}>No pay stubs are available yet.</td>
              </tr>
            )}
            {stubs.map((stub) => (
              <tr key={stub.id}>
                <td>{date(stub.payPeriod.startDate)} – {date(stub.payPeriod.endDate)}</td>
                <td>{date(stub.payPeriod.payDate)}</td>
                <td>{stub.hourlyRate === null ? "Salary" : isSupervisor ? `Hourly · $${stub.hourlyRate}/hr` : `$${stub.hourlyRate}`}</td>
                <td className="numeric">{stub.regularHours}</td>
                <td className="numeric">{stub.overtimeHours}</td>
                <td className="numeric">${stub.grossPay}</td>
                <td>{stub.status}</td>
                <td>{downloadButton(stub)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>}
      <p className="status-message" role="status" aria-live="polite">{message}</p>
    </section>
  );
}
