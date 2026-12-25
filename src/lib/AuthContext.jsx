import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { supabase } from "./supabaseClient";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(undefined); // undefined = loading, null = logged out
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);
  const [profile, setProfile] = useState(null); // { id, email, is_admin }
  const [profileLoading, setProfileLoading] = useState(true);
  const [operatorInfo, setOperatorInfo] = useState(null); // null = not an operator account
  const [operatorLoading, setOperatorLoading] = useState(true);
  const [accountantInfo, setAccountantInfo] = useState(null); // null = not an accountant account
  const [accountantLoading, setAccountantLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: listener } = supabase.auth.onAuthStateChange((event, newSession) => {
      // Supabase fires this specific event when the user arrives via a
      // "reset password" email link. We use it to show the reset-password
      // screen instead of logging them straight into the app.
      if (event === "PASSWORD_RECOVERY") {
        setIsPasswordRecovery(true);
      }
      setSession(newSession);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId) {
      setProfile(null);
      setProfileLoading(false);
      return;
    }
    setProfileLoading(true);
    supabase
      .from("profiles")
      .select("id, email, is_admin")
      .eq("id", userId)
      .single()
      .then(({ data, error }) => {
        if (error) console.error("Could not load profile:", error);
        setProfile(data || null);
        setProfileLoading(false);
      });
  }, [session?.user?.id]);

  // Find out whether this login is a restricted factory/site operator
  // account rather than a normal owner account. A row here means yes --
  // and tells us which actions they're allowed to perform across their
  // assigned companies (loaded separately under RLS).
  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId) {
      setOperatorInfo(null);
      setOperatorLoading(false);
      return;
    }
    setOperatorLoading(true);
    supabase
      .from("operators")
      .select("id, owner_id, status, can_mark_attendance, can_add_advances")
      .eq("id", userId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) console.error("Could not load operator record:", error);
        setOperatorInfo(data || null);
        setOperatorLoading(false);
      });
  }, [session?.user?.id]);

  // Accountants have a separate, money-only login on the owner web app.
  // A row here means restricted access to the owner's companies; suspended or
  // archived accountants never reach the owner shell.
  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId) {
      setAccountantInfo(null);
      setAccountantLoading(false);
      return;
    }
    setAccountantLoading(true);
    supabase
      .from("accountants")
      .select("id, owner_id, status, email")
      .eq("id", userId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) console.error("Could not load accountant record:", error);
        setAccountantInfo(data || null);
        setAccountantLoading(false);
      });
  }, [session?.user?.id]);

  // Re-enters the current account password. Supabase creates a fresh session
  // on success; we only use the result to authorize a permanent delete.
  const verifyPassword = useCallback(async (password) => {
    const email = session?.user?.email;
    if (!email || !password) return false;
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return !error;
  }, [session?.user?.email]);

  const value = {
    session,
    user: session?.user || null,
    isPasswordRecovery,
    clearPasswordRecovery: () => setIsPasswordRecovery(false),
    signOut: () => supabase.auth.signOut(),
    verifyPassword,
    isAdmin: !!profile?.is_admin,
    profileLoading,
    operatorInfo,
    isOperator: !!operatorInfo && operatorInfo.status === "active",
    operatorLoading,
    accountantInfo,
    isAccountant: !!accountantInfo && accountantInfo.status === "active",
    accountantLoading,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
