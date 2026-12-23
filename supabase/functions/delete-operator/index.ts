// Supabase Edge Function: delete-operator
//
// Permanently deletes an operator login. The caller must be the owner of the
// operator (or an admin), verified through RLS on the operators table first.
// The operator row is deleted with the caller's JWT so the activity log records
// the owner as the actor; then the auth login is deleted with the service role.
// Foreign keys from attendance/advances/history to auth.users are ON DELETE SET
// NULL (phase9 migration), so history is kept after the login is removed.
//
// Deploy with:  supabase functions deploy delete-operator
// Requires:     supabase/phase9-operator-archive-activity.sql,
//               supabase/phase10-operator-multi-company.sql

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

    const { operatorId } = await req.json().catch(() => ({}));
    if (!operatorId || typeof operatorId !== "string") {
      return json({ error: "operatorId is required." }, 400);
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
    if (userData.user.id === operatorId) {
      return json({ error: "You cannot delete your own account here." }, 400);
    }

    // RLS lets a caller select only operators they own (or any operator for an
    // admin), so finding the row here is also the authorization check.
    const { data: operator, error: lookupError } = await callerClient
      .from("operators")
      .select("id, owner_id, email, status")
      .eq("id", operatorId)
      .maybeSingle();

    if (lookupError) {
      console.error("operator lookup failed", lookupError);
      return json({ error: "Could not verify operator ownership." }, 500);
    }
    if (!operator) {
      return json({ error: "Operator not found, or you do not own this account." }, 404);
    }

    const adminClient = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // Safety: never delete a login that owns company data (for example an
    // owner accidentally added as both owner and operator). Archive instead.
    const [profileRes, companiesRes] = await Promise.all([
      adminClient.from("profiles").select("is_admin").eq("id", operatorId).maybeSingle(),
      adminClient.from("companies").select("id").eq("user_id", operatorId).limit(1),
    ]);
    if (profileRes.error || companiesRes.error) {
      console.error("operator safety check failed", profileRes.error, companiesRes.error);
      return json({ error: "Could not verify the operator account is safe to delete." }, 500);
    }
    if (profileRes.data?.is_admin || (companiesRes.data && companiesRes.data.length > 0)) {
      return json({ error: "This account owns company data or is an admin. Archive it instead of deleting it." }, 400);
    }

    // Delete the membership row under the caller's JWT so the database trigger
    // logs the deletion with the owner as actor and captures the old row.
    const { data: deleted, error: deleteError } = await callerClient
      .from("operators")
      .delete()
      .eq("id", operatorId)
      .select("id")
      .maybeSingle();

    if (deleteError) {
      console.error("operator row delete failed", deleteError);
      return json({ error: "Could not delete operator." }, 500);
    }
    if (!deleted) {
      return json({ error: "Operator not found, or you do not own this account." }, 403);
    }

    // Remove the actual login last. ON DELETE SET NULL on audit columns keeps
    // attendance/advance/payment/activity history intact.
    const { error: authDeleteError } = await adminClient.auth.admin.deleteUser(operatorId);
    if (authDeleteError) {
      console.error("auth user delete failed after operator row removed", authDeleteError);
      return json({
        error: "Operator access was revoked, but the login could not be removed. Please try again or remove the login from Supabase Auth.",
      }, 502);
    }

    return json({ success: true, operatorId });
  } catch (error) {
    console.error("delete-operator error", error);
    return json({ error: "Unexpected error." }, 500);
  }
});

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
