import { useState } from "react";
import { Field, TextInput, Button, inputCls } from "./UI";

export function CompanyForm({ initial, onSubmit, onClose }) {
  const [name, setName] = useState(initial?.name || "");
  const [location, setLocation] = useState(initial?.location || "");
  const [type, setType] = useState(initial?.type || "");
  const [customCycle, setCustomCycle] = useState(!!initial?.customCycle);
  const [cycleStartDay, setCycleStartDay] = useState(initial?.cycleStartDay || 25);
  const [cycleEndDay, setCycleEndDay] = useState(initial?.cycleEndDay || 26);
  const [cycleEndOffset, setCycleEndOffset] = useState(initial?.cycleEndOffset ?? 1);
  const [error, setError] = useState("");

  const handleSubmit = () => {
    if (!name.trim()) return setError("Company name is required.");
    const start = Number(cycleStartDay);
    const end = Number(cycleEndDay);
    if (customCycle && (!Number.isInteger(start) || start < 1 || start > 31)) return setError("Cycle start must be a day from 1 to 31.");
    if (customCycle && (!Number.isInteger(end) || end < 1 || end > 31)) return setError("Cycle end must be a day from 1 to 31.");
    onSubmit({
      name: name.trim(), location: location.trim(), type: type.trim(),
      customCycle, cycleStartDay: start, cycleEndDay: end, cycleEndOffset: Number(cycleEndOffset) || 0,
    });
    onClose();
  };

  return (
    <div>
      <Field label="Company Name"><TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Shree Balaji Dairy" /></Field>
      <Field label="Location"><TextInput value={location} onChange={(e) => setLocation(e.target.value)} placeholder="e.g. Akluj, Maharashtra" /></Field>
      <Field label="Business Type"><TextInput value={type} onChange={(e) => setType(e.target.value)} placeholder="e.g. Dairy & Distribution" /></Field>

      <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300 mb-4 cursor-pointer">
        <input type="checkbox" checked={customCycle} onChange={(e) => setCustomCycle(e.target.checked)} className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-indigo-600 dark:text-indigo-400 focus:ring-indigo-500" />
        Use a custom attendance cycle
      </label>
      {customCycle && (
        <div className="rounded-xl border border-indigo-100 dark:border-indigo-900 bg-indigo-50/50 dark:bg-indigo-950/50 p-3 mb-4 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Starts on day">
              <TextInput type="number" min="1" max="31" value={cycleStartDay} onChange={(e) => setCycleStartDay(e.target.value)} />
            </Field>
            <Field label="Ends on day">
              <TextInput type="number" min="1" max="31" value={cycleEndDay} onChange={(e) => setCycleEndDay(e.target.value)} />
            </Field>
          </div>
          <Field label="End date falls in">
            <select value={cycleEndOffset} onChange={(e) => setCycleEndOffset(e.target.value)} className={inputCls}>
              <option value={0}>Same month</option>
              <option value={1}>Next month</option>
            </select>
          </Field>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            Example: starts 25, ends 26, next month = 25 Dec 2026 → 26 Jan 2027. Cycles are labelled by their start month (Dec 2026) and drive attendance, salary, reports and locks.
          </p>
        </div>
      )}
      {error && <p className="text-xs text-rose-600 dark:text-rose-400 -mt-2 mb-4">{error}</p>}
      <div className="flex justify-end gap-2 mt-2">
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button onClick={handleSubmit}>{initial ? "Save Changes" : "Add Company"}</Button>
      </div>
    </div>
  );
}

