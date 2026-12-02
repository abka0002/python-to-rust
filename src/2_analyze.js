// ───────────────────────── Types, inference, mutability, fallibility ─────────────────────────
const T = {
  int: { k: "int" }, float: { k: "float" }, bool: { k: "bool" }, str: { k: "str" }, chr: { k: "char" },
  none: { k: "none" }, unk: { k: "unknown" }, exc: { k: "exc" },
};
const tList = e => ({ k: "list", e: e || T.unk });
const tDict = (key, val, dflt) => (dflt ? { k: "dict", key: key || T.unk, val: val || T.unk, dflt: true } : { k: "dict", key: key || T.unk, val: val || T.unk });
const tSet = e => ({ k: "set", e: e || T.unk });
// Keyword arguments the converter has looked at, per call. One that nobody looked at was not converted, and a call
// written without it would quietly do something else, so such a call becomes a todo!() (see kwLeft).
const KW_USED = new WeakMap();
const kwUse = (n, name) => { let s = KW_USED.get(n); if (!s) KW_USED.set(n, (s = new Set())); s.add(name); };
const kwObj = n => new Proxy(Object.fromEntries(n.keywords.filter(k => k.name).map(k => [k.name, k.value])), { get: (o, p) => { if (typeof p === "string") kwUse(n, p); return o[p]; } });
// keywords that change nothing in the converted program
const KW_HARMLESS = {
  zip: k => k.name === "strict",
  print: k => k.name === "flush",
  open: k => ["newline", "errors", "buffering"].includes(k.name) || (k.name === "encoding" && k.value.type === "Str" && /^(utf-?8(-sig)?|ascii)$/i.test(k.value.value)),
  array: k => k.name === "copy" || k.name === "order", asarray: k => k.name === "order", astype: k => k.name === "copy" || k.name === "order",
  // the memory layout of a new array changes nothing that the program can observe here
  zeros: k => k.name === "order", ones: k => k.name === "order", empty: k => k.name === "order", full: k => k.name === "order", copy: k => k.name === "order",
};
function kwLeft(n) {
  if (!n.keywords || !n.keywords.length) return null;
  const used = KW_USED.get(n) || new Set(), f = n.func.type === "Name" ? n.func.id : n.func.type === "Attribute" ? n.func.attr : "";
  const left = n.keywords.filter(k => k.name && !used.has(k.name) && !(KW_HARMLESS[f] && KW_HARMLESS[f](k))).map(k => k.name);
  return left.length ? { names: left, fn: f } : null;
}
// collections.deque → VecDeque. `cap` is the maxlen expression of deque(maxlen=…), if there is one.
const tDeque = (e, cap) => (cap ? { k: "deque", e: e || T.unk, cap } : { k: "deque", e: e || T.unk });
const DEQUE_MUT = new Set(["append", "appendleft", "pop", "popleft", "extend", "clear"]);
const tTup = items => ({ k: "tuple", items });
const tOpt = e => (e.k === "opt" || e.k === "none") ? e : { k: "opt", e };
const tCls = name => ({ k: "class", name });
// A class that has subclasses stands for "it or any subclass" (an enum in Rust); `exact` marks the plain struct itself.
const CLASS_PARENT = new Map();
const tClsExact = name => ({ k: "class", name, exact: true });
function commonAncestor(a, b) {
  const up = new Set();
  for (let x = a, d = 0; x && d < 60; x = CLASS_PARENT.get(x), d++) up.add(x);
  for (let y = b, d = 0; y && d < 60; y = CLASS_PARENT.get(y), d++) if (up.has(y)) return y;
  return null;
}
const tIter = e => ({ k: "iter", e: e || T.unk });
// a member of an Enum class, and the Enum class itself (which can be iterated)
const tEnum = name => ({ k: "enum", name });
const camelCase = s => s.split(/_+/).filter(Boolean).map(w => w[0].toUpperCase() + (w.slice(1) === w.slice(1).toUpperCase() ? w.slice(1).toLowerCase() : w.slice(1))).join("") || s;
// something that belongs to a library whose calls are left out (plotting): the statements using it become comments
const T_SKIP = { k: "skip" };
const PLOT_MODS = new Set(["matplotlib", "seaborn", "plotly", "pylab"]);
const SUPPORTED_MODS = new Set(["math", "numpy", "random", "statistics", "collections", "typing", "typing_extensions", "dataclasses", "sys", "time", "abc", "enum", "__future__"]);
const CRATE_HINT = {
  pandas: "polars (data frames) or the csv crate", sklearn: "linfa or smartcore", torch: "burn, candle or tch", tensorflow: "burn or candle", keras: "burn or candle",
  scipy: "statrs, nalgebra or argmin", json: "serde_json", re: "regex", datetime: "chrono", requests: "reqwest", csv: "the csv crate", os: "std::fs, std::env and std::path",
  pathlib: "std::path", itertools: "the itertools crate (many cases are plain iterator methods)", functools: "closures and Iterator::fold", argparse: "clap", logging: "log",
  statistics: "statrs", sympy: "nothing equivalent (symbolic maths)", cv2: "opencv or image", PIL: "image", tqdm: "indicatif", yaml: "serde_yaml", sqlite3: "rusqlite",
  threading: "std::thread", multiprocessing: "rayon", asyncio: "tokio", subprocess: "std::process::Command", pickle: "serde with bincode", copy: "clone()", string: "char methods",
  heapq: "std::collections::BinaryHeap", bisect: "slice::binary_search and partition_point", decimal: "rust_decimal", fractions: "num-rational", struct: "byteorder", socket: "std::net",
  control: "nothing equivalent (control-systems toolbox)", networkx: "petgraph", xgboost: "the xgboost crate", lightgbm: "lightgbm3", transformers: "candle or rust-bert",
};
function noteImport(M, mod, line) {
  const root = (mod || "").replace(/^\.+/, "").split(".")[0];
  if (!root || SUPPORTED_MODS.has(root)) return;
  if (PLOT_MODS.has(root)) { M.diag(line, "warn", `${root} is not converted: plotting statements are left in the Rust code as comments. The plotters crate draws charts in Rust`); return; }
  const hint = CRATE_HINT[root];
  M.diag(line, "error", hint ? `import ${root}: this library has no mechanical translation. In Rust, look at ${hint}. Calls into ${root} are marked with todo!()`
    : `import ${root}: the converter does not know this module. Calls into it are marked with todo!()`);
}
// a function used as a value: a lambda, the name of a function, a parameter that gets called
const tFn = (params, ret) => ({ k: "fn", params, ret: ret || T.unk });
// an open text file: mode "r" (its whole text, read at once), "w" or "a"
const tFile = mode => ({ k: "file", mode });
function fileMode(n) {
  kwUse(n, "mode");
  const kw = n.keywords.find(k => k.name === "mode"), m = kw ? kw.value : n.args[1];
  if (!m) return "r";
  if (m.type !== "Str" || /b/.test(m.value) || /\+/.test(m.value)) return null;
  return /w|x/.test(m.value) ? "w" : /a/.test(m.value) ? "a" : "r";
}
const isOpenCall = (n, c) => n.type === "Call" && n.func.type === "Name" && n.func.id === "open" && callee(n.func, c).kind === "builtin";
// built-in exception classes and what they are a special case of
const EXC_PARENT = { FileNotFoundError: "OSError", PermissionError: "OSError", IOError: "OSError", KeyError: "LookupError", IndexError: "LookupError",
  ZeroDivisionError: "ArithmeticError", OverflowError: "ArithmeticError", NotImplementedError: "RuntimeError" };
const isUnk = t => !t || t.k === "unknown";
const isNum = t => !!t && (t.k === "int" || t.k === "float" || t.k === "bool");

function hasUnk(t) {
  if (isUnk(t)) return true;
  switch (t.k) {
    case "list": case "set": case "iter": case "opt": case "deque": return hasUnk(t.e);
    case "dict": return hasUnk(t.key) || hasUnk(t.val);
    case "tuple": return t.items.some(hasUnk);
    case "fn": return t.params.some(hasUnk) || isUnk(t.ret);
    case "arr": return !t.d;
    default: return false;
  }
}
function isCopy(t) {
  switch (t && t.k) {
    case "int": case "float": case "bool": case "char": case "none": case "unknown": case "enum": case undefined: return true;
    case "tuple": return t.items.every(isCopy);
    case "opt": return isCopy(t.e);
    default: return false;
  }
}
function unify(a, b) {
  if (isUnk(a)) return b || T.unk;
  if (isUnk(b)) return a;
  if (a.k === b.k) {
    switch (a.k) {
      case "list": case "set": case "iter": case "opt": return { k: a.k, e: unify(a.e, b.e) };
      case "deque": return tDeque(unify(a.e, b.e), a.cap || b.cap);
      case "dict": return tDict(unify(a.key, b.key), unify(a.val, b.val), a.dflt || b.dflt);
      case "tuple": return a.items.length === b.items.length ? tTup(a.items.map((x, i) => unify(x, b.items[i]))) : a;
      case "arr": return tArr(Math.max(a.d, b.d), a.e.k === b.e.k ? a.e : a.e.k === "float" || b.e.k === "float" ? T.float : T.int);
      case "fn": return a.params.length === b.params.length ? tFn(a.params.map((x, i) => unify(x, b.params[i])), unify(a.ret, b.ret)) : a;
      case "class": {
        if (a.name === b.name) return a.exact && !b.exact ? b : a;
        const anc = commonAncestor(a.name, b.name);
        return anc ? tCls(anc) : a;
      }
      default: return a;
    }
  }
  if (a.k === "none") return tOpt(b);
  if (b.k === "none") return tOpt(a);
  if (a.k === "opt") return tOpt(unify(a.e, b));
  if (b.k === "opt") return tOpt(unify(a, b.e));
  if (isNum(a) && isNum(b)) return a.k === "float" || b.k === "float" ? T.float : T.int;
  if ((a.k === "char" && b.k === "str") || (a.k === "str" && b.k === "char")) return T.str;
  if ((a.k === "iter" && b.k === "list") || (a.k === "list" && b.k === "iter")) return tList(unify(a.e, b.e));
  // a provisional number meeting an array: the array wins (a scalar broadcasts, an array does not shrink)
  if (a.k === "arr" && isNum(b)) return b.k === "float" && a.e.k !== "float" ? tArr(a.d, T.float) : a;
  if (b.k === "arr" && isNum(a)) return a.k === "float" && b.e.k !== "float" ? tArr(b.d, T.float) : b;
  if (a.k === "arr" && (b.k === "list" || b.k === "iter")) return unify(a, arrFromValue(b));
  if (b.k === "arr" && (a.k === "list" || a.k === "iter")) return unify(arrFromValue(a), b);
  return a;
}
function elemType(t) {
  switch (t && t.k) {
    case "list": case "set": case "iter": case "deque": return t.e;
    case "arr": return t.d === 2 ? tArr(1, t.e) : t.e;
    case "file": return T.str;
    case "enumcls": return tEnum(t.name);
    case "skip": return t;
    case "dict": return t.key;
    case "str": return T.chr;
    case "tuple": return t.items.length ? t.items.reduce(unify) : T.unk;
    case "opt": return elemType(t.e);
    default: return T.unk;
  }
}

const BUILTIN_EXC = new Set(["Exception", "BaseException", "ValueError", "TypeError", "KeyError", "IndexError", "RuntimeError",
  "ZeroDivisionError", "NotImplementedError", "StopIteration", "ArithmeticError", "LookupError", "AssertionError", "OSError",
  "IOError", "FileNotFoundError", "AttributeError", "OverflowError", "PermissionError", "NameError"]);
const PANIC_EXC = new Set(["KeyError", "IndexError", "ZeroDivisionError", "AttributeError", "TypeError", "OverflowError"]);
const BUILTINS = new Set(["print", "len", "int", "float", "str", "repr", "bool", "abs", "round", "min", "max", "sum", "sorted",
  "reversed", "range", "enumerate", "zip", "list", "tuple", "set", "dict", "any", "all", "input", "ord", "chr", "divmod", "pow",
  "isinstance", "map", "filter", "open", "next", "iter", "type", "id", "hash", "super", "frozenset", "callable", "getattr",
  "setattr", "hasattr", "format"]);
const STR_RET = {
  upper: T.str, lower: T.str, strip: T.str, lstrip: T.str, rstrip: T.str, replace: T.str, title: T.str, capitalize: T.str,
  join: T.str, format: T.str, zfill: T.str, center: T.str, ljust: T.str, rjust: T.str, swapcase: T.str,
  split: tList(T.str), rsplit: tList(T.str), splitlines: tList(T.str),
  startswith: T.bool, endswith: T.bool, isdigit: T.bool, isalpha: T.bool, isalnum: T.bool, isspace: T.bool, isupper: T.bool,
  islower: T.bool, isnumeric: T.bool, isdecimal: T.bool,
  find: T.int, rfind: T.int, index: T.int, count: T.int, removeprefix: T.str, removesuffix: T.str, casefold: T.str,
};
const LIST_MUT = new Set(["append", "extend", "insert", "pop", "remove", "sort", "reverse", "clear"]);
const DICT_MUT = new Set(["pop", "update", "clear", "setdefault", "popitem"]);
const SET_MUT = new Set(["add", "remove", "discard", "clear", "update", "pop"]);

const isCompNode = n => n.type === "ListComp" || n.type === "SetComp" || n.type === "GenExp" || n.type === "DictComp";
// ── generic walkers ──
function exprKids(n) {
  switch (n.type) {
    case "BinOp": return [n.left, n.right];
    case "UnaryOp": return [n.operand];
    case "BoolOp": return n.values;
    case "Compare": return [n.left, ...n.comparators];
    case "Call": return [n.func, ...n.args, ...n.keywords.map(k => k.value)];
    case "Attribute": return [n.value];
    case "Subscript": return [n.value, n.index];
    case "Slice": return [n.lower, n.upper, n.step].filter(Boolean);
    case "List": case "Tuple": case "Set": return n.elts;
    case "Dict": return [...n.keys, ...n.values];
    case "ListComp": case "SetComp": case "GenExp": return [...n.gens.flatMap(g => [g.iter, ...g.ifs]), n.elt];
    case "DictComp": return [...n.gens.flatMap(g => [g.iter, ...g.ifs]), n.key, n.value];
    case "IfExp": return [n.test, n.body, n.orelse];
    case "Lambda": return [n.body];
    case "NamedExpr": case "Starred": return [n.value];
    case "FStr": return n.parts.filter(p => p.expr).map(p => p.expr);
    default: return [];
  }
}
function walkExpr(n, f) { if (!n) return; f(n); for (const k of exprKids(n)) walkExpr(k, f); }
function stmtExprs(s) {
  switch (s.type) {
    case "Assign": return [...s.targets, s.value];
    case "AugAssign": return [s.target, s.value];
    case "AnnAssign": return [s.target, s.value].filter(Boolean);
    case "For": return [s.iter];
    case "While": case "If": return [s.test];
    case "Return": return s.value ? [s.value] : [];
    case "Expr": return [s.value];
    case "Raise": return s.exc ? [s.exc] : [];
    case "Yield": case "YieldFrom": return s.value ? [s.value] : [];
    case "Assert": return [s.test, s.msg].filter(Boolean);
    case "Delete": return s.targets;
    case "With": return s.items.map(i => i.ctx);
    default: return [];
  }
}
function stmtBodies(s) {
  switch (s.type) {
    case "For": case "While": case "If": return [s.body, s.orelse];
    case "Try": return [s.body, ...s.handlers.map(h => h.body), s.orelse, s.finalbody];
    case "With": return [s.body];
    default: return [];
  }
}
function walk(stmts, v) {
  for (const s of stmts) {
    if (v.stmt) v.stmt(s);
    if (v.expr) for (const e of stmtExprs(s)) walkExpr(e, v.expr);
    for (const b of stmtBodies(s)) walk(b, v);
  }
}
const sameNode = (a, b) => JSON.stringify(a, (k, v) => (k === "line" || k === "endLine" ? undefined : v)) === JSON.stringify(b, (k, v) => (k === "line" || k === "endLine" ? undefined : v));
function alwaysReturns(body) {
  const s = body[body.length - 1];
  if (!s) return false;
  switch (s.type) {
    case "Return": case "Raise": return true;
    case "If": return s.orelse.length > 0 && alwaysReturns(s.body) && alwaysReturns(s.orelse);
    case "While": {
      if (!(s.test.type === "Bool" && s.test.value)) return false;
      let brk = false;
      const scan = b => { for (const x of b) { if (x.type === "Break") brk = true; else if (x.type !== "For" && x.type !== "While") stmtBodies(x).forEach(scan); } };
      scan(s.body);
      return !brk;
    }
    case "Try": return alwaysReturns(s.body) && s.handlers.every(h => alwaysReturns(h.body));
    case "With": return alwaysReturns(s.body);
    default: return false;
  }
}

