import "./index.css";
import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import ThemeProvider from "./lib/ThemeProvider";
import { bootstrapOta } from "./lib/ota";
import { AuthProvider, useAuth } from "./lib/AuthContext";
import Login from "./pages/Login";
import OperatorDashboard from "./pages/OperatorDashboard";
import OperatorUnavailable from "./components/OperatorUnavailable";
import UpdateBanner from "./components/UpdateBanner";
import Icon from "./components/Icon";
import MaintenanceScreen from "./components/MaintenanceScreen";
import { useMaintenanceEnabled } from "./lib/maintenance";

/**
 * Operator-only entry point. It shares the exact same Supabase client,
 * AuthContext, components and RLS-protected database as the owner web app —
 * it simply never renders the owner shell or any salary/owner screen.
 */
function OperatorGate() {
  const { session, operatorInfo, isOperator, operatorLoading, user, signOut } = useAuth();
  const maintenanceOn = useMaintenanceEnabled();

  if (maintenanceOn) return <MaintenanceScreen />;
  if (session === undefined || operatorLoading) {
    return <div className="min-h-screen flex items-center justify-center text-slate-400 text-sm">Loading…</div>;
  }
  if (!session) return <Login operatorOnly />;

  // Suspended or archived operator rows stay blocked, with a clear reason.
  if (operatorInfo && !isOperator) {
    return <OperatorUnavailable status={operatorInfo.status} email={user?.email} onSignOut={signOut} />;
  }

  // Owner credentials are deliberately rejected here: this build has no owner
  // functionality at all. The full web app remains the owner entry point.
  if (!isOperator) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4">
        <div className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm p-6 text-center space-y-3">
          <div className="w-10 h-10 mx-auto rounded-xl bg-rose-50 dark:bg-rose-950 flex items-center justify-center text-rose-600 dark:text-rose-400">
            <Icon name="alert" size={22} />
          </div>
          <h1 className="text-base font-bold text-slate-800 dark:text-slate-100">This app is for operators</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {user?.email ? `The account ${user.email} is not an operator account. ` : ""}
            Please use an operator account, or open the main SalaryBook app.
          </p>
          <button
            onClick={signOut}
            className="w-full rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium py-2.5"
          >
            Sign out
          </button>
        </div>
      </div>
    );
  }

  return <OperatorDashboard />;
}

export default function OperatorApp() {
  useEffect(() => bootstrapOta(), []);
  return (
    <ThemeProvider>
      {/* Visible on the login screen, blocked screens and dashboard alike:
          updates can be checked, downloaded and applied before sign-in. */}
      <UpdateBanner />
      <AuthProvider>
        <OperatorGate />
      </AuthProvider>
    </ThemeProvider>
  );
}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <OperatorApp />
  </StrictMode>,
);
