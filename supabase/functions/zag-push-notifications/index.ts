import { createClient } from "npm:@supabase/supabase-js@2";

// Supabase database webhooks use x-zag-push-secret, set to ZAG_PUSH_WEBHOOK_SECRET.
// Never put this secret or the Supabase service-role key in the iOS app.
// Handles: personal_bests INSERT (group PR alert) and group_members INSERT (new member alert).
const encoder = new TextEncoder();
const respond = (value: unknown, status = 200) => new Response(JSON.stringify(value), {
  status, headers: { "content-type": "application/json" },
});
const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
  .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const uuid = (s: unknown): s is string => typeof s === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

let jwtCache: { token: string; until: number } | undefined;
async function apnsJwt(): Promise<string> {
  if (jwtCache && Date.now() < jwtCache.until) return jwtCache.token;
  const keyId = Deno.env.get("APNS_KEY_ID");
  const teamId = Deno.env.get("APNS_TEAM_ID");
  const pem = Deno.env.get("APNS_PRIVATE_KEY")?.replace(/\\n/g, "\n");
  if (!keyId || !teamId || !pem) throw new Error("APNs credentials missing");
  const der = Uint8Array.from(atob(pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "")), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const header = base64url(encoder.encode(JSON.stringify({ alg: "ES256", kid: keyId })));
  const payload = base64url(encoder.encode(JSON.stringify({ iss: teamId, iat: Math.floor(Date.now() / 1000) })));
  const unsigned = `${header}.${payload}`;
  const signature = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, encoder.encode(unsigned)));
  const token = `${unsigned}.${base64url(signature)}`;
  jwtCache = { token, until: Date.now() + 45 * 60_000 };
  return token;
}

type DbWebhook = {
  type?: string;
  table?: string;
  schema?: string;
  record?: { id?: string; user_id?: string; group_id?: string };
};

// deno-lint-ignore no-explicit-any
async function sendToUsers(db: any, recipients: string[], optInColumn: string, title: string, body: string) {
  if (!recipients.length) return { sent: 0, message: "No recipients" };
  const { data: tokens, error: tokensError } = await db.from("push_tokens")
    .select("device_token").in("user_id", recipients)
    .eq("platform", "ios").eq(optInColumn, true);
  if (tokensError) throw tokensError;
  if (!tokens?.length) return { sent: 0, message: "No opted-in devices" };
  const bundleId = Deno.env.get("APNS_BUNDLE_ID")!;
  const jwt = await apnsJwt();
  let sent = 0;
  let failed = 0;
  const errors: string[] = [];
  for (const row of tokens) {
    const token = row.device_token;
    if (typeof token !== "string" || !/^[0-9a-f]{64}$/i.test(token)) { failed++; continue; }
    try {
      const response = await fetch(`https://api.push.apple.com/3/device/${token}`, {
        method: "POST",
        headers: {
          authorization: `bearer ${jwt}`,
          "apns-topic": bundleId,
          "apns-push-type": "alert",
          "apns-priority": "10",
          "content-type": "application/json",
        },
        body: JSON.stringify({ aps: { alert: { title, body }, sound: "default" } }),
      });
      if (response.ok) { sent++; continue; }
      failed++;
      const result = await response.json().catch(() => ({})) as { reason?: string };
      errors.push(result.reason || `APNs HTTP ${response.status}`);
      if (["BadDeviceToken", "Unregistered", "DeviceTokenNotForTopic"].includes(result.reason ?? "")) {
        await db.from("push_tokens").delete().eq("device_token", token);
      }
    } catch (error) {
      failed++;
      console.error("APNs request error", error);
    }
  }
  return { sent, failed, ...(errors.length ? { errors: [...new Set(errors)] } : {}) };
}

// deno-lint-ignore no-explicit-any
async function displayName(db: any, userId: string, fallback: string) {
  const { data: profile } = await db.from("profiles")
    .select("display_name,username").eq("id", userId).maybeSingle();
  return String(profile?.display_name || profile?.username || fallback).slice(0, 50);
}

