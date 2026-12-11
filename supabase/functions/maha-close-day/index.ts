// Automatic Close Day. Called every 15 minutes by pg_cron (see the closeday_server migration).
// For every hotel whose Close Day is set to "Automatic" it loads the hotel's cloud records, runs the SAME
// Close Day code the staff use (generated into _shared/maha-app-core.mjs), and writes the result back in
// one all-or-nothing call. Hotels not set to Automatic are never read in full and never written.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
// @ts-ignore generated JavaScript module
import { createApp } from "../_shared/maha-app-core.mjs";
// @ts-ignore
import { makeEnv } from "../_shared/app-env.mjs";
// @ts-ignore
import { planClose } from "../_shared/closeday-run.mjs";

const J = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });

async function loadRecords(admin: any, propertyId: string) {
  const out: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin.from("maha_records")
      .select("collection,rec_key,data,deleted,version,seq")
      .eq("property_id", propertyId).order("seq", { ascending: true }).range(from, from + 999);
    if (error) throw new Error("load: " + error.message);
    for (const r of data || []) out.push({ collection: r.collection, key: r.rec_key, data: r.data, deleted: r.deleted, version: r.version, seq: r.seq });
    if (!data || data.length < 1000) break;
  }
  return out;
}

const handle = async (_req: Request): Promise<Response> => {
  const SB = Deno.env.get("SUPABASE_URL"), SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!SB || !SERVICE) return J({ error: "not_configured" }, 503);
  const admin = createClient(SB, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
  const now = Date.now();

  // Only hotels set to Automatic (a small query on one record per hotel).
  const { data: cfg, error: ce } = await admin.from("maha_records")
    .select("property_id,data").eq("collection", "$set").eq("rec_key", "closeDay").eq("deleted", false)
    .filter("data->v->>mode", "eq", "auto");
  if (ce) return J({ error: ce.message }, 500);

  const results: any[] = [];
  for (const row of cfg || []) {
    const pid = row.property_id as string;
    const res: any = { property: pid };
    try {
      const { data: prop } = await admin.from("maha_properties").select("property_code").eq("id", pid).maybeSingle();
      if (!prop || !prop.property_code) { res.skipped = "no-code"; results.push(res); continue; }
      const { data: got, error: le } = await admin.rpc("maha_closeday_lock", { p_property: pid, p_secs: 240 });
      if (le) throw new Error("lock: " + le.message);
      if (!got) { res.skipped = "busy"; results.push(res); continue; }
      try {
        const records = await loadRecords(admin, pid);
        const plan = planClose(createApp(makeEnv()), records, { code: String(prop.property_code), now });
        res.reports = plan.reports.length;
        if (plan.changes.length) {
          const { data: w, error: we } = await admin.rpc("maha_sync_push_system", { target_property: pid, changes: plan.changes });
          if (we) throw new Error("write: " + we.message);
          res.written = w && w.written;
        }
        if (plan.failed) res.failed = plan.reports.filter((r: any) => r.ok === false).map((r: any) => r.error);
      } finally {
        await admin.rpc("maha_closeday_unlock", { p_property: pid });
      }
    } catch (e) {
      res.error = String((e as Error).message || e);   // a conflict means staff were editing: the next tick tries again
    }
    results.push(res);
  }
  return J({ ok: true, hotels: results.length, results });
};

Deno.serve(handle);
