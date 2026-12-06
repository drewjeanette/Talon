import { useEffect, useState } from "react";
import { api, ApiError } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { downloadBlob } from "../lib/work";
import { ToolTableCell } from "./ToolTableCell";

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

  return (
    <section aria-labelledby="paystubs-heading" className="card pay-stubs">
      <h2 id="paystubs-heading" tabIndex={-1}>My Pay Stubs</h2>
      {isSupervisor && stubs.some(stub => stub.hourlyRate === null) && <p>Salary stubs show the originally recorded amounts.</p>}
      <div className={user?.role === "STUDENT" ? "table-scroll" : "tool-table"} role="region" aria-label="Pay stub history" tabIndex={user?.role === "STUDENT" ? 0 : undefined}>
        <table role="table">
          <caption className="sr-only">Pay stub history</caption>
          <thead role="rowgroup">
            <tr role="row">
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
          <tbody role="rowgroup">
            {stubs.length === 0 && (
              <tr role="row">
                <td role="cell" colSpan={8}>No pay stubs are available yet.</td>
              </tr>
            )}
            {stubs.map((stub) => (
              <tr role="row" key={stub.id}>
                <ToolTableCell label="Pay period">{date(stub.payPeriod.startDate)} – {date(stub.payPeriod.endDate)}</ToolTableCell>
                <ToolTableCell label="Pay date">{date(stub.payPeriod.payDate)}</ToolTableCell>
                <ToolTableCell label="Rate">{stub.hourlyRate === null ? "Salary" : isSupervisor ? `Hourly · $${stub.hourlyRate}/hr` : `$${stub.hourlyRate}`}</ToolTableCell>
                <ToolTableCell label="Regular hours" className="numeric">{stub.regularHours}</ToolTableCell>
                <ToolTableCell label="Overtime hours" className="numeric">{stub.overtimeHours}</ToolTableCell>
                <ToolTableCell label="Gross pay" className="numeric">${stub.grossPay}</ToolTableCell>
                <ToolTableCell label="Status">{stub.status}</ToolTableCell>
                <ToolTableCell label="Download" className="tool-table__full">
                  <button type="button" className="pay-stubs__download" onClick={() => download(stub)} aria-label={`Download PDF of pay stub paid ${date(stub.payPeriod.payDate)}`}>Download PDF</button>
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
