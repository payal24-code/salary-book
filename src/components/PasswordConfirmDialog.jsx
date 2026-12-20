import { useState } from "react";
import { useAuth } from "../lib/AuthContext";
import { Button, Field, Modal, TextInput } from "./UI";

/**
 * Final gate for a permanent delete. We re-enter the owner's password and
 * recommend archiving instead, because a delete removes all salary history.
 */
export default function PasswordConfirmDialog({
  open,
  name,
  onCancel,
  onConfirm,
  title = "Confirm permanent delete",
  description,
  warning,
  confirmLabel = "Delete permanently",
  wrongPasswordHint = "Incorrect password. Try again, or archive the employee instead.",
}) {
  const { verifyPassword } = useAuth();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);

  if (!open) return null;

  const handleCancel = () => {
    setPassword("");
    setError("");
    onCancel();
  };

  const handleConfirm = async () => {
    if (!password) {
      setError("Enter your account password to continue.");
      return;
    }
    setChecking(true);
    setError("");
    const ok = await verifyPassword(password);
    setChecking(false);
    if (!ok) {
      setError(wrongPasswordHint);
      return;
    }
    setPassword("");
    setError("");
    onConfirm();
  };

  return (
    <Modal open={open} onClose={handleCancel} title={title}>
      <p className="text-sm text-slate-600 dark:text-slate-300 mb-3">
        {description || (
          <>
            You are about to permanently delete <span className="font-semibold text-slate-800 dark:text-slate-100">{name}</span> and all of their attendance, advance and payment history. This cannot be undone.
          </>
        )}
      </p>
      {warning !== false && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950 px-3 py-2.5 mb-4">
          <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
            {warning || (
              <>
                <span className="font-semibold">Recommended: archive instead.</span> Archived workers are frozen and hidden everywhere until you restore them — nothing is lost.
              </>
            )}
          </p>
        </div>
      )}
      <Field label="Your account password">
        <TextInput type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Enter password" />
      </Field>
      {error && <p className="text-xs text-rose-600 dark:text-rose-400 -mt-2 mb-4">{error}</p>}
      <div className="flex justify-end gap-2 mt-2">
        <Button variant="secondary" onClick={handleCancel}>Cancel</Button>
        <Button variant="danger" onClick={handleConfirm} disabled={checking}>{checking ? "Checking…" : confirmLabel}</Button>
      </div>
    </Modal>
  );
}
