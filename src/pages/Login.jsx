import { useEffect, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { checkForUpdate, onOtaState } from "../lib/ota";
import { isNative } from "../lib/nativeBridge";
import ThemeSelector from "../components/ThemeSelector";

export default function Login({ operatorOnly = false }) {
  const [mode, setMode] = useState("login"); // "login" | "signup" | "forgot"
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [loading, setLoading] = useState(false);
  const [isOperatorEmail, setIsOperatorEmail] = useState(false);
  const [otaStatus, setOtaStatus] = useState(null);

  useEffect(() => (operatorOnly ? onOtaState(setOtaStatus) : undefined), [operatorOnly]);

  // Operator accounts get a fixed password from their owner. Hide the reset
  // link and refuse reset requests for those emails; owners are unaffected.
  const checkOperatorEmail = async (value = email) => {
    const clean = String(value || "").trim().toLowerCase();
    if (!clean || !clean.includes("@")) { setIsOperatorEmail(false); return false; }
    const { data, error: rpcError } = await supabase.rpc("is_operator_email", { p_email: clean });
    if (rpcError) { console.error(rpcError); return false; }
    const found = !!data;
    setIsOperatorEmail(found);
    return found;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setInfo("");
    setLoading(true);
    try {
      if (mode === "login") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else if (mode === "signup") {
        const { error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        setInfo("Account created. Check your email to confirm, then log in.");
      } else if (mode === "forgot") {
        if (await checkOperatorEmail()) {
          setError("Operator accounts use a fixed password. Ask your owner for access.");
          return;
        }
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin,
        });
        if (error) throw error;
        setInfo("If an account exists for that email, a reset link has been sent. Check your inbox (and spam folder).");
      }
    } catch (err) {
      setError(err.message || "Something went wrong.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-6">
        <div className="flex items-start justify-between gap-2 mb-6">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-indigo-600 flex items-center justify-center text-white font-bold text-sm">₹</div>
            <div>
              <p className="text-sm font-bold text-slate-800 dark:text-slate-100">Salary Calci {operatorOnly ? "Operator" : ""}</p>
              <p className="text-[11px] text-slate-400">{operatorOnly ? "Attendance & advances" : "Wage management"}</p>
            </div>
          </div>
          <ThemeSelector compact />
        </div>

        <h1 className="text-lg font-bold text-slate-800 dark:text-slate-100 mb-1">
          {operatorOnly ? "Operator sign in" : mode === "login" ? "Log in" : mode === "signup" ? "Create an account" : "Reset your password"}
        </h1>
        <p className="text-sm text-slate-400 mb-5">
          {operatorOnly && "Use the operator account provided by your owner."}
          {!operatorOnly && mode === "login" && "Welcome back — enter your details below."}
          {!operatorOnly && mode === "signup" && "Start managing payroll for your companies."}
          {!operatorOnly && mode === "forgot" && "Enter your account email and we'll send you a link to set a new password."}
        </p>

        <form onSubmit={handleSubmit}>
          <label className="block mb-4">
            <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">Email</span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onBlur={() => checkOperatorEmail()}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-400 dark:focus:border-indigo-600"
              placeholder="you@example.com"
            />
          </label>

          {mode !== "forgot" && (
            <label className="block mb-4">
              <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">Password</span>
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
          )}

          {!operatorOnly && mode === "login" && !isOperatorEmail && (
            <button
              type="button"
              onClick={() => { setMode("forgot"); setError(""); setInfo(""); }}
              className="block text-xs text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 mb-4 -mt-2"
            >
              Forgot password?
            </button>
          )}

          {error && <p className="text-xs text-rose-600 dark:text-rose-400 mb-4">{error}</p>}
          {info && <p className="text-xs text-emerald-600 dark:text-emerald-400 mb-4">{info}</p>}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium py-2.5 transition-colors disabled:opacity-50"
          >
            {loading ? "Please wait..." : operatorOnly ? "Sign in" : mode === "login" ? "Log in" : mode === "signup" ? "Sign up" : "Send reset link"}
          </button>
        </form>

        {operatorOnly && isNative() ? (
          <div className="mt-4 space-y-1.5 text-center">
            <button
              type="button"
              onClick={() => checkForUpdate({ manual: true })}
              className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              Check for updates
            </button>
            {otaStatus?.status === "current" && (
              <p className="text-[11px] text-emerald-600 dark:text-emerald-400">You're up to date.</p>
            )}
          </div>
        ) : operatorOnly ? null : mode === "forgot" ? (
          <button
            onClick={() => { setMode("login"); setError(""); setInfo(""); }}
            className="w-full text-center text-xs text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 mt-4"
          >
            Back to log in
          </button>
        ) : (
          <button
            onClick={() => { setMode(mode === "login" ? "signup" : "login"); setError(""); setInfo(""); }}
            className="w-full text-center text-xs text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 mt-4"
          >
            {mode === "login" ? "Don't have an account? Sign up" : "Already have an account? Log in"}
          </button>
        )}
      </div>
    </div>
  );
}