// ── annotations ──
function annName(name, M) {
  switch (name) {
    case "int": return T.int;
    case "float": return T.float;
    case "str": return T.str;
    case "bool": return T.bool;
    case "None": return T.none;
    case "list": case "List": case "Sequence": case "Iterable": return tList(T.unk);
    case "dict": case "Dict": case "Mapping": return tDict(T.unk, T.unk);
    case "set": case "Set": case "frozenset": return tSet(T.unk);
    case "ndarray": case "NDArray": case "ArrayLike": return tArr(0, T.float);
    case "float64": case "float32": case "floating": return T.float;
    case "int64": case "int32": case "integer": return T.int;
    case "bool_": return T.bool;
    default: return M.classes.has(name) ? (M.classes.get(name).isExc ? T.exc : M.classes.get(name).isEnum ? tEnum(name) : tCls(name)) : T.unk;
  }
}
function annType(n, M) {
  if (!n) return null;
  switch (n.type) {
    case "NoneLit": return T.none;
    case "Str": return annName(n.value.trim(), M);
    case "Name": return annName(n.id, M);
    case "Attribute": return annName(n.attr, M);
    case "Subscript": {
      const base = n.value.type === "Name" ? n.value.id : n.value.type === "Attribute" ? n.value.attr : "";
      const args = (n.index.type === "Tuple" ? n.index.elts : [n.index]).map(a => a);
      const a = i => (args[i] ? annType(args[i], M) || T.unk : T.unk);
      switch (base) {
        case "list": case "List": case "Sequence": case "Iterable": case "Iterator": case "Collection": case "Generator": return tList(a(0));
        case "dict": case "Dict": case "Mapping": return tDict(a(0), a(1));
        case "defaultdict": case "DefaultDict": return tDict(a(0), a(1), true);
        case "Counter": return tDict(a(0), T.int, true);
        case "set": case "Set": case "frozenset": case "FrozenSet": return tSet(a(0));
        case "deque": case "Deque": return tDeque(a(0));
        case "tuple": case "Tuple":
          if (args.length === 2 && args[1].type === "Ellipsis") return tList(a(0));
          return tTup(args.map((_, i) => a(i)));
        case "Optional": return tOpt(a(0));
        case "Union": {
          const ts = args.map((_, i) => a(i)), rest = ts.filter(t => t.k !== "none");
          if (rest.length === 1) return ts.length > 1 ? tOpt(rest[0]) : rest[0];
          if (rest.every(isNum)) return rest.reduce(unify);
          return T.unk;
        }
        case "Final": case "Annotated": case "ClassVar": return a(0);
        case "NDArray": case "ndarray": { const e = args.length ? a(args.length - 1) : T.float; return tArr(0, isNum(e) ? e : T.float); }
      }
      return T.unk;
    }
    case "BinOp":
      if (n.op === "|") {
        const x = annType(n.left, M) || T.unk, y = annType(n.right, M) || T.unk;
        if (x.k === "none") return tOpt(y);
        if (y.k === "none") return tOpt(x);
        if (isNum(x) && isNum(y)) return unify(x, y);
      }
      return T.unk;
  }
  return T.unk;
}
const decoName = d => (d.type === "Name" ? d.id : d.type === "Attribute" ? d.attr : d.type === "Call" ? decoName(d.func) : "?");

// ── module model ──
function buildModule(ast, src, comments) {
  const M = {
    lines: src.replace(/\r\n?/g, "\n").split("\n"), fns: new Map(), classes: new Map(), consts: new Map(), imports: new Map(),
    diags: [], diagKeys: new Set(), mainBody: [], order: [], doc: null, hasTry: false, uses: new Set(), notes: new Set(),
    needErr: false, needInput: false, stats: { total: 0, failed: 0, todos: 0 }, tailComments: [],
    crates: new Map(), npHelpers: new Set(), errKinds: new Map(), raisedKinds: new Set(),
  };
  M.diag = (line, level, msg) => {
    const key = level + "|" + msg + (level === "error" ? "|" + line : "");
    if (M.diagKeys.has(key)) return;
    M.diagKeys.add(key);
    M.diags.push({ line: line || 0, level, msg });
  };

  // attach comments to the statement that follows them
  const flat = [];
  const collect = stmts => { for (const s of stmts) { flat.push(s); if (s.type === "FunctionDef" || s.type === "ClassDef") collect(s.body); else stmtBodies(s).forEach(collect); if (s.type === "Try") s.handlers.forEach(() => {}); } };
  collect(ast.body);
  flat.sort((a, b) => a.line - b.line);
  for (const cm of comments) {
    let lo = 0, hi = flat.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (flat[mid].line >= cm.line) hi = mid; else lo = mid + 1; }
    // a comment inside a block that is reproduced as source (an unconverted def, for instance) is part of that source
    if (lo > 0 && flat[lo - 1].type === "Unsupported" && cm.line > flat[lo - 1].line && cm.line <= (flat[lo - 1].endLine || flat[lo - 1].line)) continue;
    if (lo < flat.length) (flat[lo].comments = flat[lo].comments || []).push(cm); else M.tailComments.push(cm);
  }
  for (const s of flat) if (s.type === "Try") M.hasTry = true;

  // names used inside functions (to decide which top-level literals become consts)
  const usedInFns = new Set();
  const scanFn = (node, isClass) => {
    if (isClass) { for (const s of node.body) if (s.type === "FunctionDef") scanFn(s, false); return; }
    const local = new Set(node.params.map(p => p.name)), read = new Set();
    walk(node.body, {
      stmt: s => {
        const tgs = s.type === "Assign" ? s.targets : s.type === "AugAssign" || s.type === "AnnAssign" || s.type === "For" ? [s.target] : s.type === "With" ? s.items.map(i => i.v).filter(Boolean) : [];
        for (const tg of tgs) targetNames(tg).forEach(x => local.add(x));
        if (s.type === "Try") for (const h of s.handlers) if (h.name) local.add(h.name);
      },
      expr: n => {
        if (n.type === "Name") read.add(n.id);
        else if (isCompNode(n)) for (const g of n.gens) targetNames(g.target).forEach(x => local.add(x));
        else if (n.type === "Lambda") n.params.forEach(p => local.add(p.name));
        else if (n.type === "NamedExpr") local.add(n.target);
      },
    });
    for (const nm of read) if (!local.has(nm)) usedInFns.add(nm);
  };
  for (const s of ast.body) if (s.type === "FunctionDef" || s.type === "ClassDef") scanFn(s, s.type === "ClassDef");
  const topAssigns = new Map();
  const isMainGuard = t => t.type === "Compare" && t.left.type === "Name" && t.left.id === "__name__" && t.comparators[0].type === "Str";
  const topLevel = [];
  for (const s of ast.body) { if (s.type === "If" && isMainGuard(s.test)) topLevel.push(...s.body); else topLevel.push(s); }
  walk(topLevel, { stmt: s => {
    const names = s.type === "Assign" ? s.targets.filter(t => t.type === "Name").map(t => t.id) : (s.type === "AugAssign" || s.type === "AnnAssign") && s.target.type === "Name" ? [s.target.id] : [];
    for (const nm of names) topAssigns.set(nm, (topAssigns.get(nm) || 0) + (s.type === "AugAssign" ? 2 : 1));
  } });
  const constLit = n => n.type === "Num" || n.type === "Str" || n.type === "Bool" || (n.type === "UnaryOp" && n.op === "-" && n.operand.type === "Num") ||
    (n.type === "BinOp" && "+-*/".includes(n.op) && constLit(n.left) && constLit(n.right) && n.left.type !== "Str" && n.right.type !== "Str");

  for (const s of ast.body) if (s.type === "ClassDef") M.classes.set(s.name, { name: s.name, node: s, fields: new Map(), consts: new Map(), methods: new Map(), props: new Set(), bases: [], isExc: false, isData: false, doc: null, display: null });
  for (const ci of M.classes.values()) ci.bases = ci.node.bases.map(b => (b.type === "Name" ? b.id : b.type === "Attribute" ? b.attr : "?"));
  const excOf = (name, seen = new Set()) => BUILTIN_EXC.has(name) || (M.classes.has(name) && !seen.has(name) && M.classes.get(name).bases.some(b => excOf(b, seen.add(name))));
  for (const ci of M.classes.values()) ci.isExc = ci.bases.some(b => excOf(b));
  for (const ci of M.classes.values()) ci.isEnum = !ci.isExc && ci.bases.some(b => ["Enum", "IntEnum", "StrEnum"].includes(b));
  M.fnValues = new Set();
  M.callShapes = new Map(); // call uid → { sig, cls }: see recordCall
  {
    const called = new Set();
    rewriteNodes(ast.body, n => { if (n.type === "Call" && n.func.type === "Name") called.add(n.func); });
    rewriteNodes(ast.body, n => { if (n.type === "Name" && !called.has(n)) M.fnValues.add(n.id); });
  }
  CLASS_PARENT.clear();
  const made = new Set();
  rewriteNodes(ast.body, n => { if (n.type === "Call" && n.func.type === "Name" && M.classes.has(n.func.id)) made.add(n.func.id); });
  for (const ci of M.classes.values()) { ci.parent = ci.node.parent || null; ci.subs = []; ci.instantiated = made.has(ci.name); }
  for (const ci of M.classes.values()) if (ci.parent && M.classes.has(ci.parent)) { M.classes.get(ci.parent).subs.push(ci.name); CLASS_PARENT.set(ci.name, ci.parent); }
  // the concrete classes a value of static type `name` can be: a base that is never built itself is abstract
  M.variants = name => {
    const out = [], add = k => { if (k.instantiated || !k.subs.length) out.push(k); k.subs.forEach(s => add(M.classes.get(s))); };
    if (M.classes.has(name)) add(M.classes.get(name));
    return out;
  };
  M.isPoly = t => !!t && t.k === "class" && !t.exact && M.classes.has(t.name) && M.classes.get(t.name).subs.length > 0;
  M.selfType = ci => (ci.subs.length ? tClsExact(ci.name) : tCls(ci.name));
  M.polyUse = new Map();
  M.excKinds = name => {
    const out = [name];
    for (const [k, p] of Object.entries(EXC_PARENT)) if (p === name || (name === "OSError" && k === "IOError") || (name === "IOError" && (p === "OSError" || k === "OSError"))) out.push(k);
    if (name === "IOError" || name === "EnvironmentError") out.push("OSError", "FileNotFoundError", "PermissionError");
    for (const ci of M.classes.values()) { if (!ci.isExc || ci.name === name) continue; const up = (n, d = 0) => d < 20 && M.classes.has(n) && M.classes.get(n).bases.some(b => b === name || up(b, d + 1)); if (up(ci.name)) out.push(ci.name); }
    return out;
  };

  let first = true;
  for (const s of ast.body) {
    if (first && s.type === "Expr" && s.value.type === "Str") { M.doc = s.value.value; first = false; continue; }
    first = false;
    switch (s.type) {
      case "FunctionDef": M.fns.set(s.name, makeSig(s, null, M)); M.order.push({ kind: "fn", name: s.name, node: s }); break;
      case "ClassDef": fillClass(M.classes.get(s.name), M); M.order.push({ kind: "class", name: s.name, node: s }); break;
      case "Import": for (const nm of s.names) { M.imports.set(nm.as || nm.mod.split(".")[0], { mod: nm.as ? nm.mod : nm.mod.split(".")[0], name: null }); noteImport(M, nm.mod, s.line); } break;
      case "ImportFrom": for (const nm of s.names) M.imports.set(nm.as || nm.name, { mod: s.mod, name: nm.name }); noteImport(M, s.mod, s.line); break;
      case "If": if (isMainGuard(s.test)) { M.mainBody.push(...s.body); break; }
      // falls through
      default: {
        if (s.type === "Unsupported" && /^\s*(async\s+def\b|def\b|class\b|@)/.test(M.lines[s.line - 1] || "")) { M.order.push({ kind: "skipped", name: null, node: s }); break; }
        const tg = s.type === "Assign" && s.targets.length === 1 ? s.targets[0] : s.type === "AnnAssign" ? s.target : null;
        if (tg && tg.type === "Name" && s.value && constLit(s.value) && topAssigns.get(tg.id) === 1 && (/^[A-Z][A-Z0-9_]*$/.test(tg.id) || usedInFns.has(tg.id))) {
          let t = typeOf(s.value, { M, env: new Map(), frozen: true });
          if (s.type === "AnnAssign") { const at = annType(s.ann, M); if (at && !isUnk(at)) t = at; }
          M.consts.set(tg.id, { t, node: s.value, rs: /^[A-Z][A-Z0-9_]*$/.test(tg.id) ? tg.id : tg.id.toUpperCase(), stmt: s });
          M.order.push({ kind: "const", name: tg.id, node: s });
        } else M.mainBody.push(s);
      }
    }
  }
  return M;
}

function makeSig(node, cls, M) {
  const deco = node.decorators.map(decoName);
  const isClassM = deco.includes("classmethod"), isStatic = deco.includes("staticmethod") || isClassM;
  let params = node.params;
  if (cls && !deco.includes("staticmethod")) params = params.slice(1); // self, or cls
  const lit = { M, env: new Map(), frozen: true };
  const sig = {
    name: node.name, node, cls, static: isStatic, classMethod: isClassM, isProp: deco.includes("property"),
    params: params.map(p => {
      const at = p.ann ? annType(p.ann, M) : null;
      let t = at && !isUnk(at) ? at : T.unk, annotated = !!at && !hasUnk(at);
      if (isUnk(t) && p.def) t = typeOf(p.def, lit);
      if (p.def && p.def.type === "NoneLit" && t.k !== "opt") { t = t.k === "none" ? tOpt(T.unk) : tOpt(t); if (hasUnk(t)) annotated = false; }
      return { name: p.name, type: t, annotated, def: p.def, mut: false, reassigned: false };
    }),
    ret: null, retAnnotated: false, fallible: false, selfMut: false, env: new Map(), info: null, hoist: new Set(),
  };
  if (node.returns) { const rt = annType(node.returns, M); if (rt && !hasUnk(rt)) { sig.ret = rt; sig.retAnnotated = true; } }
  // *args is one more parameter: the slice of the extra arguments
  if (node.vararg) sig.params.push({ name: node.vararg, type: tList(T.unk), annotated: false, def: null, mut: false, reassigned: false, vararg: true });
  if (node.kwarg) M.diag(node.line, "error", `**${node.kwarg} of ${node.name}() is not converted`);
  for (const d of deco) if (!["staticmethod", "classmethod", "property", "dataclass", "abstractmethod"].includes(d)) M.diag(node.line, "error", `decorator @${d} on ${node.name}() is ignored`);
  return sig;
}

