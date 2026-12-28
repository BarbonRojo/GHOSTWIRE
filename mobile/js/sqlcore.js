/* SQLite helpers shared by the worker and the in-page fallback. */
function loadWorld(SQL, w) {
  const d = new SQL.Database();
  d.run('BEGIN');
  for (const [t, cols] of Object.entries(w.schema)) {
    d.run(`CREATE TABLE ${t} (${cols.map(c => c.join(' ')).join(', ')})`);
    const st = d.prepare(`INSERT INTO ${t} VALUES (${cols.map(() => '?').join(',')})`);
    for (const r of w.rows[t]) st.run(r);
    st.free();
  }
  d.run('COMMIT'); d.run('PRAGMA query_only = ON');
  return d;
}
function runSql(d, sql) {
  if (!/^\s*(--[^\n]*\n\s*|\/\*[\s\S]*?\*\/\s*)*(select|with|values)\b/i.test(sql)) throw new Error('The evidence is read-only. Start with SELECT or WITH.');
  const st = d.prepare(sql), rows = [];
  try { while (rows.length < 50000 && st.step()) rows.push(st.get()); return { cols: st.getColumnNames(), rows }; }
  finally { st.free(); }
}