Deno.serve(async (request) => {
  if (request.method !== "POST") return respond({ error: "Method not allowed" }, 405);
  const secret = Deno.env.get("ZAG_PUSH_WEBHOOK_SECRET");
  if (!secret) return respond({ error: "Webhook secret not configured" }, 503);
  if (request.headers.get("x-zag-push-secret") !== secret) return respond({ error: "Unauthorized" }, 401);

  try {
    const event = await request.json() as DbWebhook;
    if (event.type !== "INSERT" || event.schema !== "public") {
      return respond({ error: "Unsupported database event" }, 400);
    }
    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const bundleId = Deno.env.get("APNS_BUNDLE_ID");
    if (!url || !serviceKey || !bundleId) return respond({ error: "Server configuration missing" }, 503);
    const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

    // ---- Someone joined a group ----
    if (event.table === "group_members") {
      const groupId = event.record?.group_id, userId = event.record?.user_id;
      if (!uuid(groupId) || !uuid(userId)) return respond({ error: "Unsupported database event" }, 400);
      // Never trust the webhook body: check the membership really exists.
      const { data: joined, error: joinedError } = await db.from("group_members")
        .select("user_id").eq("group_id", groupId).eq("user_id", userId).maybeSingle();
      if (joinedError || !joined) return respond({ error: "Membership not found" }, 404);
      const { data: group } = await db.from("groups").select("name").eq("id", groupId).maybeSingle();
      const { data: members, error: membersError } = await db.from("group_members")
        .select("user_id").eq("group_id", groupId).neq("user_id", userId);
      if (membersError) throw membersError;
      const recipients = [...new Set((members ?? []).map((m: { user_id: unknown }) => m.user_id).filter(uuid))] as string[];
      const name = await displayName(db, userId, "Someone");
      const groupName = String(group?.name || "your group").slice(0, 60);
      return respond(await sendToUsers(db, recipients, "group_joins_enabled",
        "New group member! 👋", `${name} joined ${groupName}. Time to defend your spot!`.slice(0, 180)));
    }

    if (event.table !== "personal_bests" || !uuid(event.record?.id)) {
      return respond({ error: "Unsupported database event" }, 400);
    }

    // Never trust a user ID or notification text supplied by the webhook body.
    // Read the saved PB from the database by its ID.
    const { data: pb, error: pbError } = await db.from("personal_bests")
      .select("id,user_id,exercise_name,weight_kg,reps,created_at")
      .eq("id", event.record.id).single();
    if (pbError || !pb || !uuid(pb.user_id)) return respond({ error: "Personal best not found" }, 404);

    // Only a real new PB alerts the group: heavier than the member's previous PB for that exercise.
    // A cloud re-sync (many rows at once), a zero, or a corrected / lowered max sends nothing.
    const weight = Number(pb.weight_kg) || 0;
    if (weight <= 0) return respond({ sent: 0, message: "Not a PB" });
    const { data: earlier } = await db.from("personal_bests")
      .select("weight_kg").eq("user_id", pb.user_id).eq("exercise_name", pb.exercise_name).neq("id", pb.id)
      .lte("created_at", pb.created_at).order("created_at", { ascending: false }).limit(1);
    if (earlier?.length && Number(earlier[0].weight_kg) >= weight) return respond({ sent: 0, message: "Not heavier than before" });
    const since = new Date(new Date(pb.created_at || Date.now()).getTime() - 60_000).toISOString();
    const { count: burst } = await db.from("personal_bests")
      .select("id", { count: "exact", head: true }).eq("user_id", pb.user_id).gte("created_at", since);
    if ((burst ?? 0) > 3) return respond({ sent: 0, message: "Bulk sync, no alert" });

    const { data: memberships, error: membershipsError } = await db.from("group_members")
      .select("group_id").eq("user_id", pb.user_id);
    if (membershipsError) throw membershipsError;
    const groupIds = [...new Set((memberships ?? []).map(m => m.group_id).filter(uuid))];
    if (!groupIds.length) return respond({ sent: 0, message: "No groups" });

    const { data: members, error: membersError } = await db.from("group_members")
      .select("user_id").in("group_id", groupIds).neq("user_id", pb.user_id);
    if (membersError) throw membersError;
    const recipients = [...new Set((members ?? []).map((m: { user_id: unknown }) => m.user_id).filter(uuid))] as string[];
    if (!recipients.length) return respond({ sent: 0, message: "No other group members" });

    const name = await displayName(db, pb.user_id, "A group member");
    const exercise = String(pb.exercise_name || "an exercise").slice(0, 70);
    return respond(await sendToUsers(db, recipients, "group_prs_enabled",
      "New group personal best! 💪", `${name} recorded a PB in ${exercise}!`.slice(0, 180)));
  } catch (error) {
    console.error("Webhook processing failed", error);
    return respond({ error: "Notification processing failed" }, 500);
  }
});