function fillEnum(ci, M) {
  ci.members = [];
  ci.enumUse = new Set();
  let auto = 0;
  for (const s of ci.node.body) {
    if (s.type === "Assign" && s.targets.length === 1 && s.targets[0].type === "Name") {
      let v = s.value;
      if (v.type === "Call" && decoName(v.func) === "auto") { auto++; v = { type: "Num", value: auto, raw: String(auto), isFloat: false, line: s.line }; }
      else if (v.type === "Num" && !v.isFloat) auto = v.value;
      ci.members.push({ name: s.targets[0].id, value: v, rs: camelCase(s.targets[0].id), line: s.line });
    } else if (s.type === "Expr" && s.value.type === "Str") { if (!ci.doc) ci.doc = s.value.value; }
    else if (s.type !== "Pass") { M.stats.failed++; M.diag(s.line, "error", `the enum ${ci.name} keeps only its members; methods and other statements in it are not converted`); }
  }
  const vt = ci.members.length ? typeOf(ci.members[0].value, { M, env: new Map(), frozen: true }) : T.int;
  ci.valueType = ci.members.every(m => m.value.type === ci.members[0].value.type) && (vt.k === "int" || vt.k === "str" || vt.k === "float") ? vt : null;
  ci.hasDisplay = true;
  ci.newSig = { name: "new", synthetic: true, cls: ci, node: { body: [], line: ci.node.line, params: [], decorators: [] }, params: [], ret: null, retAnnotated: true, fallible: false, env: new Map(), info: { assigns: new Map(), mutated: new Set() }, hoist: new Set() };
}
function fillClass(ci, M) {
  if (ci.isEnum) return fillEnum(ci, M);
  const node = ci.node;
  ci.isData = node.decorators.some(d => decoName(d) === "dataclass");
  // @dataclass(order=True): instances compare field by field, which is what #[derive(PartialOrd)] does
  ci.ordered = node.decorators.some(d => decoName(d) === "dataclass" && d.type === "Call" && d.keywords.some(k => k.name === "order" && k.value.type === "Bool" && k.value.value)) ? "derive"
    : node.body.some(s => s.type === "FunctionDef" && s.name === "__lt__" && s.params.length === 2) ? "lt" : null;
  for (const d of node.decorators) if (decoName(d) !== "dataclass") M.diag(node.line, "error", `decorator @${decoName(d)} on class ${ci.name} is ignored`);
  for (const s of node.body) {
    if (s.type === "FunctionDef") {
      const sig = makeSig(s, ci, M);
      ci.methods.set(s.name, sig);
      if (sig.isProp) ci.props.add(s.name);
    } else if (s.type === "AnnAssign" && s.target.type === "Name") {
      let def = s.value;
      if (def && def.type === "Call" && decoName(def.func) === "field") {
        const kw = def.keywords.find(k => k.name === "default_factory"), dv = def.keywords.find(k => k.name === "default");
        const fac = kw && kw.value.type === "Name" ? kw.value.id : null;
        def = dv ? dv.value : fac === "list" ? { type: "List", elts: [], line: s.line } : fac === "dict" ? { type: "Dict", keys: [], values: [], line: s.line } : fac === "set" ? { type: "Call", func: { type: "Name", id: "set", line: s.line }, args: [], keywords: [], line: s.line } : null;
      }
      ci.fields.set(s.target.id, { type: annType(s.ann, M) || T.unk, annotated: true, def, classLevel: true });
    } else if (s.type === "Expr" && s.value.type === "Str") { if (!ci.doc) ci.doc = s.value.value; }
    else if (s.type === "Assign" && s.targets.length === 1 && s.targets[0].type === "Name" && !ci.isExc) {
      // a class attribute: a constant when it holds a plain literal that nothing assigns to, otherwise a field with that default
      const name = s.targets[0].id, v = s.value;
      const lit = x => x.type === "Num" || x.type === "Str" || x.type === "Bool" || (x.type === "UnaryOp" && x.op === "-" && x.operand.type === "Num") || (x.type === "BinOp" && "+-*/".includes(x.op) && lit(x.left) && lit(x.right) && x.left.type !== "Str" && x.right.type !== "Str");
      let written = false;
      rewriteNodes(node.body, x => {
        const tgs = x.type === "Assign" ? x.targets : x.type === "AugAssign" ? [x.target] : [];
        for (const tg of tgs) if (tg.type === "Attribute" && tg.attr === name && tg.value.type === "Name" && (tg.value.id === "self" || tg.value.id === ci.name)) written = true;
      });
      const t = typeOf(v, { M, env: new Map(), frozen: true });
      if (lit(v) && !written) ci.consts.set(name, { t, node: v, rs: name.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toUpperCase(), line: s.line });
      else ci.fields.set(name, { type: t, annotated: false, def: v, classAttr: true });
    }
    else if (s.type !== "Pass" && !ci.isExc) { M.stats.failed++; M.diag(s.line, "error", `class-level statement in ${ci.name} is not converted`); }
  }
  ci.hasDisplay = ci.methods.has("__str__") || ci.methods.has("__repr__");
  if (ci.methods.has("__init__")) ci.newSig = ci.methods.get("__init__");
  else ci.newSig = {
    name: "new", synthetic: true, cls: ci, node: { body: [], line: node.line, params: [], decorators: [] },
    params: [...ci.fields].filter(([, f]) => f.classLevel).map(([name, f]) => ({ name, type: f.type, annotated: true, def: f.def, mut: false, reassigned: false })),
    ret: null, retAnnotated: true, fallible: false, env: new Map(), info: { assigns: new Map(), mutated: new Set() }, hoist: new Set(),
  };
}

// operator methods of user classes become ordinary methods with these names
const DUNDER_BIN = { "+": "__add__", "-": "__sub__", "*": "__mul__", "/": "__truediv__", "//": "__floordiv__", "%": "__mod__", "**": "__pow__", "<": "__lt__", "<=": "__le__", ">": "__gt__", ">=": "__ge__" };
const DUNDER_RS = { __add__: "add", __sub__: "sub", __mul__: "mul", __truediv__: "div", __floordiv__: "floordiv", __mod__: "rem", __pow__: "pow", __lt__: "lt", __le__: "le", __gt__: "gt", __ge__: "ge", __neg__: "neg", __contains__: "contains", __len__: "len", __getitem__: "get_item", __setitem__: "set_item" };
function operatorSig(op, leftT, c) {
  if (leftT.k === "opt") leftT = leftT.e;
  if (leftT.k !== "class" || !DUNDER_BIN[op]) return null;
  const ci = c.M.classes.get(leftT.name);
  return (ci && ci.methods.get(DUNDER_BIN[op])) || null;
}
function recordOperand(sig, t, c) {
  const p = sig.params[0];
  if (c.frozen || !p || p.annotated) return;
  p.type = unify(p.type, t.k === "iter" ? tList(t.e) : t);
}
// map(f, xs) and filter(f, xs) are treated as the equivalent generator expression
function desugarMap(n) {
  if (n.type !== "Call" || n.func.type !== "Name" || (n.func.id !== "map" && n.func.id !== "filter") || n.args.length !== 2 || n.keywords.length) return null;
  const [f, xs] = n.args, line = n.line;
  let param, body;
  if (f.type === "Lambda" && f.params.length === 1) { param = f.params[0].name; body = f.body; }
  else if (f.type === "Name" || f.type === "Attribute") { param = "x"; body = { type: "Call", func: f, args: [{ type: "Name", id: "x", line }], keywords: [], line }; }
  else return null;
  const target = { type: "Name", id: param, line };
  return n.func.id === "map" ? { type: "GenExp", elt: body, gens: [{ target, iter: xs, ifs: [] }], line } : { type: "GenExp", elt: { type: "Name", id: param, line }, gens: [{ target, iter: xs, ifs: [body] }], line };
}
const RANDOM_RET = { random: T.float, uniform: T.float, gauss: T.float, normalvariate: T.float, randint: T.int, randrange: T.int };

