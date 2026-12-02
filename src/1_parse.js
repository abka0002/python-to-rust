// ───────────────────────── Tokenizer and parser (Python subset) ─────────────────────────
class PyError extends Error {
  constructor(msg, line) { super(msg); this.line = line; }
}

const KEYWORDS = new Set(("False None True and as assert async await break class continue def del elif else except " +
  "finally for from global if import in is lambda nonlocal not or pass raise return try while with yield").split(" "));
const OPS = ["**=", "//=", ">>=", "<<=", "...", "!=", "==", "<=", ">=", "->", ":=", "+=", "-=", "*=", "/=", "%=", "&=", "|=",
  "^=", "@=", "**", "//", "<<", ">>", "+", "-", "*", "/", "%", "@", "&", "|", "^", "~", "<", ">", "(", ")", "[", "]", "{", "}",
  ",", ":", ".", ";", "="];
const AUG_OPS = ["**=", "//=", ">>=", "<<=", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "@="];

// the named characters (\N{…}) that scientific code tends to use; any other name is left as written
const UNI_NAMES = { "DEGREE SIGN": "\u00b0", "MICRO SIGN": "\u00b5", "PLUS-MINUS SIGN": "\u00b1", "MULTIPLICATION SIGN": "\u00d7", "DIVISION SIGN": "\u00f7", "EN DASH": "\u2013",
  "EM DASH": "\u2014", "BULLET": "\u2022", "RIGHTWARDS ARROW": "\u2192", "LEFTWARDS ARROW": "\u2190", "INFINITY": "\u221e", "CHECK MARK": "\u2713", "EURO SIGN": "\u20ac", "MINUS SIGN": "\u2212",
  "GREEK SMALL LETTER ALPHA": "\u03b1", "GREEK SMALL LETTER BETA": "\u03b2", "GREEK SMALL LETTER LAMDA": "\u03bb", "GREEK SMALL LETTER MU": "\u03bc", "GREEK SMALL LETTER PI": "\u03c0",
  "GREEK SMALL LETTER SIGMA": "\u03c3", "GREEK SMALL LETTER THETA": "\u03b8", "GREEK CAPITAL LETTER DELTA": "\u0394", "GREEK CAPITAL LETTER OMEGA": "\u03a9", "NO-BREAK SPACE": "\u00a0" };
function cook(s) {
  return s.replace(/\\(\n|N\{[^}]*\}|x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|U[0-9a-fA-F]{8}|[0-7]{1,3}|[\s\S])/g, (m, e) => {
    if (e[0] === "N" && e[1] === "{") return UNI_NAMES[e.slice(2, -1).toUpperCase()] || m;
    switch (e[0]) {
      case "\n": return "";
      case "n": return "\n";
      case "t": return "\t";
      case "r": return "\r";
      case "\\": return "\\";
      case "'": return "'";
      case '"': return '"';
      case "a": return "\x07";
      case "b": return "\b";
      case "f": return "\f";
      case "v": return "\v";
      case "x": case "u": case "U": return String.fromCodePoint(parseInt(e.slice(1), 16));
      default: return /^[0-7]/.test(e) ? String.fromCharCode(parseInt(e, 8)) : m;
    }
  });
}

