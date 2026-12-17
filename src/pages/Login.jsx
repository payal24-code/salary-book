import { useState } from "react";
import { supabase } from "../lib/supabaseClient";

export default function Login() {
  const [mode, setMode] = useState("login"); // "login" | "signup" | "forgot"
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [loading, setLoading] = useState(false);
  const [isOperatorEmail, setIsOperatorEmail] = useState(false);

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
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
        <div className="flex items-center gap-2.5 mb-6">
          <div className="w-9 h-9 rounded-lg bg-indigo-600 flex items-center justify-center text-white font-bold text-sm">₹</div>
          <div>
            <p className="text-sm font-bold text-slate-800">Salary Calci</p>
            <p className="text-[11px] text-slate-400">Wage management</p>
          </div>
        </div>

        <h1 className="text-lg font-bold text-slate-800 mb-1">
          {mode === "login" ? "Log in" : mode === "signup" ? "Create an account" : "Reset your password"}
        </h1>
        <p className="text-sm text-slate-400 mb-5">
          {mode === "login" && "Welcome back — enter your details below."}
          {mode === "signup" && "Start managing payroll for your companies."}
          {mode === "forgot" && "Enter your account email and we'll send you a link to set a new password."}
        </p>

        <form onSubmit={handleSubmit}>
          <label className="block mb-4">
            <span className="block text-xs font-medium text-slate-500 mb-1.5">Email</span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onBlur={() => checkOperatorEmail()}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-400"
              placeholder="you@example.com"
            />
          </label>

          {mode !== "forgot" && (
            <label className="block mb-4">
              <span className="block text-xs font-medium text-slate-500 mb-1.5">Password</span>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-400"
                placeholder="••••••••"
              />
            </label>
          )}

          {mode === "login" && !isOperatorEmail && (
            <button
              type="button"
              onClick={() => { setMode("forgot"); setError(""); setInfo(""); }}
              className="block text-xs text-indigo-600 hover:text-indigo-700 mb-4 -mt-2"
            >
              Forgot password?
            </button>
          )}

          {error && <p className="text-xs text-rose-600 mb-4">{error}</p>}
          {info && <p className="text-xs text-emerald-600 mb-4">{info}</p>}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium py-2.5 transition-colors disabled:opacity-50"
          >
            {loading ? "Please wait..." : mode === "login" ? "Log in" : mode === "signup" ? "Sign up" : "Send reset link"}
          </button>
        </form>

        {mode === "forgot" ? (
          <button
            onClick={() => { setMode("login"); setError(""); setInfo(""); }}
            className="w-full text-center text-xs text-slate-500 hover:text-slate-700 mt-4"
          >
            Back to log in
          </button>
        ) : (
          <button
            onClick={() => { setMode(mode === "login" ? "signup" : "login"); setError(""); setInfo(""); }}
            className="w-full text-center text-xs text-slate-500 hover:text-slate-700 mt-4"
          >
            {mode === "login" ? "Don't have an account? Sign up" : "Already have an account? Log in"}
          </button>
        )}
      </div>
    </div>
  );
}
