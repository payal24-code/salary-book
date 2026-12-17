// Supabase Edge Function: invite-operator
//
// Creates an operator login directly from the owner's email entry. No invite
// email is sent and the operator never sets a password — the fixed default is
// below. This is the ONLY place the service-role key is used; it never reaches
// the browser. The caller's own JWT is verified first, and the company is
// checked against the owner before anything is created.
//
// Deploy with:  supabase functions deploy invite-operator

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const OPERATOR_PASSWORD = "11223344";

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

    const { email, companyId, canMarkAttendance, canAddAdvances } = await req.json();
    if (!email || !companyId) {
      return json({ error: "email and companyId are required." }, 400);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    // This client acts AS the caller (their own JWT), so RLS applies
    // normally -- it can only ever see companies that caller actually owns.
    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${callerToken}` } },
    });

    const { data: userData, error: userError } = await callerClient.auth.getUser();
    if (userError || !userData?.user) {
      return json({ error: "Could not verify caller identity." }, 401);
    }
    const ownerId = userData.user.id;

    const { data: company, error: companyError } = await callerClient
      .from("companies")
      .select("id, name, user_id")
      .eq("id", companyId)
      .single();

    if (companyError || !company) {
      return json({ error: "Company not found, or you do not own it." }, 403);
    }
    if (company.user_id !== ownerId) {
      return json({ error: "You can only add an operator for a company you own." }, 403);
    }

    // Service-role client: safe now because ownership was verified above.
    const adminClient = createClient(supabaseUrl, serviceKey);

    // email_confirm: true marks the account ready immediately. No email is
    // sent, so the operator just logs in with the owner-given password.
    const { data: created, error: createError } = await adminClient.auth.admin.createUser({
      email: String(email).trim(),
      password: OPERATOR_PASSWORD,
      email_confirm: true,
    });

    if (createError) {
      const message = createError.message || "Could not create the operator login.";
      return json(
        { error: message.toLowerCase().includes("registered")
            ? "An account with this email already exists."
            : message },
        400,
      );
    }

    const newUserId = created.user.id;

    const { error: insertError } = await adminClient.from("operators").insert({
      id: newUserId,
      owner_id: ownerId,
      company_id: companyId,
      email: String(email).trim(),
      can_mark_attendance: canMarkAttendance !== false,
      can_add_advances: canAddAdvances !== false,
      status: "active",
    });

    if (insertError) {
      // Roll back the login so the email can be used again.
      await adminClient.auth.admin.deleteUser(newUserId);
      return json({ error: `Could not save operator record: ${insertError.message}` }, 500);
    }

    return json({
      success: true,
      operatorId: newUserId,
      companyName: company.name,
      password: OPERATOR_PASSWORD,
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