// ── expression types ──
function callee(f, c) {
  const M = c.M;
  if (f.type === "Name") {
    const id = f.id;
    if (M.fns.has(id)) return { kind: "fn", sig: M.fns.get(id) };
    if (M.classes.has(id)) { const ci = M.classes.get(id); return ci.isExc ? { kind: "exc", name: id } : { kind: "class", ci }; }
    if (id === "cls" && c.cls && c.sig && c.sig.classMethod && !c.env.has(id)) return { kind: "class", ci: c.cls };
    if (c.env.has(id)) { const t = c.env.get(id); return t && t.k === "fn" ? { kind: "fnval", name: id, t } : { kind: "unknown", name: id }; }
    const im = M.imports.get(id);
    if (im && im.name) return { kind: "mod", mod: im.mod, name: im.name };
    if (BUILTIN_EXC.has(id)) return { kind: "exc", name: id };
    if (BUILTINS.has(id)) return { kind: "builtin", name: id };
    return { kind: "unknown" };
  }
  if (f.type === "Attribute") {
    const v = f.value;
    if (v.type === "Name" && !c.env.has(v.id) && v.id !== "self") {
      const im = M.imports.get(v.id);
      if (im && !im.name) return { kind: "mod", mod: im.mod, name: f.attr };
      if (im && im.mod === "numpy" && (im.name === "random" || im.name === "linalg")) return { kind: "mod", mod: "numpy." + im.name, name: f.attr };
      if (M.classes.has(v.id)) { const ci = M.classes.get(v.id), sig = ci.methods.get(f.attr); if (sig) return { kind: "static", ci, sig }; }
    }
    if (v.type === "Attribute" && v.value.type === "Name" && !c.env.has(v.value.id)) {
      const im = M.imports.get(v.value.id);
      if (im && !im.name) return { kind: "mod", mod: im.mod + "." + v.attr, name: f.attr };
    }
    if (v.type === "Call" && v.func.type === "Name" && v.func.id === "super") return { kind: "super", name: f.attr };
    return { kind: "method", recv: v, name: f.attr };
  }
  return { kind: "unknown" };
}
function mapArgs(sig, n) {
  const out = sig.params.map(p => [p, null]);
  const fixed = sig.params.filter(p => !p.vararg).length, extra = [];
  n.args.forEach((a, i) => { if (i < fixed && a.type !== "Starred") out[i][1] = a; else extra.push(a); });
  for (const k of n.keywords) { const slot = out.find(([p]) => p.name === k.name && !p.vararg); if (slot) { slot[1] = k.value; kwUse(n, k.name); } }
  const rest = out.find(([p]) => p.vararg);
  if (rest) {
    // the arguments beyond the named ones form the *args list; a single *seq is passed as it is
    if (!n.restList) n.restList = extra.length === 1 && extra[0].type === "Starred" ? extra[0].value : { type: "List", elts: extra.filter(a => a.type !== "Starred"), line: n.line };
    rest[1] = n.restList;
  }
  return out;
}
// a still-untyped variable takes the type its use demands (a dict key, a list index, a typed parameter)
function backfill(node, t, c) {
  if (c.frozen || !node || node.type !== "Name" || isUnk(t) || t.k === "none") return;
  if (!c.env.has(node.id) || (c.fixed && c.fixed.has(node.id))) return;
  const cur = c.env.get(node.id);
  if (isUnk(cur)) c.env.set(node.id, t.k === "char" ? T.str : t);
  else if (hasUnk(cur) && cur.k === t.k && cur.k !== "arr") c.env.set(node.id, unify(cur, t)); // e.g. an empty list whose items are added by the callee
}
// The kind of value an argument is, as far as a function's shape is concerned: a number, text, a vector, a matrix…
// A function that is called with different kinds gets one copy per kind (see specialize).
function shapeClass(t) {
  if (!t) return null;
  if (t.k === "opt") t = t.e;
  switch (t.k) {
    case "int": case "float": case "bool": return "num";
    case "str": case "char": return "str";
    case "arr": return t.d === 1 ? "1d" : t.d === 2 ? "2d" : null;
    case "list": case "iter": { const e = shapeClass(t.e); return e ? "list_" + e : null; }
    case "set": { const e = shapeClass(t.e); return e ? "set_" + e : null; }
    case "dict": return "dict";
    case "class": { let nm = t.name; for (let i = 0; i < 20 && CLASS_PARENT.has(nm); i++) nm = CLASS_PARENT.get(nm); return "obj_" + nm; }
    default: return null;
  }
}
// Once the types have settled: a call that passes a number where the function takes an array, or a vector where it
// takes a matrix, and that could not be given a version of its own. (While the types are still being worked out such a
// mismatch is often only apparent, so it is not reported from recordCall.)
function reportShapeClashes(M) {
  const arrayish = k => k === "num" || k === "1d" || k === "2d";
  for (const r of M.callShapes.values()) {
    r.sig.params.forEach((p, i) => {
      const want = shapeClass(p.type), got = r.cls[i];
      if (!want || !got || want === got || !arrayish(want) || !arrayish(got) || (want === "num" && got === "num")) return;
      const word = k => (k === "num" ? "a single number" : k === "1d" ? "a 1-D array" : "a 2-D array");
      M.diag(r.line, "error", `${r.sig.name}() takes ${word(want)} for '${p.name}', and this call passes ${word(got)}. NumPy code can do both with one function; here this call will not compile as it stands`);
    });
  }
}
function recordCall(sig, n, c) {
  if (c.frozen || !sig) return;
  if (n.uid !== undefined && c.M.callShapes) c.M.callShapes.set(n.uid, { sig, line: n.line, cls: mapArgs(sig, n).map(([, a]) => (a ? shapeClass(typeOf(a, c)) : null)) });
  for (const [p, a] of mapArgs(sig, n)) {
    if (a && !hasUnk(p.type)) backfill(a, p.type, c);
    if (a && p.type && p.type.k === "fn") { const ft = fnArgType(a, p.type, c); if (!p.annotated && ft.k === "fn") p.type = unify(p.type, ft); continue; }
    if (!a || p.annotated) continue;
    let t = typeOf(a, c);
    if (t.k === "iter") t = tList(t.e);
    if (!sameShape(p.type, t) && !p.guessed) c.M.diag(n.line, "error", `${sig.name}() is called with different kinds of values for '${p.name}'. Python accepts that; Rust needs one type per parameter (or generics), so the first kind seen is used and this call will not compile as it stands`);
    p.type = unify(p.type, t);
  }
}
function binType(op, a, b, n) {
  if (a.k === "opt") a = a.e;
  if (b.k === "opt") b = b.e;
  const s = t => t.k === "str" || t.k === "char";
  if (op === "+" && (s(a) || s(b))) return T.str;
  if (op === "+" && (a.k === "list" || b.k === "list")) return a.k === "list" && b.k === "list" ? unify(a, b) : a.k === "list" ? a : b;
  if (op === "*") {
    if (a.k === "str" || b.k === "str") return T.str;
    if (a.k === "list") return a;
    if (b.k === "list") return b;
  }
  if (op === "%" && a.k === "str") return T.str;
  if (op === "/") return T.float;
  if (a.k === "set" && "|&-^".includes(op)) return a;
  if (isNum(a) && isNum(b)) {
    if (a.k === "float" || b.k === "float") return T.float;
    if (op === "**" && n && n.right.type === "UnaryOp" && n.right.op === "-") return T.float;
    return T.int;
  }
  if (isUnk(a) && isNum(b)) return b.k === "bool" ? T.int : b;
  if (isUnk(b) && isNum(a)) return a.k === "bool" ? T.int : a;
  return T.unk;
}
function ownerClass(node, c) {
  if (node.type === "Name" && node.id === "self" && c.cls) return c.cls;
  let t = typeOf(node, c);
  if (t.k === "opt") t = t.e;
  return t.k === "class" ? variantsOf(c.M, t)[0] || c.M.classes.get(t.name) || null : null;
}
// the classes a value of this static type can be at run time
function variantsOf(M, t) {
  const ci = M.classes.get(t.name);
  if (!ci) return [];
  return t.exact || !ci.subs.length ? [ci] : M.variants(t.name);
}
function methodOf(M, t, name) {
  for (const k of variantsOf(M, t)) { const s = k.methods.get(name); if (s) return s; }
  return null;
}
// Subclasses are separate structs here, so what they share must agree: parameter and return types of common methods, types of common fields.
function unifyInterfaces(M, flags) {
  let changed = false;
  for (const base of M.classes.values()) {
    if (!base.subs.length || base.isExc) continue;
    const vs = M.variants(base.name);
    if (vs.length < 2) continue;
    for (const name of vs[0].methods.keys()) {
      if (name === "__init__") continue;
      const sigs = vs.map(k => k.methods.get(name));
      if (sigs.some(s => !s) || sigs.some(s => s.params.length !== sigs[0].params.length)) continue;
      if (flags === "mut") {
        // if one version changes self (or an argument), all of them are declared that way
        const selfMut = sigs.some(s => s.selfMut);
        for (const s of sigs) {
          if (selfMut && !s.polyMut) { s.polyMut = true; changed = true; }
          s.params.forEach((p, i) => { if (!p.polyMut && sigs.some(x => x.params[i].mut)) { p.polyMut = true; changed = true; } });
          s.params.forEach((p, i) => { if (!p.polyOwn && sigs.some(x => x.params[i].own) && !sigs.some(x => x.params[i].mut || x.params[i].reassigned)) { p.polyOwn = true; changed = true; } });
        }
        continue;
      }
      if (flags === "kinds") {
        const kinds = new Set(sigs.flatMap(s => [...(s.kinds || [])]));
        for (const s of sigs) { if ((s.polyKinds ? s.polyKinds.size : 0) !== kinds.size) { s.polyKinds = kinds; changed = true; } }
        continue;
      }
      sigs[0].params.forEach((_, i) => { const t = sigs.map(s => s.params[i].type).reduce(unify); for (const s of sigs) if (!s.params[i].annotated) s.params[i].type = t; });
      const rets = sigs.filter(s => s.ret).map(s => s.ret);
      if (rets.length) { const t = rets.reduce(unify); for (const s of sigs) if (!s.retAnnotated) s.ret = t; }
    }
    if (flags) continue;
    for (const [name] of vs[0].fields) {
      const fs = vs.map(k => k.fields.get(name));
      if (fs.some(f => !f)) continue;
      const t = fs.map(f => f.type).reduce(unify);
      for (const f of fs) if (!f.annotated) f.type = t;
    }
  }
  return changed;
}
function fieldType(ci, attr) {
  const f = ci.fields.get(attr);
  if (f) return f.type;
  if (ci.consts.has(attr)) return ci.consts.get(attr).t;
  if (ci.props.has(attr)) return ci.methods.get(attr).ret || T.unk;
  return T.unk;
}
function withComp(gens, c, fn) {
  const saved = [];
  for (const g of gens) {
    const it = typeOf(g.iter, c);
    bindTarget(g.target, elemType(it), c, saved);
    g.ifs.forEach(x => typeOf(x, c));
  }
  const r = fn();
  for (let i = saved.length - 1; i >= 0; i--) { const [name, had, old] = saved[i]; if (had) c.env.set(name, old); else c.env.delete(name); }
  return r;
}
function bindTarget(tg, t, c, saved) {
  if (tg.type === "Name") {
    if (saved) { saved.push([tg.id, c.env.has(tg.id), c.env.get(tg.id)]); c.env.set(tg.id, t); }
    else if (!c.fixed || !c.fixed.has(tg.id)) c.env.set(tg.id, isUnk(t) ? c.env.get(tg.id) || t : t);
  } else if (tg.type === "Tuple" || tg.type === "List") {
    const items = t.k === "tuple" ? t.items : null;
    tg.elts.forEach((el, i) => bindTarget(el.type === "Starred" ? el.value : el, items ? items[i] || T.unk : elemType(t), c, saved));
  }
}
function typeOf(n, c) {
  if (!n) return T.unk;
  switch (n.type) {
    case "Num": return n.isFloat ? T.float : T.int;
    case "Str": return T.str;
    case "FStr": for (const p of n.parts) if (p.expr) typeOf(p.expr, c); return T.str;
    case "Bool": return T.bool;
    case "Raw": return n.t; // a value the generator already holds in a temporary
    case "NoneLit": return T.none;
    case "Name": {
      if (c.env.has(n.id)) return c.env.get(n.id) || T.unk;
      if (c.M.consts.has(n.id)) return c.M.consts.get(n.id).t;
      if (n.id === "self" && c.cls) return c.M.selfType(c.cls);
      if (c.M.fns.has(n.id)) { const sg = c.M.fns.get(n.id); return tFn(sg.params.map(p => p.type), sg.ret || T.unk); }
      if (c.M.classes.has(n.id) && c.M.classes.get(n.id).isEnum) return { k: "enumcls", name: n.id };
      const im = c.M.imports.get(n.id);
      if (im && PLOT_MODS.has(im.mod.split(".")[0])) return T_SKIP;
      if (im && (im.mod === "math" || im.mod === "numpy") && ["pi", "e", "inf", "nan", "tau"].includes(im.name)) return T.float;
      return T.unk;
    }
    case "BinOp": {
      const lt = typeOf(n.left, c), rt = typeOf(n.right, c), os = operatorSig(n.op, lt, c);
      if (os) { recordOperand(os, rt, c); return os.ret || T.unk; }
      const sl = lt.k === "opt" ? lt.e : lt, sr = rt.k === "opt" ? rt.e : rt;
      if (n.op === "@" || sl.k === "arr" || sr.k === "arr") return arrBinType(n.op, sl, sr);
      return binType(n.op, lt, rt, n);
    }
    case "UnaryOp": {
      const t = typeOf(n.operand, c);
      if (n.op === "-" && t.k === "class") { const k = c.M.classes.get(t.name), ns = k && k.methods.get("__neg__"); if (ns) return ns.ret || T.unk; }
      return n.op === "not" ? T.bool : t.k === "bool" ? T.int : t.k === "opt" ? t.e : t;
    }
    case "BoolOp": {
      const ts = n.values.map(v => typeOf(v, c));
      if (ts.every(t => t.k === "bool")) return T.bool;
      if (n.op === "or" && ts[0].k === "opt") return unify(ts[0].e, ts[ts.length - 1]);
      return ts.reduce(unify);
    }
    case "Compare": {
      let prevT = typeOf(n.left, c), elementwise = null;
      n.comparators.forEach((x, i) => {
        const t = typeOf(x, c), os = operatorSig(n.ops[i], prevT, c);
        if (!["in", "not in", "is", "is not"].includes(n.ops[i])) {
          const pa = prevT.k === "opt" ? prevT.e : prevT, pb = t.k === "opt" ? t.e : t;
          if (pa.k === "arr" || pb.k === "arr") elementwise = tArr(Math.max(pa.k === "arr" ? pa.d : 0, pb.k === "arr" ? pb.d : 0), T.bool);
        }
        if (os) recordOperand(os, t, c);
        if ((n.ops[i] === "in" || n.ops[i] === "not in") && t.k === "class") { const k = c.M.classes.get(t.name), cs = k && k.methods.get("__contains__"); if (cs) recordOperand(cs, prevT, c); }
        prevT = t;
        if (n.ops[i] === "in" || n.ops[i] === "not in") backfill(i ? n.comparators[i - 1] : n.left, t.k === "str" ? T.str : elemType(t), c);
      });
      return elementwise || T.bool;
    }
    case "IfExp": typeOf(n.test, c); return unify(typeOf(n.body, c), typeOf(n.orelse, c));
    case "List": return tList(n.elts.map(e => typeOf(e, c)).reduce(unify, T.unk));
    case "Set": return tSet(n.elts.map(e => typeOf(e, c)).reduce(unify, T.unk));
    case "Tuple": return tTup(n.elts.map(e => typeOf(e, c)));
    case "Dict": return tDict(n.keys.map(e => typeOf(e, c)).reduce(unify, T.unk), n.values.map(e => typeOf(e, c)).reduce(unify, T.unk));
    case "ListComp": case "GenExp": case "SetComp":
      return withComp(n.gens, c, () => { const e = typeOf(n.elt, c); return n.type === "ListComp" ? tList(e) : n.type === "SetComp" ? tSet(e) : tIter(e); });
    case "DictComp": return withComp(n.gens, c, () => tDict(typeOf(n.key, c), typeOf(n.value, c)));
    case "Subscript": {
      let bt = typeOf(n.value, c);
      if (bt.k === "opt") bt = bt.e;
      const ix = n.index;
      if (bt.k === "skip") return T_SKIP;
      if (bt.k === "arr") return arrSubType(bt, ix, n, c);
      if (n.value.type === "Attribute" && n.value.attr === "shape" && ix.type === "Num" && ix.value >= 1 && !c.frozen) {
        const base = typeOf(n.value.value, c);
        if (base.k === "arr" && !base.d) { refine(n.value.value, tArr(2, base.e), c); return T.int; }
      }
      if (ix.type === "Slice") { [ix.lower, ix.upper, ix.step].forEach(x => x && typeOf(x, c)); return bt.k === "char" ? T.str : bt; }
      typeOf(ix, c);
      switch (bt.k) {
        case "class": {
          const gi = methodOf(c.M, bt, "__getitem__");
          if (!gi) break;
          recordOperand(gi, typeOf(ix, c), c);
          return gi.ret || T.unk;
        }
        case "deque": backfill(ix, T.int, c); return bt.e;
        case "list": backfill(ix, T.int, c); return bt.e;
        case "str": return T.chr;
        case "dict": backfill(ix, bt.key, c); return bt.val;
        case "tuple": {
          let k = ix.type === "Num" ? ix.value : ix.type === "UnaryOp" && ix.op === "-" && ix.operand.type === "Num" ? bt.items.length - ix.operand.value : null;
          return k !== null && bt.items[k] ? bt.items[k] : elemType(bt);
        }
      }
      return T.unk;
    }
    case "Attribute": {
      const v = n.value;
      if (v.type === "Name" && !c.env.has(v.id) && v.id !== "self") { const im = c.M.imports.get(v.id); if (im && !im.name) return im.mod === "sys" && n.attr === "argv" ? tList(T.str) : n.attr === "newaxis" ? T.none : im.mod === "math" || im.mod === "numpy" ? T.float : T.unk; }
      if (v.type === "Name" && !c.env.has(v.id) && c.M.classes.has(v.id)) {
        const k0 = c.M.classes.get(v.id);
        if (k0.isEnum) return k0.members.some(m => m.name === n.attr) ? tEnum(k0.name) : T.unk;
        const k = k0.consts.get(n.attr);
        if (k) return k.t;
      }
      { let vt = typeOf(v, c); if (vt.k === "opt") vt = vt.e; if (vt.k === "skip") return T_SKIP; if (vt.k === "enum") { const k0 = c.M.classes.get(vt.name); return n.attr === "name" ? T.str : n.attr === "value" && k0 ? k0.valueType || T.unk : T.unk; } }
      { let vt = typeOf(v, c); if (vt.k === "opt") vt = vt.e; if (vt.k === "arr") return arrAttrType(vt, n.attr); }
      const ci = ownerClass(v, c);
      return ci ? fieldType(ci, n.attr) : T.unk;
    }
    case "Call": return callType(n, c);
    case "NamedExpr": { const t = typeOf(n.value, c); if (!c.frozen) setVar(n.target, t, c); return t; }
    case "Starred": return typeOf(n.value, c);
    case "Lambda": {
      // parameter types are learned from where the lambda is passed (recordCall) and from its own body
      n.ptypes = n.ptypes || n.params.map(() => T.unk);
      const saved = n.params.map(p => [p.name, c.env.has(p.name), c.env.get(p.name)]);
      n.params.forEach((p, i) => c.env.set(p.name, n.ptypes[i]));
      const ret = typeOf(n.body, c);
      if (!c.frozen) n.params.forEach((p, i) => { const t = c.env.get(p.name); if (isUnk(n.ptypes[i]) && !isUnk(t)) n.ptypes[i] = t; });
      for (const [name, had, old] of saved) { if (had) c.env.set(name, old); else c.env.delete(name); }
      return tFn(n.ptypes.slice(), ret);
    }
  }
  return T.unk;
}
// key=f in sorted / min / max / sort: f is called with one item, which tells what its parameter is
function recordKey(n, itemT, c) {
  const kw = n.keywords.find(k => k.name === "key");
  if (!kw || c.frozen || isUnk(itemT)) return;
  const k = kw.value;
  if (k.type === "Lambda" && k.params.length === 1) { k.ptypes = [unify((k.ptypes || [])[0], itemT)]; typeOf(k, c); }
  else if (k.type === "Name" && !c.env.has(k.id) && c.M.fns.has(k.id)) { const p = c.M.fns.get(k.id).params[0]; if (p && !p.annotated) p.type = unify(p.type, itemT); }
}
// do two inferred types describe the same kind of value?
function sameShape(a, b) {
  if (isUnk(a) || isUnk(b) || a.k === "none" || b.k === "none") return true;
  if (a.k === "opt") return sameShape(a.e, b.k === "opt" ? b.e : b);
  if (b.k === "opt") return sameShape(a, b.e);
  if (isNum(a) && isNum(b)) return true;
  const fam = t => (t.k === "iter" || t.k === "arr" ? "list" : t.k === "char" ? "str" : t.k);
  if (fam(a) !== fam(b)) return isNum(a) ? b.k === "arr" : isNum(b) ? a.k === "arr" : false;
  if ((a.k === "list" || a.k === "iter" || a.k === "set") && (b.k === "list" || b.k === "iter" || b.k === "set")) return sameShape(a.e, b.e);
  if (a.k === "dict" && b.k === "dict") return sameShape(a.key, b.key) && sameShape(a.val, b.val);
  if (a.k === "tuple" && b.k === "tuple") return a.items.length === b.items.length && a.items.every((x, i) => sameShape(x, b.items[i]));
  if (a.k === "class" && b.k === "class") return a.name === b.name || !!commonAncestor(a.name, b.name);
  return true;
}
// The type of an argument that is a function, seen from the parameter it is passed to. A built-in (len, str.upper)
// is wrapped in a small lambda, kept on the node so the generator emits the same thing.
function fnArgType(a, want, c) {
  const known = want && want.k === "fn" ? want.params : null;
  if (a.type === "Lambda") {
    a.ptypes = a.ptypes || a.params.map(() => T.unk);
    if (known && !c.frozen) a.ptypes = a.ptypes.map((t, i) => (i < known.length && !isUnk(known[i]) ? unify(t, known[i]) : t));
    return typeOf(a, c);
  }
  const builtin = a.type === "Name" && !c.env.has(a.id) && !c.M.fns.has(a.id) && !c.M.classes.has(a.id) && BUILTINS.has(a.id);
  const strMeth = a.type === "Attribute" && a.value.type === "Name" && a.value.id === "str" && !c.env.has("str");
  if ((builtin || strMeth) && known && known.length) {
    if (!a.asLambda) {
      const xs = known.map((_, i) => ({ type: "Name", id: known.length === 1 ? "x" : "x" + i, line: a.line }));
      const body = strMeth ? { type: "Call", func: { type: "Attribute", value: xs[0], attr: a.attr, line: a.line }, args: xs.slice(1), keywords: [], line: a.line }
        : { type: "Call", func: { type: "Name", id: a.id, line: a.line }, args: xs, keywords: [], line: a.line };
      a.asLambda = { type: "Lambda", params: xs.map(x => ({ name: x.id, def: null })), body, line: a.line };
    }
    return fnArgType(a.asLambda, want, c);
  }
  return typeOf(a, c);
}
function callType(n, c) {
  const at = n.args.map(a => typeOf(a, c));
  for (const k of n.keywords) typeOf(k.value, c);
  const ci = callee(n.func, c);
  const M = c.M;
  switch (ci.kind) {
    case "fn": case "static": recordCall(ci.sig, n, c); return ci.sig.ret || T.unk;
    case "class": if (ci.ci.isEnum) return tEnum(ci.ci.name); recordCall(ci.ci.newSig, n, c); return M.selfType(ci.ci);
    case "fnval": {
      // what it is called with says what kind of function it has to be
      const t = ci.t;
      if (!c.frozen && !(c.fixed && c.fixed.has(ci.name))) {
        const params = t.params.length === at.length ? t.params.map((x, i) => unify(x, at[i])) : at.slice();
        c.env.set(ci.name, tFn(params, t.ret));
        n.args.forEach((a, i) => { if (i < params.length && !hasUnk(params[i])) backfill(a, params[i], c); });
      }
      return t.ret || T.unk;
    }
    case "unknown":
      // a still-untyped variable that is called is a function
      if (!c.frozen && ci.name && isUnk(c.env.get(ci.name)) && !(c.fixed && c.fixed.has(ci.name)) && !n.keywords.length) c.env.set(ci.name, tFn(at.slice(), T.unk));
      return T.unk;
    case "exc": return T.exc;
    case "super": return T.none;
    case "mod":
      if (PLOT_MODS.has(ci.mod.split(".")[0])) return T_SKIP;
      if (NP_MODS.has(ci.mod)) return npCallType(ci, n, at, c);
      if (ci.mod === "math") {
        if (["floor", "ceil", "trunc", "factorial", "gcd", "comb", "isqrt"].includes(ci.name)) return T.int;
        if (["isnan", "isinf", "isfinite", "isclose"].includes(ci.name)) return T.bool;
        return T.float;
      }
      if (ci.mod === "collections") {
        if (ci.name === "defaultdict") {
          const f = n.args[0] && n.args[0].type === "Name" ? n.args[0].id : null;
          const val = { int: T.int, float: T.float, str: T.str, bool: T.bool, list: tList(T.unk), set: tSet(T.unk), dict: tDict(T.unk, T.unk) }[f];
          return val && n.args.length === 1 ? tDict(T.unk, val, true) : T.unk;
        }
        if (ci.name === "deque") {
          kwUse(n, "maxlen");
          const cap = (n.keywords.find(k => k.name === "maxlen") || {}).value || n.args[1] || null;
          const first = n.args[0] && n.args[0].type !== "NoneLit" ? at[0] : null;
          return tDeque(first ? elemType(first) || T.unk : T.unk, cap && cap.type !== "NoneLit" ? cap : null);
        }
        if (ci.name === "Counter") {
          const a0 = at[0];
          return tDict(a0 ? (a0.k === "dict" ? a0.key : elemType(a0)) : T.unk, T.int, true);
        }
      }
      if (ci.mod === "time") return ci.name === "sleep" ? T.none : ["time", "perf_counter", "monotonic", "process_time"].includes(ci.name) ? T.float : T.unk;
      if (ci.mod === "sys" && ci.name === "exit") return T.none;
      if (ci.mod === "statistics") return ["mean", "fmean", "median", "variance", "pvariance", "stdev", "pstdev"].includes(ci.name) ? T.float : T.unk;
      if (ci.mod === "random") {
        if (RANDOM_RET[ci.name]) return RANDOM_RET[ci.name];
        if (ci.name === "choice") return elemType(at[0] || T.unk);
        if (ci.name === "seed" || ci.name === "shuffle") return T.none;
      }
      return T.unk;
    case "method": {
      let rt = typeOf(ci.recv, c);
      if (rt.k === "opt") rt = rt.e;
      if (rt.k === "arr") return arrMethodType(rt, ci.name, n, at, c, ci.recv);
      if (rt.k === "rng") return randType(ci.name, n, c, at);
      if (rt.k === "skip") return T_SKIP;
      switch (rt.k) {
        case "deque": return ci.name === "pop" || ci.name === "popleft" ? rt.e : ci.name === "copy" ? rt : ci.name === "count" || ci.name === "index" ? T.int : T.none;
        // a single number out of NumPy still has a few array methods; plain floats and ints have one or two of their own
        case "float": if (ci.name === "is_integer") return T.bool; if (["round", "item", "tolist"].includes(ci.name)) return T.float; break;
        case "int": if (ci.name === "item" || ci.name === "tolist" || ci.name === "bit_length") return T.int; break;
        case "file": return ci.name === "read" || ci.name === "readline" ? T.str : ci.name === "readlines" ? tList(T.str) : T.none;
        case "str": case "char": return STR_RET[ci.name] || T.unk;
        case "list":
          if (ci.name === "sort") recordKey(n, rt.e, c);
          if (ci.name === "pop") return rt.e;
          if (ci.name === "index" || ci.name === "count") return T.int;
          if (ci.name === "copy") return rt;
          return T.none;
        case "dict":
          if (["get", "pop", "setdefault"].includes(ci.name)) backfill(n.args[0], rt.key, c);
          switch (ci.name) {
            case "get": return at.length > 1 ? unify(rt.val, at[1]) : tOpt(rt.val);
            case "keys": return tIter(rt.key);
            case "values": return tIter(rt.val);
            case "items": return tIter(tTup([rt.key, rt.val]));
            case "pop": return at.length > 1 ? unify(rt.val, at[1]) : rt.val;
            case "setdefault": return at.length > 1 ? unify(rt.val, at[1]) : rt.val;
            case "copy": return rt;
            case "most_common": return tList(tTup([rt.key, rt.val]));
            case "total": return rt.val;
          }
          return T.none;
        case "set":
          if (["union", "intersection", "difference", "symmetric_difference", "copy"].includes(ci.name)) return rt;
          if (ci.name === "pop") return rt.e;
          if (["issubset", "issuperset", "isdisjoint"].includes(ci.name)) return T.bool;
          return T.none;
        case "class": {
          const sigs = variantsOf(M, rt).map(k => k.methods.get(ci.name)).filter(Boolean);
          if (!sigs.length) return T.unk;
          sigs.forEach(sg => recordCall(sg, n, c));
          return sigs.map(sg => sg.ret || T.unk).reduce(unify);
        }
      }
      return T.unk;
    }
    case "builtin": {
      const a0 = at[0] || T.unk;
      switch (ci.name) {
        case "len": case "int": case "ord": case "id": case "hash": return T.int;
        case "open": { const m = fileMode(n); return m ? tFile(m) : T.unk; }
        case "float": return T.float;
        case "str": case "repr": case "input": case "format": return T.str;
        case "chr": return T.chr;
        case "bool": case "isinstance": case "any": case "all": case "callable": case "hasattr": return T.bool;
        case "abs": return a0.k === "bool" ? T.int : a0.k === "opt" ? a0.e : a0;
        case "round": return at.length > 1 ? T.float : T.int;
        case "pow": return binType("**", a0, at[1] || T.unk, { right: n.args[1] || {} });
        case "divmod": return tTup([T.int, T.int]);
        case "min": case "max": {
          if (n.args.length === 1) { recordKey(n, elemType(a0), c); return elemType(a0); }
          return at.reduce(unify, T.unk);
        }
        case "sum": { const e = elemType(a0); return isUnk(e) || e.k === "bool" ? T.int : e; }
        case "sorted": recordKey(n, elemType(a0), c); return n.args.length ? tList(elemType(a0)) : tList(T.unk);
        case "reversed": case "list": case "tuple": return n.args.length ? tList(elemType(a0)) : tList(T.unk);
        case "set": case "frozenset": return n.args.length ? tSet(elemType(a0)) : tSet(T.unk);
        case "dict": {
          if (!n.args.length) return tDict(T.unk, T.unk);
          if (a0.k === "dict") return a0;
          const e = elemType(a0);
          return e.k === "tuple" && e.items.length === 2 ? tDict(e.items[0], e.items[1]) : tDict(T.unk, T.unk);
        }
        case "range": return { k: "iter", e: T.int, range: true };
        case "enumerate": return tIter(tTup([T.int, elemType(a0)]));
        case "zip": return tIter(tTup(at.map(elemType)));
        case "map": case "filter": { const g = desugarMap(n); return g ? typeOf(g, c) : tIter(T.unk); }
        case "print": return T.none;
      }
      return T.unk;
    }
  }
  return T.unk;
}

