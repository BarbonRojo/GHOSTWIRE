/* Runs the player's Python in WebAssembly, off the main thread. It has no access to the computer's files or programs. */
import { loadPyodide } from '../py/pyodide.mjs';

/* CPython wants its standard library as a zip, so pack the readable source files into an uncompressed one in memory. */
const T = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
const crc = b => { let c = ~0; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
function pack(files) {
  const enc = new TextEncoder(), parts = [], dir = []; let at = 0, dirLen = 0;
  for (const [name, text] of files) {
    const n = enc.encode(name), d = enc.encode(text), c = crc(d), h = new DataView(new ArrayBuffer(30)), e = new DataView(new ArrayBuffer(46));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true); h.setUint16(12, 0x5c21, true); h.setUint32(14, c, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, n.length, true);
    e.setUint32(0, 0x02014b50, true); e.setUint16(4, 20, true); e.setUint16(6, 20, true); e.setUint16(8, 0x800, true); e.setUint16(14, 0x5c21, true); e.setUint32(16, c, true); e.setUint32(20, d.length, true); e.setUint32(24, d.length, true); e.setUint16(28, n.length, true); e.setUint32(42, at, true);
    parts.push(h, n, d); dir.push(e, n); at += 30 + n.length + d.length; dirLen += 46 + n.length;
  }
  const end = new DataView(new ArrayBuffer(22)); end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, dirLen, true); end.setUint32(16, at, true);
  return URL.createObjectURL(new Blob([...parts, ...dir, end]));
}
const HARNESS = `
def _run(source, sets):
    import json, io, contextlib, traceback, linecache
    out, hits = io.StringIO(), []
    linecache.cache["detector.py"] = (len(source), None, source.splitlines(True), "detector.py")
    try:
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
            ns = {"__name__": "detector"}
            exec(compile(source, "detector.py", "exec"), ns)
            fn = ns.get("detect")
            if not callable(fn):
                raise NameError("detect(tables) is missing from your code")
            for s in json.loads(sets):
                hits.append(sorted({str(x) for x in (fn(s) or [])}))
        err = ""
    except BaseException as e:
        tb = e.__traceback__
        while tb and tb.tb_frame.f_code.co_filename != "detector.py":
            tb = tb.tb_next
        err = "".join(traceback.format_exception(type(e), e, tb)).strip()
    return json.dumps({"hits": hits, "err": err, "out": out.getvalue()[-6000:]})
_run
`;
const ready = (async () => {
  const files = await (await fetch(new URL('../py/stdlib.json', import.meta.url))).json();
  const py = await loadPyodide({ indexURL: new URL('../py/', import.meta.url).href, stdLibURL: pack(files) });
  return { run: py.runPython(HARNESS), version: py.runPython('import sys; sys.version.split()[0]') };
})();
ready.then(r => postMessage({ ready: r.version }), e => postMessage({ dead: String(e.message || e) }));
onmessage = async e => { try { const { run } = await ready; postMessage({ id: e.data.id, ...JSON.parse(run(e.data.source, e.data.sets)) }); } catch (x) { postMessage({ id: e.data.id, err: String(x.message || x), hits: [], out: '' }); } };
