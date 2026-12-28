/* Runs player SQL off the main thread, so a runaway query can be stopped without freezing the phone. */
importScripts('sql-asm.js', 'rng.js', 'worlds.js', 'sqlcore.js');
const ready = initSqlJs();
let db = null;
onmessage = async e => {
  const { id, op, kind, seed, sql } = e.data;
  try {
    const SQL = await ready;
    if (op === 'open') {
      if (db) db.close();
      db = loadWorld(SQL, buildWorld(kind, seed));
      postMessage({ id, ok: 1 });
    } else postMessage({ id, ...runSql(db, sql) });
  } catch (x) { postMessage({ id, err: String(x.message || x) }); }
};
