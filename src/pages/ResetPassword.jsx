import { useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { useAuth } from "../lib/AuthContext";

export default function ResetPassword() {
  const { clearPasswordRecovery, signOut } = useAuth();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      setDone(true);
    } catch (err) {
      setError(err.message || "Could not update password.");
    } finally {
      setLoading(false);
    }
  };

  const finish = async () => {
    // Sign out of the temporary recovery session and send the user back
    // to a normal login screen with their new password.
    clearPasswordRecovery();
    await signOut();
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-6">
        <div className="flex items-center gap-2.5 mb-6">
          <div className="w-9 h-9 rounded-lg bg-indigo-600 flex items-center justify-center text-white font-bold text-sm">₹</div>
          <div>
            <p className="text-sm font-bold text-slate-800 dark:text-slate-100">Salary Calci</p>
            <p className="text-[11px] text-slate-400">Wage management</p>
          </div>
        </div>

        {done ? (
          <>
            <h1 className="text-lg font-bold text-slate-800 dark:text-slate-100 mb-1">Password updated</h1>
            <p className="text-sm text-slate-400 mb-5">
              Your password has been changed. Log in again with your new password.
            </p>
            <button
              onClick={finish}
              className="w-full rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium py-2.5 transition-colors"
            >
              Continue to log in
            </button>
          </>
        ) : (
          <>
            <h1 className="text-lg font-bold text-slate-800 dark:text-slate-100 mb-1">Set a new password</h1>
            <p className="text-sm text-slate-400 mb-5">Choose a new password for your account.</p>

            <form onSubmit={handleSubmit}>
              <label className="block mb-4">
                <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">New password</span>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-400 dark:focus:border-indigo-600"
                  placeholder="••••••••"
                />
              </label>
              <label className="block mb-4">
                <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">Confirm new password</span>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-400 dark:focus:border-indigo-600"
                  placeholder="••••••••"
                />
              </label>

              {error && <p className="text-xs text-rose-600 dark:text-rose-400 mb-4">{error}</p>}

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium py-2.5 transition-colors disabled:opacity-50"
              >
                {loading ? "Updating..." : "Update password"}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
