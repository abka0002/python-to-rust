// ───────────────────────── Line wrapping for the generated Rust ─────────────────────────
// A small subset of what rustfmt does: break long method chains and long argument lists.
function scanRust(s) {
  const n = s.length, depth = new Int16Array(n), str = new Uint8Array(n), stack = [];
  let i = 0;
  while (i < n) {
    const ch = s[i];
    if (ch === '"') {
      const st = i;
      i++;
      while (i < n && s[i] !== '"') { if (s[i] === "\\") i++; i++; }
      for (let k = st; k <= i && k < n; k++) { depth[k] = stack.length; str[k] = 1; }
      i++; continue;
    }
    if (ch === "'") {
      const m = /^'(?:\\(?:u\{[0-9a-fA-F]+\}|.)|[^\\'])'/.exec(s.slice(i, i + 14));
      if (m) { for (let k = i; k < i + m[0].length; k++) { depth[k] = stack.length; str[k] = 1; } i += m[0].length; continue; }
    }
    if (ch === "(" || ch === "[" || ch === "{") { depth[i] = stack.length; stack.push(ch); i++; continue; }
    if (ch === ")" || ch === "]" || ch === "}") {
      while (stack.length && stack[stack.length - 1] === "<") stack.pop();
      if (stack.length) stack.pop();
      depth[i] = stack.length; i++; continue;
    }
    if (ch === "<" && i > 0 && /[A-Za-z0-9_:]/.test(s[i - 1]) && i + 1 < n && !/[\s=<]/.test(s[i + 1])) { depth[i] = stack.length; stack.push("<"); i++; continue; }
    if (ch === ">" && stack.length && stack[stack.length - 1] === "<" && s[i - 1] !== "-" && s[i - 1] !== "=") { stack.pop(); depth[i] = stack.length; i++; continue; }
    depth[i] = stack.length; i++;
  }
  return { depth, str };
}
function splitTop(inner) {
  // split at commas that are not nested and not inside closure parameter bars
  const { depth, str } = scanRust(inner), items = [];
  let start = 0, bars = false, semi = false;
  for (let i = 0; i < inner.length; i++) {
    if (str[i] || depth[i] !== 0) continue;
    const ch = inner[i];
    if (ch === ";") semi = true;
    if (ch === "|") {
      if (bars) { bars = false; continue; }
      const before = inner.slice(start, i).trim();
      if (before === "" || before === "move") { if (inner[i + 1] === "|") i++; else bars = true; }
      continue;
    }
    if (ch === "," && !bars) { items.push(inner.slice(start, i).trim()); start = i + 1; }
  }
  const last = inner.slice(start).trim();
  if (last) items.push(last);
  return { items, semi };
}
function chainCalls(item) {
  const { depth, str } = scanRust(item);
  let k = 0;
  for (let i = 1; i < item.length; i++) if (item[i] === "." && depth[i] === 0 && !str[i] && /^\.[a-z_][A-Za-z0-9_]*(?:::<|\()/.test(item.slice(i, i + 40))) k++;
  return k;
}
function wrapLine(line, max, level = 0) {
  if (line.length <= max || level > 8) return [line];
  const ind = line.match(/^ */)[0], s = line.slice(ind.length);
  if (s.startsWith("//") || s.startsWith("#[") || s.includes("{ let mut ")) return [line];
  const isFn = /^fn /.test(s);
  const header = /\{$/.test(s) && !isFn;
  const { depth, str } = scanRust(s);
  const again = lines => lines.flatMap(l => wrapLine(l, max, level + 1));
  // 0. `let x = if a { b } else { c };` that does not fit: one line per branch, as rustfmt lays it out
  if (!header && !isFn) {
    const m = /^(.*?(?:[^=!<>]= |\breturn |=> )|)if /.exec(s);
    if (m && depth[m[1].length] === 0 && !str[m[1].length]) {
      const start = m[1].length, parts = [];
      let pos = start, ok = true, end = -1;
      while (ok) {
        let open = pos;
        while (open < s.length && !(s[open] === "{" && depth[open] === 0 && !str[open])) open++;
        let close = open + 1;
        while (close < s.length && !(s[close] === "}" && depth[close] === 0 && !str[close])) close++;
        if (close >= s.length) { ok = false; break; }
        const body = s.slice(open + 1, close).trim();
        if (!body || splitTop(body).semi) { ok = false; break; }
        parts.push({ head: s.slice(pos, open).trim(), body });
        const rest = s.slice(close + 1);
        const mm = /^ else (if .*?)?(?=\{)/.exec(rest);
        if (mm && (mm[1] === undefined || depth[close + 1 + 6] === 0)) { pos = close + 1 + 1; continue; }
        end = close;
        break;
      }
      const tail = ok ? s.slice(end + 1) : "x";
      if (ok && parts.length >= 2 && /^[;,]?$/.test(tail) && parts[parts.length - 1].head === "else") {
        const out = [];
        parts.forEach((p, k) => { out.push(ind + (k ? "} " : m[1]) + p.head + " {"); out.push(ind + "    " + p.body); });
        out.push(ind + "}" + tail);
        return again(out);
      }
    }
  }
  // 1. method chain
  if (!header && !isFn) {
    const dots = [];
    for (let i = 1; i < s.length; i++) {
      if (s[i] === "." && depth[i] === 0 && !str[i] && s[i - 1] !== "." && /^\.[a-z_][A-Za-z0-9_]*(?:::<|\()/.test(s.slice(i, i + 40))) dots.push(i);
    }
    // rustfmt keeps the first call next to a receiver no longer than one indent step (x.iter(), self.len())
    const root = dots.length ? /(?:^|[\s(\[=&*!|,])([A-Za-z_][A-Za-z0-9_]*)$/.exec(s.slice(0, dots[0])) : null;
    if (root && root[1].length <= 4 && dots.length >= 3) dots.shift();
    if (dots.length >= 2 || (dots.length === 1 && dots[0] > 30)) {
      // a receiver that itself needs several lines is followed by an un-indented chain, as rustfmt does
      const head = wrapLine(ind + s.slice(0, dots[0]), max, level + 1), pad = head.length > 1 ? ind : ind + "    ";
      const out = [];
      dots.forEach((d, k) => out.push(pad + s.slice(d, k + 1 < dots.length ? dots[k + 1] : s.length)));
      return [...head, ...again(out)];
    }
  }
  // 2. argument list / literal
  let usable = [];
  for (let lv = 0; lv < 3 && !usable.length; lv++) usable = groupsAt(lv);
  function groupsAt(lv) {
  const groups = [];
  for (let i = 0; i < s.length; i++) {
    if (str[i] || depth[i] !== lv || (s[i] !== "(" && s[i] !== "[")) continue;
    let j = i + 1;
    while (j < s.length && !(depth[j] === lv && !str[j] && (s[j] === ")" || s[j] === "]"))) j++;
    if (j >= s.length) break;
    groups.push({ open: i, close: j });
    i = j;
  }
  return groups.map(g => {
    const prev = g.open ? s[g.open - 1] : " ", inner = s.slice(g.open + 1, g.close);
    const { items, semi } = splitTop(inner);
    const call = s[g.open] === "(" ? /[A-Za-z0-9_!>]/.test(prev) : prev === "!";
    const index = s[g.open] === "[" && /[A-Za-z0-9_)\]]/.test(prev);
    if (semi || index || !items.length || (!call && items.length < 2) || g.close - g.open < 14) return null;
    // a single argument is moved to its own line only if that gains room, or if it is a method chain that will be split next
    if (items.length === 1 && ind.length + 4 + items[0].length + 1 > line.length - 8 && !(call && chainCalls(items[0]) >= 3)) return null;
    // f([a, b]) or f((a, b)): break inside the inner literal instead
    if (items.length === 1 && /^[\[(]/.test(items[0]) && /[\])]$/.test(items[0]) && splitTop(items[0].slice(1, -1)).items.length > 1 && scanRust(items[0]).depth.slice(1, -1).every(d => d >= 1)) return null;
    return { ...g, items };
  }).filter(Boolean);
  }
  if (!usable.length) return [line];
  const g = isFn ? usable[0] : usable.reduce((a, b) => (b.close - b.open >= a.close - a.open ? b : a));
  const out = [ind + s.slice(0, g.open + 1), ...g.items.map(it => ind + "    " + it + ","), ind + s.slice(g.close)];
  return again(out);
}
const wrapRust = (text, max = 100) => text.split("\n").flatMap(l => wrapLine(l, max)).join("\n");