// ── statement-level inference ──
function setVar(name, t, c) {
  if (c.fixed.has(name)) return;
  if (t && t.k === "iter") t = tList(t.e);
  c.env.set(name, clampType(unify(c.env.get(name), t)));
}
function setField(ci, name, t) {
  if (t && t.k === "iter") t = tList(t.e);
  const f = ci.fields.get(name);
  if (!f) ci.fields.set(name, { type: clampType(t || T.unk), annotated: false, def: null });
  else if (!f.annotated || hasUnk(f.type)) f.type = clampType(unify(f.type, t));
}
function refine(node, t, c) {
  if (node.type === "Subscript" && node.index.type !== "Slice") {
    let bt = typeOf(node.value, c);
    if (bt.k === "opt") bt = bt.e;
    if (bt.k === "dict") refine(node.value, tDict(unify(bt.key, typeOf(node.index, c)), unify(bt.val, t), bt.dflt), c);
    else if (bt.k === "list") refine(node.value, tList(unify(bt.e, t)), c);
    return;
  }
  if (node.type === "Call" && node.func.type === "Attribute" && node.func.attr === "setdefault" && node.args.length === 2) {
    // d.setdefault(k, []).append(x): what is learned about the value belongs to the dict
    let bt = typeOf(node.func.value, c);
    if (bt.k === "opt") bt = bt.e;
    if (bt.k === "dict") refine(node.func.value, tDict(unify(bt.key, typeOf(node.args[0], c)), unify(bt.val, t), bt.dflt), c);
    return;
  }
  if (node.type === "Name") { if (!c.fixed.has(node.id) || hasUnk(c.env.get(node.id))) c.env.set(node.id, t); }
  else if (node.type === "Attribute") {
    const ci = ownerClass(node.value, c);
    if (ci) { const f = ci.fields.get(node.attr); if (f && (!f.annotated || hasUnk(f.type))) f.type = clampType(t); else if (!f) ci.fields.set(node.attr, { type: clampType(t), annotated: false, def: null }); }
  }
}
function assignTo(tg, vt, c) {
  switch (tg.type) {
    case "Name": setVar(tg.id, vt, c); break;
    case "Tuple": case "List": {
      const items = vt.k === "tuple" ? vt.items : vt.k === "skip" ? tg.elts.map(() => vt) : null;
      tg.elts.forEach((el, i) => (el.type === "Starred" ? assignTo(el.value, tList(elemType(vt)), c) : assignTo(el, items ? items[i] || T.unk : elemType(vt), c)));
      break;
    }
    case "Attribute": { const ci = ownerClass(tg.value, c); if (ci) setField(ci, tg.attr, vt); break; }
    case "Subscript": {
      let bt = typeOf(tg.value, c);
      if (bt.k === "opt") bt = bt.e;
      if (tg.index.type === "Slice") break;
      const it = typeOf(tg.index, c);
      if (bt.k === "list") refine(tg.value, tList(unify(bt.e, vt)), c);
      else if (bt.k === "dict") refine(tg.value, tDict(unify(bt.key, it), unify(bt.val, vt), bt.dflt), c);
      break;
    }
  }
}
function refineFromCall(n, c) {
  if (n.type !== "Call" || n.func.type !== "Attribute") return;
  const recv = n.func.value, m = n.func.attr;
  let bt = typeOf(recv, c);
  if (bt.k === "opt") bt = bt.e;
  const a = i => (n.args[i] ? typeOf(n.args[i], c) : T.unk);
  if (bt.k === "list") {
    if (m === "append") refine(recv, tList(unify(bt.e, a(0))), c);
    else if (m === "extend") refine(recv, tList(unify(bt.e, elemType(a(0)))), c);
    else if (m === "insert") refine(recv, tList(unify(bt.e, a(1))), c);
  } else if (bt.k === "deque") {
    if (m === "append" || m === "appendleft") refine(recv, tDeque(unify(bt.e, a(0)), bt.cap), c);
    else if (m === "extend") refine(recv, tDeque(unify(bt.e, elemType(a(0))), bt.cap), c);
  } else if (bt.k === "set") {
    if (m === "add") refine(recv, tSet(unify(bt.e, a(0))), c);
    else if (m === "update") refine(recv, tSet(unify(bt.e, elemType(a(0)))), c);
  } else if (bt.k === "dict") {
    if (m === "setdefault") refine(recv, tDict(unify(bt.key, a(0)), unify(bt.val, a(1)), bt.dflt), c);
    else if (m === "update" && a(0).k === "dict") refine(recv, unify(bt, a(0)), c);
  }
}
function inferBody(stmts, c) { for (const s of stmts) inferStmt(s, c); }
function inferStmt(s, c) {
  const M = c.M;
  switch (s.type) {
    case "Assign": {
      let vt = typeOf(s.value, c);
      // `n, m = X.shape` tells us X has two dimensions
      if (s.value.type === "Attribute" && s.value.attr === "shape" && s.targets.some(t => (t.type === "Tuple" || t.type === "List") && t.elts.length === 2)) {
        const bt = typeOf(s.value.value, c);
        if (bt.k === "arr" && !bt.d) { refine(s.value.value, tArr(2, bt.e), c); vt = typeOf(s.value, c); }
      }
      for (const tg of s.targets) assignTo(tg, vt, c);
      break;
    }
    case "AnnAssign": {
      const at = annType(s.ann, M) || T.unk;
      const vt = s.value ? typeOf(s.value, c) : T.unk;
      const t = hasUnk(at) ? unify(at, vt) : at;
      if (s.target.type === "Name") { c.env.set(s.target.id, unify(t, hasUnk(t) ? c.env.get(s.target.id) : T.unk)); if (!hasUnk(at)) c.fixed.add(s.target.id); }
      else if (s.target.type === "Attribute") {
        const ci = ownerClass(s.target.value, c);
        if (ci) { const f = ci.fields.get(s.target.attr); if (!f) ci.fields.set(s.target.attr, { type: t, annotated: !hasUnk(at), def: null }); else if (!f.annotated || hasUnk(f.type)) { f.type = unify(t, f.type); f.annotated = f.annotated || !hasUnk(at); } }
      }
      break;
    }
    case "AugAssign": {
      const tt = typeOf(s.target, c), vt = typeOf(s.value, c);
      const rt = tt.k === "arr" || vt.k === "arr" || s.op === "@" ? arrBinType(s.op, tt, vt) : binType(s.op, tt, vt, s.value ? { right: s.value } : null);
      if (!isUnk(rt)) assignTo(s.target, rt, c);
      break;
    }
    case "For": bindTarget(s.target, elemType(typeOf(s.iter, c)), c, null); inferBody(s.body, c); inferBody(s.orelse, c); break;
    case "While": case "If": typeOf(s.test, c); inferBody(s.body, c); inferBody(s.orelse, c); break;
    case "Return": c.rets.push(s.value ? typeOf(s.value, c) : T.none); break;
    case "Expr": typeOf(s.value, c); refineFromCall(s.value, c); break;
    case "Try":
      inferBody(s.body, c);
      for (const h of s.handlers) { if (h.name) c.env.set(h.name, T.exc); inferBody(h.body, c); }
      inferBody(s.orelse, c); inferBody(s.finalbody, c);
      break;
    case "With":
      // the handle is typed by this with-block alone, so the same name can stand for a file read here and one written there
      for (const it of s.items) { const t = typeOf(it.ctx, c); if (it.v && it.v.type === "Name" && !c.fixed.has(it.v.id)) c.env.set(it.v.id, t.k === "file" ? t : unify(c.env.get(it.v.id), T.unk)); }
      inferBody(s.body, c);
      break;
    case "Raise": if (s.exc) typeOf(s.exc, c); break;
    case "Assert": typeOf(s.test, c); if (s.msg) typeOf(s.msg, c); break;
    case "Delete": s.targets.forEach(t => typeOf(t, c)); break;
  }
}
// Recursive helpers can make an inferred type nest deeper on every pass; cut that off.
function clampType(t, depth = 0) {
  if (!t || depth > 4) return T.unk;
  switch (t.k) {
    case "list": case "set": case "iter": case "opt": return { k: t.k, e: clampType(t.e, depth + 1) };
    case "deque": return tDeque(clampType(t.e, depth + 1), t.cap);
    case "dict": return tDict(clampType(t.key, depth + 1), clampType(t.val, depth + 1), t.dflt);
    case "tuple": return tTup(t.items.map(x => clampType(x, depth + 1)));
    case "fn": return tFn(t.params.map(x => clampType(x, depth + 1)), clampType(t.ret, depth + 1));
    default: return t;
  }
}
function inferFn(sig, M) {
  if (sig.synthetic) return;
  const c = { M, sig, cls: sig.cls || null, env: new Map(), fixed: new Set(), rets: [] };
  for (const p of sig.params) { c.env.set(p.name, p.type); if (p.annotated) c.fixed.add(p.name); }
  for (let k = 0; k < 2; k++) { c.rets = []; inferBody(sig.node.body, c); }
  sig.env = c.env;
  for (const p of sig.params) if (!p.annotated && hasUnk(p.type)) { const t = c.env.get(p.name); if (t && !isUnk(t)) p.type = unify(p.type, t); }
  // a defaultdict / Counter returned through a plain `dict` annotation keeps its default behaviour
  if (sig.retAnnotated && sig.ret && sig.ret.k === "dict" && !sig.ret.dflt && c.rets.some(t => t.k === "dict" && t.dflt)) sig.ret = tDict(sig.ret.key, sig.ret.val, true);
  if (!sig.retAnnotated && !sig.isMain && !(sig.cls && sig.name === "__init__")) {
    const vals = c.rets.filter(t => t.k !== "none");
    let t = vals.length ? vals.reduce(unify) : T.none;
    if (t.k === "iter") t = tList(t.e);
    if (vals.length && (vals.length !== c.rets.length || !alwaysReturns(sig.node.body))) t = tOpt(t);
    sig.ret = clampType(t);
  }
  for (const p of sig.params) p.type = clampType(p.type);
}

