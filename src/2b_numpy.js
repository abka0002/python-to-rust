// ───────────────────────── NumPy: array types and their inference ─────────────────────────
// arr.d is the number of dimensions (1 or 2; 0 = not known yet), arr.e the element type.
const tArr = (d, e) => ({ k: "arr", d: d || 0, e: e && e.k !== "unknown" ? e : T.float });
const T_RNG = { k: "rng" };
const NP_MODS = new Set(["numpy", "numpy.random", "numpy.linalg"]);
const isArrLike = t => !!t && (t.k === "arr" || t.k === "list");
const npElem = t => (t.k === "bool" ? T.bool : t.k === "int" ? T.int : T.float);
// element type and dimensions of something handed to np.array()
function arrFromValue(t) {
  if (!t) return tArr(0, T.float);
  if (t.k === "opt") t = t.e;
  if (t.k === "arr") return t;
  if (t.k === "list" || t.k === "tuple" || t.k === "iter") {
    const el = t.k === "tuple" ? (t.items.length ? t.items.reduce(unify) : T.unk) : t.e;
    if (isUnk(el)) return tArr(1, T.float);
    if (el.k === "list" || el.k === "tuple" || el.k === "arr") { const inner = arrFromValue(el); return tArr(2, inner.e); }
    return tArr(1, npElem(el));
  }
  return tArr(0, T.float);
}
// how many dimensions a size / shape argument asks for (0 = a scalar result)
function sizeDims(node, c) {
  if (!node || node.type === "NoneLit") return 0;
  if (node.type === "Tuple" || node.type === "List") return Math.min(2, node.elts.length) || 1;
  const t = typeOf(node, c);
  if (t.k === "tuple") return Math.min(2, t.items.length) || 1;
  return 1;
}
const kwOf = (n, name) => { if (!n.keywords) return null; kwUse(n, name); const k = n.keywords.find(x => x.name === name); return k ? k.value : null; };
const dtypeElem = node => {
  if (!node) return null;
  const s = node.type === "Name" ? node.id : node.type === "Attribute" ? node.attr : node.type === "Str" ? node.value : "";
  if (/bool/.test(s)) return T.bool;
  if (/int/.test(s)) return T.int;
  if (/float|double/.test(s)) return T.float;
  return null;
};
function dotDims(a, b) {
  if (a.k === "opt") a = a.e;
  if (b.k === "opt") b = b.e;
  if (a.k === "list") a = arrFromValue(a);
  if (b.k === "list") b = arrFromValue(b);
  if (a.k !== "arr" || b.k !== "arr") {
    // the other operand is not known yet: the product may turn out to be a number, a vector or a matrix. Nothing is
    // claimed until it is known, because a guess made here would stick to everything computed from the product
    if (a.k === "arr") return isUnk(b) ? T.unk : a;
    if (b.k === "arr") return isUnk(a) ? T.unk : b;
    return isNum(a) && isNum(b) ? unify(a, b) : T.unk;
  }
  const e = a.e.k === "float" || b.e.k === "float" ? T.float : T.int;
  if (!a.d || !b.d) return tArr(0, e);
  if (a.d === 1 && b.d === 1) return e;
  if (a.d === 2 && b.d === 2) return tArr(2, e);
  return tArr(1, e);
}
function arrBinType(op, a, b) {
  if (a.k === "opt") a = a.e;
  if (b.k === "opt") b = b.e;
  if (op === "@") return dotDims(a, b);
  if (a.k === "list" && b.k === "arr") a = arrFromValue(a);
  if (b.k === "list" && a.k === "arr") b = arrFromValue(b);
  const ea = a.k === "arr" ? a.e : a, eb = b.k === "arr" ? b.e : b;
  const d = Math.max(a.k === "arr" ? a.d : 0, b.k === "arr" ? b.d : 0);
  let e;
  if (op === "/") e = T.float;
  else if ("&|^".includes(op) && ea.k === "bool" && eb.k === "bool") e = T.bool;
  else e = ea.k === "float" || eb.k === "float" || isUnk(ea) || isUnk(eb) ? T.float : T.int;
  return tArr(d, e);
}
// result of reducing an array (sum, mean, ...) with an optional axis
function reduceType(name, t, n, c, axisNode) {
  if (t.k === "opt") t = t.e;
  const floaty = ["mean", "average", "std", "var", "median", "nanmean", "nanstd"].includes(name);
  const idx = name === "argmax" || name === "argmin";
  const logical = name === "any" || name === "all";
  if (t.k !== "arr") {
    const el = elemType(t);
    if (idx) return T.int;
    if (logical) return T.bool;
    return floaty || isUnk(el) || el.k === "float" ? T.float : T.int;
  }
  const e = idx ? T.int : logical ? T.bool : floaty ? T.float : t.e.k === "bool" ? T.int : t.e;
  if (!axisNode || axisNode.type === "NoneLit") return e;
  if (kwOf(n, "keepdims")) return tArr(t.d || 2, e);
  if (t.d === 1) return e; // along the only axis of a vector: a single value, as without axis=
  return tArr(Math.max(1, (t.d || 2) - 1), e);
}
const NP_UFUNC = new Set(["sqrt", "exp", "log", "log2", "log10", "sin", "cos", "tan", "tanh", "sinh", "cosh", "arcsin", "arccos", "arctan",
  "abs", "absolute", "fabs", "floor", "ceil", "cbrt", "log1p", "expm1", "trunc", "round", "around", "rint", "sign", "square", "negative", "reciprocal"]);
