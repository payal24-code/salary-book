// Supabase Edge Function: invite-operator
//
// This is the ONLY place the service-role key (full admin access to your
// Supabase project) is ever used. It never reaches the browser. The
// frontend calls this function with the owner's normal login session;
// this function checks that the caller really owns the company before
// creating anything.
//
// Deploy with:  supabase functions deploy invite-operator
// Requires these project secrets to already exist (Supabase sets
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY automatically for every
// Edge Function -- you do not need to add them yourself):
//   SUPABASE_URL
//   SUPABASE_SERVICE_ROLE_KEY
//   SUPABASE_ANON_KEY

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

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

    const { email, companyId, canMarkAttendance, canAddAdvances, redirectTo } = await req.json();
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
      return json({ error: "You can only invite an operator for a company you own." }, 403);
    }

    // From here on we use the admin (service-role) client, which bypasses
    // RLS -- safe now because we've already confirmed the caller owns
    // this exact company.
    const adminClient = createClient(supabaseUrl, serviceKey);

    const { data: inviteData, error: inviteError } = await adminClient.auth.admin.inviteUserByEmail(email, {
      redirectTo: redirectTo || undefined,
    });

    if (inviteError) {
      return json({ error: inviteError.message || "Could not create the operator login." }, 400);
    }

    const newUserId = inviteData.user.id;

    const { error: insertError } = await adminClient.from("operators").insert({
      id: newUserId,
      owner_id: ownerId,
      company_id: companyId,
      email,
      can_mark_attendance: canMarkAttendance !== false,
      can_add_advances: canAddAdvances !== false,
      status: "active",
    });

    if (insertError) {
      return json({ error: `Login created, but could not save operator record: ${insertError.message}` }, 500);
    }

    return json({ success: true, operatorId: newUserId, companyName: company.name });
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
