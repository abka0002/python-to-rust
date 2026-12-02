const fs = require("fs"), path = require("path");
const { convert } = require("./out/py2rs.js");
const files = [];
(function walk(d, depth) { if (depth > 3 || files.length > 600) return; for (const f of fs.readdirSync(d)) { const p = path.join(d, f); let st; try { st = fs.statSync(p); } catch { continue; } if (st.isDirectory()) walk(p, depth + 1); else if (f.endsWith(".py") && st.size < 120000) files.push(p); } })(process.argv[2], 0);
let ok = 0, syntax = 0, internal = 0, slow = 0; const seen = new Map();
for (const f of files) {
  const t0 = Date.now(); const r = convert(fs.readFileSync(f, "utf8")); const dt = Date.now() - t0;
  if (dt > 2000) { slow++; console.log("SLOW", dt, f); }
  if (r.ok) ok++; else if (r.internal) { internal++; const k = r.stack.split("\n").slice(0, 2).join(" | "); seen.set(k, (seen.get(k) || 0) + 1); if (seen.get(k) === 1) console.log("INTERNAL", f, "\n   ", k); } else { syntax++; if (syntax <= 5) console.log("SYNTAX", f, r.line, r.error); }
}
console.log({ files: files.length, ok, syntax, internal, slow });
for (const [k, v] of [...seen].sort((a, b) => b[1] - a[1]).slice(0, 15)) console.log(v, k);
