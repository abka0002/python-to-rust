  // ───────────────────────── Rust generation: NumPy arrays on the ndarray crate ─────────────────────────
  const nd = (...names) => { names.forEach(x => M.uses.add("nd:" + x)); M.crates.set("ndarray", "0.17"); };
  const npHelp = name => { M.npHelpers.add(name); nd(); return "np::" + name; };
  const arrTy = t => { const d = t.d === 2 ? 2 : 1; nd("Array" + d); return `Array${d}<${rsType(t.e)}>`; };
  const strip = t => (t && t.k === "opt" ? t.e : t);
  const view = (code, t) => R(code, t, 14, "view");
  const useRandom = n => { M.needRandom = true; M.diag(n.line, "warn", "random numbers come from a small built-in generator, so the sequence differs from Python's even with the same seed"); };

  // an array as an operand of + - * / : arrays that live on are borrowed, temporaries are consumed
  const arrOp = (e, min) => (e.f === "temp" ? par(e, min) : e.f === "ref" ? (e.mutref ? "&*" + e.c : e.c) : "&" + par(e, P.unary));
  // an array handed to an ndarray method that takes a reference (dot, assign, Zip, …)
  const arrRef = e => (e.f === "ref" ? (e.mutref ? "&*" + e.c : e.c) : "&" + par(e, P.unary));
  // an array handed to a function: functions take read-only arrays as views (ArrayView1 / ArrayView2)
  const arrPass = e => (e.f === "view" ? e.c : `${par(e, 14)}.view()`);
  function toFloatArr(e) {
    if (e.t.k !== "arr" || e.t.e.k === "float") return e;
    return R(`${par(e, 14)}.mapv(|v| ${e.t.e.k === "bool" ? "if v { 1.0 } else { 0.0 }" : "v as f64"})`, tArr(e.t.d, T.float), 14, "temp");
  }
  // `bare` = the literal is bound by a `let` that carries the type; otherwise its first number says what the elements are
  function arrayLit(node, c, e, bare) {
    let first = !bare && e.k !== "bool";
    const leaf = x => {
      const r = coerce(ex(x, c), e);
      if (!first) return r.c;
      first = false;
      return r.lit && /^-?[\d_.]+$/.test(r.c) ? r.c + (e.k === "float" ? "_f64" : "_i64") : r.c;
    };
    const item = x => (x.type === "List" || x.type === "Tuple" ? `[${x.elts.map(item).join(", ")}]` : leaf(x));
    nd("array");
    return `array![${node.elts.map(item).join(", ")}]`;
  }
  const literalGrid = (node, c) => (node.type === "List" || node.type === "Tuple") && node.elts.length > 0 &&
    (node.elts.every(x => !["List", "Tuple"].includes(x.type) && isNum(strip(typeOf(x, c)))) ||
      node.elts.every(x => ["List", "Tuple"].includes(x.type) && x.elts.length === node.elts[0].elts.length && x.elts.every(y => isNum(strip(typeOf(y, c))))));
  // anything list-like turned into an array value
  function asArr(e, node, c) {
    if (e.t.k === "opt") e = unwrapR(e);
    if (e.t.k === "arr") return e;
    const t = arrFromValue(e.t);
    if (node && literalGrid(node, c)) return R(arrayLit(node, c, t.e), t, 14, "temp");
    if (node && isComp(node)) { nd("Array1"); return R(`${compIter(node, c).iter}.collect::<Array1<_>>()`, t, 14, "temp"); }
    if (e.t.k === "tuple") { nd("array"); return R(`array![${e.t.items.map((_, i) => `${par(e, 14)}.${i}`).join(", ")}]`, t, 14, "temp"); }
    if (e.t.k !== "list") return e;
    const el = e.t.e;
    if (el.k === "list") return R(`${npHelp("from_rows")}(${borrowed(e)})`, t, 14, "temp");
    if (el.k === "tuple") return R(`${npHelp("from_rows")}(&${par(e, 14)}.iter().map(|r| vec![${el.items.map((_, i) => "r." + i).join(", ")}]).collect::<Vec<_>>())`, t, 14, "temp");
    if (el.k === "arr") return R(`${npHelp("stack_rows")}(${e.f === "ref" ? e.c : "&" + par(e, P.unary)})`, t, 14, "temp");
    nd("Array1");
    return R(`Array1::from(${owned(e).c})`, t, 14, "temp");
  }

  // ── arithmetic ──
  function dotExpr(a, b, n) {
    const rt = dotDims(a.t, b.t);
    if (a.t.k !== "arr" || b.t.k !== "arr") {
      const p = P.mul, x = a.t.k === "arr" ? arrOp(a, p) : par(a, p), y = b.t.k === "arr" ? arrOp(b, p + 0.5) : par(b, p + 0.5);
      return R(`${x} * ${y}`, rt, p, isCopy(rt) ? "val" : "temp");
    }
    if (a.t.e.k !== b.t.e.k) { a = toFloatArr(a); b = toFloatArr(b); }
    return R(`${par(a, 14)}.dot(${arrRef(b)})`, rt, 14, isCopy(rt) ? "val" : "temp");
  }
  function arrBin(n, c) {
    const op = n.op;
    let a = ex(n.left, c), b = ex(n.right, c);
    if (a.t.k === "opt") a = unwrapR(a);
    if (b.t.k === "opt") b = unwrapR(b);
    if (a.t.k === "list" || a.t.k === "tuple") a = asArr(a, n.left, c);
    if (b.t.k === "list" || b.t.k === "tuple") b = asArr(b, n.right, c);
    if (op === "@") return dotExpr(a, b, n);
    const rt = arrBinType(op, a.t, b.t), e = rt.e;
    const aArr = a.t.k === "arr", bArr = b.t.k === "arr";
    const fix = x => (x.t.k === "arr" ? (e.k === "float" ? toFloatArr(x) : x) : e.k === "float" ? toFloat(x) : x.t.k === "bool" ? R(`${par(x, P.unary)} as i64`, T.int, P.cast) : x);
    a = fix(a); b = fix(b);
    const operand = (x, min) => (x.t.k === "arr" ? arrOp(x, min) : par(x, min));
    const out = code => R(code, rt, 14, "temp");
    switch (op) {
      case "+": case "-": case "*": case "/": {
        const p = op === "+" || op === "-" ? P.add : P.mul;
        return R(`${operand(a, p)} ${op} ${operand(b, p + 0.5)}`, rt, p, "temp");
      }
      case "&": case "|": case "^": {
        const p = op === "&" ? P.band : op === "|" ? P.bor : P.bxor;
        return R(`${operand(a, p)} ${op} ${operand(b, p + 0.5)}`, rt, p, "temp");
      }
      case "**":
        if (aArr && !bArr) {
          if (b.lit === "float" && !b.neg && Number(b.c) === 0.5) return out(`${par(a, 14)}.mapv(f64::sqrt)`);
          if (b.lit && e.k === "int") return out(`${par(a, 14)}.mapv(|v| v.pow(${b.c}))`);
          if ((b.t.k === "int" || n.right.type === "Num") && /^-?\d+(\.0)?$/.test(b.c)) return out(`${par(a, 14)}.mapv(|v| v.powi(${b.c.replace(/\.0$/, "")}))`);
          return out(`${par(a, 14)}.mapv(|v| v.powf(${b.c}))`);
        }
        if (!aArr && bArr) return out(`${par(b, 14)}.mapv(|v| ${recv(a)}.powf(v))`);
        nd("Zip");
        return out(`Zip::from(${arrRef(a)}).and(${arrRef(b)}).map_collect(|&x, &y| x.powf(y))`);
      case "//":
        if (e.k === "float") return out(`(${operand(a, P.mul)} / ${operand(b, P.mul + 0.5)}).mapv(f64::floor)`);
        if (aArr && !bArr) return out(`${par(a, 14)}.mapv(|v| v.div_euclid(${b.c}))`);
        break;
      case "%":
        if (aArr && !bArr) return out(`${par(a, 14)}.mapv(|v| v.rem_euclid(${b.c}))`);
        if (aArr && bArr) { nd("Zip"); return out(`Zip::from(${arrRef(a)}).and(${arrRef(b)}).map_collect(|&x, &y| x.rem_euclid(y))`); }
        break;
    }
    return todo(n.line, `operator ${op} on arrays`);
  }
  function arrCmp(op, a, b) {
    const aArr = a.t.k === "arr", bArr = b.t.k === "arr";
    const rt = tArr(Math.max(aArr ? a.t.d : 0, bArr ? b.t.d : 0) || 1, T.bool);
    const elem = x => (x.t.k === "arr" ? x.t.e : x.t);
    const fl = elem(a).k === "float" || elem(b).k === "float";
    const cast = (x, v) => (fl && elem(x).k !== "float" ? `(${v} as f64)` : v);
    if (aArr && bArr) { nd("Zip"); return R(`Zip::from(${arrRef(a)}).and(${arrRef(b)}).map_collect(|&x, &y| ${cast(a, "x")} ${op} ${cast(b, "y")})`, rt, 14, "temp"); }
    if (aArr) return R(`${par(a, 14)}.mapv(|v| ${cast(a, "v")} ${op} ${par(fl ? toFloat(b) : b, P.cmp + 1)})`, rt, 14, "temp");
    return R(`${par(b, 14)}.mapv(|v| ${par(fl ? toFloat(a) : a, P.cmp + 1)} ${op} ${cast(b, "v")})`, rt, 14, "temp");
  }
  function arrUnary(op, e, n) {
    if (op === "+") return e;
    if (op === "-") return R("-" + arrOp(e, P.unary), e.t, P.unary, "temp");
    if (op === "~") return R("!" + arrOp(e, P.unary), e.t, P.unary, "temp");
    return todo(n.line, `'${op}' on an array`);
  }

  // ── indexing ──
  const uiRead = (node, c, lenCode) => {
    const k = negLit(node);
    if (k !== null) return `${lenCode} - ${k}`;
    let e = ex(node, c);
    if (e.t.k === "opt") e = unwrapR(e);
    return toUsize(e);
  };
  function sliceArg(node, c) {
    const b = x => { if (!x) return ""; const k = negLit(x); if (k !== null) return "-" + k; const e = ex(x, c); return e.lit === "int" ? e.c : uOf(e) ? uOf(e).c : `${par(e, P.unary)} as isize`; };
    if (node.type !== "Slice") return b(node);
    const step = node.step ? ";" + b(node.step) : "";
    return `${b(node.lower)}..${b(node.upper)}${step}`;
  }
  const isFull = s => s.type === "Slice" && !s.lower && !s.upper && !s.step;
  function indexKinds(items, c) {
    return items.map(it => {
      if (it.type === "Slice") return "slice";
      const tt = strip(typeOf(it, c));
      if (tt.k === "arr" || tt.k === "list") return (tt.e || T.unk).k === "bool" ? "mask" : "fancy";
      return it.type === "NoneLit" || tt.k === "none" ? "new" : "int";
    });
  }
  const idxArr = (node, c) => { const e = asArr(ex(node, c), node, c); return arrPass(e); };
  function arrSub(n, o, c) {
    const ui = uiRead;
    const t = o.t, d = t.d === 2 || (!t.d && n.index.type === "Tuple") ? 2 : 1, base = par(o, 14), ix = n.index;
    const items = ix.type === "Tuple" ? ix.elts : [ix], kinds = indexKinds(items, c);
    if (!t.d) M.diag(n.line, "warn", "could not tell how many dimensions this array has; it is treated as " + (d === 2 ? "2-D" : "1-D"));
    if (d === 1 && items.length === 1) {
      switch (kinds[0]) {
        case "int": return R(`${base}[${ui(items[0], c, base + ".len()")}]`, t.e);
        case "slice": nd("s"); return view(`${base}.slice(s![${sliceArg(items[0], c)}])`, tArr(1, t.e));
        case "mask": return R(`${npHelp("mask")}(${arrPass(o)}, ${idxArr(items[0], c)})`, tArr(1, t.e), 14, "temp");
        case "fancy": return R(`${npHelp("take")}(${arrPass(o)}, ${idxArr(items[0], c)})`, tArr(1, t.e), 14, "temp");
      }
    }
    if (d === 2 && items.length === 1) {
      switch (kinds[0]) {
        case "int": return view(`${base}.row(${ui(items[0], c, base + ".nrows()")})`, tArr(1, t.e));
        case "slice": nd("s"); return view(`${base}.slice(s![${sliceArg(items[0], c)}, ..])`, tArr(2, t.e));
        case "mask":
          if (strip(typeOf(items[0], c)).d === 2) return R(`${npHelp("mask_all")}(${arrPass(o)}, ${idxArr(items[0], c)})`, tArr(1, t.e), 14, "temp");
          return R(`${npHelp("mask_rows")}(${arrPass(o)}, ${idxArr(items[0], c)})`, tArr(2, t.e), 14, "temp");
        case "fancy": return R(`${npHelp("take_rows")}(${arrPass(o)}, ${idxArr(items[0], c)})`, tArr(2, t.e), 14, "temp");
      }
    }
    if (d === 2 && items.length === 2) {
      const [k0, k1] = kinds;
      if (k0 === "int" && k1 === "int") return R(`${base}[[${ui(items[0], c, base + ".nrows()")}, ${ui(items[1], c, base + ".ncols()")}]]`, t.e);
      if (k0 === "int" && isFull(items[1])) return view(`${base}.row(${ui(items[0], c, base + ".nrows()")})`, tArr(1, t.e));
      if (isFull(items[0]) && k1 === "int") return view(`${base}.column(${ui(items[1], c, base + ".ncols()")})`, tArr(1, t.e));
      if (k0 === "mask" && isFull(items[1])) return R(`${npHelp("mask_rows")}(${arrPass(o)}, ${idxArr(items[0], c)})`, tArr(2, t.e), 14, "temp");
      if (k0 === "fancy" && isFull(items[1])) return R(`${npHelp("take_rows")}(${arrPass(o)}, ${idxArr(items[0], c)})`, tArr(2, t.e), 14, "temp");
      if ((k0 === "mask" || k0 === "fancy") && k1 === "int") {
        const rows = R(`${npHelp(k0 === "mask" ? "mask_rows" : "take_rows")}(${arrPass(o)}, ${idxArr(items[0], c)})`, tArr(2, t.e), 14, "temp");
        return R(`${rows.c}.column(${ui(items[1], c, base + ".ncols()")}).to_owned()`, tArr(1, t.e), 14, "temp");
      }
      if ((k0 === "int" || k0 === "slice") && (k1 === "int" || k1 === "slice")) {
        nd("s");
        return view(`${base}.slice(s![${sliceArg(items[0], c)}, ${sliceArg(items[1], c)}])`, tArr((k0 === "slice") + (k1 === "slice"), t.e));
      }
      if ((k0 === "slice" || k0 === "int") && k1 === "new" && d === 2) return todo(n.line, "np.newaxis on a 2-D array");
    }
    if (d === 1 && items.length === 2 && kinds.includes("new") && kinds.includes("slice")) {
      nd("Axis");
      return R(`${owned(o).c}.insert_axis(Axis(${kinds[0] === "new" ? 0 : 1}))`, tArr(2, t.e), 14, "temp");
    }
    return todo(n.line, "this kind of array indexing");
  }
  // where an assignment into an array lands: one element, a mutable view, or the masked elements
  function arrTarget(tg, c) {
    const o = placeMut(tg.value, c), t = o.t, d = t.d === 2 || (!t.d && tg.index.type === "Tuple") ? 2 : 1, base = par(o, 14);
    const items = tg.index.type === "Tuple" ? tg.index.elts : [tg.index], kinds = indexKinds(items, c);
    const mutRef = o.f === "ref" ? "&mut *" + o.c : "&mut " + par(o, P.unary);
    // `a[a.len() - 1] = …` does not pass the borrow checker, so an index counted from the end gets its own `let`
    const ui = (node, cc, lenCode) => {
      const k = negLit(node);
      if (k === null) return uiRead(node, cc, lenCode);
      let name = k === 1 ? "last" : "from_end";
      while (c.vars.has(name) || c.usedTmp.has(name)) name += "_";
      c.usedTmp.add(name);
      line(c, `let ${name} = ${lenCode} - ${k};`);
      return name;
    };
    if (d === 1 && items.length === 1) {
      if (kinds[0] === "int") return { kind: "elem", code: `${base}[${ui(items[0], c, base + ".len()")}]`, t };
      if (kinds[0] === "slice") { nd("s"); return { kind: "view", code: `${base}.slice_mut(s![${sliceArg(items[0], c)}])`, t }; }
      if (kinds[0] === "mask") return { kind: "mask", code: mutRef, base, maskNode: items[0], t };
    }
    if (d === 2 && items.length === 1) {
      if (kinds[0] === "int") return { kind: "view", code: `${base}.row_mut(${ui(items[0], c, base + ".nrows()")})`, t };
      if (kinds[0] === "slice") { nd("s"); return { kind: "view", code: `${base}.slice_mut(s![${sliceArg(items[0], c)}, ..])`, t }; }
      if (kinds[0] === "mask" && strip(typeOf(items[0], c)).d === 2) return { kind: "mask", code: mutRef, base, maskNode: items[0], t };
    }
    if (d === 2 && items.length === 2) {
      const [k0, k1] = kinds;
      if (k0 === "int" && k1 === "int") return { kind: "elem", code: `${base}[[${ui(items[0], c, base + ".nrows()")}, ${ui(items[1], c, base + ".ncols()")}]]`, t };
      if (k0 === "int" && isFull(items[1])) return { kind: "view", code: `${base}.row_mut(${ui(items[0], c, base + ".nrows()")})`, t };
      if (isFull(items[0]) && k1 === "int") return { kind: "view", code: `${base}.column_mut(${ui(items[1], c, base + ".ncols()")})`, t };
      if ((k0 === "int" || k0 === "slice") && (k1 === "int" || k1 === "slice")) { nd("s"); return { kind: "view", code: `${base}.slice_mut(s![${sliceArg(items[0], c)}, ${sliceArg(items[1], c)}])`, t }; }
    }
    return null;
  }
  // `a[mask] = v` / `a[mask] += v`: one pass over the array; `update` builds the new value from the old one
  function maskedUpdate(tgt, tg, c, update) {
    const mn = tgt.maskNode, e = tgt.t.e;
    if (mn.type === "Compare" && mn.ops.length === 1 && sameNode(mn.left, tg.value) && !["in", "not in", "is", "is not"].includes(mn.ops[0])) {
      let rhs = ex(mn.comparators[0], c);
      if (rhs.t.k === "opt") rhs = unwrapR(rhs);
      if (isNum(rhs.t)) {
        // the mask tests the array itself, as in a[a > 1] = 0
        line(c, `${tgt.base}.mapv_inplace(|v| if v ${mn.ops[0]} ${par(coerce(rhs, e), P.cmp + 1)} { ${update("v")} } else { v });`);
        return;
      }
    }
    const m = asArr(ex(mn, c), mn, c);
    let ref = arrRef(m);
    if (mn.type !== "Name") {
      let name = "mask";
      while (c.vars.has(name) || c.usedTmp.has(name)) name += "_";
      c.usedTmp.add(name);
      line(c, `let ${name} = ${owned(m).c};`);
      ref = "&" + name;
    }
    nd("Zip");
    line(c, `Zip::from(${tgt.code}).and(${ref}).for_each(|x, &keep| {`);
    c.ind++; line(c, "if keep {"); c.ind++; line(c, update.aug ? `*x ${update.aug} ${update.delta};` : `*x = ${update("*x")};`); c.ind--; line(c, "}"); c.ind--;
    line(c, "});");
  }
  function arrAssign(tg, valueNode, s, c) {
    const tgt = arrTarget(tg, c);
    if (!tgt) return unsupported(s, c, "this kind of assignment into an array");
    let v = ex(valueNode, c);
    if (v.t.k === "opt") v = unwrapR(v);
    const e = tgt.t.e, scalar = v.t.k !== "arr" && v.t.k !== "list" && v.t.k !== "tuple";
    const sv = () => coerce(v, e).c;
    const av = () => { let a = asArr(v, valueNode, c); if (e.k === "float") a = toFloatArr(a); return arrRef(a); };
    if (tgt.kind === "elem") { line(c, `${tgt.code} = ${sv()};`); return; }
    if (tgt.kind === "view") { line(c, scalar ? `${tgt.code}.fill(${sv()});` : `${tgt.code}.assign(${av()});`); return; }
    if (!scalar) return unsupported(s, c, "assigning an array through a boolean mask");
    const val = sv();
    maskedUpdate(tgt, tg, c, () => val);
  }
  function arrAug(s, c) {
    const tg = s.target, op = s.op;
    let v = ex(s.value, c);
    if (v.t.k === "opt") v = unwrapR(v);
    if (v.t.k === "list" || v.t.k === "tuple") v = asArr(v, s.value, c);
    const plain = "+-*/".includes(op) && op.length === 1;
    if (tg.type === "Subscript" && strip(typeOf(tg.value, c)).k === "arr") {
      const tgt = arrTarget(tg, c);
      if (!tgt || !plain) return unsupported(s, c, `'${op}=' on this part of an array`);
      const e = tgt.t.e;
      if (tgt.kind === "elem") { line(c, `${tgt.code} ${op}= ${coerce(v, e).c};`); return; }
      if (tgt.kind === "view") {
        if (v.t.k === "arr") line(c, `${tgt.code}.zip_mut_with(${arrRef(e.k === "float" ? toFloatArr(v) : v)}, |x, &y| *x ${op}= y);`);
        else line(c, `${tgt.code}.mapv_inplace(|x| x ${op} ${par(coerce(v, e), P.mul + 0.5)});`);
        return;
      }
      if (v.t.k === "arr") return unsupported(s, c, "updating masked elements with an array");
      const delta = par(coerce(v, e), P.mul + 0.5), update = cur => `${cur} ${op} ${delta}`;
      update.aug = op + "=";
      update.delta = coerce(v, e).c;
      maskedUpdate(tgt, tg, c, update);
      return;
    }
    const o = placeMut(tg, c), e = o.t.e, lhs = o.f === "ref" ? "*" + o.c : o.c, base = par(o, 14);
    if (o.t.k !== "arr") return unsupported(s, c, `'${op}=' between these types`);
    if (op === "@") { line(c, `${lhs} = ${dotExpr(o, v, s).c};`); return; }
    if (plain) {
      const rhs = v.t.k === "arr" ? arrRef(e.k === "float" ? toFloatArr(v) : v) : coerce(v, e).c;
      line(c, `${lhs} ${op}= ${rhs};`);
      return;
    }
    if (op === "**" && v.t.k !== "arr") { line(c, `${base}.mapv_inplace(|x| x.${v.lit === "int" ? "powi" : "powf"}(${v.lit === "int" ? v.c : toFloat(v).c}));`); return; }
    if (op === "//" && v.t.k !== "arr") { line(c, `${base}.mapv_inplace(|x| (x / ${par(toFloat(v), P.mul + 0.5)}).floor());`); return; }
    if (op === "%" && v.t.k !== "arr") { line(c, `${base}.mapv_inplace(|x| x.rem_euclid(${coerce(v, e).c}));`); return; }
    unsupported(s, c, `'${op}=' on an array`);
  }
  function arrAttr(n, o, c) {
    const t = o.t, base = par(o, 14), d = t.d === 2 ? 2 : 1;
    switch (n.attr) {
      case "T": return d === 2 ? view(`${base}.t()`, t) : o;
      case "shape": {
        const parts = (d === 2 ? ["nrows", "ncols"] : ["len"]).map(f => R(`${base}.${f}() as i64`, T.int, P.cast));
        const r = R(`(${parts.map(p => p.c).join(", ")}${d === 2 ? "" : ","})`, tTup(parts.map(() => T.int)));
        r.tupleParts = parts;
        r.dimOf = d === 2 ? base : null;
        return r;
      }
      case "size": return R(`${base}.len() as i64`, T.int, P.cast);
      case "ndim": return R(String(d), T.int);
    }
    return todo(n.line, `array attribute .${n.attr}`);
  }
  function shapeDim(n, c) {
    // X.shape[k]
    const k = n.index.type === "Num" ? n.index.value : negLit(n.index) !== null ? -negLit(n.index) : null;
    if (k === null) return null;
    let o = ex(n.value.value, c);
    if (o.t.k === "opt") o = unwrapR(o);
    if (o.t.k !== "arr") return null;
    const d = o.t.d === 2 ? 2 : 1, base = par(o, 14), i = k < 0 ? d + k : k;
    if (d === 1) return i === 0 ? R(`${base}.len() as i64`, T.int, P.cast) : null;
    return i === 0 ? R(`${base}.nrows() as i64`, T.int, P.cast) : i === 1 ? R(`${base}.ncols() as i64`, T.int, P.cast) : null;
  }
  function arrSrc(e) {
    const base = par(e, 14), t = e.t;
    if (t.d === 2) { const code = `${base}.rows()`; return { iter: `${code}.into_iter()`, forExpr: code, desc: { t: tArr(1, t.e), m: "view" } }; }
    if (e.f === "temp") return { iter: `${base}.into_iter()`, forExpr: e.c, desc: D(t.e, "val") };
    return { iter: `${base}.iter().copied()`, byRef: `${base}.iter()`, forExpr: `${base}.iter()`, forDeref: true, desc: D(t.e, "val") };
  }

  // ── reductions, reshaping ──
  function axisOf(node, d, n) {
    if (!node || node.type === "NoneLit") return null;
    const k = node.type === "Num" ? node.value : negLit(node) !== null ? d - negLit(node) : null;
    if (k === null || k < 0 || k >= d) { M.diag(n.line, "error", "the axis must be a constant that fits the array"); M.stats.todos++; return 0; }
    return k;
  }
  function arrReduce(name, e, n, c, axisNode) {
    const t = e.t, base = par(e, 14), el = t.e, d = t.d === 2 ? 2 : 1, fl = el.k === "float";
    const rt = reduceType(name, t.d ? t : tArr(d, el), n, c, axisNode);
    let axis = axisOf(axisNode, d, n);
    if (t.d === 1 && axis === 0 && !kwOf(n, "keepdims")) axis = null; // a vector has one axis: reducing along it gives a single value
    const asF = fl ? base : par(toFloatArr(e), 14);
    const dd = kwOf(n, "ddof"), ddof = dd ? toFloat(ex(dd, c)).c : "0.0";
    const inf = name.endsWith("min") ? "INFINITY" : "NEG_INFINITY", pick = name.endsWith("min") ? "min" : "max";
    if (axis === null) {
      switch (name) {
        case "sum": return el.k === "bool" ? R(`${base}.iter().filter(|&&v| v).count() as i64`, T.int, P.cast) : R(`${base}.sum()`, el);
        case "prod": return R(`${base}.product()`, el);
        case "mean": case "average":
          return R(`${asF}.mean().unwrap()`, T.float);
        case "std": return R(`${asF}.std(${ddof})`, T.float);
        case "var": return R(`${asF}.var(${ddof})`, T.float);
        case "min": case "max":
          return fl ? R(`${base}.iter().copied().fold(f64::${inf}, f64::${pick})`, T.float) : R(`${base}.iter().copied().${pick}().unwrap()`, el);
        case "argmax": case "argmin": return R(`${npHelp(name)}(${base}.iter().copied())`, T.int);
        case "any": return R(`${base}.iter().any(|&v| ${el.k === "bool" ? "v" : fl ? "v != 0.0" : "v != 0"})`, T.bool);
        case "all": return R(`${base}.iter().all(|&v| ${el.k === "bool" ? "v" : fl ? "v != 0.0" : "v != 0"})`, T.bool);
        case "median": return R(`${npHelp("median")}(${asF}.iter().copied())`, T.float);
      }
      return todo(n.line, `${name}() of an array`);
    }
    nd("Axis");
    const ax = `Axis(${axis})`;
    let r = null;
    switch (name) {
      case "sum": r = `${base}.sum_axis(${ax})`; break;
      case "prod": r = `${base}.product_axis(${ax})`; break;
      case "mean": case "average": r = `${asF}.mean_axis(${ax}).unwrap()`; break;
      case "std": r = `${asF}.std_axis(${ax}, ${ddof})`; break;
      case "var": r = `${asF}.var_axis(${ax}, ${ddof})`; break;
      case "min": case "max": r = fl ? `${base}.fold_axis(${ax}, f64::${inf}, |&m, &v| m.${pick}(v))` : `${base}.fold_axis(${ax}, i64::${pick === "min" ? "MAX" : "MIN"}, |&m, &v| m.${pick}(v))`; break;
      case "argmax": case "argmin": nd("Array1"); r = `${base}.${axis === 1 ? "rows" : "columns"}().into_iter().map(|line| ${npHelp(name)}(line.iter().copied())).collect::<Array1<i64>>()`; break;
    }
    if (!r) return todo(n.line, `${name}() along an axis`);
    if (kwOf(n, "keepdims")) r += `.insert_axis(${ax})`;
    return R(r, rt, 14, "temp");
  }
  // np.sum / np.mean / … of a plain Python list
  function listReduce(name, e, n, c) {
    const base = par(e, 14), el = e.t.e || T.unk, fl = el.k === "float";
    switch (name) {
      case "sum": return R(`${base}.iter().sum::<${rsType(el)}>()`, el);
      case "mean": case "average": return R(`${base}.iter().${fl ? "sum::<f64>()" : "map(|&v| v as f64).sum::<f64>()"} / ${base}.len() as f64`, T.float, P.mul);
      case "min": case "max": return fl ? R(`${base}.iter().copied().fold(f64::${name === "min" ? "INFINITY" : "NEG_INFINITY"}, f64::${name})`, T.float) : R(`${base}.iter().copied().${name}().unwrap()`, el);
    }
    return arrReduce(name, asArr(e, null, c), n, c, null);
  }
  function arrFlatten(e) { nd("Array1"); return R(`Array1::from_iter(${par(e, 14)}.iter().copied())`, tArr(1, e.t.e), 14, "temp"); }
  function arrReshape(e, shape, n, c) {
    const dims = shape.map(x => (negLit(x) === 1 ? null : x));
    const src = e.t.d === 2 ? arrFlatten(e) : e, flat = () => (src === e ? owned(e).c : src.c);
    if (dims.length === 1) return e.t.d === 2 ? src : owned(e);
    if (dims.length !== 2) return todo(n.line, "reshape to more than two dimensions");
    nd("Axis");
    const one = x => x && x.type === "Num" && x.value === 1;
    if (dims[0] === null && one(dims[1])) return R(`${flat()}.insert_axis(Axis(1))`, tArr(2, e.t.e), 14, "temp");
    if (one(dims[0]) && dims[1] === null) return R(`${flat()}.insert_axis(Axis(0))`, tArr(2, e.t.e), 14, "temp");
    if (dims[0] === null && dims[1] === null) return todo(n.line, "reshape(-1, -1)");
    if (dims[0] === null || dims[1] === null) {
      const k = usz(dims[0] === null ? dims[1] : dims[0], c);
      const tup = dims[0] === null ? `(flat.len() / ${k.includes(" ") ? `(${k})` : k}, ${k})` : `(${k}, flat.len() / ${k.includes(" ") ? `(${k})` : k})`;
      return R(`{ let flat = ${flat()}; flat.into_shape_with_order(${tup}).unwrap() }`, tArr(2, e.t.e), P.low, "temp");
    }
    return R(`${flat()}.into_shape_with_order((${usz(dims[0], c)}, ${usz(dims[1], c)})).unwrap()`, tArr(2, e.t.e), 14, "temp");
  }
  const UF = { sqrt: "sqrt", exp: "exp", log: "ln", log2: "log2", log10: "log10", sin: "sin", cos: "cos", tan: "tan", tanh: "tanh", sinh: "sinh", cosh: "cosh", arcsin: "asin", arccos: "acos", arctan: "atan",
    abs: "abs", absolute: "abs", fabs: "abs", floor: "floor", ceil: "ceil", cbrt: "cbrt", log1p: "ln_1p", expm1: "exp_m1", trunc: "trunc", round: "round_ties_even", around: "round_ties_even", rint: "round_ties_even" };
  function npUfunc(name, e, n, c) {
    const isA = e.t.k === "arr", SIGN = "if v > 0.0 { 1.0 } else if v < 0.0 { -1.0 } else { 0.0 }";
    if (name === "square") return isA ? R(`${par(e, 14)}.mapv(|v| v * v)`, e.t, 14, "temp") : R(`${recv(e)}.${e.t.k === "int" ? "pow(2)" : "powi(2)"}`, e.t);
    if (name === "negative") return isA ? arrUnary("-", e, n) : R("-" + par(e, P.unary), e.t, P.unary);
    if (name === "reciprocal") return isA ? R(`1.0 / ${arrOp(toFloatArr(e), P.mul + 0.5)}`, tArr(e.t.d, T.float), P.mul, "temp") : R(`1.0 / ${par(toFloat(e), P.mul + 0.5)}`, T.float, P.mul);
    if (name === "sign") return isA ? R(`${par(toFloatArr(e), 14)}.mapv(|v| ${SIGN})`, tArr(e.t.d, T.float), 14, "temp") : R(`(|v: f64| ${SIGN})(${toFloat(e).c})`, T.float);
    if ((name === "round" || name === "around") && n.args[1] && n.args[1].type === "Num") {
      const k = "1" + "0".repeat(n.args[1].value) + ".0";
      M.notes.add("round");
      return isA ? R(`${par(toFloatArr(e), 14)}.mapv(|v| (v * ${k}).round() / ${k})`, tArr(e.t.d, T.float), 14, "temp") : R(`(${par(toFloat(e), P.mul)} * ${k}).round() / ${k}`, T.float, P.mul);
    }
    const m = UF[name];
    if (isA) {
      if (NP_KEEP_INT.has(name) && e.t.e.k === "int") return R(`${par(e, 14)}.mapv(i64::abs)`, e.t, 14, "temp");
      return R(`${par(toFloatArr(e), 14)}.mapv(f64::${m})`, tArr(e.t.d, T.float), 14, "temp");
    }
    if (NP_KEEP_INT.has(name) && e.t.k === "int") return R(`${recv(e)}.abs()`, T.int);
    return R(`${recv(toFloat(e))}.${m}()`, T.float);
  }

  // ── np.random ──
  function npRandom(name, n, c) {
    const A = n.args, kw = k => kwOf(n, k);
    const pos = (i, k, dflt) => { const node = (k && kw(k)) || A[i]; return node ? ex(node, c) : dflt ? R(dflt, T.float) : null; };
    const dimsOf = node => {
      if (!node || node.type === "NoneLit") return [];
      if (node.type === "Tuple" || node.type === "List") return node.elts.slice(0, 2).map(x => usz(x, c));
      const t = strip(typeOf(node, c));
      if (t.k === "tuple") { const e = ex(node, c); return t.items.slice(0, 2).map((_, i) => `${par(e, 14)}.${i} as usize`); }
      return [usz(node, c)];
    };
    const shaped = (dims, elem, e) => {
      if (!dims.length) return R(elem, e);
      nd("Array" + dims.length);
      return dims.length === 1 ? R(`Array1::from_shape_fn(${dims[0]}, |_| ${elem})`, tArr(1, e), 14, "temp") : R(`Array2::from_shape_fn((${dims[0]}, ${dims[1]}), |_| ${elem})`, tArr(2, e), 14, "temp");
    };
    useRandom(n);
    switch (name) {
      case "seed": return R(`random::seed(${A.length ? coerce(ex(A[0], c), T.int).c : "0"})`, T.none);
      case "default_rng": case "RandomState": case "Generator":
        M.diag(n.line, "info", "the generator object has no counterpart here: all random numbers come from one global generator");
        return R(A.length ? `random::seed(${coerce(ex(A[0], c), T.int).c})` : "()", T_RNG);
      case "rand": return shaped(A.slice(0, 2).map(x => usz(x, c)), "random::random()", T.float);
      case "randn": return shaped(A.slice(0, 2).map(x => usz(x, c)), "random::gauss(0.0, 1.0)", T.float);
      case "random": case "random_sample": case "sample": return shaped(dimsOf(kw("size") || A[0]), "random::random()", T.float);
      case "standard_normal": return shaped(dimsOf(kw("size") || A[0]), "random::gauss(0.0, 1.0)", T.float);
      case "normal": {
        const loc = pos(0, "loc", "0.0"), scale = pos(1, "scale", "1.0");
        return shaped(dimsOf(kw("size") || A[2]), `random::gauss(${toFloat(loc).c}, ${toFloat(scale).c})`, T.float);
      }
      case "uniform": {
        const lo = pos(0, "low", "0.0"), hi = pos(1, "high", "1.0");
        return shaped(dimsOf(kw("size") || A[2]), `random::uniform(${toFloat(lo).c}, ${toFloat(hi).c})`, T.float);
      }
      case "randint": case "integers": {
        const lo = pos(0, "low"), hi = pos(1, "high");
        if (!lo) break;
        const hiNode = kw("high") || A[1];
        const elem = hi && hiNode.type !== "NoneLit" ? `random::randint(${lo.c}, ${par(hi, P.add)} - 1)` : `random::randint(0, ${par(lo, P.add)} - 1)`;
        return shaped(dimsOf(kw("size") || A[2]), elem, T.int);
      }
      case "choice": {
        if (!A.length) break;
        const a = ex(A[0], c), t = strip(a.t), dims = dimsOf(kw("size") || A[1]);
        if (kw("replace") && !isTrue(kw("replace"))) M.diag(n.line, "warn", "choice(..., replace=False) is converted as sampling with replacement");
        if (t.k === "int") return shaped(dims, `random::randint(0, ${par(a, P.add)} - 1)`, T.int);
        if (t.k === "list") return shaped(dims, `random::choice(${borrowed(a)})`, t.e);
        if (t.k === "arr" && t.d !== 2) { const src = a.f === "place" || a.f === "ref" ? a : null; if (src) return shaped(dims, `${src.c}[random::randint(0, ${src.c}.len() as i64 - 1) as usize]`, t.e); }
        break;
      }
      case "permutation": {
        if (!A.length) break;
        const a = ex(A[0], c), t = strip(a.t);
        nd("Array1");
        if (t.k === "int") return R(`Array1::from(random::permutation(${a.c}))`, tArr(1, T.int), 14, "temp");
        if (t.k === "arr" && t.d !== 2) return R(`${npHelp("take")}(${arrPass(a)}, &Array1::from(random::permutation(${par(a, 14)}.len() as i64)))`, t, 14, "temp");
        break;
      }
      case "shuffle": {
        if (!A.length) break;
        const t = strip(typeOf(A[0], c)), o = placeMut(A[0], c);
        if (t.k === "list") return R(`random::shuffle(${o.f === "ref" ? o.c : "&mut " + par(o, P.unary)})`, T.none);
        if (t.k === "arr" && t.d !== 2) return R(`random::shuffle(${par(o, 14)}.as_slice_mut().unwrap())`, T.none);
        break;
      }
    }
    M.stats.todos++;
    M.diag(n.line, "error", `np.random.${name}() is not converted; a todo!() marks the spot`);
    return R(`todo!(${rsStr("np.random." + name)})`, T.unk);
  }

  // ── np.* functions ──
  function clipExpr(a, node, loNode, hiNode, c) {
    const val = x => { if (!x || x.type === "NoneLit") return null; const e = ex(x, c); return e.t.k === "opt" ? unwrapR(e) : e; };
    const lo = val(loNode), hi = val(hiNode);
    const isA = a.t.k === "arr" || a.t.k === "list", src = isA ? asArr(a, node, c) : a;
    const fl = isA ? src.t.e.k === "float" : src.t.k === "float", k = x => (fl ? toFloat(x).c : x.c);
    const body = v => (lo && hi ? `${v}.clamp(${k(lo)}, ${k(hi)})` : lo ? `${v}.max(${k(lo)})` : hi ? `${v}.min(${k(hi)})` : v);
    return isA ? R(`${par(src, 14)}.mapv(|v| ${body("v")})`, src.t, 14, "temp") : R(body(recv(src)), src.t);
  }
  function joinArrays(name, n, c) {
    const A = n.args, lst = A[0];
    if (!lst || (lst.type !== "List" && lst.type !== "Tuple")) return null;
    let parts = lst.elts.map(x => asArr(ex(x, c), x, c));
    if (!parts.length || parts.some(p => p.t.k !== "arr")) return null;
    const rt0 = strip(typeOf(n, c)), rt = rt0.k === "arr" ? rt0 : tArr(1, T.float), d = Math.max(...parts.map(p => (p.t.d === 2 ? 2 : 1)));
    if (rt.e.k === "float") parts = parts.map(toFloatArr);
    const axNode = kwOf(n, "axis") || (name === "concatenate" || name === "stack" ? A[1] : null);
    let fn = "concatenate", axis = 0;
    if (name === "concatenate") axis = axNode ? axisOf(axNode, d, n) || 0 : 0;
    else if (name === "stack") { fn = "stack"; axis = axNode ? axisOf(axNode, d + 1, n) || 0 : 0; }
    else if (name === "vstack" || name === "row_stack") { if (d === 1) fn = "stack"; }
    else if (name === "hstack") axis = d === 2 ? 1 : 0;
    else if (name === "column_stack") { if (d === 1) { fn = "stack"; axis = 1; } else axis = 1; }
    if (parts.some(p => (p.t.d === 2 ? 2 : 1) !== d)) return null;
    nd(fn, "Axis");
    return R(`${fn}(Axis(${axis}), &[${parts.map(p => par(p, 14) + ".view()").join(", ")}]).unwrap()`, tArr(fn === "stack" ? 2 : d, rt.e), 14, "temp");
  }
  // an argument that should be an array but is something the converter cannot turn into one
  const NOT_ARRAY = {};
  function npCall(ci, n, c) {
    try { return npCallInner(ci, n, c); }
    catch (e) {
      if (e !== NOT_ARRAY) throw e;
      M.stats.todos++;
      M.diag(n.line, "error", `np.${ci.name}() is called with a value that is not a known array or list; a todo!() marks the spot`);
      return R(`todo!(${rsStr("np." + ci.name)})`, T.unk);
    }
  }
  function npCallInner(ci, n, c) {
    const name = ci.name, A = n.args;
    const arg = i => { let e = ex(A[i], c); if (e.t.k === "opt") e = unwrapR(e); return e; };
    const arrArg = i => { if (!A[i]) throw NOT_ARRAY; const a = asArr(arg(i), A[i], c); if (a.t.k !== "arr") throw NOT_ARRAY; return a; };
    const rt0 = strip(typeOf(n, c)), rt = rt0.k === "arr" ? rt0 : { k: rt0.k, e: T.float, d: 1, items: rt0.items };
    const fail = what => { M.stats.todos++; M.diag(n.line, "error", `${what || "np." + name + "()"} is not converted; a todo!() marks the spot`); return R(`todo!(${rsStr("np." + name)})`, T.unk); };
    const tmp = (code, t) => R(code, t || rt, 14, "temp");
    if (ci.mod === "numpy.random") return npRandom(name, n, c);
    if (ci.mod === "numpy.linalg") {
      if (!A.length) return fail();
      switch (name) {
        case "norm": {
          const a = toFloatArr(arrArg(0)), axNode = kwOf(n, "axis");
          if (A.length > 1 || kwOf(n, "ord")) return fail("np.linalg.norm() with ord");
          if (axNode && axNode.type !== "NoneLit") {
            const ax = axisOf(axNode, a.t.d === 2 ? 2 : 1, n);
            nd("Axis");
            return tmp(`${par(a, 14)}.mapv(|v| v * v).sum_axis(Axis(${ax})).mapv(f64::sqrt)`, tArr(1, T.float));
          }
          return R(`${par(a, 14)}.mapv(|v| v * v).sum().sqrt()`, T.float);
        }
        case "inv": return tmp(`${npHelp("inv")}(${arrPass(toFloatArr(arrArg(0)))})`, tArr(2, T.float));
        case "det": return R(`${npHelp("det")}(${arrPass(toFloatArr(arrArg(0)))})`, T.float);
        case "solve": {
          const b = arrArg(1);
          if (b.t.d === 2) return fail("np.linalg.solve() with a matrix on the right-hand side");
          return tmp(`${npHelp("solve")}(${arrPass(toFloatArr(arrArg(0)))}, ${arrPass(toFloatArr(b))})`, tArr(1, T.float));
        }
      }
      return fail(`np.linalg.${name}()`);
    }
    const dt = dtypeElem(kwOf(n, "dtype"));
    const elT = e => (e.k === "int" ? "i64" : e.k === "bool" ? "bool" : "f64");
    if (NP_UFUNC.has(name)) { if (!A.length) return fail(); const e = arg(0); return npUfunc(name, e.t.k === "list" || e.t.k === "tuple" ? asArr(e, A[0], c) : e, n, c); }
    if (NP_REDUCE.has(name)) {
      if (!A.length) return fail();
      const base = name.replace(/^a(?=min|max)/, "").replace(/^nan/, ""), e = arg(0), axis = kwOf(n, "axis") || A[1];
      if (e.t.k === "list" && (!axis || axis.type === "NoneLit")) return listReduce(base, e, n, c);
      const a = asArr(e, A[0], c);
      return a.t.k === "arr" ? arrReduce(base, a, n, c, axis) : fail();
    }
    if (["add", "subtract", "multiply", "divide", "true_divide", "mod", "power"].includes(name) && A.length === 2) {
      const op = { add: "+", subtract: "-", multiply: "*", divide: "/", true_divide: "/", mod: "%", power: "**" }[name];
      return ex({ type: "BinOp", op, left: A[0], right: A[1], line: n.line }, c);
    }
    switch (name) {
      case "array": case "asarray": case "asanyarray": case "asfarray": {
        if (!A.length) return fail();
        const node = A[0], t0 = strip(typeOf(node, c));
        let r;
        if (literalGrid(node, c)) r = tmp(arrayLit(node, c, rt.e, c.typedLit === n), rt);
        else if ((node.type === "List" || node.type === "Tuple") && node.elts.length && node.elts.every(x => strip(typeOf(x, c)).k === "arr")) {
          nd("stack", "Axis");
          r = tmp(`stack(Axis(0), &[${node.elts.map(x => par(ex(x, c), 14) + ".view()").join(", ")}]).unwrap()`, rt);
        } else if (t0.k === "arr") r = owned(arg(0));
        else r = asArr(arg(0), node, c);
        if (r.t.k !== "arr") return fail("np.array() of this value");
        return rt.e.k === "float" ? toFloatArr(r) : r;
      }
      case "zeros": case "ones": case "empty": case "full": {
        if (!A.length) return fail();
        const sh = A[0], e = rt.e, fill = name === "full" ? coerce(arg(1), e).c : null;
        const ctor = name === "ones" ? "ones" : name === "full" ? "from_elem" : "zeros";
        const tail = dims => (fill ? `(${dims}, ${fill})` : `(${dims})`);
        const st = strip(typeOf(sh, c));
        if (sh.type === "Tuple" || sh.type === "List") {
          if (sh.elts.length === 1) { nd("Array1"); return tmp(`Array1::<${elT(e)}>::${ctor}${tail(usz(sh.elts[0], c))}`, tArr(1, e)); }
          if (sh.elts.length === 2) { nd("Array2"); return tmp(`Array2::<${elT(e)}>::${ctor}${tail(`(${usz(sh.elts[0], c)}, ${usz(sh.elts[1], c)})`)}`, tArr(2, e)); }
          return fail(`np.${name}() with more than two dimensions`);
        }
        if (st.k === "tuple" && st.items.length === 2) { nd("Array2"); const s = ex(sh, c); return tmp(`Array2::<${elT(e)}>::${ctor}${tail(`(${par(s, 14)}.0 as usize, ${par(s, 14)}.1 as usize)`)}`, tArr(2, e)); }
        nd("Array1");
        return tmp(`Array1::<${elT(e)}>::${ctor}${tail(usz(sh, c))}`, tArr(1, e));
      }
      case "zeros_like": case "ones_like": case "empty_like": case "full_like": {
        const a = arrArg(0);
        if (a.t.k !== "arr") return fail();
        const d = a.t.d === 2 ? 2 : 1, e = rt.e;
        nd("Array" + d);
        if (name === "full_like") return tmp(`Array${d}::from_elem(${par(a, 14)}.raw_dim(), ${coerce(arg(1), e).c})`, tArr(d, e));
        return tmp(`Array${d}::<${elT(e)}>::${name === "ones_like" ? "ones" : "zeros"}(${par(a, 14)}.raw_dim())`, tArr(d, e));
      }
      case "copy": return owned(arrArg(0));
      case "eye": case "identity": nd("Array2"); return tmp(`Array2::<f64>::eye(${usz(A[0], c)})`, tArr(2, T.float));
      case "triu": case "tril": {
        const a = arrArg(0), kn = A[1] || kwOf(n, "k");
        if (a.t.k !== "arr" || a.t.d !== 2) return fail(`np.${name}() of something that is not a 2-D array`);
        return tmp(`${npHelp(name)}(${arrPass(a)}, ${kn ? coerce(ex(kn, c), T.int).c : "0"})`, a.t);
      }
      case "diag": {
        const a = arrArg(0);
        if (a.t.d === 2) return tmp(`${par(a, 14)}.diag().to_owned()`, tArr(1, a.t.e));
        nd("Array2");
        return tmp(`Array2::from_diag(${arrRef(a)})`, tArr(2, a.t.e));
      }
      case "arange": {
        nd("Array1");
        const xs = A.map((_, i) => arg(i));
        if (rt.e.k === "int") return tmp(`Array1::from_iter(${rangeCode(A, c).code})`, tArr(1, T.int));
        const f = xs.map(x => toFloat(x).c);
        return tmp(`Array1::<f64>::range(${f.length === 1 ? "0.0, " + f[0] : f[0] + ", " + f[1]}, ${f[2] || "1.0"})`, tArr(1, T.float));
      }
      case "linspace": {
        nd("Array1");
        if (kwOf(n, "endpoint")) return fail("np.linspace() with endpoint=");
        const num = kwOf(n, "num") || A[2];
        return tmp(`Array1::<f64>::linspace(${toFloat(arg(0)).c}, ${toFloat(arg(1)).c}, ${num ? usz(num, c) : "50"})`, tArr(1, T.float));
      }
      case "maximum": case "minimum": case "fmax": case "fmin": {
        const f = name.includes("max") ? "max" : "min";
        let a = arg(0), b = arg(1);
        if (a.t.k === "list") a = asArr(a, A[0], c);
        if (b.t.k === "list") b = asArr(b, A[1], c);
        const aA = a.t.k === "arr", bA = b.t.k === "arr", fl = rt.k === "arr" ? rt.e.k === "float" : rt.k === "float";
        const sc = x => (fl ? toFloat(x) : x), ar = x => (fl ? toFloatArr(x) : x);
        if (!aA && !bA) return R(`${recv(sc(a))}.${f}(${sc(b).c})`, rt);
        if (aA && bA) { nd("Zip"); return tmp(`Zip::from(${arrRef(ar(a))}).and(${arrRef(ar(b))}).map_collect(|&x, &y| x.${f}(y))`); }
        const [arr, s] = aA ? [a, b] : [b, a];
        return tmp(`${par(ar(arr), 14)}.mapv(|v| v.${f}(${sc(s).c}))`);
      }
      case "clip": return clipExpr(arg(0), A[0], kwOf(n, "a_min") || kwOf(n, "min") || A[1], kwOf(n, "a_max") || kwOf(n, "max") || A[2], c);
      case "where": {
        if (A.length === 3 && typeOf(A[0], c).k === "bool") {
          const x = arg(1), y = arg(2);
          if (isNum(x.t) && isNum(y.t)) { const t = unify(x.t, y.t); return R(`if ${ex(A[0], c).c} { ${coerce(x, t).c} } else { ${coerce(y, t).c} }`, t, P.low); }
        }
        const cond = arrArg(0);
        if (cond.t.k !== "arr") return fail();
        if (A.length === 1) {
          nd("Array1");
          const part = R(`${par(cond, 14)}.iter().enumerate().filter(|(_, &keep)| keep).map(|(i, _)| i as i64).collect::<Array1<i64>>()`, tArr(1, T.int), 14, "temp");
          const r = R(`(${part.c},)`, tTup([part.t]), 14, "temp");
          r.tupleParts = [part];
          return r;
        }
        if (A.length !== 3) return fail();
        let x = arg(1), y = arg(2);
        const e = rt.e, xa = x.t.k === "arr", ya = y.t.k === "arr";
        const sc = v => coerce(v, e).c, ar = v => arrRef(e.k === "float" ? toFloatArr(v) : v);
        if (!xa && !ya) {
          const cn = A[0];
          if (cn.type === "Compare" && cn.ops.length === 1 && !["in", "not in", "is", "is not"].includes(cn.ops[0])) {
            const lt = strip(typeOf(cn.left, c)), rt2 = strip(typeOf(cn.comparators[0], c));
            if (lt.k === "arr" && isNum(rt2)) {
              const src = ex(cn.left, c), rhs = ex(cn.comparators[0], c);
              return tmp(`${par(src, 14)}.mapv(|v| if v ${cn.ops[0]} ${par(coerce(rhs, lt.e), P.cmp + 1)} { ${sc(x)} } else { ${sc(y)} })`);
            }
          }
          return tmp(`${par(cond, 14)}.mapv(|keep| if keep { ${sc(x)} } else { ${sc(y)} })`);
        }
        nd("Zip");
        if (xa && ya) return tmp(`Zip::from(${arrRef(cond)}).and(${ar(x)}).and(${ar(y)}).map_collect(|&keep, &a, &b| if keep { a } else { b })`);
        return xa ? tmp(`Zip::from(${arrRef(cond)}).and(${ar(x)}).map_collect(|&keep, &a| if keep { a } else { ${sc(y)} })`)
          : tmp(`Zip::from(${arrRef(cond)}).and(${ar(y)}).map_collect(|&keep, &b| if keep { ${sc(x)} } else { b })`);
      }
      case "dot": case "matmul": case "inner": case "vdot": {
        if (A.length !== 2) return fail();
        const a = arg(0), b = arg(1);
        return dotExpr(a.t.k === "list" ? asArr(a, A[0], c) : a, b.t.k === "list" ? asArr(b, A[1], c) : b, n);
      }
      case "outer": return tmp(`${npHelp("outer")}(${arrPass(toFloatArr(arrArg(0)))}, ${arrPass(toFloatArr(arrArg(1)))})`, tArr(2, T.float));
      case "trace": { const a = arrArg(0); return R(`${par(a, 14)}.diag().sum()`, a.t.e); }
      case "transpose": { const a = arrArg(0); return a.t.d === 2 ? view(`${par(a, 14)}.t()`, a.t) : a; }
      case "reshape": {
        const a = arrArg(0), sh = A[1];
        if (!sh) return fail();
        return arrReshape(a, sh.type === "Tuple" || sh.type === "List" ? sh.elts : [sh], n, c);
      }
      case "ravel": case "flatten": return arrFlatten(arrArg(0));
      case "concatenate": case "vstack": case "hstack": case "stack": case "column_stack": case "row_stack": return joinArrays(name, n, c) || fail();
      case "append": {
        const a = arrArg(0), v = arg(1);
        nd("concatenate", "Axis");
        if (v.t.k === "arr" || v.t.k === "list") return tmp(`concatenate(Axis(0), &[${par(a, 14)}.view(), ${par(asArr(v, A[1], c), 14)}.view()]).unwrap()`, tArr(1, a.t.e));
        nd("array");
        return tmp(`concatenate(Axis(0), &[${par(a, 14)}.view(), array![${coerce(v, a.t.e).c}].view()]).unwrap()`, tArr(1, a.t.e));
      }
      case "sort": case "argsort": case "unique": case "cumsum": {
        const a = arrArg(0);
        if (a.t.k !== "arr" || a.t.d === 2) return fail(`np.${name}() of a 2-D array`);
        return tmp(`${npHelp(name)}(${par(a, 14)}.iter().copied())`, name === "argsort" ? tArr(1, T.int) : tArr(1, a.t.e));
      }
      case "diff": { const a = arrArg(0); if (a.t.d === 2) return fail(); return tmp(`${npHelp("diff")}(${arrPass(a)})`, tArr(1, a.t.e)); }
      case "flip": { const a = arrArg(0); if (a.t.d === 2) return fail(); nd("s"); return tmp(`${par(a, 14)}.slice(s![..;-1]).to_owned()`, a.t); }
      case "ptp": {
        // peak to peak: the largest value minus the smallest
        const a = arrArg(0);
        if (A.length > 1 || kwOf(n, "axis")) return fail("np.ptp() along an axis");
        const b = par(a, 14);
        return a.t.e.k === "float" ? R(`${b}.iter().copied().fold(f64::NEG_INFINITY, f64::max) - ${b}.iter().copied().fold(f64::INFINITY, f64::min)`, T.float, P.add)
          : R(`${b}.iter().copied().max().unwrap() - ${b}.iter().copied().min().unwrap()`, a.t.e, P.add);
      }
      case "isclose": {
        const tol = (kwName, i, dflt) => { const node = kwOf(n, kwName) || A[i]; return node ? toFloat(ex(node, c)).c : dflt; };
        const x = arg(0), y = arg(1);
        if (!isNum(x.t) || !isNum(y.t)) return fail("np.isclose() of arrays (np.allclose() is converted)");
        const xf = toFloat(x), yf = toFloat(y);
        return R(`f64::abs(${xf.c} - ${par(yf, P.add + 0.5)}) <= ${tol("atol", 3, "1e-8")} + ${tol("rtol", 2, "1e-5")} * f64::abs(${yf.c})`, T.bool, P.cmp);
      }
      case "allclose": {
        const tol = (kwName, i, dflt) => { const node = kwOf(n, kwName) || A[i]; return node ? toFloat(ex(node, c)).c : dflt; };
        return R(`${npHelp("allclose")}(${par(toFloatArr(arrArg(0)), 14)}.iter(), ${par(toFloatArr(arrArg(1)), 14)}.iter(), ${tol("rtol", 2, "1e-5")}, ${tol("atol", 3, "1e-8")})`, T.bool);
      }
      case "array_equal": { const a = arrArg(0), b = arrArg(1); return R(`${par(derefd(a), P.cmp + 1)} == ${par(derefd(b), P.cmp + 1)}`, T.bool, P.cmp); }
      case "isnan": case "isinf": case "isfinite": {
        const f = { isnan: "is_nan", isinf: "is_infinite", isfinite: "is_finite" }[name], a = arg(0);
        return a.t.k === "arr" ? tmp(`${par(a, 14)}.mapv(f64::${f})`, tArr(a.t.d, T.bool)) : R(`${recv(toFloat(a))}.${f}()`, T.bool);
      }
      case "logical_not": { const a = arg(0); return a.t.k === "arr" ? arrUnary("~", a, n) : R("!" + par(a, P.unary), T.bool, P.unary); }
      case "logical_and": case "logical_or": return ex({ type: "BinOp", op: name === "logical_and" ? "&" : "|", left: A[0], right: A[1], line: n.line }, c);
      case "bincount": { const a = arrArg(0); return tmp(`${npHelp("bincount")}(${arrPass(a)})`, tArr(1, T.int)); }
      case "count_nonzero": { const a = arrArg(0); return R(`${par(a, 14)}.iter().filter(|&&v| ${a.t.e.k === "bool" ? "v" : a.t.e.k === "float" ? "v != 0.0" : "v != 0"}).count() as i64`, T.int, P.cast); }
      case "float64": case "float32": case "float_": case "double": return toFloat(arg(0));
      case "int64": case "int32": case "int_": case "intp": { const e = arg(0); return e.t.k === "int" ? e : R(`${par(e, P.unary)} as i64`, T.int, P.cast); }
    }
    return fail();
  }
  function arrMethod(ci, n, c) {
    const m = ci.name, A = n.args;
    const mut = m === "fill" || m === "sort";
    let o = mut ? placeMut(ci.recv, c) : ex(ci.recv, c);
    if (o.t.k === "opt") o = unwrapR(o);
    if (o.t.k !== "arr") return /^todo!/.test(o.c) ? o : todo(n.line, `.${m}() on a value that did not convert to an array`);
    const base = par(o, 14), t = o.t, d = t.d === 2 ? 2 : 1;
    const arg = i => { let e = ex(A[i], c); if (e.t.k === "opt") e = unwrapR(e); return e; };
    if (NP_REDUCE.has(m)) return arrReduce(m, o, n, c, kwOf(n, "axis") || A[0]);
    switch (m) {
      case "dot": { const b = arg(0); return dotExpr(o, b.t.k === "list" ? asArr(b, A[0], c) : b, n); }
      case "transpose": return d === 2 ? view(`${base}.t()`, t) : o;
      case "diagonal": return R(`${base}.diag().to_owned()`, tArr(1, t.e), 14, "temp");
      case "copy": return owned(o);
      case "reshape": return arrReshape(o, A.length === 1 && (A[0].type === "Tuple" || A[0].type === "List") ? A[0].elts : A, n, c);
      case "flatten": case "ravel": return d === 2 ? arrFlatten(o) : owned(o);
      case "astype": {
        const e = dtypeElem(A[0] || kwOf(n, "dtype")) || t.e;
        if (e.k === t.e.k) return owned(o);
        const body = e.k === "float" ? (t.e.k === "bool" ? "if v { 1.0 } else { 0.0 }" : "v as f64") : e.k === "int" ? (t.e.k === "bool" ? "i64::from(v)" : "v as i64") : t.e.k === "float" ? "v != 0.0" : "v != 0";
        // (x >= 0.5).astype(int): one pass over the array instead of a bool array in between
        const prev = t.e.k === "bool" ? /^(.*)\.mapv\(\|v\| ([^|{}]+)\)$/.exec(o.c) : null;
        if (prev && scanRust(prev[2]).depth.every(dp => dp >= 0) && !/[()]/.test(prev[2].replace(/\([^()]*\)/g, ""))) {
          const cnd = prev[2], one = e.k === "float" ? `if ${cnd} { 1.0 } else { 0.0 }` : e.k === "int" ? `i64::from(${cnd})` : null;
          if (one) return R(`${prev[1]}.mapv(|v| ${one})`, tArr(t.d, e), 14, "temp");
        }
        return R(`${base}.mapv(|v| ${body})`, tArr(t.d, e), 14, "temp");
      }
      case "tolist": return d === 2 ? R(`${base}.rows().into_iter().map(|row| row.to_vec()).collect::<Vec<_>>()`, tList(tList(t.e))) : R(`${base}.to_vec()`, tList(t.e));
      case "item": return R(`${base}.iter().next().copied().unwrap()`, t.e);
      case "fill": return R(`${base}.fill(${coerce(arg(0), t.e).c})`, T.none);
      case "sort": if (d === 2) break; return R(`{ let sorted = ${npHelp("sort")}(${base}.iter().copied()); ${base}.assign(&sorted); }`, T.none, P.low);
      case "argsort": if (d === 2) break; return R(`${npHelp("argsort")}(${base}.iter().copied())`, tArr(1, T.int), 14, "temp");
      case "cumsum": if (d === 2) break; return R(`${npHelp("cumsum")}(${base}.iter().copied())`, tArr(1, t.e), 14, "temp");
      case "round": return npUfunc("round", o, { args: [ci.recv, ...A], line: n.line }, c);
      case "clip": return clipExpr(o, ci.recv, kwOf(n, "min") || A[0], kwOf(n, "max") || A[1], c);
    }
    M.stats.todos++;
    M.diag(n.line, "error", `array method .${m}() is not converted; a todo!() marks the spot`);
    return R(`todo!(${rsStr("." + m + "()")})`, T.unk);
  }
  // Python built-ins applied to an array
  function arrBuiltin(name, n, c) {
    const A = n.args;
    if (!A.length) return null;
    const t0 = strip(typeOf(A[0], c));
    if (t0.k !== "arr") return null;
    const e = () => { const r = ex(A[0], c); return r.t.k === "opt" ? unwrapR(r) : r; };
    switch (name) {
      case "len": { const a = e(); return R(`${par(a, 14)}.${t0.d === 2 ? "nrows" : "len"}() as i64`, T.int, P.cast); }
      case "sum": if (A.length === 1 && t0.d !== 2) return arrReduce("sum", e(), n, c, null); break;
      case "min": case "max": if (A.length === 1 && t0.d !== 2 && !n.keywords.length) return arrReduce(name, e(), n, c, null); break;
      case "abs": return npUfunc("abs", e(), n, c);
      case "list": case "tuple": if (t0.d !== 2) return R(`${par(e(), 14)}.to_vec()`, tList(t0.e)); break;
    }
    return null;
  }
