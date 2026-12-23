// Supabase Edge Function: app-updates
//
// Self-hosted OTA update endpoint for the Operator APK. It checks the app's
// Supabase anon key (not a signed-in user) so updates can be checked and staged
// as soon as the app opens, whether or not anyone is logged in. This is also how
// an older installed bundle recovers from a broken/false "owner account" gate.
// Bundle files live in a private Storage bucket; only this function can mint a
// short-lived signed URL for them, and the client verifies the ECDSA signature
// over the SHA-256 checksum before installing. No paid OTA vendor is involved.
//
// Deploy with:  supabase functions deploy app-updates
// Requires:     supabase/phase8-operator-ota.sql

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Cache-Control": "no-store",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  try {
    const serviceKey = (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")
      || Deno.env.get("SUPABASE_SECRET_KEY"))!;

    // Supabase's gateway verifies the Bearer token belongs to this project
    // (verify_jwt is enabled). It can be the app's anon key or a user's session
    // token — no user sign-in is required, so updates also work before login
    // and stale bundles can recover. Authorization is not inspected further.
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const body = await req.json().catch(() => ({}));
    const nativeBuild = Number(body.nativeBuild);
    if (!Number.isInteger(nativeBuild) || nativeBuild < 1) {
      return json({ error: "A valid nativeBuild is required." }, 400);
    }
    const channel = typeof body.channel === "string" && body.channel.trim()
      ? body.channel.trim().slice(0, 64)
      : "production";

    const { data: update, error: updateError } = await admin
      .from("app_updates")
      .select("version, channel, min_native_build, bundle_path, sha256, signature, notes, mandatory")
      .eq("channel", channel)
      .eq("active", true)
      .lte("min_native_build", nativeBuild)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (updateError) {
      console.error("update lookup failed", updateError);
      return json({ error: "Could not check for updates." }, 500);
    }
    if (!update) return json({ update: false });

    // A fresh signed URL means a stolen URL cannot be replayed later, and the
    // bucket stays private. 5 minutes is enough for the plugin download.
    const { data: signed, error: signedError } = await admin.storage
      .from("operator-app-updates")
      .createSignedUrl(update.bundle_path, 300);

    if (signedError || !signed?.signedUrl) {
      console.error("signed url failed", signedError);
      return json({ error: "Could not prepare the update download." }, 500);
    }

    return json({
      update: true,
      version: update.version,
      url: signed.signedUrl,
      checksum: update.sha256,
      signature: update.signature || null,
      mandatory: !!update.mandatory,
      notes: update.notes || "",
    });
  } catch (error) {
    console.error("app-updates error", error);
    return json({ error: "Unexpected error." }, 500);
  }
});