// ── mutability and scoping ──
function mutFn(sig, M) {
  if (sig.synthetic) return false;
  const c = { M, sig, cls: sig.cls || null, env: sig.env, frozen: true, fixed: new Set() };
  const info = { assigns: new Map(), mutated: new Set(), mutNodes: new Set(), selfMut: false };
  const root = n => { while (n.type === "Attribute" || n.type === "Subscript") n = n.value; return n.type === "Name" ? n : null; };
  const mark = n => { const r = root(n); if (!r) return; if (r.id === "self" && sig.cls) info.selfMut = true; else { info.mutated.add(r.id); info.mutNodes.add(r); } };
  const count = name => info.assigns.set(name, (info.assigns.get(name) || 0) + 1);
  const target = tg => {
    if (tg.type === "Name") count(tg.id);
    else if (tg.type === "Tuple" || tg.type === "List") tg.elts.forEach(target);
    else if (tg.type === "Starred") target(tg.value);
    else if (tg.type === "Attribute" || tg.type === "Subscript") mark(tg.value);
  };
  const markArgs = (s, n) => { for (const [p, a] of mapArgs(s, n)) if (p.mut && a) mark(a); };
  walk(sig.node.body, {
    stmt(s) {
      switch (s.type) {
        case "Assign": s.targets.forEach(target); break;
        case "AugAssign": {
          // += on a list, dict, set or array changes the object in place; on anything else it rebinds the name
          const t = s.target.type === "Name" ? typeOf(s.target, c) : null;
          if (t && ["arr", "list", "dict", "set"].includes(t.k)) { info.mutated.add(s.target.id); info.mutNodes.add(s.target); } else target(s.target);
          break;
        }
        case "AnnAssign": if (s.value) target(s.target); break;
        case "If": { const ap = ifAssignPattern(s); if (ap) info.assigns.set(ap.name, (info.assigns.get(ap.name) || 0) - (ap.count - 1)); break; }
        case "Delete": s.targets.forEach(t => { if (t.type === "Subscript") mark(t.value); }); break;
        case "With": s.items.forEach(it => it.v && target(it.v)); break;
      }
    },
    expr(n) {
      if (n.type === "NamedExpr") count(n.target);
      if (n.type !== "Call") return;
      const ci = callee(n.func, c);
      if (ci.kind === "method") {
        let rt = typeOf(ci.recv, c);
        if (rt.k === "opt") rt = rt.e;
        if ((rt.k === "list" && LIST_MUT.has(ci.name)) || (rt.k === "dict" && DICT_MUT.has(ci.name)) || (rt.k === "set" && SET_MUT.has(ci.name)) || (rt.k === "deque" && DEQUE_MUT.has(ci.name))) mark(ci.recv);
        else if (rt.k === "arr" && (ci.name === "fill" || ci.name === "sort")) mark(ci.recv);
        else if (rt.k === "rng" && ci.name === "shuffle" && n.args[0]) mark(n.args[0]);
        else if (rt.k === "class") {
          const m = methodOf(M, rt, ci.name);
          if (m) { if (m.selfMut) mark(ci.recv); markArgs(m, n); }
        } else if (isUnk(rt) && (LIST_MUT.has(ci.name) || SET_MUT.has(ci.name) || DICT_MUT.has(ci.name))) mark(ci.recv);
      } else if (ci.kind === "fn" || ci.kind === "static") markArgs(ci.sig, n);
      else if (ci.kind === "class") markArgs(ci.ci.newSig, n);
      else if (ci.kind === "mod" && (ci.mod === "random" || ci.mod === "numpy.random") && ci.name === "shuffle" && n.args[0]) mark(n.args[0]);
    },
  });
  // changing a loop variable in place changes the collection it comes from
  const sources = it => {
    if (it.type === "Call" && it.func.type === "Name" && ["enumerate", "zip", "reversed"].includes(it.func.id)) return it.args.flatMap(sources);
    if (it.type === "Call" && it.func.type === "Attribute" && ["values", "items"].includes(it.func.attr)) return [it.func.value];
    return it.type === "Call" ? [] : [it];
  };
  const loopMut = (target, iter, scope) => { if (targetNames(target).some(nm => !isCopy(typeOf({ type: "Name", id: nm }, c)) && mutatedIn(info, nm, scope))) sources(iter).forEach(mark); };
  for (let k = 0; k < 3; k++) {
    walk(sig.node.body, {
      stmt: s => { if (s.type === "For") loopMut(s.target, s.iter, s.body); },
      expr: n => { if (isCompNode(n)) for (const g of n.gens) loopMut(g.target, g.iter, n); },
    });
  }
  sig.info = info;
  // a parameter whose value is kept (stored in a field or variable, appended, returned) is taken by value
  const sink = new Set();
  const kept = n => { if (n && n.type === "Name") sink.add(n.id); else if (n && (n.type === "Tuple" || n.type === "List")) n.elts.forEach(kept); };
  walk(sig.node.body, {
    stmt(s) {
      if (s.type === "Assign" && s.targets.every(t => ["Name", "Attribute", "Subscript"].includes(t.type))) kept(s.value);
      else if (s.type === "AnnAssign" && s.value) kept(s.value);
      else if (s.type === "Return" && s.value) kept(s.value);
    },
    expr(n) {
      if (n.type !== "Call") return;
      const ci = callee(n.func, c);
      let sg = null;
      if (ci.kind === "method") {
        let rt = typeOf(ci.recv, c);
        if (rt.k === "opt") rt = rt.e;
        if ((rt.k === "list" && (ci.name === "append" || ci.name === "insert")) || (rt.k === "set" && ci.name === "add") || (rt.k === "deque" && (ci.name === "append" || ci.name === "appendleft"))) kept(n.args[n.args.length - 1]);
        else if (rt.k === "class") sg = methodOf(M, rt, ci.name);
      } else if (ci.kind === "fn" || ci.kind === "static") sg = ci.sig;
      else if (ci.kind === "class" && !ci.ci.isEnum) sg = ci.ci.newSig;
      if (sg) for (const [p, a] of mapArgs(sg, n)) if (p.own && a) kept(a);
    },
  });
  let changed = false;
  for (const p of sig.params) {
    const re = (info.assigns.get(p.name) || 0) > 0;
    const mu = (info.mutated.has(p.name) || !!p.polyMut) && !re && !isCopy(p.type);
    if (p.mut !== mu || p.reassigned !== re) { p.mut = mu; p.reassigned = re; changed = true; }
    const own = (sink.has(p.name) || !!p.polyOwn) && !isCopy(p.type) && !mu && !re && !p.vararg && p.type.k !== "fn" && !(sig.cls ? false : M.fnValues.has(sig.name)) && !sig.isProp && !/^__(?!init__)/.test(sig.name);
    if (!!p.own !== own) { p.own = own; changed = true; }
  }
  const selfMut = info.selfMut || !!sig.polyMut;
  if (sig.cls && sig.name !== "__init__" && !sig.static && sig.selfMut !== selfMut) { sig.selfMut = selfMut; changed = true; }
  return changed;
}
// Which integer variables are only ever sizes, counters and positions? Those are `usize` in Rust, which removes the
// casts around every index. The rule is strict: a variable stays i64 as soon as one use needs a signed value (a
// subtraction, a comparison with something signed, being stored, returned or handed to code that expects i64).
function usizeAnalysis(M, sigs) {
  const S = new Map();
  let changed = true;
  for (const sig of sigs) {
    if (sig.synthetic) continue;
    const set = new Set();
    for (const [name, t] of sig.env) if (t && t.k === "int" && name !== "self") set.add(name);
    for (const p of sig.params) {
      const fixed = sig.isMain || p.vararg || p.type.k !== "int" || (sig.cls ? !!(sig.cls.subs.length || sig.cls.parent || sig.isProp || /^__/.test(sig.name)) : M.fnValues.has(sig.name)) ||
        (p.def && !(p.def.type === "Num" && !p.def.isFloat && p.def.value >= 0));
      if (fixed) set.delete(p.name);
    }
    S.set(sig, set);
  }
  const pass = sig => {
    const set = S.get(sig), c = { M, sig, cls: sig.cls || null, env: sig.env, frozen: true, fixed: new Set() };
    const drop = name => { if (set.delete(name)) changed = true; };
    const kind = n => { const t = typeOf(n, c); return t.k === "opt" ? t.e.k : t.k; };
    const uexpr = n => {
      switch (n.type) {
        case "Num": return !n.isFloat && n.value >= 0;
        case "Name": return set.has(n.id);
        case "Call": {
          const ci = callee(n.func, c);
          if (ci.kind !== "builtin" || n.keywords.length) return false;
          if (ci.name === "len" && n.args.length === 1) return ["list", "str", "dict", "set", "arr", "deque"].includes(kind(n.args[0]));
          return (ci.name === "min" || ci.name === "max") && n.args.length > 1 && n.args.every(uexpr);
        }
        case "Attribute": return n.attr === "size" && kind(n.value) === "arr";
        case "Subscript": return n.value.type === "Attribute" && n.value.attr === "shape" && n.index.type === "Num" && kind(n.value.value) === "arr";
        case "BinOp": return ["+", "*", "//", "%"].includes(n.op) && uexpr(n.left) && uexpr(n.right);
        default: return false;
      }
    };
    // ctx: "u" a usize is wanted here, "n" either works without an extra cast, "i" a signed integer is needed
    const forInt = (n, ctx) => visit(n, kind(n) === "int" ? ctx : "n");
    const visit = (n, ctx) => {
      if (!n) return;
      switch (n.type) {
        case "Name": if (ctx === "i") drop(n.id); return;
        case "Num": case "Str": case "Bool": case "NoneLit": case "Ellipsis": return;
        case "BinOp": {
          const lk = kind(n.left), rk = kind(n.right);
          if (lk === "int" && rk === "int") {
            if (n.op === "/") { visit(n.left, "n"); visit(n.right, "n"); return; }
            if (["+", "*", "//", "%"].includes(n.op) && uexpr(n.left) && uexpr(n.right)) { visit(n.left, ctx); visit(n.right, ctx); return; }
            visit(n.left, "i"); visit(n.right, "i");
            return;
          }
          // "ab" * n and [0] * n take a count; next to a float an integer is converted either way
          const side = (x, xk, ok) => visit(x, xk !== "int" ? "n" : n.op === "*" && (ok === "str" || ok === "list") ? "u" : ok === "float" || n.op === "/" ? "n" : ok === "arr" && typeOf(xk === lk ? n.right : n.left, c).e && false ? "n" : "i");
          side(n.left, lk, rk); side(n.right, rk, lk);
          return;
        }
        case "UnaryOp": visit(n.operand, n.op === "not" ? "n" : kind(n.operand) === "int" ? "i" : "n"); return;
        case "BoolOp": n.values.forEach(v => visit(v, "n")); return;
        case "Compare": {
          const xs = [n.left, ...n.comparators];
          n.ops.forEach((op, i) => {
            const l = xs[i], r = xs[i + 1], lk = kind(l), rk = kind(r);
            if (op === "in" || op === "not in") { forInt(l, "i"); visit(r, "n"); return; }
            if (lk === "int" && rk === "int") { const ok = uexpr(l) && uexpr(r); visit(l, ok ? "n" : "i"); visit(r, ok ? "n" : "i"); return; }
            visit(l, "n"); visit(r, "n");
          });
          return;
        }
        case "Subscript": {
          const bk = kind(n.value), seq = ["list", "arr", "str"].includes(bk);
          visit(n.value, "n");
          const each = x => {
            if (!x) return;
            if (x.type === "Slice") { [x.lower, x.upper].forEach(y => y && forInt(y, seq ? "u" : "i")); if (x.step) forInt(x.step, "i"); }
            else forInt(x, seq ? "u" : "i");
          };
          if (n.index.type === "Tuple" && bk === "arr") n.index.elts.forEach(each); else each(n.index);
          return;
        }
        case "Call": visitCall(n, ctx); return;
        case "Attribute": visit(n.value, "n"); return;
        case "IfExp": visit(n.test, "n"); visit(n.body, ctx); visit(n.orelse, ctx); return;
        case "List": case "Set": case "Tuple": n.elts.forEach(e => forInt(e, "i")); return;
        case "Dict": [...n.keys, ...n.values].forEach(e => forInt(e, "i")); return;
        case "FStr": n.parts.forEach(p => p.expr && visit(p.expr, "n")); return;
        case "ListComp": case "SetComp": case "GenExp": case "DictComp":
          n.gens.forEach(g => { visitIter(g.iter, g.target, true); g.ifs.forEach(x => visit(x, "n")); });
          if (n.type === "DictComp") { forInt(n.key, "i"); forInt(n.value, "i"); } else forInt(n.elt, "i");
          return;
        case "Lambda": forInt(n.body, "i"); return;
        default: for (const k of exprKids(n)) forInt(k, "i");
      }
    };
    const callArgsTo = (sg, n) => {
      const cs = S.get(sg);
      for (const [p, a] of mapArgs(sg, n)) {
        if (!a) continue;
        if (cs && cs.has(p.name)) { if (uexpr(a)) visit(a, "u"); else { cs.delete(p.name); changed = true; visit(a, "i"); } }
        else visit(a, p.type && p.type.k === "int" && kind(a) === "int" ? "i" : "n");
      }
    };
    const visitCall = (n, ctx) => {
      const ci = callee(n.func, c);
      const each = k => { n.args.forEach(a => forInt(a.type === "Starred" ? a.value : a, k)); n.keywords.forEach(kw => forInt(kw.value, k)); };
      switch (ci.kind) {
        case "builtin":
          if (["print", "str", "repr", "float", "bool", "len", "int", "round", "sum", "any", "all", "sorted", "list", "tuple", "set", "zip", "reversed", "chr", "isinstance", "type"].includes(ci.name)) return each("n");
          if (ci.name === "enumerate") { n.args.forEach((a, i) => forInt(a, i ? "i" : "n")); n.keywords.forEach(kw => forInt(kw.value, "i")); return; }
          if (ci.name === "range") return each("i"); // a range outside a for statement produces i64 items
          if ((ci.name === "min" || ci.name === "max") && n.args.length > 1 && n.args.every(uexpr)) return each(ctx);
          return each("i");
        case "mod": {
          if (ci.mod === "math" || ci.mod === "time") return each("n");
          if (NP_MODS.has(ci.mod)) {
            const shape = ci.mod === "numpy" && ["zeros", "ones", "empty", "full", "eye", "identity"].includes(ci.name);
            const sized = ci.mod === "numpy.random" && ["rand", "randn"].includes(ci.name);
            n.args.forEach((a, i) => {
              if ((shape && i === 0) || sized) { if (a.type === "Tuple" || a.type === "List") a.elts.forEach(e => forInt(e, "u")); else forInt(a, "u"); }
              else forInt(a, "i");
            });
            n.keywords.forEach(kw => { if (kw.name === "size" || kw.name === "num") { if (kw.value.type === "Tuple") kw.value.elts.forEach(e => forInt(e, "u")); else forInt(kw.value, "u"); } else forInt(kw.value, "i"); });
            return;
          }
          return each("i");
        }
        case "fn": case "static": callArgsTo(ci.sig, n); return;
        case "class": if (ci.ci.isEnum) return each("i"); callArgsTo(ci.ci.newSig, n); return;
        case "method": {
          visit(ci.recv, "n");
          let rt = typeOf(ci.recv, c);
          if (rt.k === "opt") rt = rt.e;
          if (rt.k === "class") { const sg = methodOf(M, rt, ci.name); if (sg) return callArgsTo(sg, n); }
          if (rt.k === "list" && (ci.name === "pop" || ci.name === "insert")) { n.args.forEach((a, i) => forInt(a, i === 0 ? "u" : "i")); return; }
          if (rt.k === "arr" && ci.name === "reshape") return each("u");
          if (rt.k === "str") return each("n");
          return each("i");
        }
        default: visit(n.func, "n"); return each("i");
      }
    };
    // a for loop: `counts` says whether the loop variable itself may be a usize counter
    const visitIter = (it, tg, inComprehension) => {
      const ci = it.type === "Call" ? callee(it.func, c) : null;
      if (ci && ci.kind === "builtin" && ci.name === "range" && !it.keywords.length && it.args.every(a => a.type !== "Starred")) {
        const ok = !inComprehension && (it.args.length < 3 || (it.args[2].type === "Num" && !it.args[2].isFloat && it.args[2].value > 0)) && it.args.every(uexpr);
        const counter = tg.type === "Name" && set.has(tg.id);
        if (counter && !ok) drop(tg.id);
        if (inComprehension) targetNames(tg).forEach(drop);
        it.args.forEach(a => forInt(a, counter && ok ? "n" : "i"));
        return;
      }
      if (!inComprehension && ci && ci.kind === "builtin" && ci.name === "enumerate" && tg.type === "Tuple" && tg.elts.length === 2 && it.args.length === 1 && !it.keywords.length) {
        targetNames(tg.elts[1]).forEach(drop);
        if (tg.elts[0].type !== "Name") targetNames(tg.elts[0]).forEach(drop);
        visit(it.args[0], "n");
        return;
      }
      targetNames(tg).forEach(drop); // the items of a collection are i64
      visit(it, "n");
    };
    const walkStmts = stmts => {
      for (const s of stmts) {
        switch (s.type) {
          case "Assign": {
            const v = s.value;
            const shape = v.type === "Attribute" && v.attr === "shape" && kind(v.value) === "arr";
            for (const tg of s.targets) {
              if (tg.type === "Name") { if (set.has(tg.id) && (s.targets.length > 1 || !uexpr(v))) drop(tg.id); }
              else if (tg.type === "Tuple" || tg.type === "List") {
                const pair = v.type === "Tuple" && v.elts.length === tg.elts.length;
                tg.elts.forEach((el, i) => { if (el.type === "Name") { if (set.has(el.id) && !(shape || (pair && uexpr(v.elts[i])))) drop(el.id); } else targetNames(el).forEach(drop); });
              } else visit(tg, "n");
            }
            const one = s.targets.length === 1 ? s.targets[0] : null;
            if (one && one.type === "Name") visit(v, set.has(one.id) ? "n" : kind(v) === "int" && kind(one) === "int" ? "i" : "n");
            else if (one && (one.type === "Tuple" || one.type === "List") && v.type === "Tuple" && v.elts.length === one.elts.length) v.elts.forEach((e, i) => visit(e, one.elts[i].type === "Name" && set.has(one.elts[i].id) ? "n" : kind(e) === "int" ? "i" : "n"));
            else if (one && (one.type === "Tuple" || one.type === "List") && shape) visit(v, "n");
            else forInt(v, "i");
            break;
          }
          case "AugAssign":
            if (s.target.type === "Name" && set.has(s.target.id)) { if (!["+", "*", "//", "%"].includes(s.op) || !uexpr(s.value)) drop(s.target.id); visit(s.value, "n"); }
            else { visit(s.target, "n"); visit(s.value, kind(s.target) === "int" && kind(s.value) === "int" ? "i" : "n"); }
            break;
          case "AnnAssign": targetNames(s.target).forEach(drop); if (s.value) forInt(s.value, "i"); break; // an explicit `x: int` stays as written
          case "For": visitIter(s.iter, s.target, false); walkStmts(s.body); walkStmts(s.orelse); break;
          case "While": case "If": visit(s.test, "n"); walkStmts(s.body); walkStmts(s.orelse); break;
          case "Return": if (s.value) forInt(s.value, "i"); break;
          case "Expr": visit(s.value, "n"); break;
          case "Assert": visit(s.test, "n"); break;
          case "Raise": if (s.exc) visit(s.exc, "n"); break;
          case "Delete": s.targets.forEach(t => visit(t, "n")); break;
          case "Try": walkStmts(s.body); s.handlers.forEach(h => walkStmts(h.body)); walkStmts(s.orelse); walkStmts(s.finalbody); break;
          case "With": s.items.forEach(it => visit(it.ctx, "n")); walkStmts(s.body); break;
          case "Global": s.names.forEach(drop); break;
        }
      }
    };
    walkStmts(sig.node.body);
  };
  for (let round = 0; round < 20 && changed; round++) {
    changed = false;
    for (const sig of sigs) if (!sig.synthetic) pass(sig);
  }
  for (const sig of sigs) {
    sig.uvars = (!changed && S.get(sig)) || new Set();
    for (const p of sig.params) p.u = sig.uvars.has(p.name);
  }
}
// The last place each local variable is read. A value that is needed as its own copy there can be moved instead of cloned,
// provided the statement runs once per binding: outside of loops, or in the same loop round in which the variable was bound.
function computeLastReads(sig) {
  const last = new Map(), binds = new Map();
  let nextId = 0;
  const bind = (name, loops, path) => { if (!binds.has(name)) binds.set(name, []); binds.get(name).push({ loops, path }); };
  const read = (n, loops, path, bound) => {
    if (!n) return;
    switch (n.type) {
      case "Name": if (!bound || !bound.has(n.id)) last.set(n.id, { node: n, loops, path }); return;
      case "ListComp": case "SetComp": case "GenExp": case "DictComp": {
        const b = new Set(bound || []);
        n.gens.forEach((g, i) => { read(g.iter, loops, path, i ? b : bound); targetNames(g.target).forEach(x => b.add(x)); g.ifs.forEach(x => read(x, loops, path, b)); });
        if (n.type === "DictComp") { read(n.key, loops, path, b); read(n.value, loops, path, b); } else read(n.elt, loops, path, b);
        return;
      }
      case "Lambda": { const b = new Set(bound || []); n.params.forEach(p => b.add(p.name)); read(n.body, loops, path, b); return; }
      case "Dict": n.keys.forEach((k, i) => { read(k, loops, path, bound); read(n.values[i], loops, path, bound); }); return;
      default: for (const k of exprKids(n)) read(k, loops, path, bound);
    }
  };
  const target = (tg, loops, path) => {
    if (tg.type === "Name") bind(tg.id, loops, path);
    else if (tg.type === "Tuple" || tg.type === "List") tg.elts.forEach(e => target(e, loops, path));
    else if (tg.type === "Starred") target(tg.value, loops, path);
    else read(tg, loops, path);
  };
  const body = (stmts, loops, path) => { for (const s of stmts) stmt(s, loops, path); };
  const stmt = (s, loops, path) => {
    switch (s.type) {
      case "Assign": read(s.value, loops, path); s.targets.forEach(t => target(t, loops, path)); break;
      case "AugAssign": read(s.target, loops, path); read(s.value, loops, path); break;
      case "AnnAssign": read(s.value, loops, path); target(s.target, loops, path); break;
      case "For": {
        read(s.iter, loops, path);
        const id = ++nextId, lp = [...loops, id], p = [...path, id];
        targetNames(s.target).forEach(nm => bind(nm, lp, p));
        body(s.body, lp, p); body(s.orelse, loops, [...path, ++nextId]);
        break;
      }
      case "While": { const id = ++nextId, lp = [...loops, id]; read(s.test, lp, path); body(s.body, lp, [...path, id]); body(s.orelse, loops, [...path, ++nextId]); break; }
      case "If": read(s.test, loops, path); body(s.body, loops, [...path, ++nextId]); body(s.orelse, loops, [...path, ++nextId]); break;
      case "Try":
        body(s.body, loops, [...path, ++nextId]);
        for (const h of s.handlers) { const p = [...path, ++nextId]; if (h.name) bind(h.name, loops, p); body(h.body, loops, p); }
        body(s.orelse, loops, [...path, ++nextId]); body(s.finalbody, loops, path);
        break;
      case "With": s.items.forEach(it => { read(it.ctx, loops, path); if (it.v) target(it.v, loops, path); }); body(s.body, loops, path); break;
      default: stmtExprs(s).forEach(e => read(e, loops, path));
    }
  };
  for (const p of sig.params) bind(p.name, [], []);
  body(sig.node.body, [], []);
  const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  sig.lastRead = new Set();
  for (const [name, r] of last) {
    const bs = binds.get(name) || [];
    if (!r.loops.length || (bs.length === 1 && same(bs[0].loops, r.loops) && bs[0].path.every((x, i) => x === r.path[i]))) sig.lastRead.add(r.node);
  }
}
// if / elif / else in which every branch is one assignment to the same variable: in Rust that is `let x = if … { a } else { b };`
function ifAssignPattern(s) {
  if (s.type !== "If" || s.elifOf) return null;
  const one = b => (b.length === 1 && b[0].type === "Assign" && b[0].targets.length === 1 && b[0].targets[0].type === "Name" ? b[0].targets[0].id : null);
  let cur = s, count = 1;
  const name = one(s.body);
  if (!name) return null;
  while (cur.orelse.length === 1 && cur.orelse[0].type === "If") { cur = cur.orelse[0]; if (one(cur.body) !== name) return null; count++; }
  if (one(cur.orelse) !== name) return null;
  for (let x = s; x.orelse.length === 1 && x.orelse[0].type === "If"; x = x.orelse[0]) x.orelse[0].elifOf = true; // not chains of their own
  return { name, count: count + 1 };
}
// is the variable `name` changed in place somewhere inside this part of the tree?
function mutatedIn(info, name, scope) {
  if (!info || !info.mutNodes || !info.mutated.has(name)) return false;
  let hit = false;
  const visit = n => {
    if (hit || !n || typeof n !== "object") return;
    if (Array.isArray(n)) { n.forEach(visit); return; }
    if (n.type === "Name") { if (n.id === name && info.mutNodes.has(n)) hit = true; return; }
    for (const k of Object.keys(n)) if (k !== "comments") { const v = n[k]; if (v && typeof v === "object") visit(v); }
  };
  visit(scope);
  return hit;
}
function targetNames(tg, out = []) {
  if (tg.type === "Name") out.push(tg.id);
  else if (tg.type === "Tuple" || tg.type === "List") tg.elts.forEach(e => targetNames(e, out));
  else if (tg.type === "Starred") targetNames(tg.value, out);
  return out;
}
function scopeFn(sig, M) {
  const decl = new Map(), hoist = new Set(), loopLeak = new Set();
  let nextId = 0;
  const params = new Set(sig.params.map(p => p.name));
  walk(sig.node.body, { stmt: s => { if (s.type === "Try") for (const h of s.handlers) if (h.name) params.add(h.name); } });
  const loopOnly = new Map();
  const note = (name, path) => {
    if (params.has(name) || !sig.env.has(name)) return;
    const d = decl.get(name);
    if (!d) { decl.set(name, path); return; }
    if (!(d.length <= path.length && d.every((x, i) => x === path[i]))) { if (loopOnly.has(name)) loopLeak.add(name); else hoist.add(name); }
  };
  const reads = (n, path, bound) => {
    if (!n) return;
    if (n.type === "Name") { if (!bound || !bound.has(n.id)) note(n.id, path); return; }
    if (["ListComp", "SetComp", "GenExp", "DictComp"].includes(n.type)) {
      const b = new Set(bound || []);
      for (const g of n.gens) { reads(g.iter, path, b); targetNames(g.target).forEach(x => b.add(x)); g.ifs.forEach(x => reads(x, path, b)); }
      if (n.type === "DictComp") { reads(n.key, path, b); reads(n.value, path, b); } else reads(n.elt, path, b);
      return;
    }
    if (n.type === "Lambda") { const b = new Set(bound || []); n.params.forEach(p => b.add(p.name)); reads(n.body, path, b); return; }
    if (n.type === "NamedExpr") { reads(n.value, path, bound); note(n.target, path); return; }
    for (const k of exprKids(n)) reads(k, path, bound);
  };
  const target = (tg, path) => {
    if (tg.type === "Name") { loopOnly.delete(tg.id); note(tg.id, path); }
    else if (tg.type === "Tuple" || tg.type === "List") tg.elts.forEach(e => target(e, path));
    else if (tg.type === "Starred") target(tg.value, path);
    else reads(tg, path);
  };
  const body = (stmts, path) => {
    for (const s of stmts) {
      switch (s.type) {
        case "Assign": reads(s.value, path); s.targets.forEach(t => target(t, path)); break;
        case "AugAssign": reads(s.value, path); if (s.target.type === "Name") note(s.target.id, path); else reads(s.target, path); break;
        case "AnnAssign": reads(s.value, path); target(s.target, path); break;
        case "For": {
          reads(s.iter, path);
          const p = [...path, ++nextId];
          // a name that so far was only a loop variable is a fresh binding in every new loop
          for (const nm of targetNames(s.target)) { if (!decl.has(nm) || loopOnly.has(nm)) { loopOnly.set(nm, true); if (sig.env.has(nm) && !params.has(nm)) decl.set(nm, p); } else note(nm, p); }
          body(s.body, p); body(s.orelse, [...path, ++nextId]);
          break;
        }
        case "While": reads(s.test, path); body(s.body, [...path, ++nextId]); body(s.orelse, [...path, ++nextId]); break;
        case "If": {
          const ap = ifAssignPattern(s);
          if (ap) {
            for (let cur = s; ; cur = cur.orelse[0]) {
              reads(cur.test, path); reads(cur.body[0].value, [...path, ++nextId]);
              if (!(cur.orelse.length === 1 && cur.orelse[0].type === "If")) { reads(cur.orelse[0].value, [...path, ++nextId]); break; }
            }
            target({ type: "Name", id: ap.name }, path);
            break;
          }
          reads(s.test, path); body(s.body, [...path, ++nextId]); body(s.orelse, [...path, ++nextId]);
          break;
        }
        case "Try":
          body(s.body, s.mode === "closure" ? [...path, ++nextId] : path);
          for (const h of s.handlers) body(h.body, [...path, ++nextId]);
          body(s.orelse, [...path, ++nextId]); body(s.finalbody, path);
          break;
        case "With": s.items.forEach(it => { reads(it.ctx, path); if (it.v) target(it.v, path); }); body(s.body, path); break;
        default: for (const e of stmtExprs(s)) reads(e, path);
      }
    }
  };
  body(sig.node.body, []);
  for (const nm of loopLeak) M.diag(sig.node.line, "warn", `loop variable '${nm}' is used after its loop; in Rust it only exists inside the loop`);
  sig.hoist = hoist;
}

