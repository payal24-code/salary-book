// Supabase Edge Function: invite-operator
//
// Creates an operator login directly from the owner's email entry. No invite
// email is sent and the operator never sets a password — the fixed default is
// below. The caller's own JWT is used for the operator and company-assignment
// writes (so RLS and the Activity Log see the owner as the actor); the
// service-role key is only used to create/roll back the auth login.
//
// Accepts { email, companyIds: string[], canMarkAttendance, canAddAdvances }.
// `companyId` is still accepted as a single-company fallback for older clients.
//
// Deploy with:  supabase functions deploy invite-operator
// Requires:     supabase/phase10-operator-multi-company.sql

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const OPERATOR_PASSWORD = "11223344";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
    const email = String(body.email || "").trim();
    const canMarkAttendance = body.canMarkAttendance;
    const canAddAdvances = body.canAddAdvances;
    const rawCompanyIds = Array.isArray(body.companyIds)
      ? body.companyIds
      : body.companyId
        ? [body.companyId]
        : [];
    const companyIds = [...new Set(
      rawCompanyIds
        .filter((id) => typeof id === "string")
        .map((id) => id.trim())
        .filter(Boolean),
    )];

    if (!email || companyIds.length === 0) {
      return json({ error: "email and at least one company are required." }, 400);
    }
    if (!companyIds.every((id) => UUID_RE.test(id))) {
      return json({ error: "One or more company IDs are invalid." }, 400);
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

    const { data: companyRows, error: companyError } = await callerClient
      .from("companies")
      .select("id, name, user_id")
      .in("id", companyIds);

    if (companyError) {
      console.error("company lookup failed", companyError);
      return json({ error: "Could not verify the selected companies." }, 500);
    }

    const foundCompanies = companyRows || [];
    if (foundCompanies.length !== companyIds.length || foundCompanies.some((c) => c.user_id !== ownerId)) {
      return json({ error: "One or more companies were not found, or you do not own them." }, 403);
    }
    const companyById = new Map(foundCompanies.map((c) => [c.id, c]));

    // Service-role client: safe now because ownership was verified above.
    const adminClient = createClient(supabaseUrl, serviceKey);

    // email_confirm: true marks the account ready immediately. No email is
    // sent, so the operator just logs in with the owner-given password.
    const { data: created, error: createError } = await adminClient.auth.admin.createUser({
      email,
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

    const { error: insertError } = await callerClient.from("operators").insert({
      id: newUserId,
      owner_id: ownerId,
      email,
      can_mark_attendance: canMarkAttendance !== false,
      can_add_advances: canAddAdvances !== false,
      status: "active",
    });

    if (insertError) {
      // Roll back the login so the email can be used again.
      await adminClient.auth.admin.deleteUser(newUserId);
      return json({ error: `Could not save operator record: ${insertError.message}` }, 500);
    }

    const { error: assignmentError } = await callerClient.from("operator_companies").insert(
      companyIds.map((companyId) => ({
        operator_id: newUserId,
        company_id: companyId,
        owner_id: ownerId,
      })),
    );

    if (assignmentError) {
      // Roll back both the operator row and the login if assignments fail.
      await adminClient.from("operators").delete().eq("id", newUserId);
      await adminClient.auth.admin.deleteUser(newUserId);
      return json({ error: `Could not assign companies: ${assignmentError.message}` }, 500);
    }

    const companyNames = companyIds.map((id) => companyById.get(id)?.name).filter(Boolean);
    return json({
      success: true,
      operatorId: newUserId,
      companyName: companyNames[0] || "",
      companyNames,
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
