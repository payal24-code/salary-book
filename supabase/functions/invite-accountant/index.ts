// Supabase Edge Function: invite-accountant
//
// Creates an accountant login for the owner who is signed in. No invite email
// is sent: the fixed default password is below, matching invite-operator.
// The caller's own JWT is used for the `accountants` insert so RLS applies
// normally; the service-role key is only used to create/roll back the auth user.
//
// Accepts { email }. The accountant can read all of this owner's companies
// (read-only) and add/edit/delete advances, payments and deductions.
//
// Deploy with:  supabase functions deploy invite-accountant
// Requires:     supabase/phase13-accountant-role.sql

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const ACCOUNTANT_PASSWORD = "11223344";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization") || "";
    const callerToken = authHeader.replace("Bearer ", "");
    if (!callerToken) {
      return json({ error: "Missing auth token." }, 401);
    }

    const body = await req.json().catch(() => ({}));
    const email = String(body.email || "").trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return json({ error: "A valid email is required." }, 400);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    // Acts AS the caller so RLS applies normally.
    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${callerToken}` } },
    });

    const { data: userData, error: userError } = await callerClient.auth.getUser();
    if (userError || !userData?.user) {
      return json({ error: "Could not verify caller identity." }, 401);
    }
    const ownerId = userData.user.id;

    // Only an owner (or admin) can invite an accountant — never an operator or
    // an existing accountant, even though those roles have read access to rows.
    const [operatorRes, accountantRes, companyRes] = await Promise.all([
      callerClient.from("operators").select("id").eq("id", ownerId).maybeSingle(),
      callerClient.from("accountants").select("id").eq("id", ownerId).maybeSingle(),
      callerClient.from("companies").select("id").eq("user_id", ownerId).limit(1),
    ]);
    if (operatorRes.data || accountantRes.data) {
      return json({ error: "Only the owner can invite an accountant." }, 403);
    }
    if (!companyRes.data?.length) {
      return json({ error: "Create a company before inviting an accountant." }, 403);
    }

    const adminClient = createClient(supabaseUrl, serviceKey);

    const { data: created, error: createError } = await adminClient.auth.admin.createUser({
      email,
      password: ACCOUNTANT_PASSWORD,
      email_confirm: true,
    });

    if (createError) {
      const message = createError.message || "Could not create the accountant login.";
      return json(
        { error: message.toLowerCase().includes("registered")
            ? "An account with this email already exists."
            : message },
        400,
      );
    }

    const newUserId = created.user.id;

    const { error: insertError } = await callerClient.from("accountants").insert({
      id: newUserId,
      owner_id: ownerId,
      email,
      status: "active",
    });

    if (insertError) {
      // Roll back the auth user so the email can be used again.
      await adminClient.auth.admin.deleteUser(newUserId);
      return json({ error: `Could not save accountant record: ${insertError.message}` }, 500);
    }

    return json({
      success: true,
      accountantId: newUserId,
      password: ACCOUNTANT_PASSWORD,
    });
  } catch (err) {
    return json({ error: err?.message || "Unexpected error." }, 500);
  }
});

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
