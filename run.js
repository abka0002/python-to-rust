// usage: node run.js file.py  → prints Rust to stdout, diagnostics to stderr
const fs = require("fs");
const { convert } = require("./out/py2rs.js");
const r = convert(fs.readFileSync(process.argv[2], "utf8"));
if (!r.ok) { console.error("ERROR line " + r.line + ": " + r.error); if (r.stack) console.error(r.stack); process.exit(2); }
process.stdout.write(r.rust);
for (const d of r.diags) console.error(`[${d.level}] ${d.line ? "L" + d.line + ": " : ""}${d.msg}`);
console.error(`stats: ${JSON.stringify(r.stats)}`);