// ── fallibility: which exception kinds can escape each function ──
const catchesAll = s => s.handlers.some(h => !h.etype || (h.etype.type === "Name" && (h.etype.id === "Exception" || h.etype.id === "BaseException")));
function handlerNames(h) {
  if (!h.etype) return null;
  const names = h.etype.type === "Tuple" ? h.etype.elts.map(e => e.id || e.attr) : [h.etype.id || h.etype.attr];
  return names.some(nm => nm === "Exception" || nm === "BaseException") ? null : names;
}
function handlerCatches(h, kind, M) {
  const names = handlerNames(h);
  if (!names) return true;
  return kind !== "*" && names.some(nm => M.excKinds(nm).includes(kind));
}
function calledSig(n, c) {
  const ci = callee(n.func, c), M = c.M;
  if (ci.kind === "fn" || ci.kind === "static") return ci.sig;
  if (ci.kind === "class") return ci.ci.newSig;
  if (ci.kind === "method") {
    let rt = typeOf(ci.recv, c);
    if (rt.k === "opt") rt = rt.e;
    if (rt.k === "class") return methodOf(M, rt, ci.name);
  }
  return null;
}
function isParseCall(n, c) {
  if (n.type !== "Call" || !n.args[0]) return false;
  const ci = callee(n.func, c);
  if (ci.kind !== "builtin" || (ci.name !== "int" && ci.name !== "float")) return false;
  const t = typeOf(n.args[0], c);
  return t.k === "str" || t.k === "char";
}
function exprKinds(e, c, out) {
  walkExpr(e, n => {
    if (n.type !== "Call") return;
    const sig = calledSig(n, c);
    if (sig && sig.kinds) sig.kinds.forEach(k => out.add(k));
    else if (c.M.hasTry && isParseCall(n, c)) out.add("ValueError");
    else if (c.M.hasTry && isOpenCall(n, c) && fileMode(n) === "r") out.add("FileNotFoundError");
  });
  return out;
}
function failKinds(stmts, c, out = new Set()) {
  const M = c.M;
  for (const s of stmts) {
    if (s.type === "Raise") {
      let k = "*";
      const x = s.exc;
      if (x && x.type === "Call") { const ci = callee(x.func, c); if (ci.kind === "exc") k = ci.name; }
      else if (x && x.type === "Name" && !c.env.has(x.id) && (BUILTIN_EXC.has(x.id) || (M.classes.has(x.id) && M.classes.get(x.id).isExc))) k = x.id;
      out.add(k);
    }
    for (const e of stmtExprs(s)) exprKinds(e, c, out);
    if (M.hasTry && s.type === "Assign" && s.targets.some(t => t.type === "Tuple" || t.type === "List") && typeOf(s.value, c).k === "list") out.add("ValueError");
    if (s.type === "Try") {
      const inner = failKinds(s.body, c, new Set());
      for (const k of inner) if (!s.handlers.some(h => handlerCatches(h, k, M))) out.add(k);
      for (const h of s.handlers) {
        const hk = failKinds(h.body, c, new Set());
        // a bare `raise` (reported as "*") re-raises what this handler caught
        if (hk.has("*") && !handlerNames(h)) { hk.delete("*"); inner.forEach(k => hk.add(k)); if (!inner.size) hk.add("*"); }
        hk.forEach(k => out.add(k));
      }
      failKinds(s.orelse, c, out); failKinds(s.finalbody, c, out);
    } else for (const b of stmtBodies(s)) failKinds(b, c, out);
  }
  return out;
}
const diverges = body => { const s = body[body.length - 1]; return !!s && (["Return", "Raise", "Continue", "Break"].includes(s.type) || (s.type === "If" && s.orelse.length > 0 && diverges(s.body) && diverges(s.orelse))); };
// How a try statement is emitted: "inline" (nothing can fail), "fast" (match on one call), "closure" (general)
function classifyTry(s, c) {
  const M = c.M, inner = failKinds(s.body, c, new Set());
  s.leaks = [...inner].some(k => !s.handlers.some(h => handlerCatches(h, k, M)));
  if (!inner.size) { s.mode = "inline"; return; }
  s.mode = "closure";
  if (s.body.length !== 1 || s.orelse.length || s.finalbody.length) return;
  const b = s.body[0];
  let call = null, target = null, kind = null;
  if (b.type === "Expr") { call = b.value; kind = "expr"; }
  else if (b.type === "Return" && b.value) { call = b.value; kind = "return"; }
  else if (b.type === "Assign" && b.targets.length === 1) {
    target = b.targets[0]; call = b.value; kind = "assign";
    if (!(target.type === "Name" || (target.type === "Tuple" && target.elts.every(e => e.type === "Name" && e.id !== "_")))) return;
  } else return;
  if (!call || call.type !== "Call") return;
  const sig = calledSig(call, c), parse = isParseCall(call, c);
  if (!(sig && sig.kinds && sig.kinds.size) && !parse) return;
  const parts = [...call.args, ...call.keywords.map(k => k.value)];
  if (call.func.type === "Attribute") parts.push(call.func.value);
  if (parts.some(e => exprKinds(e, c, new Set()).size)) return;
  if (kind === "assign") {
    for (const h of s.handlers) {
      const same = h.body.length === 1 && h.body[0].type === "Assign" && h.body[0].targets.length === 1 && sameNode(h.body[0].targets[0], target);
      if (!diverges(h.body) && !same) return;
    }
  }
  s.mode = "fast";
  s.fast = { call, target, kind, parse };
}

