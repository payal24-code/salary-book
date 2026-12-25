// Supabase Edge Function: delete-accountant
//
// Permanently deletes an accountant login. The caller must be the owner of the
// accountant (or an admin), verified through RLS on the accountants table.
// The accountant row is deleted with the caller's JWT, then the auth login is
// deleted with the service role. Audit columns use ON DELETE SET NULL so the
// advances, payments and deductions they entered stay intact.
//
// Deploy with:  supabase functions deploy delete-accountant
// Requires:     supabase/phase13-accountant-role.sql

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return json({ error: "Method not allowed." }, 405);
  }

  try {
    const authHeader = req.headers.get("Authorization") || "";
    const callerToken = authHeader.replace("Bearer ", "");
    if (!callerToken) return json({ error: "Missing auth token." }, 401);

    const { accountantId } = await req.json().catch(() => ({}));
    if (!accountantId || typeof accountantId !== "string") {
      return json({ error: "accountantId is required." }, 400);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !anonKey || !serviceKey) {
      return json({ error: "Server configuration is incomplete." }, 500);
    }

    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${callerToken}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: userData, error: userError } = await callerClient.auth.getUser(callerToken);
    if (userError || !userData?.user) {
      return json({ error: "Could not verify caller identity." }, 401);
    }
    if (userData.user.id === accountantId) {
      return json({ error: "You cannot delete your own account here." }, 400);
    }
    // Operators and accountants cannot delete anyone.
    const [opRes, accRes] = await Promise.all([
      callerClient.from("operators").select("id").eq("id", userData.user.id).maybeSingle(),
      callerClient.from("accountants").select("id").eq("id", userData.user.id).maybeSingle(),
    ]);
    if (opRes.data || accRes.data) {
      return json({ error: "Only the owner can delete an accountant." }, 403);
    }

    // RLS lets a caller select only accountants they own (or any for an admin).
    const { data: accountant, error: lookupError } = await callerClient
      .from("accountants")
      .select("id, owner_id, email, status")
      .eq("id", accountantId)
      .maybeSingle();

    if (lookupError) {
      console.error("accountant lookup failed", lookupError);
      return json({ error: "Could not verify accountant ownership." }, 500);
    }
    if (!accountant) {
      return json({ error: "Accountant not found, or you do not own this account." }, 404);
    }

    const adminClient = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // Safety: never delete a login that owns company data or is an admin.
    const [profileRes, companiesRes] = await Promise.all([
      adminClient.from("profiles").select("is_admin").eq("id", accountantId).maybeSingle(),
      adminClient.from("companies").select("id").eq("user_id", accountantId).limit(1),
    ]);
    if (profileRes.error || companiesRes.error) {
      console.error("accountant safety check failed", profileRes.error, companiesRes.error);
      return json({ error: "Could not verify the accountant account is safe to delete." }, 500);
    }
    if (profileRes.data?.is_admin || (companiesRes.data && companiesRes.data.length > 0)) {
      return json({ error: "This account owns company data or is an admin. Archive it instead of deleting it." }, 400);
    }

    const { data: deleted, error: deleteError } = await callerClient
      .from("accountants")
      .delete()
      .eq("id", accountantId)
      .select("id")
      .maybeSingle();

    if (deleteError) {
      console.error("accountant row delete failed", deleteError);
      return json({ error: "Could not delete accountant." }, 500);
    }
    if (!deleted) {
      return json({ error: "Accountant not found, or you do not own this account." }, 403);
    }

    const { error: authDeleteError } = await adminClient.auth.admin.deleteUser(accountantId);
    if (authDeleteError) {
      console.error("auth user delete failed after accountant row removed", authDeleteError);
      return json({
        error: "Accountant access was revoked, but the login could not be removed. Please try again or remove the login from Supabase Auth.",
      }, 502);
    }

    return json({ success: true, accountantId });
  } catch (error) {
    console.error("delete-accountant error", error);
    return json({ error: "Unexpected error." }, 500);
  }
});

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
