// ───────────────────────── Rust generation: expressions ─────────────────────────
const RUST_KW = new Set(("as async await break const continue crate dyn else enum extern false fn for if impl in let loop match mod " +
  "move mut pub ref return self Self static struct super trait true type unsafe use where while abstract become box do final " +
  "macro override priv try typeof unsized virtual yield").split(" "));
const rid = name => RENAMES.get(name) || (RUST_KW.has(name) ? name + "_" : name);
function rsStr(s) {
  let o = '"';
  for (const ch of s) {
    switch (ch) {
      case "\\": o += "\\\\"; break;
      case '"': o += '\\"'; break;
      case "\n": o += "\\n"; break;
      case "\t": o += "\\t"; break;
      case "\r": o += "\\r"; break;
      case "\0": o += "\\0"; break;
      default: { const cp = ch.codePointAt(0); o += cp < 0x20 || cp === 0x7f ? `\\u{${cp.toString(16)}}` : ch; }
    }
  }
  return o + '"';
}
function rsChar(ch) {
  if (ch === "'") return "'\\''";
  if (ch === '"') return "'\"'";
  return "'" + rsStr(ch).slice(1, -1) + "'";
}
const fmtEsc = s => rsStr(s).slice(1, -1).replace(/\{/g, "{{").replace(/\}/g, "}}");
const MOD_CONST = { "math.pi": "std::f64::consts::PI", "math.e": "std::f64::consts::E", "math.tau": "std::f64::consts::TAU", "math.inf": "f64::INFINITY", "math.nan": "f64::NAN",
  "numpy.pi": "std::f64::consts::PI", "numpy.e": "std::f64::consts::E", "numpy.inf": "f64::INFINITY", "numpy.nan": "f64::NAN", "numpy.Inf": "f64::INFINITY", "numpy.NaN": "f64::NAN", "numpy.NAN": "f64::NAN", "numpy.infty": "f64::INFINITY" };
const MATH1 = { sqrt: "sqrt", exp: "exp", sin: "sin", cos: "cos", tan: "tan", asin: "asin", acos: "acos", atan: "atan", sinh: "sinh", cosh: "cosh", tanh: "tanh", fabs: "abs", log2: "log2", log10: "log10", degrees: "to_degrees", radians: "to_radians", log1p: "ln_1p", expm1: "exp_m1" };
const isComp = n => ["ListComp", "SetComp", "GenExp", "DictComp"].includes(n.type);
const negLit = n => (n.type === "UnaryOp" && n.op === "-" && n.operand.type === "Num" && !n.operand.isFloat ? n.operand.value : null);
const hasStrInside = t => !!t && (t.k === "str" || t.k === "char" || t.k === "class" || (t.k === "tuple" && t.items.some(hasStrInside)) || ((t.k === "list" || t.k === "opt" || t.k === "set") && hasStrInside(t.e)) || (t.k === "dict" && (hasStrInside(t.key) || hasStrInside(t.val))));
const hasFloat = t => !!t && (t.k === "float" || (t.k === "tuple" && t.items.some(hasFloat)) || ((t.k === "list" || t.k === "opt") && hasFloat(t.e)));