// When a parameter has no type hint and no call site to learn from, guess from how the body uses it.
function usageHint(name, body) {
  const RANK = { num: 1, float: 2, seq: 3, list: 4, dict: 5, str: 6, arr: 7 };
  let hint = null;
  const set = k => { if (!hint || RANK[k] > RANK[hint]) hint = k; };
  const is = n => !!n && n.type === "Name" && n.id === name;
  walk(body, {
    stmt: s => { if (s.type === "For" && is(s.iter)) set("list"); },
    expr: n => {
      if (n.type === "Attribute" && is(n.value) && ARR_HINT_ATTRS.has(n.attr)) set("arr");
      else if (n.type === "Call" && n.func.type === "Attribute" && is(n.func.value) && ARR_HINT_METHODS.has(n.func.attr)) set("arr");
      else if (n.type === "Call" && n.func.type === "Attribute" && n.func.value.type === "Name" && (n.func.value.id === "np" || n.func.value.id === "numpy") && n.args.some(is)) set("arr");
      else if (n.type === "BinOp" && n.op === "@" && (is(n.left) || is(n.right))) set("arr");
      else if (n.type === "Subscript" && is(n.value) && n.index.type === "Tuple") set("arr");
      if (n.type === "Call" && n.func.type === "Name" && n.args.some(is)) {
        if (["sum", "min", "max", "sorted", "enumerate", "reversed", "zip", "any", "all", "set", "list"].includes(n.func.id)) set("list");
        else if (n.func.id === "len") set("seq");
        else if (["abs", "round", "float"].includes(n.func.id)) set("float");
      } else if (n.type === "Call" && n.func.type === "Attribute" && is(n.func.value)) {
        const m = n.func.attr;
        if (["keys", "values", "items", "get", "setdefault"].includes(m)) set("dict");
        else if (LIST_MUT.has(m) && m !== "pop" && m !== "clear" && m !== "remove") set("list");
        else if (STR_RET[m] && m !== "count" && m !== "index") set("str");
      } else if (n.type === "Subscript" && is(n.value)) set(n.index.type === "Str" ? "dict" : "seq");
      else if (isCompNode(n) && n.gens.some(g => is(g.iter))) set("list");
      else if (n.type === "BinOp" && (is(n.left) || is(n.right))) {
        const other = is(n.left) ? n.right : n.left;
        if (other.type === "Str" || other.type === "FStr") set("str");
        else if (n.op === "/" || (other.type === "Num" && other.isFloat)) set("float");
        else set("num");
      } else if (n.type === "Compare" && [n.left, ...n.comparators].some(is)) {
        const others = [n.left, ...n.comparators].filter(x => !is(x));
        if (others.some(x => x.type === "Str")) set("str");
        else if (others.some(x => x.type === "Num")) set(others.some(x => x.isFloat) ? "float" : "num");
      } else if (n.type === "UnaryOp" && n.op === "-" && is(n.operand)) set("num");
    },
  });
  return hint;
}
function applyHints(sigs, M) {
  let any = false;
  const TEXT = { num: "an int", float: "a float", seq: "a list of floats", list: "a list of floats", dict: "a dict from str to float", str: "a str", arr: "a NumPy array of floats" };
  for (const sig of sigs) {
    if (sig.synthetic || sig.isMain) continue;
    for (const p of sig.params) {
      if (!isUnk(p.type)) continue;
      const h = usageHint(p.name, sig.node.body);
      if (!h) continue;
      p.type = h === "arr" ? tArr(0, T.float) : h === "num" ? T.int : h === "float" ? T.float : h === "str" ? T.str : h === "dict" ? tDict(T.str, T.float) : tList(T.float);
      p.guessed = true;
      any = true;
      M.diag(sig.node.line, "warn", `'${p.name}' in ${sig.name}() has no type hint and nothing calls ${sig.name}() with a known type, so it is assumed to be ${TEXT[h]}. Add a hint if that is wrong`);
    }
  }
  return any;
}

// Arrays whose number of dimensions is still open after inference: decide by name, so the rest can be typed.
function resolveDims(sigs, M) {
  let any = false;
  const pick = name => (/^[A-Z]/.test(name) ? 2 : 1);
  for (const sig of sigs) {
    if (sig.synthetic) continue;
    for (const p of sig.params) {
      if (!p.type || p.type.k !== "arr" || p.type.d) continue;
      const d = pick(p.name);
      p.type = tArr(d, p.type.e);
      any = true;
      M.diag(sig.node.line, "warn", `could not tell whether '${p.name}' in ${sig.name}() is a 1-D or a 2-D array; assumed ${d}-D${d === 2 ? " because of its capitalised name" : ""}`);
    }
  }
  for (const ci of M.classes.values()) for (const [name, f] of ci.fields) {
    if (!f.type || f.type.k !== "arr" || f.type.d) continue;
    f.type = tArr(pick(name), f.type.e);
    any = true;
  }
  return any;
}

function analyze(M) {
  const all = [...M.fns.values()];
  for (const ci of M.classes.values()) for (const sig of ci.methods.values()) all.push(sig);
  M.mainSig = { name: "main", isMain: true, params: [], ret: T.none, retAnnotated: true, node: { body: M.mainBody, line: 0, params: [], decorators: [] }, env: new Map(), fallible: false, info: null, hoist: new Set() };
  const sigs = [...all, M.mainSig];
  const snap = () => JSON.stringify([sigs.map(s => [s.params.map(p => p.type), s.ret, [...s.env]]), [...M.classes.values()].map(ci => [...ci.fields].map(([k, f]) => [k, f.type]))]);
  const settle = () => {
    for (let pass = 0; pass < 10; pass++) {
      const before = snap();
      for (const sig of sigs) inferFn(sig, M);
      unifyInterfaces(M);
      if (snap() === before) break;
    }
  };
  settle();
  for (let round = 0; round < 3 && applyHints(sigs, M); round++) settle();
  if (resolveDims(sigs, M)) settle();
  for (let pass = 0; pass < 10; pass++) {
    let changed = false;
    for (const sig of sigs) changed = mutFn(sig, M) || changed;
    changed = unifyInterfaces(M, "mut") || changed;
    if (!changed) break;
  }
  const ctxOf = sig => ({ M, sig, cls: sig.cls || null, env: sig.env, frozen: true, fixed: new Set() });
  for (let pass = 0; pass < 12; pass++) {
    let changed = false;
    for (const sig of sigs) {
      if (sig.synthetic) continue;
      const kinds = failKinds(sig.node.body, ctxOf(sig));
      if (sig.polyKinds) for (const k of sig.polyKinds) kinds.add(k);
      const key = [...kinds].sort().join(",");
      if (key !== sig.kindsKey) { sig.kinds = kinds; sig.kindsKey = key; sig.fallible = kinds.size > 0; changed = true; }
    }
    changed = unifyInterfaces(M, "kinds") || changed;
    if (!changed) break;
  }
  for (const sig of sigs) {
    if (sig.synthetic) continue;
    const c = ctxOf(sig);
    walk(sig.node.body, { stmt: s => { if (s.type === "Try") classifyTry(s, c); } });
    scopeFn(sig, M);
  }
  usizeAnalysis(M, sigs);
  // every kind of exception the converted code can produce: these become the variants of the error enum
  for (const sig of sigs) {
    if (sig.synthetic) continue;
    const c = ctxOf(sig);
    walk(sig.node.body, {
      stmt: s => {
        if (s.type === "Raise" && s.exc) {
          const x = s.exc;
          if (x.type === "Call") { const ci = callee(x.func, c); if (ci.kind === "exc") M.raisedKinds.add(ci.name); }
          else if (x.type === "Name" && !c.env.has(x.id) && (BUILTIN_EXC.has(x.id) || (M.classes.has(x.id) && M.classes.get(x.id).isExc))) M.raisedKinds.add(x.id);
        }
        if (M.hasTry && s.type === "Assign" && s.targets.some(t => t.type === "Tuple" || t.type === "List") && typeOf(s.value, c).k === "list") M.raisedKinds.add("ValueError");
      },
      expr: n => {
        if (n.type !== "Call" || !M.hasTry) return;
        if (isParseCall(n, c)) M.raisedKinds.add("ValueError");
        else if (isOpenCall(n, c)) M.raisedKinds.add(fileMode(n) === "r" ? "FileNotFoundError" : "OSError");
      },
    });
  }
  for (const sig of sigs) if (!sig.synthetic) computeLastReads(sig);
  // a constructor made from field declarations keeps every argument
  for (const ci of M.classes.values()) if (ci.newSig && ci.newSig.synthetic) for (const p of ci.newSig.params) p.own = !isCopy(p.type);
  M.all = all;
}