const NP_KEEP_INT = new Set(["abs", "absolute", "sign", "square", "negative"]);
const NP_REDUCE = new Set(["sum", "mean", "average", "std", "var", "median", "min", "max", "amin", "amax", "prod", "argmax", "argmin", "any", "all", "nansum", "nanmean", "nanmax", "nanmin"]);
const NP_BINARY = new Set(["power", "maximum", "minimum", "add", "subtract", "multiply", "divide", "true_divide", "mod", "fmax", "fmin", "arctan2", "hypot"]);
function randType(name, n, c, at) {
  const size = kwOf(n, "size");
  const pos = i => n.args[i] || null;
  const shaped = (node, e) => { const d = sizeDims(node, c); return d ? tArr(d, e) : e; };
  switch (name) {
    case "rand": case "randn": return n.args.length ? tArr(Math.min(2, n.args.length), T.float) : T.float;
    case "random": case "random_sample": case "standard_normal": case "sample": return shaped(size || pos(0), T.float);
    case "normal": case "uniform": return shaped(size || pos(2), T.float);
    case "randint": case "integers": return shaped(size || pos(2), T.int);
    case "choice": {
      const a0 = at[0] || T.unk, e = a0.k === "arr" || a0.k === "list" ? elemType(a0) : T.int;
      return shaped(size || pos(1), isUnk(e) ? T.int : e.k === "arr" ? T.float : e);
    }
    case "permutation": { const a0 = at[0] || T.unk; return a0.k === "arr" ? a0 : a0.k === "list" ? arrFromValue(a0) : tArr(1, T.int); }
    case "shuffle": case "seed": return T.none;
    case "default_rng": case "RandomState": case "Generator": return T_RNG;
  }
  return T.unk;
}
function npCallType(ci, n, at, c) {
  const name = ci.name, a0 = at[0] || T.unk, A = n.args;
  if (ci.mod === "numpy.random") return randType(name, n, c, at);
  if (ci.mod === "numpy.linalg") {
    switch (name) {
      case "norm": { const ax = kwOf(n, "axis"); return ax && ax.type !== "NoneLit" ? tArr(1, T.float) : T.float; }
      case "inv": case "pinv": return tArr(2, T.float);
      case "solve": { const b = at[1] && at[1].k === "arr" ? at[1] : tArr(1, T.float); return tArr(b.d || 1, T.float); }
      case "det": return T.float;
      case "matrix_rank": return T.int;
    }
    return T.unk;
  }
  const dt = dtypeElem(kwOf(n, "dtype"));
  if (NP_UFUNC.has(name)) {
    const src = a0.k === "opt" ? a0.e : a0;
    if (src.k === "arr") return tArr(src.d, NP_KEEP_INT.has(name) ? src.e : T.float);
    if (src.k === "list") return tArr(1, T.float);
    return NP_KEEP_INT.has(name) && src.k === "int" ? T.int : T.float;
  }
  if (NP_REDUCE.has(name)) return reduceType(name.replace(/^a(?=min|max)/, "").replace(/^nan/, ""), a0, n, c, kwOf(n, "axis") || A[1]);
  if (NP_BINARY.has(name)) {
    const b0 = at[1] || T.unk;
    if (a0.k !== "arr" && b0.k !== "arr" && a0.k !== "list" && b0.k !== "list") return name === "divide" || name === "true_divide" || name === "power" || name === "arctan2" || name === "hypot" ? T.float : unify(a0, b0);
    return arrBinType(name === "divide" || name === "true_divide" ? "/" : "+", a0, b0);
  }
  switch (name) {
    case "array": case "asarray": case "asanyarray": case "asfarray": { const t = arrFromValue(a0); return dt ? tArr(t.d, dt) : t; }
    case "zeros": case "ones": case "empty": return tArr(sizeDims(A[0], c) || 1, dt || T.float);
    case "full": return tArr(sizeDims(A[0], c) || 1, dt || npElem(at[1] || T.float));
    case "zeros_like": case "ones_like": case "empty_like": case "full_like": case "copy": return a0.k === "arr" ? (dt ? tArr(a0.d, dt) : a0) : arrFromValue(a0);
    case "eye": case "identity": return tArr(2, T.float);
    case "triu": case "tril": return a0.k === "arr" ? tArr(2, a0.e) : arrFromValue(a0);
    case "diag": return a0.k === "arr" && a0.d === 2 ? tArr(1, a0.e) : tArr(2, a0.k === "arr" ? a0.e : T.float);
    case "arange": return tArr(1, dt || (at.length && at.every(t => t.k === "int") ? T.int : T.float));
    case "linspace": case "logspace": return tArr(1, T.float);
    case "clip": return a0.k === "arr" ? a0 : isNum(a0) ? a0 : arrFromValue(a0);
    case "where": {
      if (A.length === 1) return tTup([tArr(1, T.int)]);
      const x = at[1] || T.unk, y = at[2] || T.unk;
      // np.where(flag, a, b) with a single True/False and two plain values is a plain choice
      if (a0.k === "bool" && isNum(x) && isNum(y)) return unify(x, y);
      const d = Math.max(a0.k === "arr" ? a0.d : 0, x.k === "arr" ? x.d : 0, y.k === "arr" ? y.d : 0);
      const ex = x.k === "arr" ? x.e : x, ey = y.k === "arr" ? y.e : y;
      return tArr(d, ex.k === "float" || ey.k === "float" ? T.float : ex.k === "bool" && ey.k === "bool" ? T.bool : T.int);
    }
    case "dot": case "matmul": case "inner": case "vdot": return dotDims(a0, at[1] || T.unk);
    case "outer": return tArr(2, T.float);
    case "cross": return tArr(1, T.float);
    case "trace": return a0.k === "arr" ? a0.e : T.float;
    case "transpose": return a0.k === "arr" ? a0 : arrFromValue(a0);
    case "reshape": return tArr(sizeDims(A[1], c) || 1, a0.k === "arr" ? a0.e : T.float);
    case "ravel": case "flatten": return tArr(1, a0.k === "arr" ? a0.e : T.float);
    case "expand_dims": return tArr(2, a0.k === "arr" ? a0.e : T.float);
    case "squeeze": return tArr(1, a0.k === "arr" ? a0.e : T.float);
    case "concatenate": case "vstack": case "hstack": case "stack": case "column_stack": case "row_stack": case "append": {
      const parts = A[0] && (A[0].type === "List" || A[0].type === "Tuple") ? A[0].elts.map(x => typeOf(x, c)) : name === "append" ? [a0] : [elemType(a0)];
      const arrs = parts.map(t => (t.k === "arr" ? t : arrFromValue(t)));
      const e = arrs.some(t => t.e.k === "float") || !arrs.length ? T.float : arrs[0].e;
      const d = Math.max(1, ...arrs.map(t => t.d || 1));
      if (name === "vstack" || name === "row_stack" || name === "column_stack" || name === "stack") return tArr(2, e);
      return tArr(name === "append" ? 1 : d, e);
    }
    case "sort": case "flip": case "cumsum": case "cumprod": case "diff": case "nan_to_num": return a0.k === "arr" ? a0 : arrFromValue(a0);
    case "argsort": return tArr(a0.k === "arr" ? a0.d || 1 : 1, T.int);
    case "unique": return tArr(1, a0.k === "arr" ? a0.e : npElem(elemType(a0)));
    case "allclose": case "array_equal": return T.bool;
    case "ptp": return a0.k === "arr" ? a0.e : T.float;
    case "isnan": case "isinf": case "isfinite": case "isclose": case "logical_not": return a0.k === "arr" ? tArr(a0.d, T.bool) : T.bool;
    case "logical_and": case "logical_or": return a0.k === "arr" ? tArr(a0.d, T.bool) : T.bool;
    case "count_nonzero": return T.int;
    case "bincount": return tArr(1, T.int);
    case "mean_squared_error": return T.float;
    case "float64": case "float32": case "float_": case "double": return T.float;
    case "int64": case "int32": case "int_": case "intp": return T.int;
    case "bool_": return T.bool;
  }
  return T.unk;
}
function arrMethodType(rt, name, n, at, c, recvNode) {
  const A = n.args;
  if (NP_REDUCE.has(name)) {
    const axis = kwOf(n, "axis") || A[0];
    if (axis && axis.type !== "NoneLit" && !rt.d && !c.frozen) refine(recvNode, tArr(2, rt.e), c);
    return reduceType(name, rt.d ? rt : axis && axis.type !== "NoneLit" ? tArr(2, rt.e) : rt, n, c, axis);
  }
  switch (name) {
    case "dot": return dotDims(rt, at[0] || T.unk);
    case "transpose": case "copy": case "clip": case "round": case "cumsum": case "cumprod": case "conj": return name === "round" ? tArr(rt.d, T.float) : rt;
    case "diagonal": return tArr(1, rt.e);
    case "reshape": {
      const dims = A.length === 1 ? sizeDims(A[0], c) : Math.min(2, A.length);
      return tArr(dims || 1, rt.e);
    }
    case "flatten": case "ravel": case "squeeze": return tArr(1, rt.e);
    case "astype": return tArr(rt.d, dtypeElem(A[0] || kwOf(n, "dtype")) || rt.e);
    case "tolist": return rt.d === 2 ? tList(tList(rt.e)) : tList(rt.e);
    case "item": return rt.e;
    case "argsort": return tArr(rt.d, T.int);
    case "fill": case "sort": return T.none;
    case "nonzero": return tTup([tArr(1, T.int)]);
  }
  return T.unk;
}
function arrAttrType(t, attr) {
  switch (attr) {
    case "T": return t;
    case "shape": return tTup(t.d === 2 ? [T.int, T.int] : [T.int]);
    case "size": case "ndim": return T.int;
  }
  return T.unk;
}
function arrSubType(bt, ix, n, c) {
  let d = bt.d;
  const items = ix.type === "Tuple" ? ix.elts : [ix];
  if (!d && ix.type === "Tuple") { d = 2; if (!c.frozen) refine(n.value, tArr(2, bt.e), c); }
  if (!d) d = 1;
  let kept = Math.max(0, d - items.length);
  for (const it of items.slice(0, d)) {
    if (it.type === "Slice") { [it.lower, it.upper, it.step].forEach(x => x && typeOf(x, c)); kept++; continue; }
    const t = typeOf(it, c);
    if (it.type === "NoneLit") { kept++; continue; }
    if (t.k === "arr" && t.e.k === "bool" && t.d === 2 && items.length === 1) return tArr(1, bt.e);
    if (t.k === "arr" || t.k === "list") kept++;
    else backfill(it, T.int, c);
  }
  return kept ? tArr(Math.min(2, kept), bt.e) : bt.e;
}
const ARR_HINT_ATTRS = new Set(["shape", "T", "ndim", "dtype"]);
const ARR_HINT_METHODS = new Set(["dot", "reshape", "flatten", "ravel", "astype", "mean", "std", "var", "sum", "argmax", "argmin", "tolist", "transpose", "cumsum"]);