function tokenize(src) {
  src = src.replace(/\r\n?/g, "\n");
  const toks = [], comments = [], indents = [0];
  const n = src.length;
  let i = 0, line = 1, depth = 0, bol = true;
  const STR = /[rRbBfFuU]{0,2}("""|'''|"|')/y;
  const NUM = /(?:0[xX][\da-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|(?:\d[\d_]*(?:\.[\d_]*)?|\.\d[\d_]*)(?:[eE][+-]?\d+)?)[jJ]?/y;
  const NAME = /[A-Za-z_\u0080-￿][\w\u0080-￿]*/y;
  const add = (type, value, extra) => { const t = { type, value, line }; if (extra) Object.assign(t, extra); toks.push(t); return t; };
  while (i < n) {
    if (bol && depth === 0) {
      let j = i, col = 0;
      while (j < n && (src[j] === " " || src[j] === "\t" || src[j] === "\f")) { col = src[j] === "\t" ? col + 8 - (col % 8) : col + 1; j++; }
      if (j >= n) { i = j; break; }
      if (src[j] === "\n") { i = j + 1; line++; continue; }
      if (src[j] === "#") {
        let k = src.indexOf("\n", j); if (k < 0) k = n;
        comments.push({ line, text: src.slice(j + 1, k).trimEnd(), own: true });
        i = k; continue;
      }
      i = j; bol = false;
      if (col > indents[indents.length - 1]) { indents.push(col); add("INDENT", ""); }
      else if (col < indents[indents.length - 1]) {
        while (col < indents[indents.length - 1]) { indents.pop(); add("DEDENT", ""); }
        if (col !== indents[indents.length - 1]) throw new PyError("inconsistent indentation", line);
      }
    }
    const ch = src[i];
    if (ch === "\n") { if (depth === 0) { add("NEWLINE", ""); bol = true; } i++; line++; continue; }
    if (ch === " " || ch === "\t" || ch === "\f") { i++; continue; }
    if (ch === "\\" && src[i + 1] === "\n") { i += 2; line++; continue; }
    if (ch === "#") {
      let k = src.indexOf("\n", i); if (k < 0) k = n;
      comments.push({ line, text: src.slice(i + 1, k).trimEnd(), own: false });
      i = k; continue;
    }
    STR.lastIndex = i;
    let m = STR.exec(src);
    if (m) {
      const q = m[1], prefix = m[0].slice(0, m[0].length - q.length).toLowerCase();
      const j = strEnd(src, i + m[0].length, q, prefix.includes("f"), line);
      const body = src.slice(i + m[0].length, j), raw = prefix.includes("r"), isF = prefix.includes("f");
      add("STRING", raw || isF ? body : cook(body), { f: isF, bytes: prefix.includes("b"), raw, src: body });
      line += (body.match(/\n/g) || []).length;
      i = j + q.length; continue;
    }
    if ((ch >= "0" && ch <= "9") || (ch === "." && /\d/.test(src[i + 1] || ""))) {
      NUM.lastIndex = i; m = NUM.exec(src);
      add("NUMBER", m[0]); i += m[0].length; continue;
    }
    NAME.lastIndex = i; m = NAME.exec(src);
    if (m) { add("NAME", m[0]); i += m[0].length; continue; }
    let op = null;
    for (const o of OPS) if (src.startsWith(o, i)) { op = o; break; }
    if (!op) throw new PyError("unexpected character " + JSON.stringify(ch), line);
    if ("([{".includes(op)) depth++; else if (")]}".includes(op)) depth = Math.max(0, depth - 1);
    add("OP", op); i += op.length;
  }
  if (toks.length && toks[toks.length - 1].type !== "NEWLINE") add("NEWLINE", "");
  while (indents.length > 1) { indents.pop(); add("DEDENT", ""); }
  add("EOF", "");
  return { toks, comments };
}

function numNode(raw, line) {
  if (/[jJ]$/.test(raw)) throw new PyError("complex numbers are not supported", line);
  const lower = raw.toLowerCase();
  const based = /^0[xbo]/.test(lower);
  const isFloat = !based && /[.e]/.test(lower);
  let text = lower;
  if (isFloat) {
    if (text.startsWith(".")) text = "0" + text;
    text = text.replace(/\.(?=e|$)/, ".0");
  } else if (!based) {
    text = text.replace(/^0+(?=\d)/, "");
  }
  return { type: "Num", isFloat, raw: text, value: Number(lower.replace(/_/g, "")), line };
}

function setLine(node, line) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) { node.forEach(x => setLine(x, line)); return; }
  if (node.type) node.line = line;
  for (const k in node) if (k !== "line" && typeof node[k] === "object") setLine(node[k], line);
}

// Index of the quote that closes a string whose text starts at `start`. Inside the {…} of an f-string,
// quotes belong to nested strings (Python 3.12 allows the same kind of quote there).
function strEnd(src, start, q, isF, line) {
  let j = start, depth = 0;
  for (;;) {
    if (j >= src.length) throw new PyError("unterminated string", line);
    const ch = src[j];
    if (ch === "\\") { j += 2; continue; }
    if (isF && depth > 0) {
      if (ch === "'" || ch === '"') {
        const q2 = src.startsWith(ch.repeat(3), j) ? ch.repeat(3) : ch;
        let p = j;
        while (p > start && /[A-Za-z]/.test(src[p - 1])) p--;
        j = strEnd(src, j + q2.length, q2, /f/i.test(src.slice(p, j)), line) + q2.length;
        continue;
      }
      if (ch === "{") depth++;
      else if (ch === "}") depth--;
      j++; continue;
    }
    if (isF && ch === "{") { if (src[j + 1] === "{") { j += 2; continue; } depth = 1; j++; continue; }
    if (src.startsWith(q, j)) return j;
    if (ch === "\n" && q.length === 1) throw new PyError("unterminated string", line);
    j++;
  }
}
function parseFString(tok, parts) {
  const s = tok.src;
  let lit = "", i = 0;
  const flush = () => { if (lit) { parts.push({ lit: tok.raw ? lit : cook(lit) }); lit = ""; } };
  while (i < s.length) {
    const ch = s[i];
    if (ch === "\\" && !tok.raw) {
      // \N{NAME} is a character, not a replacement field; any other escape is cooked later
      const m = /^\\N\{[^}]*\}/.exec(s.slice(i, i + 80));
      lit += m ? m[0] : s.slice(i, i + 2);
      i += m ? m[0].length : 2;
      continue;
    }
    if (ch === "{") {
      if (s[i + 1] === "{") { lit += "{"; i += 2; continue; }
      let j = i + 1, d = 0, q = null, colon = -1, bang = -1;
      for (; j < s.length; j++) {
        const x = s[j];
        if (q) { if (x === "\\") j++; else if (x === q) q = null; continue; }
        if (colon < 0 && (x === "'" || x === '"')) { q = x; continue; }
        if ("([{".includes(x)) d++;
        else if (x === ")" || x === "]") d--;
        else if (x === "}") { if (d === 0) break; d--; }
        else if (d === 0 && colon < 0 && x === ":" ) colon = j;
        else if (d === 0 && colon < 0 && bang < 0 && x === "!" && s[j + 1] !== "=") bang = j;
      }
      if (j >= s.length) throw new PyError("unterminated expression in f-string", tok.line);
      const end = bang >= 0 ? bang : colon >= 0 ? colon : j;
      let exprSrc = s.slice(i + 1, end);
      const conv = bang >= 0 ? s[bang + 1] : null;
      const spec = colon >= 0 ? s.slice(colon + 1, j) : "";
      let debug = false;
      if (/[^=!<>]=\s*$/.test(exprSrc)) { debug = true; exprSrc = exprSrc.replace(/=\s*$/, ""); }
      flush();
      const sub = new Parser(tokenize(exprSrc.trim()).toks);
      const expr = sub.testlist();
      if (sub.tok.type !== "NEWLINE" && sub.tok.type !== "EOF") throw new PyError("cannot parse expression in f-string", tok.line);
      setLine(expr, tok.line);
      parts.push({ expr, conv, spec, debug, text: exprSrc.trim() });
      i = j + 1; continue;
    }
    if (ch === "}") {
      if (s[i + 1] === "}") { lit += "}"; i += 2; continue; }
      throw new PyError("single '}' in f-string", tok.line);
    }
    lit += ch; i++;
  }
  flush();
}

class Parser {
  constructor(toks) { this.t = toks; this.i = 0; }
  get tok() { return this.t[this.i]; }
  is(v) { const t = this.t[this.i]; return (t.type === "OP" || t.type === "NAME") && t.value === v; }
  accept(v) { if (this.is(v)) { this.i++; return true; } return false; }
  expect(v) { if (!this.accept(v)) this.fail(`expected '${v}'`); }
  fail(msg) {
    const t = this.tok;
    const found = t.type === "EOF" ? "end of file" : t.type === "NEWLINE" ? "end of line" : t.type === "INDENT" || t.type === "DEDENT" ? "a change of indentation" : JSON.stringify(t.value);
    throw new PyError(/not supported/.test(msg) ? msg : `${msg} (found ${found})`, t.line);
  }
  noYield() { this.sawYield = true; this.fail("generators (yield) are not supported"); }
  name() { const t = this.tok; if (t.type !== "NAME" || KEYWORDS.has(t.value)) this.fail("expected a name"); this.i++; return t.value; }
  atEnd() { const t = this.tok; return t.type === "NEWLINE" || t.type === "EOF" || (t.type === "OP" && t.value === ";"); }
  lastLine() { let k = this.i - 1; while (k > 0 && ["NEWLINE", "INDENT", "DEDENT", "EOF"].includes(this.t[k].type)) k--; return this.t[Math.max(k, 0)].line; }

  module() {
    const body = [];
    while (this.tok.type !== "EOF") {
      if (this.tok.type === "NEWLINE" || this.tok.type === "DEDENT" || this.tok.type === "INDENT") { this.i++; continue; }
      this.pushStmt(body);
    }
    return { type: "Module", body };
  }
  pushStmt(body) {
    const start = this.i;
    try {
      const s = this.statement();
      const end = this.lastLine();
      for (const x of Array.isArray(s) ? s : [s]) { if (x.endLine === undefined) x.endLine = end; body.push(x); }
    } catch (e) {
      // only known-unsupported constructs are skipped; anything else is a real syntax error
      if (!(e instanceof PyError) || !/not supported/.test(e.message)) throw e;
      this.i = start;
      body.push(this.skip(e.message));
      if (this.i === start) this.i++;
    }
  }
  skip(reason) {
    const first = this.tok;
    while (this.tok.type !== "NEWLINE" && this.tok.type !== "EOF") this.i++;
    if (this.tok.type === "NEWLINE") this.i++;
    const blockOf = () => {
      if (this.tok.type !== "INDENT") return;
      let d = 0;
      do {
        if (this.tok.type === "INDENT") d++; else if (this.tok.type === "DEDENT") d--;
        this.i++;
      } while (d > 0 && this.tok.type !== "EOF");
    };
    blockOf();
    // clauses that belong to the skipped statement go with it
    while (this.tok.type === "NAME" && ["elif", "else", "except", "finally"].includes(this.tok.value)) {
      while (this.tok.type !== "NEWLINE" && this.tok.type !== "EOF") this.i++;
      if (this.tok.type === "NEWLINE") this.i++;
      blockOf();
    }
    return { type: "Unsupported", line: first.line, endLine: this.lastLine(), reason };
  }
  block() {
    this.expect(":");
    const body = [];
    if (this.tok.type === "NEWLINE") {
      this.i++;
      if (this.tok.type !== "INDENT") this.fail("expected an indented block");
      this.i++;
      while (this.tok.type !== "DEDENT" && this.tok.type !== "EOF") {
        if (this.tok.type === "NEWLINE") { this.i++; continue; }
        this.pushStmt(body);
      }
      if (this.tok.type === "DEDENT") this.i++;
    } else {
      const end = this.tok.line;
      for (const x of this.simpleLine()) { x.endLine = end; body.push(x); }
    }
    return body;
  }

  statement() {
    const t = this.tok, line = t.line;
    if (t.type === "OP" && t.value === "@") {
      const decorators = [];
      while (this.accept("@")) {
        decorators.push(this.test());
        if (this.tok.type !== "NEWLINE") this.fail("expected end of line after decorator");
        this.i++;
      }
      if (this.is("def")) return this.funcDef(decorators, line);
      if (this.is("class")) return this.classDef(decorators, line);
      if (this.is("async")) this.fail("async code is not supported");
      this.fail("expected def or class after decorator");
    }
    if (t.type === "NAME") {
      switch (t.value) {
        case "if": return this.ifStmt();
        case "while": {
          this.i++;
          const test = this.namedTest(), body = this.block();
          const orelse = this.accept("else") ? this.block() : [];
          return { type: "While", test, body, orelse, line };
        }
        case "for": {
          this.i++;
          const target = this.targetList();
          this.expect("in");
          const iter = this.testlist(true), body = this.block();
          const orelse = this.accept("else") ? this.block() : [];
          return { type: "For", target, iter, body, orelse, line };
        }
        case "def": return this.funcDef([], line);
        case "class": return this.classDef([], line);
        case "try": return this.tryStmt();
        case "with": return this.withStmt();
        case "type": {
          // `type Alias = …` (Python 3.12) has no effect at run time
          const nx = this.t[this.i + 1], n2 = this.t[this.i + 2];
          if (nx && nx.type === "NAME" && n2 && n2.type === "OP" && (n2.value === "=" || n2.value === "[")) {
            while (this.tok.type !== "NEWLINE" && this.tok.type !== "EOF") this.i++;
            if (this.tok.type === "NEWLINE") this.i++;
            return [];
          }
          break;
        }
        case "async": this.fail("async code is not supported");
        // falls through
        case "match": if (this.looksLikeMatch()) return this.matchStmt(); break;
      }
    }
    return this.simpleLine();
  }
  // match / case over literals, constants, alternatives (a | b), a capture name and _ is an if / elif chain;
  // the generator turns such a chain back into a Rust match
  matchStmt() {
    const line = this.tok.line;
    this.i++;
    const subject = this.testlist(true);
    this.expect(":");
    if (this.tok.type !== "NEWLINE") this.fail("expected a new line after match …:");
    this.i++;
    if (this.tok.type !== "INDENT") this.fail("expected indented case clauses");
    this.i++;
    const cases = [];
    while (this.tok.type !== "DEDENT" && this.tok.type !== "EOF") {
      if (this.tok.type === "NEWLINE") { this.i++; continue; }
      if (!(this.tok.type === "NAME" && this.tok.value === "case")) this.fail("expected a case clause");
      const at = this.tok.line;
      this.i++;
      if (this.is("(") || this.is("[") || this.is("{") || this.is("*")) throw new PyError("case patterns that take a value apart (sequences, mappings, classes) are not supported", line);
      // case patterns have a grammar of their own (`str() as doc`, `Point(x=0)`, `_ as other`): whatever is not one of the
      // simple forms understood here is reported as unsupported, never as a syntax error
      let pat, guard;
      try {
        pat = this.orTest();
        guard = this.accept("if") ? this.test() : null;
        if (!this.is(":")) this.fail("expected ':'");
      } catch (e) {
        if (!(e instanceof PyError)) throw e;
        throw new PyError("this kind of case pattern is not supported (literals, constants, a | b, a name and _ are)", line);
      }
      cases.push({ pat, guard, body: this.block(), line: at });
    }
    if (this.tok.type === "DEDENT") this.i++;
    const simple = n => n.type === "Name" || (n.type === "Attribute" && simple(n.value));
    if (!simple(subject)) throw new PyError("match on anything but a plain variable or attribute is not supported", line);
    const alts = p => (p.type === "BinOp" && p.op === "|" ? [...alts(p.left), ...alts(p.right)] : [p]);
    const isValue = p => ["Num", "Str", "Bool", "NoneLit"].includes(p.type) || (p.type === "UnaryOp" && p.op === "-" && p.operand.type === "Num") || (p.type === "Attribute" && simple(p));
    let first = null, last = null;
    for (const cs of cases) {
      const as = alts(cs.pat);
      let test = null, pre = [];
      if (as.every(isValue)) {
        test = as.length === 1 ? { type: "Compare", left: cloneAst(subject), ops: ["=="], comparators: [as[0]], line: cs.line }
          : { type: "Compare", left: cloneAst(subject), ops: ["in"], comparators: [{ type: "Tuple", elts: as, line: cs.line }], line: cs.line };
      } else if (as.length === 1 && as[0].type === "Name") {
        if (as[0].id !== "_") { if (cs.guard) throw new PyError("a case that captures a name and has an if guard is not supported", line); pre = [{ type: "Assign", targets: [as[0]], value: cloneAst(subject), line: cs.line, endLine: cs.line }]; }
      } else throw new PyError("this kind of case pattern is not supported (literals, constants, a | b, a name and _ are)", line);
      if (cs.guard) test = test ? { type: "BoolOp", op: "and", values: [test, cs.guard], line: cs.line } : cs.guard;
      const body = [...pre, ...cs.body];
      if (!test) { if (!last) return body; last.orelse = body; break; }
      const node = { type: "If", test, body, orelse: [], line: first ? cs.line : line };
      if (last) { last.orelse = [node]; node.endLine = this.lastLine(); } else first = node;
      last = node;
    }
    return first || [];
  }
  looksLikeMatch() {
    let k = this.i + 1;
    const nx = this.t[k];
    if (nx.type === "OP" && ["=", ".", ",", ")", "]", ":"].includes(nx.value)) return false;
    while (this.t[k].type !== "NEWLINE" && this.t[k].type !== "EOF") k++;
    const prev = this.t[k - 1];
    return prev.type === "OP" && prev.value === ":" && this.t[k + 1] && this.t[k + 1].type === "INDENT";
  }
  simpleLine() {
    const out = [];
    do {
      if (this.tok.type === "NEWLINE" || this.tok.type === "EOF") break;
      out.push(this.simple());
    } while (this.accept(";"));
    if (this.tok.type !== "NEWLINE" && this.tok.type !== "EOF") this.fail("unexpected syntax");
    if (this.tok.type === "NEWLINE") this.i++;
    return out;
  }
  ifStmt() {
    const line = this.tok.line;
    this.i++;
    const test = this.namedTest(), body = this.block();
    let orelse = [];
    if (this.is("elif")) { const e = this.ifStmt(); e.endLine = this.lastLine(); orelse = [e]; }
    else if (this.accept("else")) orelse = this.block();
    return { type: "If", test, body, orelse, line };
  }
  funcDef(decorators, line) {
    this.expect("def");
    const name = this.name();
    if (this.is("[")) this.fail("generic functions (def f[T]) are not supported");
    this.expect("(");
    const params = [];
    let vararg = null, kwarg = null;
    while (!this.is(")")) {
      if (this.accept("**")) { kwarg = this.name(); if (this.accept(":")) this.test(); }
      else if (this.accept("*")) { if (!this.is(",") && !this.is(")")) { vararg = this.name(); if (this.accept(":")) this.test(); } }
      else if (this.accept("/")) { /* positional-only marker */ }
      else {
        const p = { name: this.name(), ann: null, def: null };
        if (this.accept(":")) p.ann = this.test();
        if (this.accept("=")) p.def = this.test();
        params.push(p);
      }
      if (!this.accept(",")) break;
    }
    this.expect(")");
    const returns = this.accept("->") ? this.test() : null;
    const outer = this.sawYield;
    this.sawYield = false;
    const body = this.block();
    const gen = this.sawYield;
    this.sawYield = outer;
    return { type: "FunctionDef", name, params, vararg, kwarg, returns, body, decorators, line, isGen: gen };
  }
  classDef(decorators, line) {
    this.expect("class");
    const name = this.name();
    if (this.is("[")) this.fail("generic classes (class C[T]) are not supported");
    const bases = [];
    if (this.accept("(")) {
      while (!this.is(")")) {
        const t = this.tok, nx = this.t[this.i + 1];
        if (t.type === "NAME" && nx.type === "OP" && nx.value === "=") { this.i += 2; this.test(); }
        else bases.push(this.test());
        if (!this.accept(",")) break;
      }
      this.expect(")");
    }
    const body = this.block();
    return { type: "ClassDef", name, bases, body, decorators, line };
  }
  tryStmt() {
    const line = this.tok.line;
    this.i++;
    const body = this.block(), handlers = [];
    let orelse = [], finalbody = [];
    while (this.is("except")) {
      const hl = this.tok.line;
      this.i++;
      if (this.is("*")) this.fail("except* is not supported");
      let etype = null, name = null;
      if (!this.is(":")) { etype = this.test(); if (this.accept("as")) name = this.name(); }
      handlers.push({ etype, name, body: this.block(), line: hl });
    }
    if (this.accept("else")) orelse = this.block();
    if (this.accept("finally")) finalbody = this.block();
    if (!handlers.length && !finalbody.length) this.fail("expected except or finally");
    return { type: "Try", body, handlers, orelse, finalbody, line };
  }
  withStmt() {
    const line = this.tok.line;
    this.i++;
    const items = [];
    // `with (open(a) as f, open(b) as g):` — the parentheses wrap the whole item list
    let wrapped = false;
    if (this.is("(")) {
      let k = this.i + 1, depth = 1, sawAs = false;
      for (; depth > 0 && this.t[k].type !== "EOF"; k++) {
        const tk = this.t[k];
        if (tk.type === "OP" && "([{".includes(tk.value)) depth++;
        else if (tk.type === "OP" && ")]}".includes(tk.value)) depth--;
        else if (depth === 1 && tk.type === "NAME" && tk.value === "as") sawAs = true;
      }
      wrapped = sawAs && this.t[k].type === "OP" && this.t[k].value === ":";
    }
    if (wrapped) this.i++;
    do {
      if (wrapped && this.is(")")) break;
      const ctx = this.test();
      const v = this.accept("as") ? this.targetAtom() : null;
      items.push({ ctx, v });
    } while (this.accept(","));
    if (wrapped) this.expect(")");
    return { type: "With", items, body: this.block(), line };
  }
  simple() {
    const t = this.tok, line = t.line;
    if (t.type === "NAME") {
      switch (t.value) {
        case "pass": this.i++; return { type: "Pass", line };
        case "break": this.i++; return { type: "Break", line };
        case "continue": this.i++; return { type: "Continue", line };
        case "return": this.i++; return { type: "Return", value: this.atEnd() ? null : this.testlist(true), line };
        case "raise": {
          this.i++;
          let exc = null;
          if (!this.atEnd()) { exc = this.test(); if (this.accept("from")) this.test(); }
          return { type: "Raise", exc, line };
        }
        case "global": case "nonlocal": {
          this.i++;
          const names = [this.name()];
          while (this.accept(",")) names.push(this.name());
          return { type: "Global", names, kw: t.value, line };
        }
        case "import": {
          this.i++;
          const names = [];
          do {
            let mod = this.name();
            while (this.accept(".")) mod += "." + this.name();
            names.push({ mod, as: this.accept("as") ? this.name() : null });
          } while (this.accept(","));
          return { type: "Import", names, line };
        }
        case "from": {
          this.i++;
          let mod = "";
          while (this.is(".") || this.is("...")) { mod += this.tok.value; this.i++; }
          if (!this.is("import")) { mod += this.name(); while (this.accept(".")) mod += "." + this.name(); }
          this.expect("import");
          const names = [], paren = this.accept("(");
          if (this.accept("*")) names.push({ name: "*", as: null });
          else do {
            if (paren && this.is(")")) break;
            const nm = this.name();
            names.push({ name: nm, as: this.accept("as") ? this.name() : null });
          } while (this.accept(","));
          if (paren) this.expect(")");
          return { type: "ImportFrom", mod, names, line };
        }
        case "assert": {
          this.i++;
          const test = this.test();
          return { type: "Assert", test, msg: this.accept(",") ? this.test() : null, line };
        }
        case "del": {
          this.i++;
          const targets = [this.trailers()];
          while (this.accept(",")) targets.push(this.trailers());
          return { type: "Delete", targets, line };
        }
        case "yield": {
          // a plain `yield x` statement; a generator that receives values (x = yield) stays unsupported
          this.i++;
          this.sawYield = true;
          if (this.accept("from")) return { type: "YieldFrom", value: this.test(), line };
          return { type: "Yield", value: this.atEnd() ? null : this.testlist(true), line };
        }
      }
    }
    const first = this.testlist(true);
    if (this.accept(":")) {
      const ann = this.test();
      return { type: "AnnAssign", target: first, ann, value: this.accept("=") ? this.testlist(true) : null, line };
    }
    for (const op of AUG_OPS) if (this.accept(op)) return { type: "AugAssign", target: first, op: op.slice(0, -1), value: this.testlist(true), line };
    if (this.is("=")) {
      const chain = [first];
      while (this.accept("=")) {
        if (this.is("yield")) this.noYield();
        chain.push(this.testlist(true));
      }
      const value = chain.pop();
      return { type: "Assign", targets: chain, value, line };
    }
    return { type: "Expr", value: first, line };
  }

  // ── expressions ──
  testlist(star) {
    const line = this.tok.line;
    const first = this.starOrTest(star);
    if (!this.is(",")) return first;
    const elts = [first];
    while (this.accept(",")) {
      const t = this.tok;
      if (t.type === "NEWLINE" || t.type === "EOF" || (t.type === "OP" && [")", "]", "}", "=", ";", ":"].includes(t.value))) break;
      elts.push(this.starOrTest(star));
    }
    return { type: "Tuple", elts, line };
  }
  starOrTest(star) {
    if (star && this.is("*")) { const line = this.tok.line; this.i++; return { type: "Starred", value: this.bitor(), line }; }
    return this.namedTest();
  }
  namedTest() {
    const t = this.tok, nx = this.t[this.i + 1];
    if (t.type === "NAME" && !KEYWORDS.has(t.value) && nx && nx.type === "OP" && nx.value === ":=") {
      this.i += 2;
      return { type: "NamedExpr", target: t.value, value: this.test(), line: t.line };
    }
    return this.test();
  }
  test() {
    if (this.is("lambda")) return this.lambda();
    const line = this.tok.line;
    const e = this.orTest();
    if (this.is("if")) {
      this.i++;
      const test = this.orTest();
      this.expect("else");
      return { type: "IfExp", test, body: e, orelse: this.test(), line };
    }
    return e;
  }
  lambda() {
    const line = this.tok.line;
    this.i++;
    const params = [];
    while (!this.is(":")) {
      if (this.is("*") || this.is("**")) this.fail("lambda with *args is not supported");
      const p = { name: this.name(), def: null };
      if (this.accept("=")) p.def = this.test();
      params.push(p);
      if (!this.accept(",")) break;
    }
    this.expect(":");
    return { type: "Lambda", params, body: this.test(), line };
  }
  orTest() {
    const line = this.tok.line;
    const e = this.andTest();
    if (!this.is("or")) return e;
    const values = [e];
    while (this.accept("or")) values.push(this.andTest());
    return { type: "BoolOp", op: "or", values, line };
  }
  andTest() {
    const line = this.tok.line;
    const e = this.notTest();
    if (!this.is("and")) return e;
    const values = [e];
    while (this.accept("and")) values.push(this.notTest());
    return { type: "BoolOp", op: "and", values, line };
  }
  notTest() {
    if (this.is("not")) { const line = this.tok.line; this.i++; return { type: "UnaryOp", op: "not", operand: this.notTest(), line }; }
    return this.comparison();
  }
  comparison() {
    const line = this.tok.line;
    const left = this.bitor(), ops = [], comparators = [];
    for (;;) {
      const t = this.tok, nx = this.t[this.i + 1];
      let op = null;
      if (t.type === "OP" && ["<", ">", "==", ">=", "<=", "!="].includes(t.value)) { op = t.value; this.i++; }
      else if (t.type === "NAME" && t.value === "in") { op = "in"; this.i++; }
      else if (t.type === "NAME" && t.value === "not" && nx.type === "NAME" && nx.value === "in") { op = "not in"; this.i += 2; }
      else if (t.type === "NAME" && t.value === "is") { this.i++; op = this.accept("not") ? "is not" : "is"; }
      else break;
      ops.push(op); comparators.push(this.bitor());
    }
    return ops.length ? { type: "Compare", left, ops, comparators, line } : left;
  }
  binLevel(next, ops) {
    const line = this.tok.line;
    let e = next.call(this);
    for (;;) {
      const t = this.tok;
      if (t.type === "OP" && ops.includes(t.value)) { this.i++; e = { type: "BinOp", op: t.value, left: e, right: next.call(this), line }; }
      else return e;
    }
  }
  bitor() { return this.binLevel(this.bitxor, ["|"]); }
  bitxor() { return this.binLevel(this.bitand, ["^"]); }
  bitand() { return this.binLevel(this.shift, ["&"]); }
  shift() { return this.binLevel(this.arith, ["<<", ">>"]); }
  arith() { return this.binLevel(this.term, ["+", "-"]); }
  term() { return this.binLevel(this.factor, ["*", "/", "//", "%", "@"]); }
  factor() {
    const t = this.tok;
    if (t.type === "OP" && (t.value === "-" || t.value === "+" || t.value === "~")) {
      this.i++;
      return { type: "UnaryOp", op: t.value, operand: this.factor(), line: t.line };
    }
    return this.power();
  }
  power() {
    const line = this.tok.line;
    const base = this.trailers();
    if (this.accept("**")) return { type: "BinOp", op: "**", left: base, right: this.factor(), line };
    return base;
  }
  trailers() {
    if (this.is("await")) this.fail("await is not supported");
    let e = this.atom();
    for (;;) {
      const line = this.tok.line;
      if (this.accept("(")) { const a = this.callArgs(); e = { type: "Call", func: e, args: a.args, keywords: a.keywords, line }; }
      else if (this.accept("[")) { const index = this.subscript(); this.expect("]"); e = { type: "Subscript", value: e, index, line }; }
      else if (this.is(".")) {
        this.i++;
        const t = this.tok;
        if (t.type !== "NAME") this.fail("expected an attribute name");
        this.i++;
        e = { type: "Attribute", value: e, attr: t.value, line };
      } else return e;
    }
  }
  callArgs() {
    const args = [], keywords = [];
    while (!this.is(")")) {
      const t = this.tok, nx = this.t[this.i + 1];
      if (this.accept("**")) keywords.push({ name: null, value: this.test() });
      else if (this.is("*")) { this.i++; args.push({ type: "Starred", value: this.test(), line: t.line }); }
      else if (t.type === "NAME" && !KEYWORDS.has(t.value) && nx.type === "OP" && nx.value === "=") { this.i += 2; keywords.push({ name: t.value, value: this.test() }); }
      else {
        let a = this.namedTest();
        if (this.is("for")) a = { type: "GenExp", elt: a, gens: this.compFor(), line: t.line };
        args.push(a);
      }
      if (!this.accept(",")) break;
    }
    this.expect(")");
    return { args, keywords };
  }
  subscript() {
    const line = this.tok.line;
    const first = this.sliceItem();
    if (!this.is(",")) return first;
    const elts = [first];
    while (this.accept(",")) { if (this.is("]")) break; elts.push(this.sliceItem()); }
    return { type: "Tuple", elts, line };
  }
  sliceItem() {
    const line = this.tok.line;
    let lower = null, upper = null, step = null;
    if (!this.is(":")) { lower = this.test(); if (!this.is(":")) return lower; }
    this.expect(":");
    if (!this.is("]") && !this.is(",") && !this.is(":")) upper = this.test();
    if (this.accept(":")) { if (!this.is("]") && !this.is(",")) step = this.test(); }
    return { type: "Slice", lower, upper, step, line };
  }
  compFor() {
    const gens = [];
    while (this.is("for") || this.is("async")) {
      if (this.is("async")) this.fail("async comprehensions are not supported");
      this.i++;
      const target = this.targetList();
      this.expect("in");
      const iter = this.orTest(), ifs = [];
      while (this.accept("if")) ifs.push(this.orTest());
      gens.push({ target, iter, ifs });
    }
    return gens;
  }
  targetAtom() {
    if (this.is("*")) { const line = this.tok.line; this.i++; return { type: "Starred", value: this.trailers(), line }; }
    return this.trailers();
  }
  targetList() {
    const line = this.tok.line;
    const first = this.targetAtom();
    if (!this.is(",")) return first;
    const elts = [first];
    while (this.accept(",")) { if (this.is("in") || this.is("=")) break; elts.push(this.targetAtom()); }
    return { type: "Tuple", elts, line };
  }
  strings() {
    const line = this.tok.line, toks = [];
    while (this.tok.type === "STRING") { toks.push(this.tok); this.i++; }
    if (toks.some(t => t.bytes)) throw new PyError("bytes literals are not supported", line);
    if (!toks.some(t => t.f)) return { type: "Str", value: toks.map(t => t.value).join(""), line };
    const parts = [];
    for (const t of toks) { if (t.f) parseFString(t, parts); else if (t.value) parts.push({ lit: t.value }); }
    return { type: "FStr", parts, line };
  }
  seq(close, first) {
    const elts = [first];
    while (this.accept(",")) { if (this.is(close)) break; elts.push(this.starOrTest(true)); }
    this.expect(close);
    return elts;
  }
  atom() {
    const t = this.tok, line = t.line;
    if (t.type === "NUMBER") { this.i++; return numNode(t.value, line); }
    if (t.type === "STRING") return this.strings();
    if (t.type === "NAME") {
      if (t.value === "True" || t.value === "False") { this.i++; return { type: "Bool", value: t.value === "True", line }; }
      if (t.value === "None") { this.i++; return { type: "NoneLit", line }; }
      if (t.value === "yield") this.noYield();
      if (KEYWORDS.has(t.value)) this.fail("unexpected keyword");
      this.i++;
      return { type: "Name", id: t.value, line };
    }
    if (t.type === "OP") {
      if (t.value === "(") {
        this.i++;
        if (this.accept(")")) return { type: "Tuple", elts: [], line };
        if (this.is("yield")) this.noYield();
        const first = this.starOrTest(true);
        if (this.is("for")) { const gens = this.compFor(); this.expect(")"); return { type: "GenExp", elt: first, gens, line }; }
        if (this.is(",")) return { type: "Tuple", elts: this.seq(")", first), line };
        this.expect(")");
        return first;
      }
      if (t.value === "[") {
        this.i++;
        if (this.accept("]")) return { type: "List", elts: [], line };
        const first = this.starOrTest(true);
        if (this.is("for")) { const gens = this.compFor(); this.expect("]"); return { type: "ListComp", elt: first, gens, line }; }
        return { type: "List", elts: this.seq("]", first), line };
      }
      if (t.value === "{") {
        this.i++;
        if (this.accept("}")) return { type: "Dict", keys: [], values: [], line };
        if (this.is("**")) this.fail("dict unpacking is not supported");
        const first = this.starOrTest(true);
        if (this.accept(":")) {
          const v = this.test();
          if (this.is("for")) { const gens = this.compFor(); this.expect("}"); return { type: "DictComp", key: first, value: v, gens, line }; }
          const keys = [first], values = [v];
          while (this.accept(",")) {
            if (this.is("}")) break;
            if (this.is("**")) this.fail("dict unpacking is not supported");
            keys.push(this.test()); this.expect(":"); values.push(this.test());
          }
          this.expect("}");
          return { type: "Dict", keys, values, line };
        }
        if (this.is("for")) { const gens = this.compFor(); this.expect("}"); return { type: "SetComp", elt: first, gens, line }; }
        return { type: "Set", elts: this.seq("}", first), line };
      }
      if (t.value === "...") { this.i++; return { type: "Ellipsis", line }; }
    }
    this.fail("unexpected syntax");
  }
}