function generate(M) {
  const P = { atom: 14, unary: 13, mul: 11, add: 10, shift: 9, band: 8, bxor: 7, bor: 6, cmp: 5, and: 4, or: 3, cast: 1.5, low: 0 };
  const R = (code, t, p, f) => ({ c: code, t: t || T.unk, p: p === undefined ? 14 : p, f: f || (isCopy(t || T.unk) ? "val" : "temp") });
  const par = (e, min) => (e.p < min ? `(${e.c})` : e.c);
  const D = (t, m) => ({ t: t || T.unk, m });
  const descType = d => (d.items ? tTup(d.items.map(descType)) : d.t);
  const todo = (line, what) => { M.stats.todos++; M.diag(line, "error", `${what} is not converted; a todo!() marks the spot`); return R(`todo!(${rsStr(what)})`, T.unk); };

  function rsType(t) {
    switch (t && t.k) {
      case "int": return "i64";
      case "float": return "f64";
      case "bool": return "bool";
      case "str": return "String";
      case "char": return "char";
      case "none": return "()";
      case "list": case "iter": return `Vec<${rsType(t.e)}>`;
      case "dict": M.uses.add("HashMap"); return `HashMap<${rsType(t.key)}, ${rsType(t.val)}>`;
      case "set": M.uses.add("HashSet"); return `HashSet<${rsType(t.e)}>`;
      case "tuple": return `(${t.items.map(rsType).join(", ")}${t.items.length === 1 ? "," : ""})`;
      case "opt": return `Option<${rsType(t.e)}>`;
      case "class": return M.isPoly(t) ? polyEnum(t.name) : t.name;
      case "exc": M.needErr = true; return ERR;
      case "arr": return arrTy(t);
      case "rng": return "()";
      case "deque": M.uses.add("VecDeque"); return `VecDeque<${rsType(t.e)}>`;
      case "file": if (t.mode === "r") return "String"; M.uses.add("File"); return "File";
      case "fn": return `Box<dyn ${fnSig(t)}>`;
      case "enum": return t.name;
      case "skip": return "()";
      default: return "i64";
    }
  }
  // ── exceptions: one enum for the whole program, a variant per exception class that is raised ──
  const ERR = M.classes.has("Error") && !M.classes.get("Error").isExc ? "AppError" : "Error";
  const errVariant = kind => {
    M.needErr = true;
    if (!M.errKinds.has(kind)) {
      let v = { OSError: "Os", IOError: "Io", EOFError: "Eof", "*": "Other" }[kind] || kind.replace(/Error$/, "") || "Other";
      if ([...M.errKinds.values()].includes(v)) v = kind; // two classes would get the same short name
      M.errKinds.set(kind, v);
    }
    return M.errKinds.get(kind);
  };
  const errNew = (kind, msg) => `${ERR}::${errVariant(kind)}(${msg})`;
  // ── class hierarchies: a base class with subclasses is an enum over its concrete classes ──
  const enumName = name => (M.classes.get(name).instantiated ? "Any" + name : name);
  const polyUse = name => { if (!M.polyUse.has(name)) M.polyUse.set(name, { methods: new Set(), fields: new Set(), fieldsMut: new Set(), consts: new Set() }); return M.polyUse.get(name); };
  const polyEnum = name => { polyUse(name); return enumName(name); };
  // how a function-typed value is written in a signature: arguments follow the same rules as function parameters
  const fnSig = t => `Fn(${t.params.map(p => paramType({ type: p, mut: false })).join(", ")})${t.ret && t.ret.k !== "none" ? " -> " + rsType(t.ret) : ""}`;
  function defaultVal(t) {
    switch (t && t.k) {
      case "int": case "unknown": case undefined: return "0";
      case "float": return "0.0";
      case "bool": return "false";
      case "str": return "String::new()";
      case "char": return "' '";
      case "list": case "iter": return "Vec::new()";
      case "dict": M.uses.add("HashMap"); return "HashMap::new()";
      case "set": M.uses.add("HashSet"); return "HashSet::new()";
      case "deque": M.uses.add("VecDeque"); return "VecDeque::new()";
      case "opt": return "None";
      case "none": case "rng": return "()";
      case "arr": {
        const d = t.d === 2 ? 2 : 1, dims = d === 2 ? "(0, 0)" : "0";
        nd("Array" + d);
        return t.e.k === "bool" ? `Array${d}::from_elem(${dims}, false)` : `Array${d}::zeros(${dims})`;
      }
      case "tuple": { const xs = t.items.map(defaultVal); return xs.includes(null) ? null : `(${xs.join(", ")})`; }
      default: return null;
    }
  }

  // A literal such as [1, "a"] or {"name": "Ada", "age": 36}: Python accepts it, a Rust collection holds one type.
  const kindName = t => ({ int: "int", float: "float", bool: "bool", str: "str", char: "str", none: "None", list: "list", iter: "list", dict: "dict", set: "set", tuple: "tuple", arr: "array", fn: "function" }[t.k] || (t.k === "class" || t.k === "enum" ? t.name : t.k));
  function mixedNote(n, elts, want, what, c, part) {
    const kinds = [];
    let clash = false;
    for (const el of elts) {
      if (el.type === "Starred") continue;
      const t = typeOf(el, c);
      if (isUnk(t)) continue;
      if (!sameShape(want, t)) clash = true;
      const nm = kindName(t);
      if (!kinds.includes(nm)) kinds.push(nm);
    }
    if (!clash) return;
    const advice = what === "dict" && part === "values" ? "A class with named fields (it becomes a struct) is the Rust way to keep such a record"
      : "A tuple or a class with named fields holds values of different types";
    M.diag(n.line, "error", `this ${what} mixes different kinds of ${part || "values"} (${kinds.join(", ")}). Python accepts that; a Rust ${what === "list" ? "Vec" : what === "dict" ? "HashMap" : "HashSet"} holds one type, so the line will not compile as it stands. ${advice}`);
  }

  // A value that is a string literal in every case ("a", `"a" if p else "b"`, a call to a function that returns
  // only such values) lives in the program itself: it is a &'static str and needs no String.
  function staticStr(n, c) {
    if (n.type === "Str") return true;
    if (n.type === "IfExp") return staticStr(n.body, c) && staticStr(n.orelse, c);
    if (n.type === "Call" && n.func.type === "Name" && !c.vars.has(n.func.id)) { const sg = M.fns.get(n.func.id); return !!(sg && sg.retStatic && callee(n.func, c).kind === "fn"); }
    return false;
  }
  function staticCode(n, c) {
    if (n.type === "IfExp") return `if ${cond(n.test, c).c} { ${staticCode(n.body, c)} } else ${n.orelse.type === "IfExp" ? staticCode(n.orelse, c) : `{ ${staticCode(n.orelse, c)} }`}`;
    return ex(n, c).c;
  }

  // ── ownership helpers ──
  // (-x) as the receiver of a method call; a literal needs its type spelled out
  const minus = e => (e.lit ? `(-${e.c}${e.lit === "float" ? "_f64" : "_i64"})` : `(-${par(e, P.unary)})`);
  const recv = e => { if (e.lit) { const code = e.c + (e.lit === "float" ? "_f64" : "_i64"); return e.neg ? `(${code})` : code; } return par(e, 14); };
  function owned(e) {
    switch (e.f) {
      case "lit": return R(e.c === '""' ? "String::new()" : `${e.c}.to_string()`, e.t, 14, "temp");
      case "view": return R(`${par(e, 14)}.to_owned()`, e.t, 14, "temp");
      case "place":
        if (e.last) return R(e.c, e.t, e.p, "temp"); // the variable is not read again: move it
        M.notes.add("clone");
        return R(`${par(e, 14)}.clone()`, e.t, 14, "temp");
      case "ref": if (e.t.k !== "str") M.notes.add("clone"); return R(`${par(e, 14)}.${e.t.k === "str" ? "to_string" : e.t.k === "list" ? "to_vec" : "clone"}()`, e.t, 14, "temp");
      default: return e;
    }
  }
  const borrowed = e => (e.f === "lit" || e.f === "ref" ? e.c : e.f === "val" ? e.c : e.f === "view" ? `&${par(e, 14)}.to_owned()` : "&" + par(e, P.unary));
  function asStr(e) {
    if (e.t.k === "char") return `${par(e, 14)}.to_string().as_str()`;
    if (e.f === "lit") return e.c;
    if (e.f === "ref" && e.slice) return e.c;
    return `${par(e, 14)}.as_str()`;
  }
  const derefd = e => (e.f === "ref" ? R("*" + par(e, P.unary), e.t, P.unary, "place") : e);
  function unwrapR(e) {
    if (e.t.k !== "opt") return e;
    M.notes.add("unwrap");
    const t = e.t.e;
    if (isCopy(t)) return R(`${par(e, 14)}.unwrap()`, t);
    if (e.f === "temp") return R(`${par(e, 14)}.unwrap()`, t, 14, "temp");
    return R(`${par(e, 14)}.as_ref().unwrap()`, t, 14, "ref");
  }
  function toFloat(e) {
    if (e.t.k === "opt") e = unwrapR(e);
    if (e.t.k === "float") return e;
    if (e.lit === "int") {
      const r = /^-?[\d_]+$/.test(e.c) ? R(e.c + ".0", T.float, e.p) : R(`${e.c} as f64`, T.float, P.cast);
      if (r.p !== P.cast) { r.lit = "float"; r.neg = e.neg; }
      return r;
    }
    if (e.t.k === "bool") return R(`f64::from(${e.c})`, T.float);
    if (e.p === P.cast && / as i64$/.test(e.c)) return R(e.c.replace(/ as i64$/, " as f64"), T.float, P.cast);
    return R(`${par(e, P.unary)} as f64`, T.float, P.cast);
  }
  function coerce(e, want) {
    if (!want || isUnk(want)) return e;
    const t = e.t;
    if (want.k === "float" && (t.k === "int" || t.k === "bool")) return toFloat(e);
    if (want.k === "int" && t.k === "bool") return R(`${par(e, P.unary)} as i64`, T.int, P.cast);
    if (want.k === "opt") {
      if (t.k === "none") return R("None", want);
      if (t.k === "opt" || isUnk(t)) return e;
      return R(`Some(${owned(coerce(e, want.e)).c})`, want);
    }
    if (t.k === "opt" && want.k !== "none") return coerce(unwrapR(e), want);
    if (want.k === "class" && t.k === "class" && M.isPoly(want) && !M.isPoly(t) && M.variants(want.name).some(v => v.name === t.name)) {
      return R(`${polyEnum(want.name)}::${t.name}(${owned(e).c})`, want, 14, "temp");
    }
    if (want.k === "arr") {
      const a = t.k === "arr" ? e : asArr(e, null, null);
      return a.t.k === "arr" && want.e.k === "float" && a.t.e.k !== "float" ? toFloatArr(a) : a;
    }
    if (want.k === "str" && t.k === "char") return R(`${par(e, 14)}.to_string()`, T.str, 14, "temp");
    if (want.k === "char" && t.k === "str") {
      // a one-character string literal where a char is expected
      if (e.f === "lit") { let v = null; try { v = JSON.parse(e.c.replace(/\\u\{([0-9a-f]+)\}/g, (m, h) => "\\u" + h.padStart(4, "0")).replace(/\\0/g, "\\u0000")); } catch (err) { v = null; } if (v !== null && [...v].length === 1) return R(rsChar(v), T.chr); }
      return R(`${par(e, 14)}.chars().next().unwrap()`, T.chr);
    }
    if (want.k === "tuple" && t.k === "tuple" && e.tupleParts && want.items.length === e.tupleParts.length) {
      return R(`(${e.tupleParts.map((x, i) => owned(coerce(x, want.items[i])).c).join(", ")}${want.items.length === 1 ? "," : ""})`, want);
    }
    return e;
  }
  const coerceTo = (node, t, c) => {
    const e = ex(node, c);
    if (t && t.k === "arr" && (e.t.k === "list" || e.t.k === "tuple")) { const a = asArr(e, node, c); return a.t.k === "arr" && t.e.k === "float" && a.t.e.k !== "float" ? toFloatArr(a) : a; }
    return coerce(e, t);
  };
  const ownedAs = (node, t, c) => owned(coerceTo(node, t, c)).c;
  function keyRef(e, keyT) {
    e = coerce(e, keyT);
    return e.f === "lit" || e.f === "ref" ? e.c : "&" + par(e, P.unary);
  }
  function idx(node, c, lenOf) {
    const k = negLit(node);
    if (k !== null) return `${lenOf}.len() - ${k}`;
    let e = ex(node, c);
    if (e.t.k === "opt") e = unwrapR(e);
    return toUsize(e);
  }
  // An integer expression that is really a usize underneath (a length, a usize variable, sums and products of those):
  // `u.c` is that usize expression, `e.c` its value as i64. A literal that is not negative works as both.
  const uOf = e => {
    if (!e || (e.t.k !== "int" && !isUnk(e.t))) return null;
    if (e.u) return e.u;
    if (e.lit === "int" && !e.neg) return { c: e.c, p: 14, lit: true };
    if (e.p === P.cast && /\.(len|count|nrows|ncols)\(\) as i64$/.test(e.c)) return { c: e.c.replace(/ as i64$/, ""), p: 14 };
    return null;
  };
  const up = (u, min) => (u.p < min ? `(${u.c})` : u.c);
  const fromUsize = u => { const r = R(`${up(u, P.unary)} as i64`, T.int, P.cast); r.u = u; return r; };
  const toUsize = e => { const u = uOf(e); return u ? u.c : `${par(e, P.unary)} as usize`; };
  const declType = v => (v.u && v.t.k === "int" ? "usize" : rsType(v.t));
  const usz = (node, c) => { let e = ex(node, c); if (e.t.k === "opt") e = unwrapR(e); return toUsize(e); };
  const q = (sig, c) => { if (!sig.fallible) return ""; M.needErr = true; return c.fallible || c.tryDepth ? "?" : ".unwrap()"; };

  // ── variable binding scopes ──
  function bindVar(c, scope, name, info) {
    c.lambdaDepth = (c.lambdaDepth || 0) + 1; // inside a closure or comprehension nothing may be moved in front of the statement
    scope.push([name, c.vars.has(name), c.vars.get(name), c.env.has(name), c.env.get(name)]);
    c.vars.set(name, info);
    c.env.set(name, info.t);
  }
  function unbind(c, scope) {
    c.lambdaDepth = Math.max(0, (c.lambdaDepth || 0) - scope.length);
    for (let i = scope.length - 1; i >= 0; i--) {
      const [name, hadV, v, hadE, e] = scope[i];
      if (hadV) c.vars.set(name, v); else c.vars.delete(name);
      if (hadE) c.env.set(name, e); else c.env.delete(name);
    }
  }
  function bindPat(tg, d, c, scope, erg) {
    if (tg.type === "Name") {
      const rs = tg.id === "_" ? "_" : rid(tg.id);
      if (d.items) {
        M.diag(tg.line, "warn", `'${tg.id}' holds a tuple of borrowed items; unpack it in the loop header for cleaner Rust`);
        bindVar(c, scope, tg.id, { t: descType(d), mode: "own", rs });
        return rs;
      }
      let mode = "own", pat = rs;
      if (d.m === "ref") {
        if (isCopy(d.t) && !erg) pat = "&" + rs;
        else mode = "ref";
      } else if (d.m === "view") mode = "view";
      else if (d.m === "refmut") mode = "refmut";
      bindVar(c, scope, tg.id, { t: d.t, mode, rs, slice: !!d.slice, nonneg: !!d.nonneg, u: !!d.u });
      return pat;
    }
    if (tg.type === "Tuple" || tg.type === "List") {
      let items, e2 = erg;
      if (d.items) { items = d.items; e2 = erg || !!d.viaRef; }
      else if (d.t.k === "tuple") { items = d.t.items.map(t => D(t, d.m)); if (d.m === "ref" || d.m === "refmut") e2 = true; }
      else { M.diag(tg.line, "warn", "cannot tell what is being unpacked here; check the loop pattern"); items = tg.elts.map(() => D(T.unk, "val")); }
      return "(" + tg.elts.map((el, i) => bindPat(el, items[i] || D(T.unk, "val"), c, scope, e2)).join(", ") + ")";
    }
    M.diag(tg.line, "error", "this loop target is not converted");
    return "_";
  }

  // ── iteration sources ──
  function rangeCode(args, c) {
    const iv = n => { let e = ex(n, c); if (e.t.k === "opt") e = unwrapR(e); return e; };
    const bd = e => (e.p === P.cast ? e.c : par(e, P.or));
    const end = e => (e.lit === "int" ? `${e.c}_i64` : bd(e));
    if (args.length === 1) return { code: `0..${end(iv(args[0]))}`, simple: true };
    const a = iv(args[0]), b0 = iv(args[1]);
    const b = a.lit && b0.lit === "int" ? R(`${b0.c}_i64`, T.int, b0.p) : b0;
    if (args.length === 2) return { code: `${bd(a)}..${bd(b)}`, simple: true };
    const st = args[2], k = negLit(st);
    if (st.type === "Num" && !st.isFloat) return { code: st.value === 1 ? `${bd(a)}..${bd(b)}` : `(${bd(a)}..${bd(b)}).step_by(${st.raw})`, simple: st.value === 1 };
    if (k !== null) {
      const kb = negLit(args[1]);
      const lo = kb !== null ? String(1 - kb) : b0.lit === "int" ? String(Number(b0.c.replace(/_/g, "")) + 1) : `${par(b0, P.add)} + 1`;
      const core = `(${lo}..=${a.lit === "int" ? a.c + "_i64" : par(a, P.add)}).rev()`;
      return { code: k === 1 ? core : `${core}.step_by(${k})`, simple: false };
    }
    // a step that is only known at run time: step_by() when it cannot be negative, a small helper otherwise
    const step = iv(st);
    if (nonNeg(st, c)) return { code: `(${bd(a)}..${bd(b)}).step_by(${toUsize(step)})`, simple: false };
    M.needRange = true;
    return { code: `range_step(${a.lit === "int" ? a.c : a.c}, ${b0.c}, ${step.c})`, simple: false };
  }
  // which parts of a loop target are changed in place inside the loop
  function wantMut(tg, c, scope) {
    const info = c.sig.info;
    if (!info) return false;
    if (tg.type === "Name") return !isCopy(typeOf(tg, c)) && mutatedIn(info, tg.id, scope);
    if (tg.type === "Tuple" || tg.type === "List") { const parts = tg.elts.map(e => wantMut(e, c, scope)); return parts.some(Boolean) ? parts : false; }
    return false;
  }
  function listSrc(e, node) {
    const el = e.t.e || T.unk, base = par(e, 14);
    if (e.f === "temp") return { iter: `${base}.into_iter()`, forExpr: e.c, desc: D(el, isCopy(el) ? "val" : "own") };
    const forExpr = e.f === "ref" ? (e.mutref ? `${base}.iter()` : base) : "&" + base;
    if (isCopy(el)) return { iter: `${base}.iter().copied()`, byRef: `${base}.iter()`, forExpr, forDeref: true, desc: D(el, "val") };
    return { iter: `${base}.iter()`, forExpr, desc: el.k === "tuple" ? { items: el.items.map(t => D(t, "ref")), viaRef: true } : D(el, "ref") };
  }
  // `want` asks for items that can be changed in place: true for the item itself, or one entry per part of a tuple target
  function iterSrc(n, c, want) {
    const r = iterSrcInner(n, c, want), left = n.type === "Call" && !/todo!\(/.test(r.iter) ? kwLeft(n) : null;
    if (!left) return r;
    const td = todo(n.line, `the argument ${left.names.map(x => x + "=").join(", ")} of ${left.fn || "this call"}()`);
    return { iter: `${td.c}.into_iter()`, forExpr: td.c, desc: D(T.unk, "val") };
  }
  function iterSrcInner(n, c, want) {
    // a call that cannot be turned into an iterator falls back to its value; that must not come back here
    if (c.iterBusy && c.iterBusy.has(n)) { const td = todo(n.line, "this kind of iteration"); return { iter: `${td.c}.into_iter()`, forExpr: td.c, desc: D(T.unk, "val") }; }
    const part = i => (Array.isArray(want) ? want[i] : false);
    if (want === true && n.type !== "Call" && !isComp(n)) {
      let tt = typeOf(n, c);
      if (tt.k === "opt") tt = tt.e;
      if (tt.k === "list" && !isCopy(tt.e)) {
        const o = placeMut(n, c), b = par(o, 14);
        return { iter: `${b}.iter_mut()`, forExpr: o.f === "ref" ? `${b}.iter_mut()` : `&mut ${b}`, desc: D(tt.e, "refmut") };
      }
    }
    if (n.type === "Call") {
      const ci = callee(n.func, c);
      if (ci.kind === "builtin") {
        switch (ci.name) {
          case "range": {
            const r = rangeCode(n.args, c), d = D(T.int, "val");
            d.nonneg = (n.args.length === 1 || nonNeg(n.args[0], c)) && (n.args.length < 3 || (n.args[2].type === "Num" && n.args[2].value > 0));
            return { iter: r.simple ? `(${r.code})` : r.code, forExpr: r.code, desc: d };
          }
          case "enumerate": {
            const inner = iterSrc(n.args[0], c, part(1));
            kwUse(n, "start");
            const st = n.args[1] || (n.keywords.find(k => k.name === "start") || {}).value;
            const s = st ? `${par(ex(st, c), 14)}..` : "0_i64..";
            const code = `(${s}).zip(${inner.iter})`, di = D(T.int, "val");
            di.nonneg = !st || nonNeg(st, c);
            return { iter: code, forExpr: code, desc: { items: [di, inner.desc] } };
          }
          case "zip": {
            const parts = n.args.map((a, i) => iterSrc(a, c, part(i)));
            if (parts.length === 2) { const code = `${parts[0].iter}.zip(${parts[1].iter})`; return { iter: code, forExpr: code, desc: { items: [parts[0].desc, parts[1].desc] } }; }
            if (parts.length === 3) {
              const code = `${parts[0].iter}.zip(${parts[1].iter}).zip(${parts[2].iter}).map(|((a, b), c)| (a, b, c))`;
              return { iter: code, forExpr: code, desc: { items: parts.map(p => p.desc) } };
            }
            const td = todo(n.line, `zip() of ${parts.length} sequences`);
            return { iter: `${td.c}.into_iter()`, forExpr: td.c, desc: D(T.unk, "val") };
          }
          case "reversed": {
            const inner = iterSrc(n.args[0], c, want), code = inner.iter + ".rev()";
            return { iter: code, forExpr: code, desc: inner.desc };
          }
        }
      } else if (ci.kind === "method" && ["split", "splitlines"].includes(ci.name) && n.args.length <= 1 && !n.keywords.length && typeOf(ci.recv, c).k === "str") {
        // iterate over the pieces without collecting them first
        const o = ex(ci.recv, c), base = par(o, 14), a0 = n.args[0];
        let code;
        if (ci.name === "splitlines") code = `${base}.lines()`;
        else if (!a0) code = `${base}.split_whitespace()`;
        else { const e = ex(a0, c); code = `${base}.split(${a0.type === "Str" && [...a0.value].length === 1 ? rsChar(a0.value) : e.t.k === "char" ? e.c : asStr(e)})`; }
        const d = D(T.str, "ref");
        d.slice = true;
        return { iter: code, forExpr: code, desc: d };
      } else if (ci.kind === "method" && !n.args.length) {
        let rt = typeOf(ci.recv, c);
        if (rt.k === "opt") rt = rt.e;
        if (rt.k === "file" && ci.name === "readlines") return iterSrc(ci.recv, c);
        if (rt.k === "dict" && ["items", "keys", "values"].includes(ci.name)) {
          let o = ex(ci.recv, c);
          if (o.t.k === "opt") o = unwrapR(o);
          const base = par(o, 14);
          M.notes.add("hashorder");
          if (o.f === "temp") {
            const own = t => D(t, isCopy(t) ? "val" : "own");
            if (ci.name === "items") { const code = `${base}.into_iter()`; return { iter: code, forExpr: o.c, desc: { items: [own(rt.key), own(rt.val)] } }; }
            const code = `${base}.into_${ci.name}()`;
            return { iter: code, forExpr: code, desc: own(ci.name === "keys" ? rt.key : rt.val) };
          }
          if (ci.name === "items" && part(1) === true && !isCopy(rt.val)) { const m = par(placeMut(ci.recv, c), 14); return { iter: `${m}.iter_mut()`, forExpr: `${m}.iter_mut()`, desc: { items: [D(rt.key, "ref"), D(rt.val, "refmut")] } }; }
          if (ci.name === "values" && want === true && !isCopy(rt.val)) { const m = `${par(placeMut(ci.recv, c), 14)}.values_mut()`; return { iter: m, forExpr: m, desc: D(rt.val, "refmut") }; }
          if (ci.name === "items") return { iter: `${base}.iter()`, forExpr: o.f === "ref" ? `${base}.iter()` : "&" + base, desc: { items: [D(rt.key, "ref"), D(rt.val, "ref")] } };
          const code = `${base}.${ci.name}()`;
          return { iter: code, forExpr: code, desc: D(ci.name === "keys" ? rt.key : rt.val, "ref") };
        }
      }
    }
    const dm = desugarMap(n);
    if (dm && callee(n.func, c).kind === "builtin") n = dm;
    if (n.type === "GenExp" || n.type === "ListComp" || n.type === "SetComp") {
      const ci = compIter(n, c);
      return { iter: ci.iter, forExpr: ci.iter, desc: D(ci.t, isCopy(ci.t) ? "val" : "own") };
    }
    let e;
    if (n.type === "Subscript" && n.index.type === "Slice" && !n.index.step) {
      let o = ex(n.value, c);
      if (o.t.k === "opt") o = unwrapR(o);
      if (o.t.k === "list") {
        const b = par(o, 14), sl = n.index;
        M.notes.add("slice");
        e = R(`${b}[${sl.lower ? idx(sl.lower, c, b) : ""}..${sl.upper ? idx(sl.upper, c, b) : ""}]`, o.t, 14, "place");
      }
    }
    if (!e) {
      c.iterBusy = c.iterBusy || new Set();
      c.iterBusy.add(n);
      try { e = ex(n, c); } finally { c.iterBusy.delete(n); }
    }
    if (e.t.k === "opt") e = unwrapR(e);
    const base = par(e, 14);
    switch (e.t.k) {
      case "enumcls": { const k0 = M.classes.get(e.t.name); k0.enumUse.add("all"); return { iter: `${k0.name}::ALL.into_iter()`, forExpr: `${k0.name}::ALL`, desc: D(tEnum(k0.name), "val") }; }
      case "file": {
        const rd = n.type === "Name" && c.vars.has(n.id) && c.vars.get(n.id).mode === "own" ? lineReader(n.id, c) : null;
        const code = rd ? `${rd}.by_ref()` : `${base}.split_inclusive('\\n')`, d = D(T.str, "ref");
        d.slice = true;
        return { iter: code, forExpr: code, desc: d };
      }
      case "arr": return arrSrc(e);
      case "deque": return listSrc(e, n);
      case "list": case "iter": { const ls = listSrc(e, n); if (e.block) ls.block = e.block; return ls; }
      case "set": M.notes.add("hashorder"); return listSrc(e, n);
      case "dict": { M.notes.add("hashorder"); const code = `${base}.keys()`; return { iter: code, forExpr: code, desc: D(e.t.key, "ref") }; }
      case "str": { const code = `${base}.chars()`; return { iter: code, forExpr: code, desc: D(T.chr, "val") }; }
      case "tuple": { const el = elemType(e.t); const code = `[${e.t.items.map((_, i) => `${base}.${i}`).join(", ")}]`; return { iter: `${code}.into_iter()`, forExpr: code, desc: D(el, isCopy(el) ? "val" : "own") }; }
    }
    if (!/^todo!/.test(e.c)) M.diag(n.line, "warn", "could not tell what this loop iterates over; left as written");
    return { iter: `${base}.into_iter()`, forExpr: e.c, desc: D(T.unk, "val") };
  }
  // make an iterator yield owned values
  function ownedIter(src) {
    const d = src.desc;
    const conv = (x, name) => {
      if (x.items) { const names = x.items.map((_, i) => (name === "x" && x.items.length <= 4 ? "abcd"[i] : name + i)); return { pat: `(${names.join(", ")})`, code: `(${x.items.map((it, i) => conv(it, names[i]).code).join(", ")})`, id: false }; }
      if (x.m === "view") return { pat: name, code: `${name}.to_owned()`, id: false };
      if (x.m === "refmut") { M.notes.add("clone"); return { pat: name, code: `${name}.clone()`, id: false }; }
      if (x.m !== "ref") return { pat: name, code: name, id: true };
      M.notes.add("clone");
      return { pat: name, code: isCopy(x.t) ? "*" + name : x.t.k === "str" ? `${name}.to_string()` : x.t.k === "list" ? `${name}.to_vec()` : `${name}.clone()`, id: false };
    };
    if (d.items) {
      if (d.viaRef) { M.notes.add("clone"); return src.iter + ".cloned()"; }
      const k = conv(d, "x");
      return k.code === k.pat ? src.iter : `${src.iter}.map(|${k.pat}| ${k.code})`;
    }
    if (d.m === "view") return src.iter + ".map(|row| row.to_owned())";
    if (d.m === "refmut") { M.notes.add("clone"); return src.iter + ".map(|item| item.clone())"; }
    if (d.m !== "ref") return src.iter;
    M.notes.add("clone");
    if (d.t.k === "str" && d.slice) return src.iter + ".map(String::from)";
    return src.iter + (isCopy(d.t) ? ".copied()" : ".cloned()");
  }
  function collectVec(src) { const t = descType(src.desc); return R(`${ownedIter(src)}.collect::<Vec<_>>()`, tList(t)); }

  // ── comprehensions ──
  function compIter(n, c) {
    const isDict = n.type === "DictComp";
    if (n.gens.length !== 1) return compBlock(n, c);
    const g = n.gens[0], src = iterSrc(g.iter, c, wantMut(g.target, c, n));
    let code = src.iter;
    const ownNC = !src.desc.items && src.desc.m === "own" && !isCopy(src.desc.t);
    const prune = (pat, body) => { for (const nm of targetNames(g.target)) { const rs = rid(nm); if (rs !== "_" && !new RegExp("(^|[^A-Za-z0-9_])" + rs + "([^A-Za-z0-9_]|$)").test(body)) pat = pat.replace(new RegExp("(^|[^A-Za-z0-9_])&?" + rs + "(?![A-Za-z0-9_])"), "$1_"); } return pat; };
    for (const cn of g.ifs) {
      const scope = [];
      const pat = ownNC ? bindPat(g.target, D(src.desc.t, "ref"), c, scope, true) : "&" + bindPat(g.target, src.desc, c, scope, false);
      const body = cond(cn, c).c;
      code += `.filter(|${prune(pat, body)}| ${body})`;
      unbind(c, scope);
    }
    const scope = [];
    const pat = bindPat(g.target, src.desc, c, scope, false);
    let t;
    if (isDict) {
      const k = owned(ex(n.key, c)), v = owned(ex(n.value, c)), body = `(${k.c}, ${v.c})`;
      code += `.map(|${prune(pat, body)}| ${body})`;
      t = tTup([k.t, v.t]);
    } else {
      const e = ex(n.elt, c);
      t = e.t;
      const same = n.elt.type === "Name" && g.target.type === "Name" && n.elt.id === g.target.id;
      if (same && (src.desc.m === "val" || src.desc.m === "own")) { /* identity */ }
      else if (same) { M.notes.add("clone"); code += ".cloned()"; }
      else { const body = owned(e).c; code += `.map(|${prune(pat, body)}| ${body})`; }
    }
    unbind(c, scope);
    return { iter: code, t };
  }
  function compBlock(n, c) {
    const scope = [];
    let open = "", close = "";
    for (const g of n.gens) {
      const src = iterSrc(g.iter, c, wantMut(g.target, c, n));
      let pat = bindPat(g.target, src.desc, c, scope, false);
      if (src.forDeref) pat = "&" + pat;
      open += `for ${pat} in ${src.forExpr} { `;
      close = "} " + close;
      for (const cn of g.ifs) { open += `if ${cond(cn, c).c} { `; close = "} " + close; }
    }
    let t, push;
    if (n.type === "DictComp") { const k = owned(ex(n.key, c)), v = owned(ex(n.value, c)); t = tTup([k.t, v.t]); push = `(${k.c}, ${v.c})`; }
    else { const e = ex(n.elt, c); t = e.t; push = owned(e).c; }
    unbind(c, scope);
    const block = `{ let mut out = Vec::new(); ${open}out.push(${push}); ${close}out }`;
    return { iter: `${block}.into_iter()`, t, block };
  }
  function compValue(n, c) {
    const ci = compIter(n, c);
    switch (n.type) {
      case "ListComp": case "GenExp": return ci.block ? R(ci.block, tList(ci.t), P.low) : R(`${ci.iter}.collect::<Vec<${hasUnk(ci.t) ? "_" : rsType(ci.t)}>>()`, tList(ci.t));
      case "SetComp": M.uses.add("HashSet"); return R(`${ci.iter}.collect::<HashSet<_>>()`, tSet(ci.t));
      case "DictComp": M.uses.add("HashMap"); return R(`${ci.iter}.collect::<HashMap<_, _>>()`, tDict(ci.t.items[0], ci.t.items[1]));
    }
  }

  // ── formatting ──
  function placeholder(node, spec, conv, c) {
    let e = ex(node, c), t = e.t;
    if (t.k === "none") return { ph: "None" };
    const m = /^(?:(.)?([<>^]))?([+\- ])?(#)?(0)?(\d+)?([,_])?(?:\.(\d+))?([a-zA-Z%])?$/.exec(spec || "");
    if (spec && !m) M.diag(node.line, "warn", `format spec '${spec}' is not translated`);
    let [fill, align, sign, alt, zero, width, group, prec, ty] = m ? m.slice(1) : [];
    let arg = e.c, pct = "";
    // a number that is first written out by a helper is text afterwards: Python right-aligns numbers, Rust left-aligns text
    const outer = () => { const sp = (align ? (fill || "") + align : width ? ">" : "") + (width || ""); return sp ? `{:${sp}}` : "{}"; };
    if (group) {
      // 1,234,567 and 1,234.50: the digits are grouped after the number has been formatted
      const plain = !zero && !alt && (t.k === "int" || t.k === "float" || t.k === "bool") && (!ty || ty === "d" || ty === "f");
      if (!plain) M.diag(node.line, "warn", "thousands separators in this format spec are dropped");
      else {
        const num = t.k === "float" || prec !== undefined || ty === "f" ? toFloat(e) : e, sg = sign === "+" ? "+" : "";
        const text = num.t.k === "float" ? `format!("{:${sg}${prec !== undefined ? "." + prec : ty === "f" ? ".6" : "?"}}", ${num.c})` : sg ? `format!("{:+}", ${num.c})` : `${par(num, 14)}.to_string()`;
        M.needGroup = true;
        return { ph: outer(), arg: `group_digits(${text}, '${group}')` };
      }
    }
    if (/^\*[A-Za-z_][A-Za-z0-9_]*$/.test(arg)) arg = arg.slice(1); // a reference prints like its value
    // a length is printed as it is; the cast to i64 only matters in arithmetic
    if (t.k === "int" && uOf(e) && !e.lit && (!ty || ty === "d")) arg = uOf(e).c;
    if (t.k === "opt" && !spec) {
      const inner = t.e, k = inner.k === "float" || !["int", "str", "char", "bool"].includes(inner.k) ? "{:?}" : "{}";
      return { ph: "{}", arg: `${par(e, 14)}.as_ref().map_or("None".to_string(), |v| format!("${k}", v))` };
    }
    if ((t.k === "int" || t.k === "bool") && (ty === "f" || ty === "e" || ty === "E" || ty === "%" || prec !== undefined)) { e = toFloat(e); arg = e.c; t = T.float; }
    if (ty === "%") { arg = `${par(e, P.mul)} * 100.0`; pct = "%"; if (prec === undefined) prec = "6"; }
    if (t.k === "bool" && !spec) return { ph: "{}", arg: `if ${e.c} { "True" } else { "False" }` };
    // a list of bools prints Python's True / False
    if (t.k === "list" && t.e.k === "bool" && !spec) return { ph: "[{}]", arg: `${par(e, 14)}.iter().map(|&b| if b { "True" } else { "False" }).collect::<Vec<_>>().join(", ")` };
    let kind = "";
    if (t.k === "float") {
      if ((ty === "e" || ty === "E") && !sign && !zero && !alt) {
        // Python writes the exponent with a sign and two digits (1.5e+03); a helper does the same
        M.needSci = true;
        return { ph: outer(), arg: `sci(${arg}, ${prec === undefined ? 6 : prec}, ${ty === "E"})` };
      }
      if (ty === "e" || ty === "E") { kind = ty; M.diag(node.line, "warn", "scientific notation looks different in Rust (1.5e3 rather than 1.5e+03)"); }
      else if (prec === undefined && ty === "f") prec = "6";
      else if (prec === undefined) kind = "?";
    } else if (t.k === "int") { if (ty && "xXbo".includes(ty)) kind = ty; }
    else if (t.k === "str" || t.k === "char" || t.k === "exc") { if (conv === "r") kind = "?"; }
    else if (t.k === "class") {
      const shown = M.isPoly(t) ? M.variants(t.name).every(v => v.hasDisplay) : !!(M.classes.get(t.name) && M.classes.get(t.name).hasDisplay);
      if (shown && M.isPoly(t)) polyUse(t.name).display = true;
      kind = shown ? "" : "?";
      if (kind) M.notes.add("debugfmt");
    }
    else if (t.k === "arr") M.notes.add("arrfmt");
    else if (t.k === "enum") { M.classes.get(t.name).enumUse.add("display"); kind = ""; }
    else if (!isUnk(t)) { kind = "?"; if (hasStrInside(t)) M.notes.add("debugfmt"); }
    const s = (align ? (fill || "") + align : "") + (sign === "+" ? "+" : "") + (alt ? "#" : "") + (zero ? "0" : "") + (width || "") + (prec !== undefined ? "." + prec : "") + kind;
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(arg) && !RUST_KW.has(arg)) return { ph: `{${arg}${s ? ":" + s : ""}}${pct}` };
    return { ph: (s ? `{:${s}}` : "{}") + pct, arg };
  }
  function fmtBuild(items, sep, c) {
    let fmt = "";
    const args = [];
    items.forEach((it, i) => {
      if (i) fmt += fmtEsc(sep);
      const parts = it.parts || [it];
      for (const p of parts) {
        if (p.lit !== undefined) { fmt += fmtEsc(p.lit); continue; }
        if (p.debug) fmt += fmtEsc(p.text + "=");
        const ph = placeholder(p.expr, p.spec || "", p.conv || null, c);
        fmt += ph.ph;
        if (ph.arg) args.push(ph.arg);
      }
    });
    return { fmt, args };
  }
  function fstr(n, c) {
    const f = fmtBuild([{ parts: n.parts }], "", c);
    if (!/\{[^{]/.test(f.fmt.replace(/\{\{/g, ""))) return R(rsStr(n.parts.map(p => p.lit || "").join("")), T.str, 14, "lit");
    return R(`format!("${f.fmt}"${f.args.map(a => ", " + a).join("")})`, T.str);
  }
  function printCall(n, c) {
    let sep = " ", end = "\n", err = false, out = null;
    for (const k of n.keywords) {
      kwUse(n, k.name);
      if (k.name === "sep" && k.value.type === "Str") sep = k.value.value;
      else if (k.name === "end" && k.value.type === "Str") end = k.value.value;
      else if (k.name === "file") { if (typeOf(k.value, c).k === "file") out = k.value; else err = JSON.stringify(k.value).includes("stderr"); }
      else if (k.name !== "flush") M.diag(n.line, "warn", `print(${k.name}=…) with a non-constant value is ignored`);
    }
    const f = fmtBuild(n.args.map(a => (a.type === "Str" ? { lit: a.value } : a.type === "FStr" ? { parts: a.parts } : { expr: a })), sep, c);
    const nl = end.endsWith("\n"), mac = (out ? "write" : err ? "eprint" : "print") + (nl ? "ln" : "");
    const fmt = f.fmt + fmtEsc(nl ? end.slice(0, -1) : end);
    if (out) { M.uses.add("io::Write"); return R(`${mac}!(${par(placeMut(out, c), 14)}${fmt || f.args.length ? `, "${fmt}"` + f.args.map(a => ", " + a).join("") : ""}).unwrap()`, T.none); }
    return R(`${mac}!(${fmt || f.args.length ? `"${fmt}"` + f.args.map(a => ", " + a).join("") : ""})`, T.none);
  }

  // ── expressions ──
  function varRead(v) {
    if (v.u && v.t.k === "int" && v.mode === "own") return fromUsize({ c: v.rs, p: 14 });
    if (v.mode === "view") return R(v.rs, v.t, 14, "view");
    if (v.mode === "own") return R(v.rs, v.t, 14, isCopy(v.t) ? "val" : "place");
    if (isCopy(v.t)) return R("*" + v.rs, v.t, P.unary, "val");
    const r = R(v.rs, v.t, 14, "ref");
    r.slice = !!v.slice;
    r.mutref = v.mode === "refmut";
    return r;
  }
  function nameExpr(n, c) {
    const v = c.vars.get(n.id);
    if (v) {
      const r = varRead(v);
      if (r.f === "place" && v.mode === "own" && !c.lambdaDepth && c.sig.lastRead && c.sig.lastRead.has(n) && !(c.noMove && c.noMove.has(n.id)) && !c.hoist.has(n.id) && !(c.initLocals && [...c.initLocals.values()].some(l => l.rs === v.rs))) r.last = true;
      return r;
    }
    if (n.id === "self" && c.cls) return R("self", M.selfType(c.cls), 14, "ref");
    if (M.consts.has(n.id)) { const k = M.consts.get(n.id), r = R(k.rs, k.t, 14, k.t.k === "str" ? "ref" : "val"); r.slice = true; return r; }
    const im = M.imports.get(n.id);
    if (im && im.name && MOD_CONST[im.mod + "." + im.name]) return R(MOD_CONST[im.mod + "." + im.name], T.float);
    if (M.fns.has(n.id)) { const sg = M.fns.get(n.id); if (!sg.fallible) return R(rid(n.id), tFn(sg.params.map(p => p.type), sg.ret || T.unk), 14, "val"); }
    if (M.classes.has(n.id) && M.classes.get(n.id).isEnum) return R(n.id, { k: "enumcls", name: n.id }, 14, "val");
    if (!c.sig.isMain && M.mainSig.env.has(n.id)) M.diag(n.line, "error", `'${n.id}' is a module-level variable used inside ${c.sig.name}(). Rust has no simple mutable globals: pass it to the function as a parameter`);
    else if (M.fns.has(n.id) || M.classes.has(n.id)) M.diag(n.line, "error", `'${n.id}' is used as a value here; passing functions and classes around is not converted`);
    else M.diag(n.line, "error", `'${n.id}' is not defined in the converted code`);
    M.stats.todos++;
    return R(rid(n.id), T.unk);
  }
  function attrExpr(n, c) {
    const v = n.value;
    if (v.type === "Name" && !c.vars.has(v.id) && v.id !== "self") {
      const im = M.imports.get(v.id);
      if (im && !im.name && im.mod === "sys" && n.attr === "argv") return R("std::env::args().collect::<Vec<String>>()", tList(T.str));
      if (im && !im.name) { const k = MOD_CONST[im.mod + "." + n.attr]; return k ? R(k, T.float) : todo(n.line, `${v.id}.${n.attr}`); }
    }
    if (v.type === "Name" && v.id === "self" && c.initLocals) { const loc = c.initLocals.get(n.attr); if (loc) return varRead(loc); }
    if (v.type === "Name" && !c.vars.has(v.id) && M.classes.has(v.id) && M.classes.get(v.id).isEnum) {
      const k0 = M.classes.get(v.id), mem = k0.members.find(m => m.name === n.attr);
      return mem ? R(`${k0.name}::${mem.rs}`, tEnum(k0.name), 14, "val") : todo(n.line, `${v.id}.${n.attr}`);
    }
    const constOf = ci => { const k = ci && ci.consts.get(n.attr); if (!k) return null; const r = R(`${c.cls === ci ? "Self" : ci.name}::${k.rs}`, k.t, 14, k.t.k === "str" ? "ref" : "val"); r.slice = true; return r; };
    if (v.type === "Name" && !c.vars.has(v.id) && M.classes.has(v.id)) { const k = constOf(M.classes.get(v.id)); if (k) return k; }
    if (v.type === "Name" && v.id === "self" && c.cls) { const k = constOf(c.cls); if (k) return k; }
    let o = ex(v, c);
    if (o.t.k === "opt") o = unwrapR(o);
    if (o.t.k === "arr") return arrAttr(n, o, c);
    if (o.t.k === "enum" && (n.attr === "name" || n.attr === "value")) {
      const k0 = M.classes.get(o.t.name);
      if (n.attr === "name" || k0.valueType) {
        k0.enumUse.add(n.attr);
        const t = n.attr === "name" ? T.str : k0.valueType, r = R(`${par(o, 14)}.${n.attr}()`, t, 14, t.k === "str" ? "ref" : "val");
        r.slice = true;
        return r;
      }
    }
    if (M.isPoly(o.t)) {
      const vs = M.variants(o.t.name), use = polyUse(o.t.name), at = `${par(o, 14)}.${rid(n.attr)}()`;
      if (vs.length && vs.every(k => k.fields.has(n.attr))) { use.fields.add(n.attr); const ft = vs[0].fields.get(n.attr).type, r = R(at, ft, 14, isCopy(ft) ? "val" : "ref"); if (ft.k === "str") r.slice = true; return r; }
      if (vs.length && vs.every(k => k.consts.has(n.attr))) { use.consts.add(n.attr); const kt = vs[0].consts.get(n.attr).t, r = R(at, kt, 14, kt.k === "str" ? "ref" : "val"); r.slice = true; return r; }
      if (vs.length && vs.every(k => k.props.has(n.attr))) { use.methods.add(n.attr); return R(at, vs[0].methods.get(n.attr).ret || T.unk); }
      return todo(n.line, `attribute .${n.attr}, which only some kinds of ${o.t.name} have (match on the enum to reach it)`);
    }
    if (o.t.k === "class") {
      const ci = M.classes.get(o.t.name);
      if (ci && ci.props.has(n.attr)) return R(`${par(o, 14)}.${rid(n.attr)}()`, ci.methods.get(n.attr).ret || T.unk);
      const f = ci && ci.fields.get(n.attr);
      if (f) return R(`${par(o, 14)}.${rid(n.attr)}`, f.type, 14, isCopy(f.type) ? "val" : "place");
      const k = constOf(ci);
      if (k) return k;
    }
    return todo(n.line, `attribute .${n.attr}`);
  }
  function sliceExpr(n, o, c) {
    const s = n.index, t = o.t, base = par(o, 14);
    if (s.step) {
      if (negLit(s.step) === 1 && !s.lower && !s.upper) {
        if (t.k === "str") return R(`${base}.chars().rev().collect::<String>()`, T.str);
        M.notes.add("clone");
        return R(`${base}.iter().rev().cloned().collect::<Vec<_>>()`, t);
      }
      if (s.step.type === "Num" && !s.step.isFloat && s.step.value > 0 && (t.k === "list" || t.k === "str")) {
        const lo = s.lower ? idx(s.lower, c, base) : "", hi = s.upper ? idx(s.upper, c, base) : "", k = s.step.raw;
        if (t.k === "list") { M.notes.add("clone"); return R(`${base}[${lo}..${hi}].iter().step_by(${k}).cloned().collect::<Vec<_>>()`, t); }
        if (!(s.lower && negLit(s.lower) !== null) && !(s.upper && negLit(s.upper) !== null)) {
          const span = !lo ? hi : /^\d+$/.test(lo) && /^\d+$/.test(hi) ? String(Math.max(0, Number(hi) - Number(lo))) : `(${hi}).saturating_sub(${lo})`;
          return R(`${base}.chars()${lo ? `.skip(${lo})` : ""}${hi ? `.take(${span})` : ""}.step_by(${k}).collect::<String>()`, T.str);
        }
      }
      return todo(n.line, "slice with this kind of step");
    }
    M.notes.add("slice");
    const lo = s.lower ? idx(s.lower, c, base) : "", hi = s.upper ? idx(s.upper, c, base) : "";
    if (t.k === "list") { M.notes.add("clone"); return R(`${base}[${lo}..${hi}].to_vec()`, t); }
    if (t.k === "str") {
      if ((s.lower && negLit(s.lower) !== null) || (s.upper && negLit(s.upper) !== null)) return todo(n.line, "string slice with a negative bound");
      let code = `${base}.chars()`;
      if (lo) code += `.skip(${lo})`;
      if (hi) code += `.take(${lo ? (/^\d+$/.test(lo) && /^\d+$/.test(hi) ? String(Math.max(0, Number(hi) - Number(lo))) : `(${hi}).saturating_sub(${lo})`) : hi})`;
      return R(`${code}.collect::<String>()`, T.str);
    }
    return todo(n.line, "slice of a value of unknown type");
  }
  function subExpr(n, c) {
    if (n.value.type === "Attribute" && n.value.attr === "shape") { const sd = shapeDim(n, c); if (sd) return sd; }
    let o = ex(n.value, c);
    if (o.t.k === "opt") o = unwrapR(o);
    const t = o.t, base = par(o, 14), ix = n.index;
    if (t.k === "arr") return arrSub(n, o, c);
    if (ix.type === "Slice") return sliceExpr(n, o, c);
    switch (t.k) {
      case "class": {
        // obj[i] calls the object's __getitem__
        const gi = methodOf(M, t, "__getitem__");
        if (!gi || !gi.params[0]) break;
        if (M.isPoly(t)) { const vs = M.variants(t.name); if (!vs.every(k => k.methods.has("__getitem__"))) break; polyUse(t.name).methods.add("__getitem__"); }
        return R(`${base}.get_item(${passArg(gi.params[0], ex(ix, c))})${q(gi, c)}`, gi.ret || T.unk);
      }
      case "list": M.notes.add("index"); return R(`${base}[${idx(ix, c, base)}]`, t.e, 14, isCopy(t.e) ? "val" : "place");
      case "deque": M.notes.add("index"); return R(`${base}[${idx(ix, c, base)}]`, t.e, 14, isCopy(t.e) ? "val" : "place");
      case "tuple": {
        const k = ix.type === "Num" && !ix.isFloat ? ix.value : negLit(ix) !== null ? t.items.length - negLit(ix) : null;
        if (k !== null && o.tupleParts && o.tupleParts[k] && n.value.type !== "Name") return o.tupleParts[k];
        if (k !== null && t.items[k]) return R(`${base}.${k}`, t.items[k], 14, isCopy(t.items[k]) ? "val" : "place");
        break;
      }
      case "str": {
        const k = negLit(ix);
        return R(k !== null ? `${base}.chars().rev().nth(${k - 1}).unwrap()` : `${base}.chars().nth(${idx(ix, c, base)}).unwrap()`, T.chr);
      }
      case "dict":
        if (t.dflt) return R(`${base}.get(${keyRef(ex(ix, c), t.key)}).${isCopy(t.val) ? "copied" : "cloned"}().unwrap_or_default()`, t.val);
        return R(`${base}[${keyRef(ex(ix, c), t.key)}]`, t.val, 14, isCopy(t.val) ? "val" : "place");
    }
    return todo(n.line, "subscript on a value whose type could not be inferred");
  }
  // An expression that is about to be mutated in place: dict items go through get_mut().
  function placeMut(n, c, keepOpt) {
    const strip = t => (t.k === "opt" ? t.e : t);
    if (n.type === "Subscript" && n.index.type !== "Slice") {
      const bt = strip(typeOf(n.value, c));
      if (bt.k === "dict") {
        const o = placeMut(n.value, c);
        const r = bt.dflt
          ? R(`${par(o, 14)}.entry(${owned(coerce(ex(n.index, c), bt.key)).c}).or_default()`, bt.val, 14, "ref")
          : R(`${par(o, 14)}.get_mut(${keyRef(ex(n.index, c), bt.key)}).unwrap()`, bt.val, 14, "ref");
        r.mutref = true;
        return r;
      }
      if (bt.k === "list") {
        const o = placeMut(n.value, c), base = par(o, 14);
        return R(`${base}[${idx(n.index, c, base)}]`, bt.e, 14, isCopy(bt.e) ? "val" : "place");
      }
      if (bt.k === "arr") {
        const tgt = arrTarget(n, c);
        if (tgt && tgt.kind !== "mask") return R(tgt.code, tgt.kind === "elem" ? bt.e : strip(typeOf(n, c)), 14, tgt.kind === "elem" ? "val" : "view");
      }
    }
    if (n.type === "Attribute" && M.isPoly(strip(typeOf(n.value, c)))) {
      const ot = strip(typeOf(n.value, c)), vs = M.variants(ot.name);
      if (vs.length && vs.every(k => k.fields.has(n.attr))) {
        polyUse(ot.name).fieldsMut.add(n.attr);
        const ft = vs[0].fields.get(n.attr).type;
        return R(`*${par(placeMut(n.value, c), 14)}.${rid(n.attr + "_mut")}()`, ft, P.unary, isCopy(ft) ? "val" : "place");
      }
    }
    if (n.type === "Attribute" && (n.value.type === "Subscript" || n.value.type === "Attribute")) {
      const ot = strip(typeOf(n.value, c));
      const ci = ot.k === "class" ? M.classes.get(ot.name) : null, f = ci && ci.fields.get(n.attr);
      if (f) return R(`${par(placeMut(n.value, c), 14)}.${rid(n.attr)}`, f.type, 14, isCopy(f.type) ? "val" : "place");
    }
    if (n.type === "Call" && n.func.type === "Attribute" && n.func.attr === "setdefault" && n.args.length === 2 && !n.keywords.length) {
      // d.setdefault(k, []).append(x) changes the value stored in the dict: the entry API hands out exactly that value
      const bt = strip(typeOf(n.func.value, c));
      if (bt.k === "dict") {
        const o = placeMut(n.func.value, c), dflt = ownedAs(n.args[1], bt.val, c);
        const fresh = /^(?:Vec|String|HashMap|HashSet|VecDeque)::new\(\)$/.test(dflt) || dflt === "0" || dflt === "0.0";
        const r = R(`${par(o, 14)}.entry(${owned(coerce(ex(n.args[0], c), bt.key)).c}).${fresh ? "or_default()" : `or_insert(${dflt})`}`, bt.val, 14, "ref");
        r.mutref = true;
        return r;
      }
    }
    if (n.type === "Call" && c.stmtCall && c.stmtCall.func.type === "Attribute" && c.stmtCall.func.value === n) {
      // something().append(x) as a statement of its own: in Python this changes the object the call handed out, which
      // lives on somewhere; a Rust function returns a value of its own, so the change would be lost without a trace
      const ci = callee(n.func, c);
      if (ci.kind === "fn" || ci.kind === "method" || ci.kind === "static") {
        M.stats.todos++;
        M.diag(n.line, "error", `this changes the value that ${ci.name || "the call"}() returned. In Python the change reaches the object that the function handed out; the Rust function returns a value of its own, so the change would be lost. Keep the value in a variable, or change it inside the function`);
        return R(`todo!(${rsStr("change through a returned value")})`, T.unk);
      }
    }
    const e = ex(n, c);
    if (e.t.k === "opt" && !keepOpt) { M.notes.add("unwrap"); return R(`${par(e, 14)}.as_mut().unwrap()`, e.t.e, 14, "ref"); }
    return e;
  }
  // Can this integer expression be negative? Only when it cannot do % and // mean the same in Rust as in Python.
  function nonNeg(n, c) {
    switch (n.type) {
      case "Num": return !n.isFloat && n.value >= 0;
      case "Name": { const v = c.vars.get(n.id); return !!v && (!!v.nonneg || !!v.u); }
      case "Call": {
        const ci = callee(n.func, c);
        if (ci.kind === "builtin") return ci.name === "len" || ci.name === "abs" || ((ci.name === "min" || ci.name === "max") && n.args.length > 1 && n.args.every(a => nonNeg(a, c)));
        return false;
      }
      case "BinOp": return ["+", "*", "//", "%"].includes(n.op) && nonNeg(n.left, c) && nonNeg(n.right, c);
      default: return false;
    }
  }
  function powExpr(a, b, n) {
    if (a.t.k === "opt") a = unwrapR(a);
    if (b.t.k === "opt") b = unwrapR(b);
    const ai = a.t.k === "int" || a.t.k === "bool", bi = b.t.k === "int" || b.t.k === "bool";
    if (b.lit === "float" && !b.neg && Number(b.c) === 0.5) return R(`${recv(toFloat(a))}.sqrt()`, T.float);
    if (ai && bi) {
      if (b.lit && !b.neg) return R(`${recv(a)}.pow(${b.c})`, T.int);
      if (b.lit && b.neg) return R(`${recv(toFloat(a))}.powi(${b.c})`, T.float);
      M.diag(n.line, "warn", "int ** int assumes a non-negative exponent");
      return R(`${recv(a)}.pow(${par(b, P.unary)} as u32)`, T.int);
    }
    if (bi) return R(`${recv(toFloat(a))}.powi(${b.lit ? b.c : par(b, P.unary) + " as i32"})`, T.float);
    return R(`${recv(toFloat(a))}.powf(${toFloat(b).c})`, T.float);
  }
  function concatExpr(n, c) {
    const parts = [];
    const flat = (x, root) => {
      if (x.type === "BinOp" && x.op === "+" && (root || typeOf(x, c).k === "str")) { flat(x.left); flat(x.right); return; }
      parts.push(x);
    };
    flat(n, true);
    const strArg = p => (p.type === "Call" && p.func.type === "Name" && p.func.id === "str" && p.args.length === 1 && !p.keywords.length && callee(p.func, c).kind === "builtin" ? p.args[0] : p);
    const f = fmtBuild([{ parts: parts.flatMap(p => (p.type === "Str" ? [{ lit: p.value }] : p.type === "FStr" ? p.parts : [{ expr: strArg(p) }])) }], "", c);
    return R(`format!("${f.fmt}"${f.args.map(a => ", " + a).join("")})`, T.str);
  }
  function binExpr(n, c) {
    const lt0 = typeOf(n.left, c), rt0 = typeOf(n.right, c), op = n.op;
    const lt = lt0.k === "opt" ? lt0.e : lt0, rt = rt0.k === "opt" ? rt0.e : rt0;
    const isS = t => t.k === "str" || t.k === "char";
    if (op === "+" && (isS(lt) || isS(rt))) return concatExpr(n, c);
    if (op === "*" && (lt.k === "str" || rt.k === "str")) {
      const [s, k] = lt.k === "str" ? [n.left, n.right] : [n.right, n.left];
      return R(`${par(ex(s, c), 14)}.repeat(${usz(k, c)})`, T.str);
    }
    if (lt.k === "arr" || rt.k === "arr" || (op === "@" && (lt.k === "list" || rt.k === "list"))) return arrBin(n, c);
    if (op === "*" && (lt.k === "list" || rt.k === "list")) {
      const [l, k] = lt.k === "list" ? [n.left, n.right] : [n.right, n.left];
      if (l.type === "List" && l.elts.length === 1) return R(`vec![${owned(ex(l.elts[0], c)).c}; ${usz(k, c)}]`, typeOf(l, c));
      const le = ex(l, c);
      return R(`${par(le, 14)}.repeat(${usz(k, c)})`, le.t);
    }
    if (op === "+" && lt.k === "list") {
      const a = ex(n.left, c), b = ex(n.right, c);
      M.notes.add("clone");
      // a &[T] parameter is a slice already
      const sl = e => (e.f === "ref" && e.slice ? e.c : `${par(e, 14)}.as_slice()`);
      return R(`[${sl(a)}, ${sl(b)}].concat()`, unify(lt, rt));
    }
    const os = operatorSig(op, lt0, c);
    if (os) {
      let a = ex(n.left, c);
      if (a.t.k === "opt") a = unwrapR(a);
      return R(`${par(a, 14)}.${DUNDER_RS[DUNDER_BIN[op]]}(${os.params[0] ? passArg(os.params[0], ex(n.right, c)) : ""})${q(os, c)}`, os.ret || T.unk);
    }
    if (lt.k === "class" || rt.k === "class") return todo(n.line, `operator ${op} between these objects (the class defines no matching method)`);
    if (op === "%" && lt.k === "str") {
      // "…%d…" % values with a literal template becomes format!
      if (n.left.type !== "Str") return todo(n.line, "%-formatting with a template that is not a literal");
      const vals = n.right.type === "Tuple" ? n.right.elts.slice() : [n.right], parts = [];
      const re = /%(?:([-+0 #]*)(\d+)?(?:\.(\d+))?([sdifgxXeEr%]))/g;
      let last = 0, m, bad = false;
      const tpl = n.left.value;
      while ((m = re.exec(tpl))) {
        if (m.index > last) parts.push({ lit: tpl.slice(last, m.index) });
        last = re.lastIndex;
        if (m[4] === "%") { parts.push({ lit: "%" }); continue; }
        const expr = vals.shift();
        if (!expr) { bad = true; break; }
        const flags = m[1] || "", ty = m[4] === "i" ? "d" : m[4] === "s" || m[4] === "r" || m[4] === "g" ? "" : m[4];
        const spec = (flags.includes("-") ? "<" : m[2] && (m[4] === "s" || m[4] === "r") ? ">" : "") + (flags.includes("+") ? "+" : "") + (flags.includes("0") ? "0" : "") + (m[2] || "") + (m[3] !== undefined ? "." + m[3] : "") + (ty === "d" ? "" : ty);
        parts.push({ expr, spec, conv: m[4] === "r" ? "r" : null });
      }
      if (bad || vals.length) return todo(n.line, "%-formatting whose values do not match the template");
      if (last < tpl.length) parts.push({ lit: tpl.slice(last) });
      const f = fmtBuild([{ parts }], "", c);
      return R(`format!("${f.fmt}"${f.args.map(a => ", " + a).join("")})`, T.str);
    }
    if (lt.k === "set" || op === "@") return todo(n.line, `operator ${op} on these types`);
    let a = ex(n.left, c), b = ex(n.right, c);
    if (a.t.k === "opt") a = unwrapR(a);
    if (b.t.k === "opt") b = unwrapR(b);
    if (a.t.k === "bool" && !"&|^".includes(op)) a = R(`${par(a, P.unary)} as i64`, T.int, P.cast);
    if (b.t.k === "bool" && !"&|^".includes(op)) b = R(`${par(b, P.unary)} as i64`, T.int, P.cast);
    const at = a.t, bt = b.t, anyF = at.k === "float" || bt.k === "float";
    if (at.k === "int" && bt.k === "int" && ["+", "*", "//", "%"].includes(op)) {
      const ua = uOf(a), ub = uOf(b);
      if (ua && ub && !(ua.lit && ub.lit)) { const p = op === "+" ? P.add : P.mul; return fromUsize({ c: `${up(ua, p)} ${op === "//" ? "/" : op} ${up(ub, p + 0.5)}`, p }); }
    }
    if (!anyF && (at.k === "int" || bt.k === "int")) M.notes.add("int");
    switch (op) {
      case "/": { const x = toFloat(a), y = toFloat(b); return R(`${par(x, P.mul)} / ${par(y, P.mul + 0.5)}`, T.float, P.mul); }
      case "//":
        if (anyF) { const x = toFloat(a), y = toFloat(b); return R(`(${x.lit ? recv(x) : par(x, P.mul)} / ${par(y, P.mul + 0.5)}).floor()`, T.float); }
        if (nonNeg(n.left, c) && nonNeg(n.right, c)) return R(`${par(a, P.mul)} / ${par(b, P.mul + 0.5)}`, T.int, P.mul);
        // Python rounds down. div_euclid does the same for a positive divisor; a // -k is (-a) // k
        if (negLit(n.right) !== null) return R(`${minus(a)}.div_euclid(${negLit(n.right)})`, T.int);
        if (!(n.right.type === "Num" && n.right.value > 0)) M.notes.add("euclid");
        return R(`${recv(a)}.div_euclid(${b.c})`, T.int);
      case "%":
        if (!anyF && nonNeg(n.left, c) && nonNeg(n.right, c)) return R(`${par(a, P.mul)} % ${par(b, P.mul + 0.5)}`, T.int, P.mul);
        // Python's remainder takes the sign of the divisor: a % -k is -((-a) % k)
        if (negLit(n.right) !== null) {
          const k = negLit(n.right);
          if (anyF) return R(`-${minus(toFloat(a))}.rem_euclid(${/[.e]/.test(String(k)) ? k : k + ".0"})`, T.float, P.unary);
          return R(`-${minus(a)}.rem_euclid(${k})`, T.int, P.unary);
        }
        if (!(n.right.type === "Num" && n.right.value > 0)) M.notes.add("euclid");
        if (anyF) { const x = toFloat(a), y = toFloat(b); return R(`${recv(x)}.rem_euclid(${y.c})`, T.float); }
        return R(`${recv(a)}.rem_euclid(${b.c})`, T.int);
      case "**": return powExpr(a, b, n);
      case "+": case "-": case "*": {
        const p = op === "*" ? P.mul : P.add;
        if (anyF) { a = toFloat(a); b = toFloat(b); }
        return R(`${par(a, p)} ${op} ${par(b, p + 0.5)}`, anyF ? T.float : isUnk(at) ? bt : at, p);
      }
      case "<<": case ">>": return R(`${par(a, P.shift)} ${op} ${par(b, P.shift + 0.5)}`, T.int, P.shift);
      case "&": case "|": case "^": { const p = op === "&" ? P.band : op === "|" ? P.bor : P.bxor; return R(`${par(a, p)} ${op} ${par(b, p + 0.5)}`, at, p); }
    }
    return todo(n.line, `operator ${op}`);
  }
  function unaryExpr(n, c) {
    if (n.op === "not") {
      const op = n.operand;
      if (!["BoolOp", "UnaryOp", "Compare"].includes(op.type)) {
        const x = ex(op, c);
        switch (x.t.k) {
          case "str": case "list": case "dict": case "set": case "deque": return R(`${par(x, 14)}.is_empty()`, T.bool);
          case "opt": return R(`${par(x, 14)}.is_none()`, T.bool);
          case "int": return R(`${par(x, P.cmp + 1)} == 0`, T.bool, P.cmp);
          case "float": return R(`${par(x, P.cmp + 1)} == 0.0`, T.bool, P.cmp);
        }
      }
      return R("!" + par(cond(op, c), P.unary), T.bool, P.unary);
    }
    let e = ex(n.operand, c);
    if (e.t.k === "opt") e = unwrapR(e);
    if (e.t.k === "arr") return arrUnary(n.op, e, n);
    if (n.op === "-" && e.t.k === "class") {
      const k = M.classes.get(e.t.name), ns = k && k.methods.get("__neg__");
      return ns ? R(`${par(e, 14)}.neg()${q(ns, c)}`, ns.ret || T.unk) : todo(n.line, "unary minus on this object");
    }
    if (n.op === "+") return e;
    if (n.op === "-") {
      if (e.t.k === "bool") e = R(`${par(e, P.unary)} as i64`, T.int, P.cast);
      const r = R("-" + par(e, P.unary), e.t, P.unary);
      if (e.lit) { r.lit = e.lit; r.neg = !e.neg; }
      return r;
    }
    return R("!" + par(e, P.unary), T.int, P.unary);
  }
  function cond(n, c) {
    if (n.type === "BoolOp") {
      const p = n.op === "and" ? P.and : P.or;
      return R(n.values.map(v => par(cond(v, c), p + 0.5)).join(n.op === "and" ? " && " : " || "), T.bool, p);
    }
    if (n.type === "UnaryOp" && n.op === "not") return unaryExpr(n, c);
    const e = ex(n, c);
    switch (e.t.k) {
      case "int": return R(`${uOf(e) ? up(uOf(e), P.cmp + 1) : par(e, P.cmp + 1)} != 0`, T.bool, P.cmp);
      case "float": return R(`${par(e, P.cmp + 1)} != 0.0`, T.bool, P.cmp);
      case "str": case "list": case "dict": case "set": case "deque": return R(`!${par(e, 14)}.is_empty()`, T.bool, P.unary);
      case "opt": return R(`${par(e, 14)}.is_some()`, T.bool);
      case "none": return R("false", T.bool);
      case "class": return R("true", T.bool);
    }
    return e;
  }
  function boolExpr(n, c) {
    const ts = n.values.map(v => typeOf(v, c));
    if (ts.every(t => t.k === "bool" || isUnk(t))) return cond(n, c);
    if (n.op === "or" && n.values.length === 2 && ts[0].k === "opt") {
      const a = ex(n.values[0], c), inner = ts[0].e;
      if (isCopy(inner)) return R(`${par(a, 14)}.unwrap_or(${coerce(ex(n.values[1], c), inner).c})`, inner);
      return R(`${par(owned(a), 14)}.unwrap_or_else(|| ${ownedAs(n.values[1], inner, c)})`, inner);
    }
    return todo(n.line, `'${n.op}' between non-boolean values`);
  }
  function inExpr(ln, rn, c, n) {
    let x = ex(ln, c);
    if (x.t.k === "opt") x = unwrapR(x);
    if (["Tuple", "List", "Set"].includes(rn.type)) {
      if (x.t.k === "str") return R(`[${rn.elts.map(e => asStr(ex(e, c))).join(", ")}].contains(&${asStr(x)})`, T.bool);
      if (x.t.k === "char") return R(`[${rn.elts.map(e => (e.type === "Str" && [...e.value].length === 1 ? rsChar(e.value) : ex(e, c).c)).join(", ")}].contains(&${par(x, P.unary)})`, T.bool);
      return R(`[${rn.elts.map(e => coerce(ex(e, c), x.t).c).join(", ")}].contains(&${par(x, P.unary)})`, T.bool);
    }
    if (rn.type === "Call" && callee(rn.func, c).kind === "builtin" && rn.func.id === "range") return R(`(${rangeCode(rn.args, c).code}).contains(&${par(x, P.unary)})`, T.bool);
    let r = ex(rn, c);
    if (r.t.k === "opt") r = unwrapR(r);
    const rt = r.t, base = par(r, 14);
    switch (rt.k) {
      case "class": {
        const k = M.classes.get(rt.name), cs = k && k.methods.get("__contains__");
        if (cs && cs.params[0]) return R(`${base}.contains(${passArg(cs.params[0], x)})${q(cs, c)}`, T.bool);
        break;
      }
      case "list":
        if (rt.e.k === "str") return R(`${base}.iter().any(|v| v == ${asStr(x)})`, T.bool);
        return R(`${base}.contains(${keyRef(x, rt.e)})`, T.bool);
      case "set": return R(`${base}.contains(${keyRef(x, rt.e)})`, T.bool);
      case "deque":
        if (rt.e.k === "str") return R(`${base}.iter().any(|v| v == ${asStr(x)})`, T.bool);
        return R(`${base}.contains(${keyRef(x, rt.e)})`, T.bool);
      case "arr": if (rt.d !== 2) return R(`${base}.iter().any(|&v| v == ${par(coerce(x, rt.e), P.cmp + 1)})`, T.bool); break;
      case "dict": return R(`${base}.contains_key(${keyRef(x, rt.key)})`, T.bool);
      case "str": return R(`${base}.contains(${x.t.k === "char" ? x.c : ln.type === "Str" && [...ln.value].length === 1 ? rsChar(ln.value) : asStr(x)})`, T.bool);
    }
    return todo(n.line, "'in' test on a value whose type could not be inferred");
  }
  function cmpOne(ln, op, rn, c, n) {
    const isNone = x => x.type === "NoneLit";
    if (isNone(rn) || isNone(ln)) {
      const e = ex(isNone(rn) ? ln : rn, c);
      if (e.t.k !== "opt" && !isUnk(e.t) && e.t.k !== "none") return R(op === "is" || op === "==" ? "false" : "true", T.bool);
      return R(`${par(e, 14)}.${op === "is" || op === "==" ? "is_none" : "is_some"}()`, T.bool);
    }
    if (op === "in" || op === "not in") { const r = inExpr(ln, rn, c, n); return op === "in" ? r : R("!" + par(r, P.unary), T.bool, P.unary); }
    if (op === "is") op = "==";
    if (op === "is not") op = "!=";
    const os = operatorSig(op, typeOf(ln, c), c);
    if (os) {
      let o = ex(ln, c);
      if (o.t.k === "opt") o = unwrapR(o);
      return R(`${par(o, 14)}.${DUNDER_RS[DUNDER_BIN[op]]}(${os.params[0] ? passArg(os.params[0], ex(rn, c)) : ""})${q(os, c)}`, T.bool);
    }
    let a = ex(ln, c), b = ex(rn, c);
    if (a.t.k === "opt" && b.t.k === "arr") a = unwrapR(a);
    if (b.t.k === "opt" && a.t.k === "arr") b = unwrapR(b);
    if (a.t.k === "arr" || b.t.k === "arr") {
      if (a.t.k === "list" || a.t.k === "tuple") a = asArr(a, ln, c);
      if (b.t.k === "list" || b.t.k === "tuple") b = asArr(b, rn, c);
      return arrCmp(op, a, b);
    }
    const at = a.t, bt = b.t, eq = op === "==" || op === "!=";
    if (at.k === "opt" && bt.k !== "opt" && !eq) a = unwrapR(a);
    else if (bt.k === "opt" && at.k !== "opt" && !eq) b = unwrapR(b);
    if (a.t.k === "opt" && b.t.k !== "opt") b = coerce(b, a.t);
    else if (b.t.k === "opt" && a.t.k !== "opt") a = coerce(a, b.t);
    else if (a.t.k === "int" && b.t.k === "int" && uOf(a) && uOf(b) && !(uOf(a).lit && uOf(b).lit)) return R(`${up(uOf(a), P.cmp + 1)} ${op} ${up(uOf(b), P.cmp + 1)}`, T.bool, P.cmp);
    else if (isNum(a.t) && isNum(b.t)) { if ((a.t.k === "float") !== (b.t.k === "float")) { a = toFloat(a); b = toFloat(b); } }
    else if (a.t.k === "char" || b.t.k === "char") {
      const lit = (e, node) => (node.type === "Str" && [...node.value].length === 1 ? R(rsChar(node.value), T.chr) : e);
      a = lit(a, ln); b = lit(b, rn);
      if (a.t.k !== b.t.k) { a = R(asStr(a), T.str); b = R(asStr(b), T.str); }
    } else if (a.t.k === "str" || b.t.k === "str") {
      const direct = eq && ((a.f === "place" && b.f === "lit") || (a.f === "lit" && b.f === "place"));
      if (!direct) { a = R(asStr(a), T.str); b = R(asStr(b), T.str); }
    } else if (!isCopy(a.t)) { a = derefd(a); b = derefd(b); }
    return R(`${par(a, P.cmp + 1)} ${op} ${par(b, P.cmp + 1)}`, T.bool, P.cmp);
  }
  function cmpExpr(n, c) {
    const parts = [];
    let left = n.left;
    n.ops.forEach((op, i) => { parts.push(cmpOne(left, op, n.comparators[i], c, n)); left = n.comparators[i]; });
    return parts.length === 1 ? parts[0] : R(parts.map(p => par(p, P.and + 0.5)).join(" && "), T.bool, P.and);
  }

  // ── calls ──
  // a function handed over as an argument: a closure, the function's name, or a borrowed closure variable
  function fnValue(a, want, c) {
    if (a.type === "Lambda") return lambdaExpr(a, c);
    if (a.asLambda) return lambdaExpr(a.asLambda, c);
    const e = ex(a, c);
    return e.t.k === "fn" && (e.f === "place" || e.f === "ref") ? R("&" + par(e, P.unary), e.t, P.unary, "val") : e;
  }
  function lambdaExpr(n, c) {
    const pts = n.ptypes || [];
    if (n.params.some((_, i) => isUnk(pts[i]))) return todo(n.line, "lambda whose parameter types could not be worked out");
    const scope = [], names = [];
    n.params.forEach((p, i) => {
      const t = pts[i], copy = isCopy(t), rs = rid(p.name);
      bindVar(c, scope, p.name, { t, mode: copy ? "own" : t.k === "arr" ? "view" : "ref", rs, slice: !copy && (t.k === "str" || t.k === "list") });
      names.push(rs);
    });
    const body = ex(n.body, c), code = owned(body).c;
    unbind(c, scope);
    return R(`|${names.join(", ")}| ${code}`, tFn(pts, body.t), P.low, "val");
  }
  function passArg(p, e) {
    const want = p.type;
    if (want && want.k === "fn" && e.t.k === "fn") return e.c;
    if (p.own) return owned(coerce(e, want)).c; // the function keeps this value
    if (p.u) return toUsize(e.t.k === "opt" ? unwrapR(e) : e);
    if (isCopy(want)) return coerce(e, want).c;
    const ce = coerce(e, want);
    if (p.mut) return ce.f === "ref" ? ce.c : "&mut " + par(ce, P.unary);
    if (want.k === "arr" && ce.t.k === "arr") return arrPass(ce);
    // a list literal handed to a slice parameter needs no Vec
    if (want.k === "list" && ce.f === "temp" && /^vec!\[[^;]*\]$/.test(ce.c)) return "&" + ce.c.slice(4);
    if (want.k === "list" && ce.c === "Vec::new()") return "&[]";
    return borrowed(ce);
  }
  function callArgs(sig, n, c) {
    return mapArgs(sig, n).map(([p, a]) => {
      if (!a) {
        if (!p.def) { M.diag(n.line, "error", `argument '${p.name}' is missing in this call`); M.stats.todos++; return "todo!()"; }
        a = p.def;
        const fresh = a.type === "List" || a.type === "Dict" || a.type === "Set" || (a.type === "Call" && a.func.type === "Name" && ["list", "dict", "set"].includes(a.func.id) && !a.args.length);
        if (fresh && c.sig === sig && c.vars.has(p.name)) a = { type: "Name", id: p.name, line: n.line };
        else if (fresh && p.mut) M.diag(n.line, "warn", `the default value of '${p.name}' is created once in Python and shared by every call that leaves the argument out; here each such call starts with a fresh, empty one`);
      }
      return passArg(p, p.type && p.type.k === "fn" ? fnValue(a, p.type, c) : ex(a, c));
    }).join(", ");
  }
  function excValue(kind, n, c) {
    M.needErr = true;
    const es = n.args.map(a => ex(a, c));
    let msg;
    if (!es.length) msg = "String::new()";
    else if (es.length === 1) { const e = es[0]; msg = e.t.k === "str" ? owned(e).c : `${recv(e)}.to_string()`; }
    else msg = `format!("${es.map(() => "{}").join(", ")}", ${es.map(e => e.c).join(", ")})`;
    return R(errNew(kind, msg), T.exc);
  }
  function modCall(ci, n, c) {
    if (NP_MODS.has(ci.mod)) return npCall(ci, n, c);
    if (ci.mod === "math") {
      const a = n.args.map(x => ex(x, c)), f = x => recv(toFloat(x));
      if (MATH1[ci.name] && a.length === 1) return R(`${f(a[0])}.${MATH1[ci.name]}()`, T.float);
      switch (ci.name) {
        case "log": return R(a.length > 1 ? `${f(a[0])}.log(${toFloat(a[1]).c})` : `${f(a[0])}.ln()`, T.float);
        case "pow": return R(`${f(a[0])}.powf(${toFloat(a[1]).c})`, T.float);
        case "atan2": case "hypot": case "copysign": return R(`${f(a[0])}.${ci.name}(${toFloat(a[1]).c})`, T.float);
        case "floor": case "ceil": case "trunc": return a[0].t.k === "int" ? a[0] : R(`${f(a[0])}.${ci.name}() as i64`, T.int, P.cast);
        case "isnan": return R(`${f(a[0])}.is_nan()`, T.bool);
        case "isinf": return R(`${f(a[0])}.is_infinite()`, T.bool);
        case "isfinite": return R(`${f(a[0])}.is_finite()`, T.bool);
      }
    }
    if (ci.mod === "collections" && ci.name === "deque") {
      const t = typeOf(n, c), first = n.args[0] && n.args[0].type !== "NoneLit" ? n.args[0] : null;
      if (t.k === "deque") {
        M.uses.add("VecDeque");
        if (!first) return R("VecDeque::new()", t);
        const ft = typeOf(first, c);
        if (t.cap) return todo(n.line, "deque(items, maxlen=…) with starting items");
        if (first.type === "List" && first.elts.length) return R(`VecDeque::from([${first.elts.map(el => ownedAs(el, t.e, c)).join(", ")}])`, t);
        if (ft.k === "list" && !isComp(first)) return R(`VecDeque::from(${owned(ex(first, c)).c})`, t);
        return R(`${ownedIter(iterSrc(first, c))}.collect::<VecDeque<_>>()`, t);
      }
    }
    if (ci.mod === "collections" && (ci.name === "defaultdict" || ci.name === "Counter")) {
      const t = typeOf(n, c);
      if (t.k === "dict") {
        M.uses.add("HashMap");
        if (ci.name === "defaultdict" || !n.args.length) return R("HashMap::new()", t);
        const a0 = typeOf(n.args[0], c);
        if (a0.k === "dict") return owned(ex(n.args[0], c));
        return R(`${ownedIter(iterSrc(n.args[0], c))}.fold(HashMap::new(), |mut counts, item| { *counts.entry(item).or_insert(0) += 1; counts })`, t);
      }
    }
    if (ci.mod === "sys" && ci.name === "exit") {
      if (!n.args.length) return R("std::process::exit(0)", T.none);
      const a0 = ex(n.args[0], c);
      if (a0.t.k === "str") return R(`{ eprintln!("{}", ${a0.c}); std::process::exit(1) }`, T.none, P.low);
      return R(`std::process::exit(${a0.lit ? a0.c : par(a0, P.unary) + " as i32"})`, T.none);
    }
    if (ci.mod === "time") {
      if (ci.name === "sleep" && n.args.length === 1) return R(`std::thread::sleep(std::time::Duration::from_secs_f64(${toFloat(ex(n.args[0], c)).c}))`, T.none);
      if (["time", "perf_counter", "monotonic", "process_time"].includes(ci.name)) {
        M.diag(n.line, "info", `time.${ci.name}() reads the system clock here; for measuring a duration std::time::Instant::now() and .elapsed() are the usual Rust tools`);
        return R("std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_secs_f64()", T.float);
      }
    }
    if (ci.mod === "statistics" && n.args.length === 1 && !n.keywords.length) {
      const kind = { mean: "mean", fmean: "mean", median: "median", variance: "variance", pvariance: "variance", stdev: "variance", pstdev: "variance" }[ci.name];
      const at = typeOf(n.args[0], c), el = elemType(at.k === "opt" ? at.e : at);
      if (kind && el && (el.k === "float" || el.k === "int")) {
        (M.statFns = M.statFns || new Set()).add(kind);
        let xs;
        if (at.k === "list" && el.k === "float") xs = borrowed(ex(n.args[0], c));
        else { const src = iterSrc(n.args[0], c), it = ownedIter(src); xs = `&${el.k === "int" ? `${it}.map(|v| v as f64)` : it}.collect::<Vec<f64>>()`; }
        if (el.k === "int" && kind !== "variance" && ci.name !== "fmean") M.diag(n.line, "warn", `statistics.${ci.name}() gives an f64 here; with int values Python returns an int when the result is a whole number`);
        const call = kind === "variance" ? `statistics::variance(${xs}, ${ci.name[0] === "p" ? 0 : 1})` : `statistics::${kind}(${xs})`;
        return R(/stdev$/.test(ci.name) ? `${call}.sqrt()` : call, T.float);
      }
    }
    if (ci.mod === "random") {
      const a = n.args.map(x => ex(x, c));
      const use = code => { M.needRandom = true; M.diag(n.line, "warn", "random numbers come from a small built-in generator, so the sequence differs from Python's even with the same seed"); return code; };
      switch (ci.name) {
        case "random": return R(use("random::random()"), T.float);
        case "seed": return R(use(`random::seed(${a.length ? coerce(a[0], T.int).c : "0"})`), T.none);
        case "uniform": case "gauss": case "normalvariate": if (a.length === 2) return R(use(`random::${ci.name === "uniform" ? "uniform" : "gauss"}(${toFloat(a[0]).c}, ${toFloat(a[1]).c})`), T.float); break;
        case "randint": if (a.length === 2) return R(use(`random::randint(${a[0].c}, ${a[1].c})`), T.int); break;
        case "randrange":
          if (a.length === 1) return R(use(`random::randint(0, ${par(a[0], P.add)} - 1)`), T.int);
          if (a.length === 2) return R(use(`random::randint(${a[0].c}, ${par(a[1], P.add)} - 1)`), T.int);
          break;
        case "choice": if (a.length === 1 && a[0].t.k === "list") return R(use(`random::choice(${borrowed(a[0])})`), a[0].t.e); break;
        case "shuffle": if (a.length === 1 && a[0].t.k === "list") { const o = placeMut(n.args[0], c); return R(use(`random::shuffle(${o.f === "ref" ? o.c : "&mut " + par(o, P.unary)})`), T.none); } break;
      }
    }
    M.stats.todos++;
    M.diag(n.line, "error", ci.mod === "math" ? `math.${ci.name}() is not converted` : `${ci.mod}.${ci.name}() has no standard-library equivalent in Rust; a todo!() marks the spot`);
    return R(`todo!(${rsStr(ci.mod + "." + ci.name)})`, T.unk);
  }
  function parseNum(e, ty, py, c) {
    const base = `${par(e, 14)}${e.t.k === "char" ? ".to_string()" : ""}.trim().parse::<${ty}>()`, t = ty === "i64" ? T.int : T.float;
    if (c.rawParse) return R(base, t);
    if (M.hasTry && (c.fallible || c.tryDepth)) {
      M.needErr = true;
      return R(`${base}.map_err(|_| ${errNew("ValueError", `format!("not ${py === "int" ? "an int" : "a float"}: {:?}", ${e.c})`)})?`, t);
    }
    return R(`${base}.expect("invalid literal for ${py}()")`, t);
  }
  // key=…: a function from the name of an item reference (`a`, `b`) to the code of its key; null when the key is not understood
  function keyOf(keyNode, et, c) {
    const item = rs => (isCopy(et) ? R("*" + rs, et, P.unary, "val") : R(rs, et, 14, "ref"));
    if (keyNode.type === "Lambda" && keyNode.params.length === 1) {
      const p = keyNode.params[0].name;
      return rs => { const scope = []; bindVar(c, scope, p, { t: et, mode: "ref", rs, slice: false }); const e = ex(keyNode.body, c); unbind(c, scope); return e; };
    }
    if (keyNode.type === "Name" && !c.vars.has(keyNode.id)) {
      if (M.fns.has(keyNode.id)) { const sg = M.fns.get(keyNode.id); if (sg.params.length === 1) return rs => R(`${rid(keyNode.id)}(${passArg(sg.params[0], item(rs))})${q(sg, c)}`, sg.ret || T.unk); }
      if (keyNode.id === "len") return rs => R(`${rs}.len()`, T.int);
      if (keyNode.id === "abs" && isNum(et)) return rs => R(`${rs}.abs()`, et);
    }
    if (keyNode.type === "Name" && c.vars.has(keyNode.id) && c.vars.get(keyNode.id).t.k === "fn") {
      const v = c.vars.get(keyNode.id);
      return rs => R(`${v.rs}(${passArg({ type: v.t.params[0] || et, mut: false }, item(rs))})`, v.t.ret || T.unk);
    }
    if (keyNode.type === "Attribute" && keyNode.value.type === "Name" && keyNode.value.id === "str" && et.k === "str") {
      const f = { lower: "to_lowercase", upper: "to_uppercase", casefold: "to_lowercase" }[keyNode.attr];
      if (f) return rs => R(`${rs}.${f}()`, T.str);
    }
    return null;
  }
  function sortCode(v, et, keyNode, c, n, desc) {
    if (keyNode) {
      const k = keyOf(keyNode, et, c);
      if (k) {
        const ka = k(desc ? "b" : "a"), kb = k(desc ? "a" : "b"), kt = ka.t;
        if (kt.k === "float") return `${v}.sort_by(|a, b| f64::total_cmp(&${par(ka, P.unary)}, &${par(kb, P.unary)}))`;
        if (!isUnk(kt) && !hasFloat(kt) && kt.k !== "class" && kt.k !== "arr") {
          if (isCopy(kt) && !desc) return `${v}.sort_by_key(|a| ${ka.c})`; // an integer-like key is simply returned
          return `${v}.sort_by(|a, b| ${par(ka, 14)}.cmp(&${par(kb, P.unary)}))`;
        }
        return `${v}.sort_by(|a, b| ${par(ka, 14)}.partial_cmp(&${par(kb, P.unary)}).unwrap())`;
      }
      M.stats.todos++;
      M.diag(n.line, "error", "this sort key is not converted (a lambda, a function name, len or str.lower is)");
      return `${v}.sort_by(|_, _| todo!("sort key"))`;
    }
    // structs only derive PartialOrd (their fields may hold floats), so they are compared with partial_cmp too
    const partial = hasFloat(et) || et.k === "class";
    if (et.k === "class" && !(M.classes.get(et.name) || {}).ordered) M.diag(n.line, "error", `${et.name} objects have no order to sort by: Python needs @dataclass(order=True) or __lt__ for this, and so does the Rust (PartialOrd)`);
    if (desc) return et.k === "float" ? `${v}.sort_by(|a, b| f64::total_cmp(b, a))` : partial ? `${v}.sort_by(|a, b| b.partial_cmp(a).unwrap())` : `${v}.sort_by(|a, b| b.cmp(a))`;
    return et.k === "float" ? `${v}.sort_by(f64::total_cmp)` : partial ? `${v}.sort_by(|a, b| a.partial_cmp(b).unwrap())` : `${v}.sort()`;
  }
  const isTrue = n => n && n.type === "Bool" && n.value;
  const isSortedCall = (n, c) => n.type === "Call" && n.func.type === "Name" && n.func.id === "sorted" && n.args.length === 1 && callee(n.func, c).kind === "builtin";
  function sortedParts(n, c) {
    const A = n.args, t0 = typeOf(A[0], c), kw = kwObj(n);
    let init, et;
    if (t0.k === "list" && !isComp(A[0])) { init = owned(ex(A[0], c)).c; et = t0.e; }
    else { const src = iterSrc(A[0], c); init = `${ownedIter(src)}.collect::<Vec<_>>()`; et = descType(src.desc); }
    const after = v => {
      const out = [sortCode(v, et, kw.key, c, n, isTrue(kw.reverse)) + ";"];
      if (kw.reverse && kw.reverse.type !== "Bool") { out.push(`if ${cond(kw.reverse, c).c} { ${v}.reverse(); }`); if (kw.key) M.diag(n.line, "warn", "reverse= is decided at run time here, so the sorted list is reversed afterwards: items with equal keys end up in the opposite order to Python's"); }
      return out;
    };
    return { init, et, after };
  }
  // A value that needs statements of its own (a sorted copy, a ranking). Inside a plain statement those go in front of it.
  function blockValue(init, after, t, stem, c) {
    if (c.canHoist && !c.lambdaDepth) {
      let tmp = stem;
      for (let k = 2; c.vars.has(tmp) || c.usedTmp.has(tmp); k++) tmp = stem + k;
      c.usedTmp.add(tmp);
      line(c, `let mut ${tmp} = ${init};`);
      for (const l of after(tmp)) line(c, l);
      return R(tmp, t, 14, "temp");
    }
    const r = R(`{ let mut v = ${init}; ${after("v").join(" ")} v }`, t, P.low);
    r.block = { init, after };
    return r;
  }
  function sortedExpr(n, c) {
    const sp = sortedParts(n, c);
    return blockValue(sp.init, sp.after, tList(sp.et), "sorted_items", c);
  }
  function minMax(name, n, c, kw) {
    const A = n.args;
    if (kw.key) {
      // the item with the smallest / largest key; on ties Python keeps the first one, hence the rev() for max
      let t0 = typeOf(A[0], c);
      if (t0.k === "opt") t0 = t0.e;
      // a list or deque is searched in order; the keys of a dict and the items of a set come in no particular order
      const et = t0.k === "list" || t0.k === "deque" || t0.k === "set" ? t0.e : t0.k === "dict" ? t0.key : null;
      const k = A.length === 1 && et && !kw.default ? keyOf(kw.key, et, c) : null;
      if (!k) return todo(n.line, `${name}() with this kind of key=`);
      let o = ex(A[0], c);
      if (o.t.k === "opt") o = unwrapR(o);
      const ordered = t0.k === "list" || t0.k === "deque";
      if (!ordered) M.notes.add("hashorder");
      const ka = k("a"), kb = k("b"), src = `${par(o, 14)}.${t0.k === "dict" ? "keys" : "iter"}()${name === "max" && ordered ? ".rev()" : ""}`;
      const code = ka.t.k === "float" ? `${src}.${name}_by(|&a, &b| f64::total_cmp(&${par(ka, P.unary)}, &${par(kb, P.unary)})).unwrap()`
        : isCopy(ka.t) && !isUnk(ka.t) && !hasFloat(ka.t) ? `${src}.${name}_by_key(|&a| ${ka.c}).unwrap()`
        : `${src}.${name}_by(|&a, &b| ${par(ka, 14)}.partial_cmp(&${par(kb, P.unary)}).unwrap()).unwrap()`;
      return isCopy(et) ? R("*" + code, et, P.unary, "val") : R(code, et, 14, "ref");
    }
    if (A.length >= 2) {
      let es = A.map(x => { const e = ex(x, c); return e.t.k === "opt" ? unwrapR(e) : e; });
      if (es.some(e => e.t.k === "float")) es = es.map(toFloat);
      if (es.every(e => e.t.k === "str")) {
        // texts compare the same way in both languages
        let acc = asStr(es[0]);
        for (let i = 1; i < es.length; i++) acc = `std::cmp::${name}(${acc}, ${asStr(es[i])})`;
        const r = R(acc, T.str, 14, "ref");
        r.slice = true;
        return r;
      }
      if (!es.every(e => isNum(e.t) || isUnk(e.t))) return todo(n.line, `${name}() of non-numeric arguments`);
      let acc = es[0];
      for (let i = 1; i < es.length; i++) acc = R(`${recv(acc)}.${name}(${es[i].c})`, acc.t);
      return acc;
    }
    const src = iterSrc(A[0], c), et = descType(src.desc);
    if (kw.default) {
      // the value for an empty sequence
      const dflt = coerce(ex(kw.default, c), et);
      if (et.k === "float") return R(`${ownedIter(src)}.reduce(f64::${name}).unwrap_or(${dflt.c})`, T.float);
      if (isCopy(et) && !isUnk(et)) return R(`${ownedIter(src)}.${name}().unwrap_or(${dflt.c})`, et);
      return todo(n.line, `${name}() with default= for this kind of items`);
    }
    if (et.k === "class" && src.desc.m === "ref") {
      // objects of an ordered dataclass; on ties Python keeps the first one, hence the rev() for max
      const lt = typeOf(A[0], c);
      if ((lt.k === "opt" ? lt.e : lt).k === "list" && (M.classes.get(et.name) || {}).ordered)
        return R(`${src.iter}${name === "max" ? ".rev()" : ""}.${name}_by(|a, b| a.partial_cmp(b).unwrap()).unwrap()`, et, 14, "ref");
    }
    if (et.k === "float") return R(`${ownedIter(src)}.fold(f64::${name === "min" ? "INFINITY" : "NEG_INFINITY"}, f64::${name})`, T.float);
    if (isCopy(et)) return R(`${ownedIter(src)}.${name}().unwrap()`, et);
    if (src.desc.m === "ref") return R(`${src.iter}.${name}().unwrap()`, et, 14, "ref");
    return R(`${src.iter}.${name}().unwrap()`, et);
  }
  function builtinCall(name, n, c) {
    const A = n.args, kw = kwObj(n);
    const a = i => { const e = ex(A[i], c); return e.t.k === "opt" ? unwrapR(e) : e; };
    const ab = arrBuiltin(name, n, c);
    if (ab) return ab;
    const over = tooMany(BUILTIN_MAX, name, n, "");
    if (over) return over;
    switch (name) {
      case "print": return printCall(n, c);
      case "len": {
        if (typeOf(A[0], c).k === "enumcls") { const k0 = M.classes.get(typeOf(A[0], c).name); k0.enumUse.add("all"); return R(`${k0.name}::ALL.len() as i64`, T.int, P.cast); }
        // counting the pieces of a split needs no list
        if (A[0].type === "Call" && A[0].func.type === "Attribute" && ["split", "splitlines"].includes(A[0].func.attr) && A[0].args.length <= 1 && !A[0].keywords.length && typeOf(A[0].func.value, c).k === "str") return R(`${iterSrc(A[0], c).iter}.count() as i64`, T.int, P.cast);
        const e = a(0);
        if (e.t.k === "class") return R(`${par(e, 14)}.len()`, T.int);
        if (e.t.k === "tuple") return R(String(e.t.items.length), T.int);
        if (e.t.k === "str") return R(`${par(e, 14)}.chars().count() as i64`, T.int, P.cast);
        return R(`${par(e, 14)}.len() as i64`, T.int, P.cast);
      }
      case "int": {
        if (!A.length) return R("0", T.int);
        const e = a(0);
        if (A.length > 1) {
          // int(text, base)
          if (e.t.k !== "str") return todo(n.line, "int() with a base for something that is not text");
          const b = ex(A[1], c);
          return R(`i64::from_str_radix(${asStr(e)}.trim(), ${b.lit === "int" ? b.c : `${par(b, P.unary)} as u32`}).expect("invalid literal for int()")`, T.int);
        }
        switch (e.t.k) {
          case "int": return e;
          case "char": return R(`${par(e, 14)}.to_digit(10).unwrap() as i64`, T.int, P.cast);
          case "str": return parseNum(e, "i64", "int", c);
        }
        return R(`${par(e, P.unary)} as i64`, T.int, P.cast);
      }
      case "float": {
        if (!A.length) return R("0.0", T.float);
        if (A[0].type === "Str") {
          const v = A[0].value.trim().toLowerCase();
          if (["inf", "+inf", "infinity"].includes(v)) return R("f64::INFINITY", T.float);
          if (["-inf", "-infinity"].includes(v)) return R("f64::NEG_INFINITY", T.float);
          if (v === "nan") return R("f64::NAN", T.float);
        }
        const e = a(0);
        return e.t.k === "str" || e.t.k === "char" ? parseNum(e, "f64", "float", c) : toFloat(e);
      }
      case "str": case "repr": {
        if (!A.length) return R("String::new()", T.str);
        const e = a(0);
        switch (e.t.k) {
          case "str": return name === "repr" ? R(`format!("{:?}", ${e.c})`, T.str) : owned(e);
          case "float": return R(`format!("{:?}", ${e.c})`, T.str);
          case "bool": return R(`(if ${e.c} { "True" } else { "False" }).to_string()`, T.str);
          case "int": case "char": case "exc": return R(`${recv(e)}.to_string()`, T.str);
        }
        const ph = placeholder(A[0], "", null, c);
        return R(`format!("${ph.ph}"${ph.arg ? ", " + ph.arg : ""})`, T.str);
      }
      case "bool": return cond(A[0], c);
      case "abs": { const e = a(0); return e.t.k === "bool" ? R(`${par(e, P.unary)} as i64`, T.int, P.cast) : R(`${recv(e)}.abs()`, e.t); }
      case "round": {
        const e = toFloat(a(0));
        if (A.length > 1) {
          if (A[1].type !== "Num") return todo(n.line, "round() with a non-constant number of digits");
          const k = "1" + "0".repeat(A[1].value) + ".0";
          M.notes.add("round");
          return R(`(${e.lit ? recv(e) : par(e, P.mul)} * ${k}).round() / ${k}`, T.float, P.mul);
        }
        return R(`${recv(e)}.round_ties_even() as i64`, T.int, P.cast);
      }
      case "pow": return powExpr(a(0), a(1), n);
      case "divmod": { const x = a(0), y = a(1); M.notes.add("euclid"); return R(`(${recv(x)}.div_euclid(${y.c}), ${recv(x)}.rem_euclid(${y.c}))`, tTup([T.int, T.int])); }
      case "min": case "max": return minMax(name, n, c, kw);
      case "sum": {
        const e0 = elemType(typeOf(A[0], c)), et = isUnk(e0) || e0.k === "bool" ? T.int : e0;
        const src = iterSrc(A[0], c);
        if (e0.k === "bool") return R(`${ownedIter(src)}.filter(|&b| b).count() as i64`, T.int, P.cast);
        if (et.k === "float") M.notes.add("fsum");
        const r = R(`${src.byRef || src.iter}.sum::<${rsType(et)}>()`, et);
        return A[1] ? R(`${par(a(1), P.add)} + ${r.c}`, et, P.add) : r;
      }
      case "sorted": return sortedExpr(n, c);
      case "reversed": case "range": case "enumerate": case "zip": return collectVec(iterSrc(n, c));
      case "map": case "filter": if (desugarMap(n)) return collectVec(iterSrc(n, c)); break;
      case "list": case "tuple": {
        if (!A.length) return R("Vec::new()", tList(T.unk));
        const t0 = typeOf(A[0], c);
        if (t0.k === "list" && !isComp(A[0])) return owned(a(0));
        return collectVec(iterSrc(A[0], c));
      }
      case "set": case "frozenset": {
        M.uses.add("HashSet");
        if (!A.length) return R("HashSet::new()", tSet(T.unk));
        const src = iterSrc(A[0], c);
        return R(`${ownedIter(src)}.collect::<HashSet<_>>()`, tSet(descType(src.desc)));
      }
      case "dict": {
        M.uses.add("HashMap");
        if (!A.length) return R("HashMap::new()", tDict(T.unk, T.unk));
        const t0 = typeOf(A[0], c);
        if (t0.k === "dict") return owned(a(0));
        const src = iterSrc(A[0], c), dt = descType(src.desc);
        return R(`${ownedIter(src)}.collect::<HashMap<_, _>>()`, dt.k === "tuple" ? tDict(dt.items[0], dt.items[1]) : tDict(T.unk, T.unk));
      }
      case "any": case "all": {
        const g = A[0];
        if ((g.type === "GenExp" || g.type === "ListComp") && g.gens.length === 1 && !g.gens[0].ifs.length) {
          const src = iterSrc(g.gens[0].iter, c), scope = [];
          const pat = bindPat(g.gens[0].target, src.desc, c, scope, false);
          const code = `${src.iter}.${name}(|${pat}| ${cond(g.elt, c).c})`;
          unbind(c, scope);
          return R(code, T.bool);
        }
        // any()/all() of values that are not booleans ask whether each one is "truthy"
        const src = iterSrc(g, c), et = descType(src.desc);
        const truth = et.k === "bool" ? "b" : et.k === "int" ? "b != 0" : et.k === "float" ? "b != 0.0" : null;
        if (truth) return R(`${ownedIter(src)}.${name}(|b| ${truth})`, T.bool);
        if (["str", "list", "dict", "set", "deque"].includes(et.k)) return R(`${src.iter}.${name}(|b| !b.is_empty())`, T.bool);
        return todo(n.line, `${name}() over values that are not numbers, booleans or collections`);
      }
      case "input": M.needInput = true; return R(`input(${A.length ? asStr(a(0)) : '""'})`, T.str);
      case "ord": {
        if (A[0].type === "Str" && [...A[0].value].length === 1) return R(`${rsChar(A[0].value)} as i64`, T.int, P.cast);
        const e = a(0);
        return e.t.k === "char" ? R(`${par(e, P.unary)} as i64`, T.int, P.cast) : R(`${par(e, 14)}.chars().next().unwrap() as i64`, T.int, P.cast);
      }
      case "chr": return R(`char::from_u32(${par(a(0), P.unary)} as u32).unwrap()`, T.chr);
      case "open": {
        const mode = fileMode(n);
        if (!mode || !A.length) return todo(n.line, "open() in binary or read-write mode");
        const p = a(0), path = p.f === "lit" || p.f === "ref" ? p.c : "&" + par(p, P.unary);
        const hard = M.hasTry && (c.fallible || c.tryDepth);
        if (hard) M.needErr = true;
        const fail = (kind, what) => (hard ? `.map_err(|e| ${errNew(kind, "e.to_string()")})?` : `.expect("${what}")`);
        if (mode === "r") { M.uses.add("fs"); return R(`fs::read_to_string(${path})${fail("FileNotFoundError", "cannot read the file")}`, tFile("r"), 14, "temp"); }
        if (mode === "w") { M.uses.add("File"); return R(`File::create(${path})${fail("OSError", "cannot create the file")}`, tFile("w"), 14, "temp"); }
        M.uses.add("OpenOptions");
        return R(`OpenOptions::new().append(true).create(true).open(${path})${fail("OSError", "cannot open the file")}`, tFile("a"), 14, "temp");
      }
      case "isinstance": {
        if (A.length !== 2) break;
        const e = a(0), xt = e.t, names = (A[1].type === "Tuple" ? A[1].elts : [A[1]]).map(x => (x.type === "Name" ? x.id : x.type === "Attribute" ? x.attr : null));
        if (names.some(nm => !nm)) break;
        if (xt.k === "class" && names.every(nm => M.classes.has(nm))) {
          const ok = new Set(), add = k => { ok.add(k.name); k.subs.forEach(s => add(M.classes.get(s))); };
          names.forEach(nm => add(M.classes.get(nm)));
          if (M.isPoly(xt)) {
            const all = M.variants(xt.name), hit = all.filter(v => ok.has(v.name)), en = polyEnum(xt.name);
            if (hit.length && hit.length < all.length) return R(`matches!(${e.c}, ${hit.map(v => `${en}::${v.name}(_)`).join(" | ")})`, T.bool);
            return R(hit.length ? "true" : "false", T.bool);
          }
          M.diag(n.line, "info", "isinstance() on a value whose class is known is decided at compile time");
          return R(ok.has(xt.name) ? "true" : "false", T.bool);
        }
        const kind = { int: ["int"], float: ["float"], str: ["str", "char"], bool: ["bool"], list: ["list"], dict: ["dict"], set: ["set"], tuple: ["tuple"] };
        if (!isUnk(xt) && names.every(nm => kind[nm])) {
          M.diag(n.line, "info", "isinstance() on a value whose type is known is decided at compile time");
          return R(names.some(nm => kind[nm].includes(xt.k) || (nm === "int" && xt.k === "bool")) ? "true" : "false", T.bool);
        }
        break;
      }
    }
    return todo(n.line, `${name}()`);
  }
  // The largest number of arguments each method is converted with. A call with more would lose one without a word.
  const STR_MAX = { upper: 0, lower: 0, casefold: 0, capitalize: 0, title: 0, swapcase: 0, strip: 1, lstrip: 1, rstrip: 1, split: 2, rsplit: 2, splitlines: 0, join: 1,
    find: 3, rfind: 1, index: 3, count: 3, startswith: 3, endswith: 1, replace: 3, removeprefix: 1, removesuffix: 1, isupper: 0, islower: 0, isdigit: 0, isnumeric: 0,
    isdecimal: 0, isalpha: 0, isalnum: 0, isspace: 0, zfill: 1, ljust: 2, rjust: 2, center: 2 };
  const LIST_MAX = { append: 1, extend: 1, insert: 2, pop: 1, remove: 1, index: 2, count: 1, sort: 0, reverse: 0, clear: 0, copy: 0 };
  const DICT_MAX = { get: 2, pop: 2, setdefault: 2, keys: 0, values: 0, items: 0, update: 1, clear: 0, copy: 0, popitem: 0 };
  const SET_MAX = { add: 1, remove: 1, discard: 1, pop: 0, clear: 0, copy: 0 };
  const BUILTIN_MAX = { len: 1, abs: 1, round: 2, int: 2, float: 1, str: 1, bool: 1, sum: 2, sorted: 1, reversed: 1, enumerate: 2, range: 3, list: 1, set: 1, tuple: 1, dict: 1,
    ord: 1, chr: 1, input: 1, open: 2, isinstance: 2, any: 1, all: 1, divmod: 2, pow: 2, repr: 1 };
  const tooMany = (table, m, n, what) => (Object.prototype.hasOwnProperty.call(table, m) && n.args.length > table[m] ? todo(n.line, `${what}${m}() with ${n.args.length} arguments`) : null);
  function strMethod(o, base, m, n, c) {
    const A = n.args, a = i => ex(A[i], c);
    const pat = i => { const x = A[i]; if (!x) return todo(n.line, `str.${m}() without its argument`).c; if (x.type === "Str" && [...x.value].length === 1) return rsChar(x.value); const e = a(i); return e.t.k === "char" ? e.c : asStr(e); };
    const sref = code => { if (o.f === "temp") return R(code + ".to_string()", T.str); const r = R(code, T.str, 14, "ref"); r.slice = true; return r; };
    const allChars = f => R(`(!${base}.is_empty() && ${base}.chars().all(|c| c.${f}()))`, T.bool);
    const numArg = i => (A[i] && A[i].type === "Num" ? A[i].raw : null);
    if (Object.prototype.hasOwnProperty.call(STR_MAX, m) && A.length > STR_MAX[m]) return todo(n.line, `str.${m}() with ${A.length} arguments`);
    // a position that cannot be negative, as Rust wants it
    const upos = node => (node.type === "Num" && !node.isFloat && node.value >= 0 ? String(node.value) : nonNeg(node, c) ? toUsize(ex(node, c)) : null);
    // the optional start/end of find(), index(), count() and startswith(): the search runs on that part of the text
    const part = i => {
      const lo = A[i] && A[i].type !== "NoneLit" ? upos(A[i]) : "", hi = A[i + 1] && A[i + 1].type !== "NoneLit" ? upos(A[i + 1]) : "";
      if (lo === null || hi === null) return null;
      if (!lo && !hi) return { text: base, off: "" };
      M.notes.add("bytes");
      return { text: `${base}[${lo}..${hi}]`, off: lo && lo !== "0" ? lo : "" };
    };
    switch (m) {
      case "upper": return R(`${base}.to_uppercase()`, T.str);
      case "casefold": return R(`${base}.to_lowercase()`, T.str);
      case "capitalize": M.needCap = true; return R(`capitalize(${asStr(o)})`, T.str);
      case "title": M.needCap = true; M.diag(n.line, "info", "title() capitalises the words between spaces here; Python also starts a new word after digits and punctuation"); return R(`${base}.split(' ').map(capitalize).collect::<Vec<String>>().join(" ")`, T.str);
      case "swapcase": return R(`${base}.chars().map(|ch| if ch.is_uppercase() { ch.to_lowercase().to_string() } else { ch.to_uppercase().to_string() }).collect::<String>()`, T.str);
      case "removeprefix": if (A.length === 1) return sref(`${base}.strip_prefix(${asStr(a(0))}).unwrap_or(${asStr(o)})`); break;
      case "removesuffix": if (A.length === 1) return sref(`${base}.strip_suffix(${asStr(a(0))}).unwrap_or(${asStr(o)})`); break;
      case "isupper": return R(`(${base}.chars().any(|ch| ch.is_alphabetic()) && !${base}.chars().any(|ch| ch.is_lowercase()))`, T.bool);
      case "islower": return R(`(${base}.chars().any(|ch| ch.is_alphabetic()) && !${base}.chars().any(|ch| ch.is_uppercase()))`, T.bool);
      case "rfind": M.notes.add("bytes"); return R(`${base}.rfind(${pat(0)}).map_or(-1, |i| i as i64)`, T.int);
      case "index": {
        const sp = part(1);
        if (!sp) return todo(n.line, "str.index() with a start that may be negative");
        M.notes.add("bytes");
        return sp.off ? R(`(${sp.text}.find(${pat(0)}).expect("substring not found") + ${sp.off}) as i64`, T.int, P.cast) : R(`${sp.text}.find(${pat(0)}).expect("substring not found") as i64`, T.int, P.cast);
      }
      case "format": {
        // "…{}…".format(a, b) with a literal template becomes format!
        const tplNode = n.func.value;
        if (tplNode.type !== "Str") break;
        const tpl = tplNode.value, parts = [];
        let lit = "", auto = 0, bad = false;
        for (let i = 0; i < tpl.length; i++) {
          const ch = tpl[i];
          if ((ch === "{" || ch === "}") && tpl[i + 1] === ch) { lit += ch; i++; continue; }
          if (ch !== "{") { lit += ch; continue; }
          const end = tpl.indexOf("}", i);
          if (end < 0) { bad = true; break; }
          const m = /^([^!:]*)(?:!([rsa]))?(?::(.*))?$/.exec(tpl.slice(i + 1, end)), key = m[1].trim();
          if (key !== "" && !/^\d+$/.test(key)) kwUse(n, key);
          const node = key === "" ? A[auto++] : /^\d+$/.test(key) ? A[Number(key)] : (n.keywords.find(k => k.name === key) || {}).value;
          if (!node) { bad = true; break; }
          if (lit) { parts.push({ lit }); lit = ""; }
          parts.push({ expr: node, spec: m[3] || "", conv: m[2] || null });
          i = end;
        }
        if (bad) break;
        if (lit) parts.push({ lit });
        const f = fmtBuild([{ parts }], "", c);
        return R(`format!("${f.fmt}"${f.args.map(x => ", " + x).join("")})`, T.str);
      }
      case "lower": return R(`${base}.to_lowercase()`, T.str);
      case "strip": case "lstrip": case "rstrip": {
        const f = { strip: "trim", lstrip: "trim_start", rstrip: "trim_end" }[m];
        if (!A.length) return sref(`${base}.${f}()`);
        if (A[0].type !== "Str") break;
        const chars = [...A[0].value];
        return sref(`${base}.${f}_matches(${chars.length === 1 ? rsChar(chars[0]) : `[${chars.map(rsChar).join(", ")}]`})`);
      }
      case "split": case "rsplit":
        if (!A.length) return R(`${base}.split_whitespace().map(String::from).collect::<Vec<String>>()`, tList(T.str));
        if (A.length > 1) {
          if (numArg(1) === null || A[0].type === "NoneLit") break;
          const parts = `${base}.${m}n(${Number(numArg(1)) + 1}, ${pat(0)}).map(String::from).collect::<Vec<String>>()`;
          // rsplitn() hands the pieces out from the right, Python lists them from the left
          return m === "rsplit" ? R(`{ let mut parts = ${parts}; parts.reverse(); parts }`, tList(T.str), P.low) : R(parts, tList(T.str));
        }
        return R(`${base}.split(${pat(0)}).map(String::from).collect::<Vec<String>>()`, tList(T.str));
      case "splitlines": return R(`${base}.lines().map(String::from).collect::<Vec<String>>()`, tList(T.str));
      case "join": {
        const sep = asStr(o), g = A[0], t = typeOf(g, c);
        if (t.k === "list" && t.e.k === "str" && !isComp(g)) return R(`${par(ex(g, c), 14)}.join(${sep})`, T.str);
        const src = iterSrc(g, c), et = descType(src.desc);
        if (et.k === "char") return sep === '""' ? R(`${src.iter}.collect::<String>()`, T.str) : R(`${src.iter}.map(|ch| ch.to_string()).collect::<Vec<String>>().join(${sep})`, T.str);
        if (et.k === "str" && src.desc.m === "ref" && src.desc.slice) return R(`${src.iter}.collect::<Vec<&str>>().join(${sep})`, T.str);
        if (et.k === "str") return R(`${ownedIter(src)}.collect::<Vec<String>>().join(${sep})`, T.str);
        return R(`${src.iter}.map(|x| x.to_string()).collect::<Vec<String>>().join(${sep})`, T.str);
      }
      case "replace": {
        if (A.length < 3) return R(`${base}.replace(${pat(0)}, ${asStr(a(1))})`, T.str);
        const cnt = upos(A[2]);
        if (cnt === null) return todo(n.line, "str.replace() with a count that may be negative");
        return R(`${base}.replacen(${pat(0)}, ${asStr(a(1))}, ${cnt})`, T.str);
      }
      case "startswith": { const sp = part(1); if (!sp) return todo(n.line, "str.startswith() with a start that may be negative"); return R(`${sp.text}.starts_with(${pat(0)})`, T.bool); }
      case "endswith": return R(`${base}.ends_with(${pat(0)})`, T.bool);
      case "find": {
        const sp = part(1);
        if (!sp) return todo(n.line, "str.find() with a start that may be negative");
        M.notes.add("bytes");
        return R(`${sp.text}.find(${pat(0)}).map_or(-1, |i| ${sp.off ? `(i + ${sp.off}) as i64` : "i as i64"})`, T.int);
      }
      case "count": { const sp = part(1); if (!sp) return todo(n.line, "str.count() with a start that may be negative"); return R(`${sp.text}.matches(${pat(0)}).count() as i64`, T.int, P.cast); }
      case "isdigit": case "isnumeric": case "isdecimal": return allChars("is_ascii_digit");
      case "isalpha": return allChars("is_alphabetic");
      case "isalnum": return allChars("is_alphanumeric");
      case "isspace": return allChars("is_whitespace");
      case "zfill": if (numArg(0) !== null) return R(`format!("{:0>${numArg(0)}}", ${o.c})`, T.str); break;
      case "ljust": case "rjust": {
        if (!A.length || A.length > 2) break;
        // the fill character is part of the format string, so it has to be a literal
        const fill = !A[1] ? "" : A[1].type === "Str" && [...A[1].value].length === 1 && !"{}\\\"".includes(A[1].value) ? A[1].value : null;
        if (fill === null) break;
        const al = m === "ljust" ? "<" : ">";
        if (numArg(0) !== null) return R(`format!("{:${fill}${al}${numArg(0)}}", ${o.c})`, T.str);
        return R(`format!("{:${fill}${al}1$}", ${o.c}, ${toUsize(a(0))})`, T.str);
      }
      case "center": {
        // not format!("{:^n}"): with an odd number of fill characters Python and Rust put the extra one on different sides
        if (!A.length || A.length > 2 || (A[1] && !(A[1].type === "Str" && [...A[1].value].length === 1))) break;
        M.needCenter = true;
        return R(`center(${asStr(o)}, ${toUsize(a(0))}, ${A[1] ? rsChar(A[1].value) : "' '"})`, T.str);
      }
    }
    return todo(n.line, `str.${m}()`);
  }
  function eqItem(v, node, et, c) {
    const x = coerce(ex(node, c), et);
    if (et.k === "str") return `${v} == ${asStr(x)}`;
    return `*${v} == ${par(derefd(x), P.cmp + 1)}`;
  }
  function listMethod(o, base, m, n, c, kw) {
    const A = n.args, et = o.t.e || T.unk;
    const over = tooMany(LIST_MAX, m, n, "list.");
    if (over) return over;
    switch (m) {
      case "append": return R(`${base}.push(${ownedAs(A[0], et, c)})`, T.none);
      case "extend": {
        const t1 = typeOf(A[0], c);
        if (t1.k === "list" && !isComp(A[0])) { M.notes.add("clone"); return R(`${base}.extend_from_slice(${borrowed(ex(A[0], c))})`, T.none); }
        return R(`${base}.extend(${ownedIter(iterSrc(A[0], c))})`, T.none);
      }
      case "insert": return R(`${base}.insert(${idx(A[0], c, base)}, ${ownedAs(A[1], et, c)})`, T.none);
      case "pop": return A.length ? R(`${base}.remove(${idx(A[0], c, base)})`, et) : R(`${base}.pop().unwrap()`, et);
      case "remove": return R(`if let Some(pos) = ${base}.iter().position(|v| ${eqItem("v", A[0], et, c)}) { ${base}.remove(pos); }`, T.none, P.low);
      case "index": {
        if (A.length > 1) {
          // list.index(x, start): the search begins at start
          const st = A[1].type === "Num" && !A[1].isFloat && A[1].value >= 0 ? String(A[1].value) : nonNeg(A[1], c) ? toUsize(ex(A[1], c)) : null;
          if (st === null) return todo(n.line, "list.index() with a start that may be negative");
          return R(`(${base}[${st}..].iter().position(|v| ${eqItem("v", A[0], et, c)}).unwrap() + ${st}) as i64`, T.int, P.cast);
        }
        return R(`${base}.iter().position(|v| ${eqItem("v", A[0], et, c)}).unwrap() as i64`, T.int, P.cast);
      }
      case "count": return R(`${base}.iter().filter(|&v| ${eqItem("v", A[0], et, c)}).count() as i64`, T.int, P.cast);
      case "sort": {
        const sc = sortCode(base, et, kw.key, c, n, isTrue(kw.reverse));
        return kw.reverse && kw.reverse.type !== "Bool" ? R(`{ ${sc}; if ${cond(kw.reverse, c).c} { ${base}.reverse(); } }`, T.none, P.low) : R(sc, T.none);
      }
      case "reverse": return R(`${base}.reverse()`, T.none);
      case "clear": return R(`${base}.clear()`, T.none);
      case "copy": return owned(o);
    }
    return todo(n.line, `list.${m}()`);
  }
  function dictMethod(o, base, m, n, c) {
    const A = n.args, kt = o.t.key, vt = o.t.val, a = i => ex(A[i], c);
    const over = tooMany(DICT_MAX, m, n, "dict.");
    if (over) return over;
    switch (m) {
      case "get": {
        const got = `${base}.get(${keyRef(a(0), kt)})`;
        if (A.length > 1) {
          if (isCopy(vt)) return R(`${got}.copied().unwrap_or(${coerce(a(1), vt).c})`, vt);
          M.notes.add("clone");
          { const dflt = ownedAs(A[1], vt, c); return R(/^(?:Vec|String|HashMap|HashSet|VecDeque)::new\(\)$/.test(dflt) ? `${got}.cloned().unwrap_or_default()` : `${got}.cloned().unwrap_or_else(|| ${dflt})`, vt); }
        }
        return R(`${got}.${isCopy(vt) ? "copied" : "cloned"}()`, tOpt(vt));
      }
      case "keys": case "values": case "items": if (A.length) break; return collectVec(iterSrc(n, c));
      case "pop": return A.length > 1 ? R(`${base}.remove(${keyRef(a(0), kt)}).unwrap_or(${ownedAs(A[1], vt, c)})`, vt) : R(`${base}.remove(${keyRef(a(0), kt)}).unwrap()`, vt);
      case "setdefault": return R(`${base}.entry(${ownedAs(A[0], kt, c)}).or_insert(${ownedAs(A[1], vt, c)}).clone()`, vt);
      case "update": return R(`${base}.extend(${owned(a(0)).c})`, T.none);
      case "clear": return R(`${base}.clear()`, T.none);
      case "copy": return owned(o);
      case "total": return R(`${base}.values().sum::<${rsType(vt)}>()`, vt);
      case "most_common": {
        M.notes.add("clone");
        M.diag(n.line, "warn", "most_common() breaks ties by key here; Python keeps first-seen order");
        const cut = A.length ? usz(A[0], c) : null;
        const kc = isCopy(kt) ? "*k" : kt.k === "str" ? "k.to_string()" : "k.clone()";
        const init = `${base}.iter().map(|(k, n)| (${kc}, *n)).collect::<Vec<_>>()`;
        const after = v => [`${v}.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));`, ...(cut ? [`${v}.truncate(${cut});`] : [])];
        return blockValue(init, after, tList(tTup([kt, vt])), "ranked", c);
      }
    }
    return todo(n.line, `dict.${m}()`);
  }
  function setMethod(o, base, m, n, c) {
    const A = n.args, et = o.t.e, a = i => ex(A[i], c);
    M.uses.add("HashSet");
    const over = tooMany(SET_MAX, m, n, "set.");
    if (over) return over;
    switch (m) {
      case "add": return R(`${base}.insert(${ownedAs(A[0], et, c)})`, T.none);
      case "remove": case "discard": return R(`${base}.remove(${keyRef(a(0), et)})`, T.none);
      case "clear": return R(`${base}.clear()`, T.none);
      case "copy": return owned(o);
      case "update": return R(`${base}.extend(${ownedIter(iterSrc(A[0], c))})`, T.none);
      case "union": case "intersection": case "difference": M.notes.add("clone"); return R(`${base}.${m}(${borrowed(a(0))}).cloned().collect::<HashSet<_>>()`, o.t);
      case "issubset": return R(`${base}.is_subset(${borrowed(a(0))})`, T.bool);
      case "issuperset": return R(`${base}.is_superset(${borrowed(a(0))})`, T.bool);
    }
    return todo(n.line, `set.${m}()`);
  }
  // A file opened for reading is its text (one String); a file opened for writing is a std::fs::File.
  // Names of files that are read with readline() somewhere in the current function. Those keep a position:
  // `let mut f_lines = f.split_inclusive('\n');`, and every other read of the file continues from there.
  function lineReader(name, c) {
    if (!c.readers) {
      c.readers = new Map();
      const seen = new Set();
      const walk = n => {
        if (!n || typeof n !== "object" || seen.has(n)) return;
        seen.add(n);
        if (Array.isArray(n)) { n.forEach(walk); return; }
        if (typeof n.type !== "string") return;
        if (n.type === "Call" && n.func.type === "Attribute" && n.func.attr === "readline" && n.func.value.type === "Name" && !n.args.length) c.readers.set(n.func.value.id, null);
        for (const k of Object.keys(n)) if (k !== "comments") walk(n[k]);
      };
      walk(c.sig.isMain ? M.mainBody : c.sig.node.body);
    }
    if (!c.readers.has(name)) return null;
    if (!c.readers.get(name)) { let nm = rid(name) + "_lines"; while (c.vars.has(nm)) nm += "_"; c.readers.set(name, nm); }
    return c.readers.get(name);
  }
  function fileMethod(ci, ft, n, c) {
    const m = ci.name, A = n.args;
    const rd = ft.mode === "r" && ci.recv.type === "Name" && c.vars.has(ci.recv.id) && c.vars.get(ci.recv.id).mode === "own" ? lineReader(ci.recv.id, c) : null;
    if (rd && !A.length) {
      switch (m) {
        case "readline": { const r = R(`${rd}.next().unwrap_or("")`, T.str, 14, "ref"); r.skipLine = `${rd}.next()`; return r; }
        case "read": return R(`${rd}.by_ref().collect::<String>()`, T.str, 14, "temp");
        case "readlines": return R(`${rd}.by_ref().map(String::from).collect::<Vec<String>>()`, tList(T.str));
        case "close": return R("()", T.none);
      }
    }
    if (ft.mode === "r") {
      const o = ex(ci.recv, c), base = par(o, 14);
      switch (m) {
        case "read": if (!A.length) return R(o.c, T.str, o.p, o.f === "temp" ? "temp" : o.f === "ref" ? "ref" : "place"); break;
        case "readlines": return R(`${base}.split_inclusive('\\n').map(String::from).collect::<Vec<String>>()`, tList(T.str));
        case "close": return R("()", T.none);
      }
      return todo(n.line, `${m}() on a file that is read as a whole`);
    }
    const o = placeMut(ci.recv, c), base = par(o, 14);
    M.uses.add("io::Write");
    switch (m) {
      case "write": {
        if (A.length !== 1) break;
        const a0 = A[0], f = fmtBuild([a0.type === "Str" ? { lit: a0.value } : a0.type === "FStr" ? { parts: a0.parts } : { expr: a0 }], "", c);
        const nl = /\\n$/.test(f.fmt) && !/\\\\n$/.test(f.fmt), fmt = nl ? f.fmt.slice(0, -2) : f.fmt;
        return R(`${nl ? "writeln" : "write"}!(${base}${fmt || f.args.length ? `, "${fmt}"` + f.args.map(x => ", " + x).join("") : ""}).unwrap()`, T.none);
      }
      case "writelines": { const src = iterSrc(A[0], c); return R(`for line in ${src.forExpr} { write!(${base}, "{}", line).unwrap(); }`, T.none, P.low); }
      case "flush": return R(`${base}.flush().unwrap()`, T.none);
      case "close": return R(`drop(${o.c})`, T.none);
    }
    return todo(n.line, `${m}() on a file opened for writing`);
  }
  // collections.deque as VecDeque. A deque made with maxlen=… drops an item at the far end when it is full.
  function dequeMethod(ci, t, n, c) {
    const m = ci.name, A = n.args, mut = DEQUE_MUT.has(m);
    let o = mut ? placeMut(ci.recv, c) : ex(ci.recv, c);
    if (o.t.k === "opt") o = unwrapR(o);
    const base = par(o, 14);
    // the limit is written out again where items are added, so its expression must mean the same thing there
    const cap = () => {
      if (!t.cap) return null;
      const simple = x => x.type === "Num" || (x.type === "Name" && (c.vars.has(x.id) || M.consts.has(x.id))) || (x.type === "Attribute" && x.value.type === "Name" && x.value.id === "self" && !!c.cls);
      if (!simple(t.cap)) { M.diag(n.line, "error", "deque(maxlen=…): the limit is not a plain variable or number that is visible where items are appended, so it is not enforced here"); M.stats.todos++; return null; }
      return toUsize(ex(t.cap, c));
    };
    switch (m) {
      case "append": case "appendleft": {
        if (A.length !== 1) break;
        const item = ownedAs(A[0], t.e, c), push = m === "append" ? "push_back" : "push_front", drop = m === "append" ? "pop_front" : "pop_back", lim = cap();
        if (lim) {
          const r = R(`{ if ${base}.len() == ${lim} { ${base}.${drop}(); } ${base}.${push}(${item}); }`, T.none, P.low);
          r.lines = [`if ${base}.len() == ${lim} {`, `    ${base}.${drop}();`, "}", `${base}.${push}(${item});`]; // as a statement of its own
          return r;
        }
        return R(`${base}.${push}(${item})`, T.none);
      }
      case "popleft": case "pop": if (!A.length) return R(`${base}.${m === "pop" ? "pop_back" : "pop_front"}().expect("pop from an empty deque")`, t.e); break;
      case "extend": {
        if (A.length !== 1 || t.cap) break;
        const src = iterSrc(A[0], c);
        return R(`${base}.extend(${ownedIter(src)})`, T.none);
      }
      case "clear": return R(`${base}.clear()`, T.none);
      case "copy": return owned(o);
      case "count": if (A.length === 1) return R(`${base}.iter().filter(|&v| *v == ${par(coerce(ex(A[0], c), t.e), P.cmp + 1)}).count() as i64`, T.int, P.cast); break;
    }
    return todo(n.line, `deque.${m}()${t.cap && m === "extend" ? " on a deque with maxlen" : ""}`);
  }
  function methodCall(ci, n, c) {
    const m = ci.name, kw = kwObj(n);
    let rt = typeOf(ci.recv, c);
    if (rt.k === "opt") rt = rt.e;
    const km = rt.k === "class" ? methodOf(M, rt, m) : null;
    const mutates = (rt.k === "list" && LIST_MUT.has(m)) || (rt.k === "dict" && DICT_MUT.has(m)) || (rt.k === "set" && SET_MUT.has(m)) || (km && km.selfMut);
    if (rt.k === "arr") return arrMethod(ci, n, c);
    if (rt.k === "rng") return npRandom(m, n, c);
    if (rt.k === "file") return fileMethod(ci, rt, n, c);
    if (rt.k === "deque") return dequeMethod(ci, rt, n, c);
    let o = mutates ? placeMut(ci.recv, c) : ex(ci.recv, c);
    if (o.t.k === "opt") o = unwrapR(o);
    const base = recv(o);
    switch (o.t.k) {
      case "str": return strMethod(o, base, m, n, c);
      case "char": {
        const f = { isdigit: "is_ascii_digit", isalpha: "is_alphabetic", isalnum: "is_alphanumeric", isspace: "is_whitespace", isupper: "is_uppercase", islower: "is_lowercase" }[m];
        if (f) return R(`${base}.${f}()`, T.bool);
        if (m === "upper" || m === "lower") return R(`${base}.to_${m}case().to_string()`, T.str);
        break;
      }
      case "list": return listMethod(o, base, m, n, c, kw);
      case "dict": return dictMethod(o, base, m, n, c);
      case "set": return setMethod(o, base, m, n, c);
      case "float": {
        if ((m === "item" || m === "tolist") && !n.args.length) return o;
        if (m === "is_integer" && !n.args.length) return R(`${base}.fract() == 0.0`, T.bool, P.cmp);
        if (m === "round" && n.args.length <= 1) {
          // x.round(k) on a NumPy number stays a float
          if (!n.args.length) return R(`${base}.round_ties_even()`, T.float);
          if (n.args[0].type !== "Num" || n.args[0].isFloat || n.args[0].value < 0) return todo(n.line, ".round() with a number of digits that is not a plain number");
          const k = "1" + "0".repeat(n.args[0].value) + ".0";
          M.notes.add("round");
          return R(`(${o.lit ? recv(o) : par(o, P.mul)} * ${k}).round() / ${k}`, T.float, P.mul);
        }
        break;
      }
      case "int": {
        if ((m === "item" || m === "tolist") && !n.args.length) return o;
        if (m === "bit_length" && !n.args.length) return R(`(64 - ${base}.abs().leading_zeros()) as i64`, T.int, P.cast);
        break;
      }
      case "class": {
        if (M.isPoly(o.t)) {
          const vs = M.variants(o.t.name);
          if (!vs.length || !vs.every(k => k.methods.has(m))) return todo(n.line, `.${m}(), which only some kinds of ${o.t.name} have (match on the enum to reach it)`);
          polyUse(o.t.name).methods.add(m);
        }
        const sig = methodOf(M, o.t, m);
        if (sig) return R(`${base}.${DUNDER_RS[m] || rid(m)}(${callArgs(sig, n, c)})${q(sig, c)}`, sig.ret || T.unk);
        break;
      }
    }
    if (/^todo!\(/.test(o.c)) return o; // the receiver is already reported
    M.stats.todos++;
    M.diag(n.line, "error", isUnk(o.t) ? `.${m}() is called on a value whose type could not be inferred` : `.${m}() is not converted for this type`);
    return R(`todo!(${rsStr("." + m + "()")})`, T.unk);
  }
  function callExpr(n, c) {
    const ci = callee(n.func, c);
    const target = ci.kind === "fn" || ci.kind === "static" ? ci.sig : ci.kind === "class" ? ci.ci.newSig : ci.kind === "method" ? (() => { let rt = typeOf(ci.recv, c); if (rt.k === "opt") rt = rt.e; return rt.k === "class" ? methodOf(M, rt, ci.name) : null; })() : null;
    const takesRest = !!target && target.params.some(p => p.vararg);
    if ((n.args.some(a => a.type === "Starred") && !takesRest) || n.keywords.some(k => !k.name)) return todo(n.line, "call with * or ** unpacking");
    switch (ci.kind) {
      case "fn": {
        const r = R(`${rid(ci.sig.name)}(${callArgs(ci.sig, n, c)})${q(ci.sig, c)}`, ci.sig.ret || T.unk);
        if (ci.sig.retStatic) { r.f = "ref"; r.slice = true; }
        return r;
      }
      case "class":
        if (ci.ci.isEnum) {
          const k0 = ci.ci;
          if (n.args.length !== 1 || !k0.valueType) return todo(n.line, `${k0.name}(…)`);
          k0.enumUse.add("from_value");
          const a0 = coerce(ex(n.args[0], c), k0.valueType);
          return R(`${k0.name}::from_value(${k0.valueType.k === "str" ? asStr(a0) : a0.c}).expect("no such ${k0.name}")`, tEnum(k0.name));
        }
        return R(`${ci.ci.name}::new(${callArgs(ci.ci.newSig, n, c)})${q(ci.ci.newSig, c)}`, M.selfType(ci.ci));
      case "static": return R(`${ci.ci.name}::${rid(ci.sig.name)}(${callArgs(ci.sig, n, c)})${q(ci.sig, c)}`, ci.sig.ret || T.unk);
      case "exc": return excValue(ci.name, n, c);
      case "mod": return modCall(ci, n, c);
      case "builtin": return builtinCall(ci.name, n, c);
      case "method": return methodCall(ci, n, c);
      case "super": return R("()", T.none);
      case "fnval": {
        const t = ci.t, v = c.vars.get(ci.name);
        const args = n.args.map((a, i) => { const pt = t.params[i] || T.unk; return passArg({ type: pt, mut: false }, pt.k === "fn" ? fnValue(a, pt, c) : ex(a, c)); });
        return R(`${v ? v.rs : rid(ci.name)}(${args.join(", ")})`, t.ret || T.unk);
      }
    }
    return todo(n.line, n.func.type === "Name" ? `call to ${n.func.id}()` : "this call");
  }
  function ex(n, c) {
    if (!n) return todo(0, "an expression with a missing part");
    switch (n.type) {
      case "Num": {
        const r = R(n.raw, n.isFloat ? T.float : T.int);
        r.lit = n.isFloat ? "float" : "int";
        if (n.isFloat && n.value !== 0 && (Math.abs(n.value) < 1e-4 || Math.abs(n.value) >= 1e16)) M.notes.add("floatexp");
        return r;
      }
      case "Str": return R(rsStr(n.value), T.str, 14, "lit");
      case "FStr": return fstr(n, c);
      case "Bool": return R(n.value ? "true" : "false", T.bool);
      case "NoneLit": return R("None", T.none);
      case "Name": return nameExpr(n, c);
      case "Attribute": return attrExpr(n, c);
      case "Subscript": return subExpr(n, c);
      case "BinOp": return binExpr(n, c);
      case "UnaryOp": return unaryExpr(n, c);
      case "BoolOp": return boolExpr(n, c);
      case "Compare": return cmpExpr(n, c);
      case "Raw": return R(n.code, n.t, 14, "temp");
      case "Call": {
        const r = callExpr(n, c), left = /^todo!\(/.test(r.c) ? null : kwLeft(n);
        return left ? todo(n.line, `the argument ${left.names.map(x => x + "=").join(", ")} of ${left.fn || "this call"}()`) : r;
      }
      case "IfExp": {
        const t = typeOf(n, c);
        // `a if p else b if q else d` is an else-if chain
        const other = ownedAs(n.orelse, t, c);
        return R(`if ${cond(n.test, c).c} { ${ownedAs(n.body, t, c)} } else ${n.orelse.type === "IfExp" && /^if .*\}$/.test(other) ? other : `{ ${other} }`}`, t, P.low);
      }
      case "List": {
        if (!n.elts.length) return R("Vec::new()", tList(T.unk));
        const t = typeOf(n, c);
        if (t.e.k === "float" && n.elts.some(e => typeOf(e, c).k === "int")) M.diag(n.line, "warn", "a list mixing ints and floats becomes Vec<f64>, so its whole numbers print as 1.0 rather than 1");
        mixedNote(n, n.elts, t.e, "list", c);
        return R(`vec![${n.elts.map(e => ownedAs(e, t.e, c)).join(", ")}]`, t);
      }
      case "Tuple": {
        const parts = n.elts.map(e => ex(e, c));
        const r = R(`(${parts.map(p => owned(p).c).join(", ")}${parts.length === 1 ? "," : ""})`, tTup(parts.map(p => p.t)));
        r.tupleParts = parts;
        return r;
      }
      case "Dict": {
        M.uses.add("HashMap");
        if (!n.keys.length) return R("HashMap::new()", tDict(T.unk, T.unk));
        const t = typeOf(n, c);
        mixedNote(n, n.keys.filter(k => k), t.key, "dict", c, "keys");
        mixedNote(n, n.values, t.val, "dict", c, "values");
        return R(`HashMap::from([${n.keys.map((k, i) => `(${ownedAs(k, t.key, c)}, ${ownedAs(n.values[i], t.val, c)})`).join(", ")}])`, t);
      }
      case "Set": {
        M.uses.add("HashSet");
        const t = typeOf(n, c);
        mixedNote(n, n.elts, t.e, "set", c);
        return R(`HashSet::from([${n.elts.map(e => ownedAs(e, t.e, c)).join(", ")}])`, t);
      }
      case "ListComp": case "SetComp": case "DictComp": case "GenExp": return compValue(n, c);
      case "Lambda": return n.ptypes ? lambdaExpr(n, c) : todo(n.line, "lambda expression");
      case "NamedExpr": return todo(n.line, "assignment expression (:=)");
      case "Starred": return todo(n.line, "star-unpacking");
      case "Ellipsis": return R("todo!()", T.unk);
    }
    return todo(n.line, n.type);
  }