export function EmployeeForm({ initial, companies, employees = [], defaultCompanyId, onSubmit, onClose }) {
  const [name, setName] = useState(initial?.name || "");
  const [companyId, setCompanyId] = useState(initial?.companyId || defaultCompanyId || companies[0]?.id || "");
  const [wage, setWage] = useState(initial?.dailyWage ?? "");
  const [ot, setOt] = useState(initial?.otRate ?? "");
  const [error, setError] = useState("");

  const normalize = (s) => (s || "").trim().toLowerCase().replace(/\s+/g, " ");
  const typed = normalize(name);
  const duplicates = typed.length >= 2 ? employees
    .filter((e) => {
      if (initial && e.id === initial.id) return false;
      const other = normalize(e.name);
      if (!other) return false;
      return other === typed || (typed.length >= 4 && (other.includes(typed) || typed.includes(other)));
    })
    .sort((a, b) => (normalize(b.name) === typed ? 1 : 0) - (normalize(a.name) === typed ? 1 : 0))
    .slice(0, 5) : [];

  const handleSubmit = () => {
    if (!name.trim() || !companyId) return setError("Employee name and company are required.");
    onSubmit({
      name: name.trim(), companyId,
      dailyWage: Number(wage) || 0, otRate: Number(ot) || 0,
    });
    onClose();
  };

  return (
    <div>
      <Field label="Employee Name"><TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Suresh Jadhav" /></Field>
      <Field label="Company">
        <select value={companyId} onChange={(e) => setCompanyId(e.target.value)} className={inputCls}>
          {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Daily Wage Rate (₹)"><TextInput type="number" min="0" value={wage} onChange={(e) => setWage(e.target.value)} placeholder="500" /></Field>
        <Field label="OT Rate / hr (₹)"><TextInput type="number" min="0" value={ot} onChange={(e) => setOt(e.target.value)} placeholder="60" /></Field>
      </div>
      {duplicates.length > 0 && (
        <div className="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950 p-3 mb-3">
          <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 mb-1.5">
            ⚠ Possible duplicate — {duplicates.length} existing employee{duplicates.length > 1 ? "s" : ""} with a similar name:
          </p>
          <ul className="space-y-1">
            {duplicates.map((e) => {
              const co = companies.find((c) => c.id === e.companyId);
              return (
                <li key={e.id} className="text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2">
                  <span className="font-medium">{e.name}{e.code ? <span className="text-amber-700 dark:text-amber-300"> ({e.code})</span> : null}</span>
                  <span className="text-amber-700 dark:text-amber-300 shrink-0">{co?.name || "Unknown company"}</span>
                </li>
              );
            })}
          </ul>
          <p className="text-[11px] text-amber-700 dark:text-amber-300 mt-2">Names may repeat legitimately. If this is a different person, continue; otherwise edit the existing employee.</p>
        </div>
      )}
      {error && <p className="text-xs text-rose-600 dark:text-rose-400 mb-4">{error}</p>}
      <div className="flex justify-end gap-2 mt-2">
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button onClick={handleSubmit}>{initial ? "Save Changes" : "Add Employee"}</Button>
      </div>
    </div>
  );
}

export function MonthlyRecordForm({ initial, onSubmit, onClose }) {
  const [presentDays, setPresentDays] = useState(initial?.presentDays ?? "");
  const [otHours, setOtHours] = useState(initial?.otHours ?? "");
  const handleSubmit = () => {
    onSubmit({ presentDays: Number(presentDays) || 0, otHours: Number(otHours) || 0 });
    onClose();
  };
  return (
    <div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Present Days"><TextInput type="number" min="0" max="31" value={presentDays} onChange={(e) => setPresentDays(e.target.value)} /></Field>
        <Field label="Overtime Hours"><TextInput type="number" min="0" value={otHours} onChange={(e) => setOtHours(e.target.value)} /></Field>
      </div>
      <div className="flex justify-end gap-2 mt-2">
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button onClick={handleSubmit}>Save Record</Button>
      </div>
    </div>
  );
}

export function AdvanceForm({ defaultDate, cycleRange, onSubmit, onClose }) {
  const [date, setDate] = useState(defaultDate);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const handleSubmit = () => {
    if (!date) return setError("Choose a date.");
    if (cycleRange && (date < cycleRange.start || date > cycleRange.end)) {
      return setError(`Choose a date within this cycle (${cycleRange.start} to ${cycleRange.end}).`);
    }
    if (!amount || Number(amount) <= 0) return setError("Enter a valid amount.");
    onSubmit({ date, amount: Number(amount), note: note.trim() || "Advance payment" });
    onClose();
  };
  return (
    <div>
      <Field label="Date"><TextInput type="date" value={date} min={cycleRange?.start} max={cycleRange?.end} onChange={(e) => setDate(e.target.value)} /></Field>
      <Field label="Amount (₹)"><TextInput type="number" min="1" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="500" /></Field>
      <Field label="Note"><TextInput value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Medical expense" /></Field>
      {error && <p className="text-xs text-rose-600 dark:text-rose-400 -mt-2 mb-4">{error}</p>}
      <div className="flex justify-end gap-2 mt-2">
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button onClick={handleSubmit}>Add Advance</Button>
      </div>
    </div>
  );
}

export function AdvanceDeductionForm({ initial = 0, available = 0, monthLabel, onSubmit, onClose }) {
  const [amount, setAmount] = useState(initial ? String(initial) : "");
  const [error, setError] = useState("");
  const handleSubmit = () => {
    const value = Number(amount);
    if (!amount || !Number.isFinite(value) || value < 0) return setError("Enter a valid amount (0 clears this cycle's deduction).");
    if (value > available) return setError(`Only ${available} is available for this cycle. Unused advance is carried forward automatically.`);
    onSubmit({ amount: value });
    onClose();
  };
  return (
    <div>
      <Field label={`Advance to use in ${monthLabel} (₹)`}>
        <TextInput type="number" min="0" max={available} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="e.g. 20000" />
      </Field>
      <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950 px-3 py-2.5 mb-4">
        <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
          Available in this cycle: <span className="font-semibold">{available}</span>. Only this amount is deducted from salary; the rest stays in the worker's advance balance for later cycles.
        </p>
      </div>
      {error && <p className="text-xs text-rose-600 dark:text-rose-400 -mt-2 mb-4">{error}</p>}
      <div className="flex justify-end gap-2 mt-2">
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button onClick={handleSubmit}>Save Advance Use</Button>
      </div>
    </div>
  );
}

export function PaymentForm({ defaultDate, onSubmit, onClose }) {
  const [date, setDate] = useState(defaultDate);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const handleSubmit = () => {
    if (!amount || Number(amount) <= 0) return setError("Enter a valid amount.");
    onSubmit({ date, amount: Number(amount), note: note.trim() || "Salary payment" });
    onClose();
  };
  return (
    <div>
      <Field label="Date"><TextInput type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      <Field label="Amount (₹)"><TextInput type="number" min="1" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="3000" /></Field>
      <Field label="Note"><TextInput value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Weekly payment" /></Field>
      {error && <p className="text-xs text-rose-600 dark:text-rose-400 -mt-2 mb-4">{error}</p>}
      <div className="flex justify-end gap-2 mt-2">
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button onClick={handleSubmit}>Add Payment</Button>
      </div>
    </div>
  );
}

/* ---------------------------- Phase 2 forms ---------------------------- */

export function HolidayForm({ initial, onSubmit, onClose }) {
  const [date, setDate] = useState(initial?.date || new Date().toISOString().slice(0, 10));
  const [label, setLabel] = useState(initial?.label || "");
  const [error, setError] = useState("");
  const handleSubmit = () => {
    if (!date) return setError("Choose a holiday date.");
    onSubmit({ date, label: label.trim() || "Holiday" });
    onClose();
  };
  return (
    <div>
      <Field label="Date"><TextInput type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      <Field label="Label"><TextInput value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Diwali" /></Field>
      {error && <p className="text-xs text-rose-600 dark:text-rose-400 -mt-2 mb-4">{error}</p>}
      <div className="flex justify-end gap-2 mt-2">
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button onClick={handleSubmit}>Add Holiday</Button>
      </div>
    </div>
  );
}

export function DeductionForm({ initial, onSubmit, onClose }) {
  const [amount, setAmount] = useState(initial ?? "");
  const [error, setError] = useState("");
  const handleSubmit = () => {
    if (Number(amount) < 0) return setError("Deduction cannot be negative.");
    onSubmit({ deduction: Number(amount) || 0 });
    onClose();
  };
  return (
    <div>
      <Field label="Deduction for this month (₹)">
        <TextInput type="number" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" />
      </Field>
      <p className="text-xs text-slate-400 -mt-2 mb-3">Deductions are subtracted after gross salary, before advances and payments.</p>
      {error && <p className="text-xs text-rose-600 dark:text-rose-400 -mt-2 mb-4">{error}</p>}
      <div className="flex justify-end gap-2 mt-2">
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button onClick={handleSubmit}>Save Deduction</Button>
      </div>
    </div>
  );
}

export function CorrectionRequestForm({ initial, entries = [], onSubmit, onClose }) {
  const [entityType, setEntityType] = useState(initial?.entityType || "attendance");
  const [date, setDate] = useState(initial?.day || initial?.date || new Date().toISOString().slice(0, 10));
  const [entryId, setEntryId] = useState(initial?.entityId || entries[0]?.id || "");
  const [status, setStatus] = useState(initial?.status || "present");
  const [otHours, setOtHours] = useState(initial?.otHours ?? "");
  const [lateMarks, setLateMarks] = useState(initial?.lateMarks ?? "");
  const [amount, setAmount] = useState(initial?.amount ?? "");
  const [note, setNote] = useState(initial?.note || "");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");

  const isAttendance = entityType === "attendance";

  const handleSubmit = () => {
    if (!reason.trim()) return setError("Explain why this correction is needed.");
    if (!isAttendance && !entryId) return setError("Select the entry to correct.");
    if (!isAttendance && (!amount || Number(amount) <= 0)) return setError("Enter a valid corrected amount.");

    const present = status === "present";
    const requestedValue = isAttendance
      ? {
          day: date, status,
          otHours: present ? Number(otHours) || 0 : 0,
          lateMarks: present ? Math.max(0, Math.floor(Number(lateMarks) || 0)) : 0,
          note: note.trim(),
        }
      : { date, amount: Number(amount), note: note.trim() };

    onSubmit({
      employeeId: initial.employeeId,
      month: initial.month,
      day: isAttendance ? date : null,
      entityType,
      entityId: isAttendance ? null : entryId,
      requestedValue,
      reason: reason.trim(),
    });
    onClose();
  };

  return (
    <div>
      <Field label="What needs correcting?">
        <select value={entityType} onChange={(e) => setEntityType(e.target.value)} className={inputCls}>
          <option value="attendance">Attendance day</option>
          <option value="advance">Advance</option>
          <option value="payment">Payment</option>
        </select>
      </Field>
      {isAttendance ? (
        <>
          <Field label="Date"><TextInput type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Correct status">
              <select
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  if (e.target.value !== "present") { setOtHours(""); setLateMarks(""); }
                }}
                className={inputCls}
              >
                <option value="present">Present</option>
                <option value="absent">Absent</option>
              </select>
            </Field>
            <Field label="Correct OT hours">
              <TextInput type="number" min="0" step="0.5" disabled={status !== "present"} value={status === "present" ? otHours : ""} onChange={(e) => setOtHours(e.target.value)} placeholder="0" />
            </Field>
          </div>
          <Field label="Correct late marks">
            <TextInput type="number" min="0" step="1" disabled={status !== "present"} value={status === "present" ? lateMarks : ""} onChange={(e) => setLateMarks(e.target.value)} placeholder="0" />
          </Field>
        </>
      ) : (
        <>
          <Field label="Entry">
            <select value={entryId} onChange={(e) => setEntryId(e.target.value)} className={inputCls}>
              <option value="">Select an entry…</option>
              {entries.map((entry) => <option key={entry.id} value={entry.id}>{entry.date} · ₹{entry.amount} · {entry.note}</option>)}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Correct date"><TextInput type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
            <Field label="Correct amount (₹)"><TextInput type="number" min="1" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="500" /></Field>
          </div>
        </>
      )}
      <Field label="Correct note"><TextInput value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" /></Field>
      <Field label="Why? (sent to the owner)">
        <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} placeholder="e.g. Worker was present, I entered the wrong date" className={inputCls} />
      </Field>
      {error && <p className="text-xs text-rose-600 dark:text-rose-400 -mt-2 mb-4">{error}</p>}
      <div className="flex justify-end gap-2 mt-2">
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button onClick={handleSubmit}>Send Request</Button>
      </div>
    </div>
  );
}
