// Plans one hotel's automatic Close Day: cloud records in -> the records that must change out.
// Pure (no network, no database), so Node tests and the Edge Function use exactly the same code.
const SEP = "\u0001";

/**
 * @param app      createApp(makeEnv()) from maha-app-core.mjs
 * @param records  every cloud record of the hotel: {collection,key,data,deleted,version}
 * @param opt      {code, now}
 * @returns        {changes, reports}  changes are ready for maha_sync_push_system
 */
export function planClose(app, records, opt) {
  const live = new Map(), dead = new Map();
  for (const r of records) {
    const id = r.collection + SEP + r.key;
    if (r.deleted || r.data == null) dead.set(id, r); else live.set(id, r);
  }
  // the app edits the hotel in place: give it its own copy so the loaded records stay as they were
  const h = app.assemble(records.map((r) => ({ ...r, data: r.data == null ? r.data : JSON.parse(JSON.stringify(r.data)) })));
  app.prepare(h, opt.code);
  const reports = app.run(h, opt.now);
  if (!reports.length) return { changes: [], reports: [] };

  const changes = [], seen = new Set();
  for (const r of app.explode(h)) {
    const id = r.collection + SEP + r.key;
    seen.add(id);
    const o = live.get(id);
    if (!o) {
      const d = dead.get(id);
      changes.push({ collection: r.collection, key: r.key, base_version: d ? d.version : 0, data: r.data });
    } else if (app.hashOf(o.data) !== r.hash) {
      changes.push({ collection: r.collection, key: r.key, base_version: o.version, data: r.data });
    }
  }
  const keep = new Set(app.noDelete());
  for (const [id, o] of live) {
    if (seen.has(id) || keep.has(o.collection)) continue;
    changes.push({ collection: o.collection, key: o.key, base_version: o.version, deleted: true });
  }
  // safety: a Close Day touches a limited part of a hotel; a huge change set means something is wrong
  if (changes.length > 5000 || changes.length > live.size * 0.6 + 300) {
    throw new Error("too many changes (" + changes.length + " of " + live.size + " records) - nothing written");
  }
  return { changes, reports, failed: reports.some((r) => r.ok === false) };
}
