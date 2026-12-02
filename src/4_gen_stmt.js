  // ───────────────────────── Rust generation: statements, items, module ─────────────────────────
  const line = (c, s) => c.out.push(s ? "    ".repeat(c.ind) + s : "");
  const numGrid = n => (n.type === "List" || n.type === "Tuple") && n.elts.length > 0 && n.elts.every(x => x.type === "Num" || (x.type === "UnaryOp" && x.op === "-" && x.operand.type === "Num") || numGrid(x));
  function ambiguous(n) {
    switch (n.type) {
      case "Num": return !n.isFloat;
      case "NoneLit": return true;
      case "UnaryOp": return n.op !== "not" && ambiguous(n.operand);
      case "BinOp": return n.op !== "/" && ambiguous(n.left) && ambiguous(n.right);
      case "List": case "Set": case "Tuple": return !n.elts.length || n.elts.some(ambiguous);
      case "Dict": return !n.keys.length || n.keys.some(ambiguous) || n.values.some(ambiguous);
      case "IfExp": return ambiguous(n.body) && ambiguous(n.orelse);
      case "Call": {
        const f = n.func.type === "Name" ? n.func.id : n.func.type === "Attribute" ? n.func.attr : "";
        if ((f === "array" || f === "asarray") && n.args.length && numGrid(n.args[0])) return true;
        return (["list", "dict", "set"].includes(f) && !n.args.length) || f === "defaultdict" || f === "Counter" || (f === "deque" && !n.args.length);
      }
      default: return false;
    }
  }
  // a trailing comment (`x = 1  # note`) was emitted in front of the statement; when the statement itself is
  // reproduced as source the comment would show up twice
  function dropTrailing(s, c) {
    for (const cm of s.comments || []) {
      if (cm.own || cm.line < s.line || cm.line > (s.endLine || s.line)) continue;
      const text = ("// " + cm.text.replace(/^ /, "")).trimEnd();
      for (let i = c.out.length - 1; i >= Math.max(0, c.out.length - 6); i--) if (c.out[i].trim() === text) { c.out.splice(i, 1); break; }
    }
  }
  function unsupported(s, c, reason) {
    M.stats.failed++;
    M.diag(s.line, "error", reason);
    dropTrailing(s, c);
    line(c, `// TODO: not converted (${reason})`);
    const src = M.lines.slice(s.line - 1, s.endLine || s.line);
    const cut = Math.min(...src.filter(l => l.trim()).map(l => l.length - l.trimStart().length));
    for (const l of src) line(c, ("// " + l.slice(Number.isFinite(cut) ? cut : 0)).trimEnd());
  }
  function typeNote(t, what, lineNo) {
    if (t && t.k === "arr") { if (!t.d) M.diag(lineNo, "warn", `could not tell whether ${what} is a 1-D or a 2-D array; assumed 1-D`); return; }
    if (hasUnk(t)) M.diag(lineNo, "warn", `could not infer the type of ${what}; assumed i64. A type hint in the Python fixes this`);
  }
  // `row = X[i]` can borrow from X instead of copying when neither of them changes afterwards
  function viewSafe(name, node, c) {
    const info = c.sig.info;
    if (!info || c.hoist.has(name) || (info.assigns.get(name) || 0) !== 1 || info.mutated.has(name)) return false;
    let base = node;
    while (base.type === "Subscript" || (base.type === "Attribute" && base.attr === "T")) base = base.value;
    if (base.type !== "Name") return false;
    const b = c.vars.get(base.id);
    if (!b || b.mode === "refmut" || !c.declared.has(base.id)) return false;
    (c.noMove = c.noMove || new Set()).add(base.id); // the array is borrowed from here on, so it cannot be moved away later
    if (!c.sig.returned) {
      c.sig.returned = new Set();
      walk(c.sig.node.body, { stmt: s => { if (s.type === "Return" && s.value) for (const x of s.value.type === "Tuple" ? s.value.elts : [s.value]) if (x.type === "Name") c.sig.returned.add(x.id); } });
    }
    if (c.sig.returned.has(base.id)) return false;
    if (b.mode === "view") return true;
    return !info.mutated.has(base.id) && (info.assigns.get(base.id) || 0) <= 1 && !c.hoist.has(base.id);
  }

  function readerLine(name, c, declared) {
    const v = c.vars.get(name);
    if (!v || v.t.k !== "file" || v.t.mode !== "r" || !c.declared.has(name)) return;
    const rd = lineReader(name, c);
    if (rd) line(c, `${declared ? "" : "let mut "}${rd} = ${v.rs}.split_inclusive('\\n');`);
  }
  function assignName(name, valueNode, s, c, explicit) {
    const was = c.declared.has(name), mark = M.stats.todos;
    assignNameInner(name, valueNode, s, c, explicit);
    if (M.stats.todos === mark) readerLine(name, c, was);
  }
  // `label = "low"`: a name bound once to a literal is a &str, exactly like a &str parameter
  const strBinding = (name, v, c) => !!v && v.mode === "own" && v.t.k === "str" && !!c.sig.info && !c.declared.has(name) && !c.isMut(name) && !c.tryDepth && !(c.initLocals && c.initLocals.size);
  function assignNameInner(name, valueNode, s, c, explicit) {
    const v = c.vars.get(name);
    if (!v || v.mode !== "own") {
      if (M.consts.has(name) || !v) return unsupported(s, c, `assignment to '${name}', which is not a local variable here`);
    }
    if (strBinding(name, v, c) && staticStr(valueNode, c)) {
      c.declared.add(name);
      c.vars.set(name, { t: v.t, mode: "ref", rs: v.rs, slice: true });
      line(c, `let ${v.rs} = ${staticCode(valueNode, c)};`);
      return;
    }
    if (valueNode.type === "ListComp" && valueNode.gens.length > 1 && v.t.k === "list" && !c.declared.has(name)) {
      // a nested comprehension reads better as plain loops that push into the list
      c.declared.add(name);
      c.vars.set(name, { t: v.t, mode: "own", rs: v.rs, u: v.u });
      typeNote(v.t, `'${name}'`, s.line);
      line(c, `let mut ${v.rs}: ${rsType(v.t)} = Vec::new();`);
      const ln = valueNode.line, count = M.stats.total;
      let inner = [{ type: "Expr", line: ln, value: { type: "Call", line: ln, keywords: [], func: { type: "Attribute", attr: "append", line: ln, value: { type: "Name", id: name, line: ln } }, args: [valueNode.elt] } }];
      for (let i = valueNode.gens.length - 1; i >= 0; i--) {
        const g = valueNode.gens[i];
        for (let k = g.ifs.length - 1; k >= 0; k--) inner = [{ type: "If", test: g.ifs[k], body: inner, orelse: [], line: ln }];
        inner = [{ type: "For", target: g.target, iter: g.iter, body: inner, orelse: [], line: ln }];
      }
      stmt(inner[0], c);
      M.stats.total = count;
      return;
    }
    const hoistWas = c.canHoist;
    c.canHoist = false; // the sorted copy is built directly in this variable
    const blockSrc = valueNode.type === "Call" && v.t.k === "list" ? ex(valueNode, c) : null;
    c.canHoist = hoistWas;
    if (blockSrc && blockSrc.block) {
      const sp = blockSrc.block;
      if (c.declared.has(name)) line(c, `${v.rs} = ${sp.init};`);
      else { c.declared.add(name); c.vars.set(name, { t: v.t, mode: "own", rs: v.rs, u: v.u }); line(c, `let mut ${v.rs}${/collect::<Vec<_>>\(\)$/.test(sp.init) && !hasUnk(v.t) ? ": " + rsType(v.t) : ""} = ${sp.init.replace(/\.collect::<Vec<_>>\(\)$/, m => (hasUnk(v.t) ? m : ".collect()"))};`); }
      for (const l of sp.after(v.rs)) line(c, l);
      return;
    }
    c.typedLit = (explicit || ambiguous(valueNode)) && !c.declared.has(name) ? valueNode : null;
    const ve = blockSrc ? coerce(blockSrc, v.t) : coerceTo(valueNode, v.t, c);
    c.typedLit = null;
    if ((ve.f === "place" || ve.f === "ref" || ve.f === "view") && !ve.last && ["class", "list", "dict", "set", "arr"].includes(v.t.k) && c.sig.info && c.sig.info.mutated.has(name))
      M.diag(s.line, "warn", ve.f === "view" ? `'${name}' is a copy of part of the array here. In NumPy it would be a view, so changing it would also change the original array`
        : `'${name}' is an independent copy here. In Python it would be a second reference, so changing it would also change the original`);
    if (ve.f === "view" && !explicit && !c.declared.has(name) && viewSafe(name, valueNode, c)) {
      c.declared.add(name);
      c.vars.set(name, { t: v.t, mode: "view", rs: v.rs });
      line(c, `let ${v.rs} = ${ve.c};`);
      return;
    }
    const isU = v.u && v.t.k === "int", code = isU ? toUsize(ve) : owned(ve).c;
    if (c.declared.has(name)) { line(c, `${v.rs} = ${code};`); return; }
    c.declared.add(name);
    c.vars.set(name, { t: v.t, mode: "own", rs: v.rs, u: v.u });
    const ann = explicit || (ambiguous(valueNode) && !(isU && !c.isMut(name) && false)) || (v.t.k === "opt" && typeOf(valueNode, c).k !== "opt");
    if (ann) typeNote(v.t, `'${name}'`, s.line);
    line(c, `let ${c.isMut(name) ? "mut " : ""}${v.rs}${ann ? ": " + declType(v) : ""} = ${code};`);
  }
  function entryPattern(tg, v) {
    if (v.type !== "BinOp" || !"+-*".includes(v.op)) return null;
    const g = v.left;
    if (g.type !== "Call" || g.func.type !== "Attribute" || g.func.attr !== "get" || g.args.length !== 2) return null;
    if (!sameNode(g.func.value, tg.value) || !sameNode(g.args[0], tg.index)) return null;
    return { op: v.op, init: g.args[1], delta: v.right };
  }
  // Does evaluating `node` hand the variable `name` to a function that changes it, as in memo[n] = fib(n - 1, memo)?
  function passesMut(node, name, c) {
    let hit = false;
    const seen = new Set();
    const walk = n => {
      if (!n || typeof n !== "object" || hit || seen.has(n)) return;
      seen.add(n);
      if (Array.isArray(n)) { n.forEach(walk); return; }
      if (typeof n.type !== "string") return;
      if (n.type === "Call") {
        const ci = callee(n.func, c);
        let sg = ci.kind === "fn" || ci.kind === "static" ? ci.sig : null;
        if (ci.kind === "method") { let rt = typeOf(ci.recv, c); if (rt.k === "opt") rt = rt.e; if (rt.k === "class") sg = methodOf(M, rt, ci.name); }
        if (sg) for (const [p, a] of mapArgs(sg, n)) if (p.mut && ((a && a.type === "Name" && a.id === name) || (!a && c.sig === sg && p.name === name))) hit = true;
      }
      for (const k of Object.keys(n)) if (k !== "comments") walk(n[k]);
    };
    walk(node);
    return hit;
  }
  function assignSub(tg, valueNode, s, c) {
    const bt0 = typeOf(tg.value, c);
    if ((bt0.k === "opt" ? bt0.e : bt0).k === "arr") return arrAssign(tg, valueNode, s, c);
    const o = placeMut(tg.value, c);
    const t = o.t, base = par(o, 14);
    if (t.k === "class") {
      // obj[i] = v calls the object's __setitem__
      const si = methodOf(M, t, "__setitem__");
      if (!si || si.params.length < 2 || M.isPoly(t)) return unsupported(s, c, `item assignment on a ${t.name}, which has no __setitem__`);
      line(c, `${base}.set_item(${passArg(si.params[0], ex(tg.index, c))}, ${passArg(si.params[1], ex(valueNode, c))})${q(si, c)};`);
      return;
    }
    // the container cannot be borrowed for the store while the value is still being computed from it
    const early = (code, c2) => {
      if (tg.value.type !== "Name" || !passesMut(valueNode, tg.value.id, c2)) return code;
      let nm = "value"; while (c2.vars.has(nm)) nm += "_";
      line(c2, `let ${nm} = ${code};`);
      return nm;
    };
    if (t.k === "list") {
      if (tg.index.type === "Slice") return unsupported(s, c, "slice assignment");
      const val = early(ownedAs(valueNode, t.e, c), c);
      line(c, `${base}[${idx(tg.index, c, base)}] = ${val};`);
      return;
    }
    if (t.k === "dict") {
      const key = owned(coerce(ex(tg.index, c), t.key)).c, pat = entryPattern(tg, valueNode);
      if (pat && isNum(t.val)) line(c, `*${base}.entry(${key}).or_insert(${coerce(ex(pat.init, c), t.val).c}) ${pat.op}= ${coerce(ex(pat.delta, c), t.val).c};`);
      else { const val = early(ownedAs(valueNode, t.val, c), c); line(c, `${base}.insert(${key}, ${val});`); }
      return;
    }
    unsupported(s, c, "item assignment on a value whose type could not be inferred");
  }
  function assignTuple(tg, valueNode, s, c) {
    const elts = tg.elts, si = elts.findIndex(e => e.type === "Starred");
    if (si >= 0) {
      // first, *rest = xs: one assignment per name, the starred one takes a slice
      let vt = typeOf(valueNode, c);
      if (vt.k === "opt") vt = vt.e;
      if (elts.filter(e => e.type === "Starred").length > 1 || !elts.every(e => (e.type === "Starred" ? e.value : e).type === "Name") || !["Name", "Attribute"].includes(valueNode.type) || vt.k !== "list")
        return unsupported(s, c, "this kind of star-unpacking (a list held in a variable can be unpacked)");
      const ln = s.line, after = elts.length - si - 1;
      const num = v => (v < 0 ? { type: "UnaryOp", op: "-", operand: { type: "Num", value: -v, raw: String(-v), isFloat: false, line: ln }, line: ln } : { type: "Num", value: v, raw: String(v), isFloat: false, line: ln });
      const sub = index => ({ type: "Subscript", value: valueNode, index, line: ln });
      elts.forEach((el, i) => {
        if (i < si) assignOne(el, sub(num(i)), s, c, false);
        else if (i === si) assignOne(el.value, sub({ type: "Slice", lower: si ? num(si) : null, upper: after ? num(-after) : null, step: null, line: ln }), s, c, false);
        else assignOne(el, sub(num(i - elts.length)), s, c, false);
      });
      return;
    }
    if (elts.every(e => e.type === "Name")) {
      const infos = elts.map(e => (e.id === "_" ? null : c.vars.get(e.id)));
      let code;
      const names = elts.map(e => e.id), fresh = names.filter(nm => nm !== "_" && !c.declared.has(nm));
      const real = names.filter(nm => nm !== "_");
      const uAt = i => !!(infos[i] && infos[i].u && infos[i].t.k === "int");
      if (valueNode.type === "Tuple" && valueNode.elts.length === elts.length) code = `(${valueNode.elts.map((el, i) => (uAt(i) ? toUsize(ex(el, c)) : infos[i] ? ownedAs(el, infos[i].t, c) : owned(ex(el, c)).c)).join(", ")})`;
      else {
        let e = ex(valueNode, c);
        if (e.tupleParts && e.tupleParts.length === elts.length && elts.some((_, i) => uAt(i))) {
          // n, m = X.shape with both as sizes is simply X.dim()
          code = e.dimOf && elts.every((_, i) => uAt(i)) ? `${e.dimOf}.dim()` : `(${e.tupleParts.map((p, i) => (uAt(i) ? toUsize(p) : owned(p).c)).join(", ")}${elts.length === 1 ? "," : ""})`;
          e = null;
        }
        if (!e) { /* built above */ } else
        if (e.t.k === "list") {
          // a list unpacked into names: checked conversion to a fixed-size array
          const arr = `<[${rsType(e.t.e)}; ${elts.length}]>::try_from(${owned(e).c})`;
          const fail = M.hasTry && (c.fallible || c.tryDepth);
          if (fail) M.needErr = true;
          const checked = fail ? `${arr}.map_err(|_| ${errNew("ValueError", '"wrong number of values to unpack".to_string()')})?` : `${arr}.expect("wrong number of values to unpack")`;
          if (fresh.length === real.length && new Set(real).size === real.length) {
            for (const nm of real) { c.declared.add(nm); const v = c.vars.get(nm); c.vars.set(nm, { t: v.t, mode: "own", rs: v.rs, u: v.u }); }
            line(c, `let [${names.map(nm => (nm === "_" ? "_" : (c.isMut(nm) ? "mut " : "") + rid(nm))).join(", ")}] = ${checked};`);
            return;
          }
          line(c, `let unpacked = ${checked};`);
          code = `(${elts.map((_, i) => `unpacked[${i}]${isCopy(e.t.e) ? "" : ".clone()"}`).join(", ")})`;
        } else code = owned(e).c;
      }
      if (fresh.length === real.length && new Set(real).size === real.length) {
        for (const nm of real) { c.declared.add(nm); const v = c.vars.get(nm); c.vars.set(nm, { t: v.t, mode: "own", rs: v.rs, u: v.u }); }
        line(c, `let (${names.map(nm => (nm === "_" ? "_" : (c.isMut(nm) ? "mut " : "") + rid(nm))).join(", ")}) = ${code};`);
        return;
      }
      for (const nm of fresh) { c.declared.add(nm); const v = c.vars.get(nm); c.vars.set(nm, { t: v.t, mode: "own", rs: v.rs, u: v.u }); line(c, `let ${c.isMut(nm) ? "mut " : ""}${rid(nm)}: ${declType(v)};`); }
      line(c, `(${names.map(nm => (nm === "_" ? "_" : rid(nm))).join(", ")}) = ${code};`);
      return;
    }
    if (elts.length === 2 && valueNode.type === "Tuple" && valueNode.elts.length === 2 && sameNode(elts[0], valueNode.elts[1]) && sameNode(elts[1], valueNode.elts[0]) &&
      elts.every(e => e.type === "Subscript") && sameNode(elts[0].value, elts[1].value) && typeOf(elts[0].value, c).k === "list") {
      const o = ex(elts[0].value, c), base = par(o, 14);
      line(c, `${base}.swap(${idx(elts[0].index, c, base)}, ${idx(elts[1].index, c, base)});`);
      return;
    }
    // Python computes the whole right side before it stores anything, so the values go into temporaries first
    if (valueNode.type === "Tuple" && valueNode.elts.length === elts.length && elts.every(e => ["Name", "Subscript", "Attribute"].includes(e.type)) && !valueNode.elts.some(v => v.type === "Starred")) {
      const types = elts.map(e => typeOf(e, c)), names = [];
      if (!types.some(isUnk)) {
        const vals = valueNode.elts.map((v, i) => ownedAs(v, types[i], c));
        elts.forEach((_, i) => { let nm = "new_" + i; while (c.vars.has(nm) || c.usedTmp.has(nm)) nm += "_"; c.usedTmp.add(nm); names.push(nm); });
        line(c, `let (${names.join(", ")}) = (${vals.join(", ")});`);
        elts.forEach((e, i) => assignOne(e, { type: "Raw", code: names[i], t: types[i], line: s.line }, s, c, false));
        return;
      }
    }
    unsupported(s, c, "tuple assignment to attributes or items");
  }
  function assignOne(tg, valueNode, s, c, explicit) {
    if (classVar(tg, c)) return unsupported(s, c, classVarMsg(tg));
    switch (tg.type) {
      case "Name": return assignName(tg.id, valueNode, s, c, explicit);
      case "Attribute": {
        if (c.initLocals && tg.value.type === "Name" && tg.value.id === "self") {
          const loc = c.initLocals.get(tg.attr);
          if (loc) {
            const code = ownedAs(valueNode, loc.t, c);
            if (loc.declared) line(c, `${loc.rs} = ${code};`);
            else { loc.declared = true; line(c, `let ${loc.mut ? "mut " : ""}${loc.rs}${explicit || ambiguous(valueNode) ? ": " + rsType(loc.t) : ""} = ${code};`); }
            return;
          }
        }
        const o = placeMut(tg, c, true);
        if (/^todo!/.test(o.c)) return unsupported(s, c, `assignment to .${tg.attr}`);
        line(c, `${o.c} = ${ownedAs(valueNode, o.t, c)};`);
        return;
      }
      case "Subscript": return assignSub(tg, valueNode, s, c);
      case "Tuple": case "List": return assignTuple(tg, valueNode, s, c);
    }
    unsupported(s, c, "this assignment target");
  }
  // Counter.total = … or Counter.total += 1: a value kept on the class itself and changed while the program runs
  const classVar = (tg, c) => tg.type === "Attribute" && tg.value.type === "Name" && M.classes.has(tg.value.id) && !c.vars.has(tg.value.id);
  const classVarMsg = tg => `${tg.value.id}.${tg.attr} is kept on the class, shared by all its objects, and changed here. Rust has no changeable class-level variables: keep the value in one object, or hand it to the functions that need it`;
  function augStmt(s, c) {
    const tg = s.target, op = s.op;
    if (classVar(tg, c)) return unsupported(s, c, classVarMsg(tg));
    const bare = t => (t && t.k === "opt" ? t.e : t);
    if (bare(typeOf(tg, c)).k === "arr" || (tg.type === "Subscript" && bare(typeOf(tg.value, c)).k === "arr")) return arrAug(s, c);
    let tgt;
    if (tg.type === "Subscript") {
      let bt = typeOf(tg.value, c);
      if (bt.k === "opt") bt = bt.e;
      if (bt.k === "dict") {
        const o = placeMut(tg.value, c);
        tgt = bt.dflt
          ? R(`*${par(o, 14)}.entry(${owned(coerce(ex(tg.index, c), bt.key)).c}).or_default()`, bt.val, P.unary, "place")
          : R(`*${par(o, 14)}.get_mut(${keyRef(ex(tg.index, c), bt.key)}).unwrap()`, bt.val, P.unary, "place");
      }
    }
    if (!tgt && tg.type === "Name") {
      const v = c.vars.get(tg.id);
      if (!v) return unsupported(s, c, `'${tg.id}' is not a local variable here`);
      if (v.u && v.t.k === "int" && ["+", "*", "//", "%"].includes(op)) { const val = ex(s.value, c); line(c, `${v.rs} ${op === "//" ? "/" : op}= ${toUsize(val.t.k === "opt" ? unwrapR(val) : val)};`); return; }
      tgt = R(v.rs, v.t, 14, "place");
    }
    if (!tgt) { tgt = placeMut(tg, c); if (tgt.f === "ref") tgt = R("*" + tgt.c, tgt.t, P.unary, "place"); }
    const t = tgt.t, lhs = tgt.c, mlhs = tgt.p < 14 ? `(${lhs})` : lhs;
    let v = ex(s.value, c);
    if (v.t.k === "opt") v = unwrapR(v);
    if (t.k === "str" && op === "+") { const recvStr = /^\*/.test(lhs) ? lhs.slice(1) : mlhs; line(c, v.t.k === "char" ? `${recvStr}.push(${v.c});` : `${recvStr}.push_str(${asStr(v)});`); return; }
    if (t.k === "list" && op === "+") { M.notes.add("clone"); line(c, `${mlhs}.extend_from_slice(${borrowed(v)});`); return; }
    if (!isNum(t) && !isUnk(t)) return unsupported(s, c, `'${op}=' on this type`);
    if (t.k === "int") M.notes.add("int");
    switch (op) {
      case "+": case "-": case "*": case "&": case "|": case "^": case "<<": case ">>": line(c, `${lhs} ${op}= ${coerce(v, t).c};`); return;
      case "/": line(c, `${lhs} /= ${toFloat(v).c};`); return;
      case "//":
        if (t.k === "float") line(c, `${lhs} = (${lhs} / ${par(toFloat(v), P.mul + 0.5)}).floor();`);
        else { M.notes.add("euclid"); line(c, `${lhs} = ${mlhs}.div_euclid(${v.c});`); }
        return;
      case "%": M.notes.add("euclid"); line(c, `${lhs} = ${mlhs}.rem_euclid(${coerce(v, t).c});`); return;
      case "**": line(c, `${lhs} = ${powExpr(R(lhs, t, tgt.p), v, s).c};`); return;
    }
    unsupported(s, c, `'${op}=' operator`);
  }
  const containsReturn = body => body.some(s => s.type === "Return" || stmtBodies(s).some(containsReturn));
  const containsLoopCtl = body => body.some(s => s.type === "Break" || s.type === "Continue" || (s.type !== "For" && s.type !== "While" && stmtBodies(s).some(containsLoopCtl)));
  const containsBareRaise = body => body.some(s => (s.type === "Raise" && !s.exc) || stmtBodies(s).some(containsBareRaise));
  function retWrap(c, code) {
    // how a value leaves the current function / try-closure
    if (c.tryDepth) return `return Ok(${c.tryRet === "always" ? code || "()" : c.tryRet ? `Some(${code || "()"})` : "()"});`;
    if (c.fallible) return `return Ok(${code || "()"});`;
    return code ? `return ${code};` : "return;";
  }
  function returnCode(s, c) {
    const rt = c.sig.ret || T.none;
    if (!s.value || rt.k === "none" || c.sig.isMain) return null;
    if (c.sig.retStatic) return staticCode(s.value, c);
    if (s.value.type === "Name" && s.value.id === "self") M.diag(s.line, "warn", "'return self' returns a copy of the object; chained calls on the result do not change the original");
    const mv = n => n.type === "Name" && !c.tryDepth && c.vars.has(n.id) && c.vars.get(n.id).mode === "own" && !isCopy(c.vars.get(n.id).t);
    if (mv(s.value) && typeOf(s.value, c).k === rt.k) return c.vars.get(s.value.id).rs;
    if (s.value.type === "Tuple" && rt.k === "tuple" && rt.items.length === s.value.elts.length) {
      const seen = new Set();
      return `(${s.value.elts.map((el, i) => { if (mv(el) && !seen.has(el.id) && typeOf(el, c).k === rt.items[i].k) { seen.add(el.id); return c.vars.get(el.id).rs; } return ownedAs(el, rt.items[i], c); }).join(", ")})`;
    }
    return owned(coerce(ex(s.value, c), rt)).c;
  }
  function raiseStmt(s, c) {
    M.needErr = true;
    let err = null;
    if (!s.exc) err = c.excVar ? `${c.excVar}.clone()` : null;
    else if (s.exc.type === "Call") { const ci = callee(s.exc.func, c); if (ci.kind === "exc") err = excValue(ci.name, s.exc, c).c; }
    else if (s.exc.type === "Name") {
      const v = c.vars.get(s.exc.id);
      if (v && v.t.k === "exc") err = `${v.rs}.clone()`;
      else if (BUILTIN_EXC.has(s.exc.id) || (M.classes.has(s.exc.id) && M.classes.get(s.exc.id).isExc)) err = errNew(s.exc.id, "String::new()");
    }
    if (!err) return unsupported(s, c, "this raise statement");
    line(c, c.fallible || c.tryDepth ? `return Err(${err});` : `panic!("{}", ${err});`);
  }
  function handlerArms(s, c, valueOf) {
    let all = false;
    s.handlers.forEach((h, i) => {
      if (all) return;
      const names = handlerNames(h);
      // only exceptions that the converted code can raise are variants of the error enum
      let kinds = names ? [...new Set(names.flatMap(nm => M.excKinds(nm)))].filter(k => M.raisedKinds.has(k)) : null;
      if (names) for (const nm of names) if (PANIC_EXC.has(nm) && !M.raisedKinds.has(nm)) M.diag(h.line, "warn", `'except ${nm}' will not fire: the Rust equivalent panics instead (bad index, missing key, division by zero)`);
      if (kinds && !s.leaks && i === s.handlers.length - 1) kinds = null; // nothing else can reach this arm
      if (kinds && !kinds.length) { if (!names.some(nm => PANIC_EXC.has(nm))) M.diag(h.line, "warn", `'except ${names.join(", ")}' is dropped: nothing in the converted code raises it`); return; }
      const v = h.name ? rid(h.name) : containsBareRaise(h.body) ? "err" : null;
      const pats = kinds ? kinds.map(k => `${ERR}::${errVariant(k)}(_)`) : null;
      const pat = !pats ? v || "_" : v ? `${v} @ ${pats.length > 1 ? `(${pats.join(" | ")})` : pats[0]}` : pats.join(" | ");
      const scope = [], savedExc = c.excVar;
      if (h.name) bindVar(c, scope, h.name, { t: T.exc, mode: "own", rs: v });
      c.excVar = v;
      const val = valueOf ? valueOf(h) : null;
      if (val !== null) line(c, `Err(${pat}) => ${val},`);
      else { line(c, `Err(${pat}) => {`); block(h.body, c); line(c, "}"); }
      c.excVar = savedExc;
      unbind(c, scope);
      if (!kinds) all = true;
    });
    if (!all) line(c, c.fallible || c.tryDepth ? "Err(err) => return Err(err)," : 'Err(err) => panic!("{}", err),');
  }
  // try around a single fallible call: a plain match on its Result
  function fastTry(s, c) {
    const ft = s.fast;
    const raw = ft.parse && handlerCatches(s.handlers[0], "ValueError", M) && !s.handlers[0].name && !containsBareRaise(s.handlers[0].body);
    const saved = { d: c.tryDepth, r: c.tryRet };
    c.tryDepth++; c.tryRet = false; c.rawParse = raw;
    const mark = c.out.length, before = M.stats.todos;
    const call = ex(ft.call, c);
    c.tryDepth = saved.d; c.tryRet = saved.r; c.rawParse = false;
    let code;
    if (raw) code = call.c;
    else if (/\?$/.test(call.c)) code = call.c.slice(0, -1);
    if (!code || M.stats.todos > before) { c.out.length = mark; return false; }
    if (!raw) M.needErr = true;
    M.stats.total++;
    const val = R("value", call.t);
    let okArm, valueOf = null, close = "}";
    if (ft.kind === "expr" && s.handlers.length === 1 && !s.orelse.length && (handlerNames(s.handlers[0]) === null || !s.leaks || raw)) {
      const h = s.handlers[0], v = h.name ? rid(h.name) : containsBareRaise(h.body) ? "err" : null;
      const scope = [], savedExc = c.excVar;
      if (h.name) bindVar(c, scope, h.name, { t: T.exc, mode: "own", rs: v });
      c.excVar = v;
      line(c, v ? `if let Err(${v}) = ${code} {` : `if ${par(R(code, T.unk, /^[A-Za-z_][\w.:]*\(.*\)$/.test(code) ? 14 : P.low), 14)}.is_err() {`);
      block(h.body, c);
      line(c, "}");
      c.excVar = savedExc;
      unbind(c, scope);
      return true;
    }
    if (ft.kind === "expr") { line(c, `match ${code} {`); okArm = "Ok(_) => {}"; }
    else if (ft.kind === "return") {
      line(c, `match ${code} {`);
      const rt = c.sig.ret || T.none;
      okArm = `Ok(value) => ${retWrap(c, rt.k === "none" || c.sig.isMain ? null : owned(coerce(val, rt)).c).replace(/;$/, ",")}`;
      if (rt.k === "none" || c.sig.isMain) okArm = okArm.replace("Ok(value)", "Ok(_)");
    } else if (ft.target.type === "Name") {
      const name = ft.target.id, v = c.vars.get(name);
      if (!v) { c.out.length = mark; M.stats.total--; return false; }
      const fresh = !c.declared.has(name);
      c.declared.add(name);
      c.vars.set(name, { t: v.t, mode: "own", rs: v.rs, u: v.u });
      const extra = s.handlers.filter(h => !diverges(h.body)).length;
      const mut = c.sig.info.mutated.has(name) || (c.sig.info.assigns.get(name) || 0) > 1 + extra;
      line(c, `${fresh ? `let ${mut ? "mut " : ""}` : ""}${v.rs} = match ${code} {`);
      okArm = `Ok(value) => ${owned(coerce(val, v.t)).c},`;
      valueOf = h => (diverges(h.body) ? null : ownedAs(h.body[0].value, v.t, c));
      close = "};";
    } else {
      const names = ft.target.elts.map(e => e.id), fresh = names.filter(nm => !c.declared.has(nm));
      const decl = nm => { c.declared.add(nm); const v = c.vars.get(nm); c.vars.set(nm, { t: v.t, mode: "own", rs: v.rs, u: v.u }); return v; };
      if (fresh.length === names.length && new Set(names).size === names.length) {
        names.forEach(decl);
        line(c, `let (${names.map(nm => (c.sig.info.mutated.has(nm) ? "mut " : "") + rid(nm)).join(", ")}) = match ${code} {`);
      } else {
        for (const nm of fresh) { const v = decl(nm); line(c, `let mut ${v.rs}: ${rsType(v.t)};`); }
        line(c, `(${names.map(rid).join(", ")}) = match ${code} {`);
      }
      okArm = "Ok(value) => value,";
      valueOf = h => (diverges(h.body) ? null : owned(ex(h.body[0].value, c)).c);
      close = "};";
    }
    c.ind++;
    line(c, okArm);
    if (raw) {
      const h = s.handlers[0], v = valueOf ? valueOf(h) : null;
      if (v !== null) line(c, `Err(_) => ${v},`);
      else { line(c, "Err(_) => {"); block(h.body, c); line(c, "}"); }
    } else handlerArms(s, c, valueOf);
    c.ind--;
    line(c, close);
    return true;
  }
  function tryStmt(s, c) {
    if (s.mode === "inline") {
      M.diag(s.line, "warn", "nothing in this try block returns an error in the Rust version, so its except handlers were dropped");
      for (const h of s.handlers) for (const nm of handlerNames(h) || []) if (PANIC_EXC.has(nm)) M.diag(h.line, "warn", `'except ${nm}' will not fire: the Rust equivalent panics instead (bad index, missing key, division by zero)`);
      for (const x of [...s.body, ...s.orelse, ...s.finalbody]) stmt(x, c);
      return;
    }
    if (s.mode === "fast" && fastTry(s, c)) return;
    M.needErr = true;
    if (containsLoopCtl(s.body)) return unsupported(s, c, "break / continue inside a try block");
    if (s.finalbody.length) M.diag(s.line, "warn", "'finally' runs after the handlers here, but not when the try block or a handler returns early");
    const hasRet = containsReturn(s.body), always = hasRet && alwaysReturns(s.body);
    const rt = c.sig.ret && c.sig.ret.k !== "none" && !c.sig.isMain ? rsType(c.sig.ret) : "()";
    line(c, `match (|| -> Result<${always ? rt : hasRet ? `Option<${rt}>` : "()"}, ${ERR}> {`);
    const saved = c.tryRet;
    c.tryDepth++; c.tryRet = always ? "always" : hasRet;
    const last = s.body[s.body.length - 1];
    if (always && last.type === "Return") {
      block(s.body.slice(0, -1), c);
      c.ind++;
      M.stats.total++;
      line(c, retWrap(c, returnCode(last, c)).replace(/^return (.*);$/, "$1"));
      c.ind--;
    } else {
      block(s.body, c);
      if (!alwaysReturns(s.body)) { c.ind++; line(c, hasRet ? "Ok(None)" : "Ok(())"); c.ind--; }
    }
    c.tryDepth--; c.tryRet = saved;
    line(c, "})() {");
    c.ind++;
    const okVal = rt === "()" ? "()" : "value";
    if (always) line(c, `Ok(${okVal}) => ${retWrap(c, rt === "()" ? null : "value").replace(/;$/, ",")}`);
    else if (hasRet) line(c, `Ok(Some(${okVal})) => ${retWrap(c, rt === "()" ? null : "value").replace(/;$/, ",")}`);
    const okPat = hasRet ? "Ok(None)" : "Ok(())";
    if (always) { /* every path of the try block returns */ }
    else if (s.orelse.length) { line(c, `${okPat} => {`); block(s.orelse, c); line(c, "}"); }
    else line(c, `${okPat} => {}`);
    handlerArms(s, c, null);
    c.ind--;
    line(c, "}");
    for (const x of s.finalbody) stmt(x, c);
  }
  // for i in range(n) / for i, x in enumerate(xs) where i is one of the usize variables
  function usizeLoop(s, c) {
    const it = s.iter, tg = s.target, isU = t => t.type === "Name" && !!c.vars.get(t.id) && !!c.vars.get(t.id).u && c.vars.get(t.id).t.k === "int";
    if (it.type !== "Call" || it.func.type !== "Name" || callee(it.func, c).kind !== "builtin") return null;
    const counter = { t: T.int, m: "val", u: true, nonneg: true };
    if (it.func.id === "range" && isU(tg)) {
      const b = it.args.map(a => toUsize(ex(a, c)));
      const code = b.length === 1 ? `0..${b[0]}` : `${b[0]}..${b[1]}`;
      return b.length === 3 ? { iter: `(${code}).step_by(${it.args[2].raw})`, forExpr: `(${code}).step_by(${it.args[2].raw})`, desc: counter } : { iter: `(${code})`, forExpr: code, desc: counter };
    }
    if (it.func.id === "enumerate" && tg.type === "Tuple" && tg.elts.length === 2 && isU(tg.elts[0]) && it.args.length === 1 && !it.keywords.length) {
      const inner = iterSrc(it.args[0], c, wantMut(tg.elts[1], c, s.body)), code = `${inner.iter}.enumerate()`;
      return { iter: code, forExpr: code, desc: { items: [counter, inner.desc] } };
    }
    return null;
  }
  // for … else and while … else: the else part runs only if the loop was not left with break
  const breaksOut = body => body.some(x => x.type === "Break" || (x.type !== "For" && x.type !== "While" && stmtBodies(x).some(breaksOut)));
  function withElse(s, c, emitLoop) {
    const flagged = s.orelse.length > 0 && breaksOut(s.body);
    let flag = null;
    if (flagged) {
      flag = "completed";
      while (c.vars.has(flag) || c.usedTmp.has(flag)) flag += "_";
      c.usedTmp.add(flag);
      line(c, `let mut ${flag} = true;`);
    }
    c.loopFlags.push(flag);
    emitLoop();
    c.loopFlags.pop();
    if (flagged) { line(c, `if ${flag} {`); block(s.orelse, c); line(c, "}"); }
    else for (const x of s.orelse) stmt(x, c);
  }
  function forStmt(s, c) { withElse(s, c, () => forLoop(s, c)); }
  function forLoop(s, c) {
    let src = usizeLoop(s, c) || iterSrc(s.iter, c, wantMut(s.target, c, s.body));
    if (src.block) {
      // a sorted / ranked copy gets its own statements before the loop
      const stem = isSortedCall(s.iter, c) ? "sorted_items" : "ranked";
      let tmp = stem;
      for (let k = 2; c.vars.has(tmp) || c.usedTmp.has(tmp); k++) tmp = stem + k;
      c.usedTmp.add(tmp);
      line(c, `let mut ${tmp} = ${src.block.init};`);
      for (const l of src.block.after(tmp)) line(c, l);
      src = { iter: `${tmp}.into_iter()`, forExpr: tmp, desc: src.desc };
    }
    const scope = [];
    let pat = bindPat(s.target, src.desc, c, scope, false);
    if (src.forDeref) pat = "&" + pat;
    const mutParts = d => (d.items ? d.items.some(mutParts) : d.m === "refmut");
    for (const nm of targetNames(s.target)) if (c.sig.info && mutatedIn(c.sig.info, nm, s.body) && !isCopy(c.vars.get(nm).t) && !mutParts(src.desc)) M.diag(s.line, "warn", `'${nm}' is modified inside the loop, but the loop only borrows the items; iterate with iter_mut() to change them in place`);
    line(c, `for ${pat} in ${src.forExpr} {`);
    block(s.body, c);
    line(c, "}");
    unbind(c, scope);
  }
  // A statement whose expression could not be converted collapses to one todo!(), so the rest still compiles.
  function stmt(s, c) {
    if (s.comments) for (const cm of s.comments) line(c, ("// " + cm.text.replace(/^ /, "")).trimEnd());
    const simple = ["Assign", "AnnAssign", "AugAssign", "Expr", "Return", "Assert", "Delete"].includes(s.type);
    const mark = c.out.length, before = M.stats.todos;
    const nameTg = (s.type === "Assign" && s.targets.length === 1 ? s.targets[0] : s.type === "AnnAssign" ? s.target : null);
    const fresh = nameTg && nameTg.type === "Name" && c.vars.has(nameTg.id) && !c.declared.has(nameTg.id);
    const saved = { ind: c.ind, tryDepth: c.tryDepth, tryRet: c.tryRet, lambdaDepth: c.lambdaDepth, canHoist: c.canHoist };
    c.lambdaDepth = 0;
    c.canHoist = simple;
    try { stmtInner(s, c); }
    catch (e) {
      if (e instanceof RangeError) throw e;
      c.out.length = mark;
      Object.assign(c, saved);
      unsupported(s, c, "the converter could not handle this statement");
      return;
    }
    c.lambdaDepth = saved.lambdaDepth;
    c.canHoist = saved.canHoist;
    if (!simple || M.stats.todos === before) return;
    const m = /todo!\(("(?:[^"\\]|\\.)*")?\)/.exec(c.out.slice(mark).join("\n"));
    const td = `todo!(${(m && m[1]) || '"not converted"'})`;
    c.out.length = mark;
    M.stats.failed++;
    if (nameTg && nameTg.type === "Name" && c.vars.has(nameTg.id)) {
      const v = c.vars.get(nameTg.id);
      line(c, fresh ? `let ${c.isMut(nameTg.id) ? "mut " : ""}${v.rs}: ${declType(v)} = ${td};` : `${v.rs} = ${td};`);
    } else line(c, td + ";");
  }
  // ── if / elif / else ──
  function ifChain(s) {
    const arms = [];
    for (let cur = s; ; cur = cur.orelse[0]) {
      arms.push({ test: cur.test, body: cur.body, node: cur });
      if (!(cur.orelse.length === 1 && cur.orelse[0].type === "If")) return { arms, orelse: cur.orelse };
    }
  }
  // A chain that compares one value with literals (x == 1, x in ("a", "b"), c == Color.RED) is a match.
  function matchPlan(chain, c) {
    const branches = chain.arms.length + (chain.orelse.length ? 1 : 0);
    if (branches < 2) return null;
    const litKind = n => {
      if (n.type === "Str") return "str";
      if ((n.type === "Num" && !n.isFloat) || negLit(n) !== null) return "int";
      if (n.type === "Attribute" && n.value.type === "Name" && !c.vars.has(n.value.id) && M.classes.has(n.value.id) && M.classes.get(n.value.id).isEnum && M.classes.get(n.value.id).members.some(m => m.name === n.attr)) return "enum";
      return null;
    };
    let subj = null, kind = null;
    const groups = [];
    for (const arm of chain.arms) {
      const lits = [];
      for (const t of arm.test.type === "BoolOp" && arm.test.op === "or" ? arm.test.values : [arm.test]) {
        if (t.type !== "Compare" || t.ops.length !== 1) return null;
        let sub, ls;
        if (t.ops[0] === "==" && litKind(t.comparators[0])) { sub = t.left; ls = [t.comparators[0]]; }
        else if (t.ops[0] === "==" && litKind(t.left)) { sub = t.comparators[0]; ls = [t.left]; }
        else if (t.ops[0] === "in" && ["Tuple", "List", "Set"].includes(t.comparators[0].type) && t.comparators[0].elts.length) { sub = t.left; ls = t.comparators[0].elts; }
        else return null;
        if (!["Name", "Attribute", "Subscript"].includes(sub.type) || (subj && !sameNode(subj, sub))) return null;
        subj = sub;
        for (const l of ls) { const k = litKind(l); if (!k || (kind && k !== kind)) return null; kind = k; }
        lits.push(...ls);
      }
      groups.push(lits);
    }
    if (branches < (kind === "enum" ? 2 : 3)) return null; // two-way choices on numbers and strings read better as if / else
    const st = typeOf(subj, c);
    if (!((kind === "int" && st.k === "int") || (kind === "str" && (st.k === "str" || st.k === "char")) || (kind === "enum" && st.k === "enum"))) return null;
    if (st.k === "char" && !groups.every(ls => ls.every(l => [...l.value].length === 1))) return null;
    const e = ex(subj, c);
    const pat = l => (st.k === "char" ? rsChar(l.value) : kind === "str" ? rsStr(l.value) : kind === "int" ? (negLit(l) !== null ? "-" + negLit(l) : l.raw) : ex(l, c).c);
    const seen = new Set(groups.flat().map(l => (kind === "enum" ? l.attr : null)));
    return { code: st.k === "str" ? asStr(e) : e.c, pats: groups.map(ls => ls.map(pat).join(" | ")), covered: kind === "enum" && M.classes.get(st.name).members.every(m => seen.has(m.name)) };
  }
  const armComments = (arm, s, c) => { if (arm.node !== s && arm.node.comments) for (const cm of arm.node.comments) line(c, "// " + cm.text.replace(/^ /, "")); };
  // `tail`: every branch ends by returning a value, and the whole chain is the value of the function
  function ifStmt(s, c, tail) {
    const chain = ifChain(s), mp = matchPlan(chain, c), inner = tail ? tailBody : block;
    M.stats.total += chain.arms.length - 1;
    if (mp) {
      line(c, `match ${mp.code} {`);
      c.ind++;
      const arm = (pat, body, node) => {
        if (node) armComments(node, s, c);
        if (tail && body.length === 1 && body[0].type === "Return" && !body[0].comments) { M.stats.total++; line(c, `${pat} => ${tailValue(body[0], c)},`); return; }
        const mark = c.out.length;
        line(c, `${pat} => {`); inner(body, c); line(c, "}");
        const made = c.out.slice(mark);
        if (made.length === 3 && /^\s*[A-Za-z_][\w:.]*!?\(.*\);$/.test(made[1]) && made[0].length + made[1].trim().length < 96) { c.out.length = mark; line(c, `${pat} => ${made[1].trim().slice(0, -1)},`); }
      };
      chain.arms.forEach((a, i) => arm(mp.pats[i], a.body, a));
      if (chain.orelse.length) arm("_", chain.orelse, null);
      else if (!mp.covered) line(c, "_ => {}");
      c.ind--;
      line(c, "}");
      return;
    }
    if (tail && chain.arms.length === 1 && chain.arms[0].body.length === 1 && chain.arms[0].body[0].type === "Return" && chain.orelse.length === 1 && chain.orelse[0].type === "Return") {
      // short enough for one line, as rustfmt would leave it
      const mark = c.out.length, before = M.stats.todos, a = tailValue(chain.arms[0].body[0], c), b = tailValue(chain.orelse[0], c);
      const one = `if ${cond(chain.arms[0].test, c).c} { ${a} } else { ${b} }`;
      if (M.stats.todos === before && one.length <= 50 && !chain.arms[0].body[0].comments && !chain.orelse[0].comments) { M.stats.total += 2; line(c, one); return; }
      c.out.length = mark;
    }
    chain.arms.forEach((a, i) => {
      line(c, `${i ? "} else if" : "if"} ${cond(a.test, c).c} {`);
      if (i) { c.ind++; armComments(a, s, c); c.ind--; }
      inner(a.body, c);
    });
    if (chain.orelse.length) { line(c, "} else {"); inner(chain.orelse, c); }
    line(c, "}");
  }
  // the code a `return x` contributes when it is the last thing in its block
  function tailValue(ret, c) {
    const before = M.stats.todos, code = returnCode(ret, c);
    if (M.stats.todos > before) { M.stats.failed++; return (/todo!\(("(?:[^"\\]|\\.)*")?\)/.exec(code) || ["todo!()"])[0]; }
    return c.fallible ? `Ok(${code || "()"})` : code;
  }
  const tailable = (stmts, c) => {
    const l = stmts[stmts.length - 1];
    if (!l) return false;
    if (l.type === "Return") return !!l.value;
    if (l.type !== "If") return false;
    const ch = ifChain(l);
    if (!ch.arms.every(a => tailable(a.body, c))) return false;
    if (ch.orelse.length) return tailable(ch.orelse, c);
    const mp = matchPlan(ch, c); // a match that names every member of an enum needs no else
    return !!mp && mp.covered;
  };
  function tailBody(stmts, c) {
    const last = stmts[stmts.length - 1];
    block(stmts.slice(0, -1), c);
    c.ind++;
    if (last.comments) for (const cm of last.comments) line(c, "// " + cm.text.replace(/^ /, ""));
    M.stats.total++;
    if (last.type === "Return") line(c, tailValue(last, c));
    else ifStmt(last, c, true);
    c.ind--;
  }
  function ifAssign(s, ap, c) {
    const name = ap.name, v = c.vars.get(name), chain = ifChain(s), mp = matchPlan(chain, c), fresh = !c.declared.has(name);
    const nodes = [...chain.arms.map(a => a.body[0]), chain.orelse[0]], values = nodes.map(x => x.value);
    M.stats.total += chain.arms.length - 1 + values.length;
    const lit = strBinding(name, v, c) && values.every(x => staticStr(x, c));
    const ann = fresh && !lit && values.every(ambiguous);
    if (fresh) { c.declared.add(name); c.vars.set(name, lit ? { t: v.t, mode: "ref", rs: v.rs, slice: true } : { t: v.t, mode: "own", rs: v.rs, u: v.u }); if (ann) typeNote(v.t, `'${name}'`, s.line); }
    const head = fresh ? `let ${c.isMut(name) ? "mut " : ""}${v.rs}${ann ? ": " + declType(v) : ""} = ` : `${v.rs} = `;
    const codes = values.map(x => (lit ? staticCode(x, c) : v.u && v.t.k === "int" ? toUsize(ex(x, c)) : ownedAs(x, v.t, c)));
    const notes = i => { if (nodes[i].comments) for (const cm of nodes[i].comments) line(c, "// " + cm.text.replace(/^ /, "")); };
    if (mp) {
      line(c, `${head}match ${mp.code} {`);
      c.ind++;
      chain.arms.forEach((a, i) => { armComments(a, s, c); notes(i); line(c, `${mp.pats[i]} => ${codes[i]},`); });
      notes(codes.length - 1);
      line(c, `_ => ${codes[codes.length - 1]},`);
      c.ind--;
      line(c, "};");
      return;
    }
    const conds = chain.arms.map(a => cond(a.test, c).c);
    const one = `if ${conds[0]} { ${codes[0]} } else { ${codes[1]} }`;
    if (chain.arms.length === 1 && one.length <= 50 && "    ".repeat(c.ind).length + head.length + one.length < 100 && !nodes.some(x => x.comments)) { line(c, `${head}${one};`); return; }
    conds.forEach((cd, i) => {
      line(c, `${i ? "} else if" : head + "if"} ${cd} {`);
      c.ind++; if (i) armComments(chain.arms[i], s, c); notes(i); line(c, codes[i]); c.ind--;
    });
    line(c, "} else {");
    c.ind++; notes(codes.length - 1); line(c, codes[codes.length - 1]); c.ind--;
    line(c, "};");
  }

  // `while stack: node = stack.pop()` (or queue.popleft()) is Rust's `while let Some(node) = stack.pop()`
  function whileLet(s, c) {
    const first = s.body[0];
    if (s.test.type !== "Name" || !first || first.type !== "Assign" || first.targets.length !== 1 || first.comments) return false;
    const tg = first.targets[0], call = first.value;
    const names = tg.type === "Name" ? [tg.id] : tg.type === "Tuple" && tg.elts.length > 1 && tg.elts.every(e => e.type === "Name") ? tg.elts.map(e => e.id) : null;
    if (!names || new Set(names).size !== names.length) return false;
    if (call.type !== "Call" || call.func.type !== "Attribute" || call.func.value.type !== "Name" || call.func.value.id !== s.test.id || call.args.length || call.keywords.length) return false;
    const qv = c.vars.get(s.test.id), m = call.func.attr;
    if (!qv || c.tryDepth || (qv.mode !== "own" && qv.mode !== "refmut")) return false;
    const pop = qv.t.k === "deque" && (m === "popleft" || m === "pop") ? (m === "pop" ? "pop_back" : "pop_front") : qv.t.k === "list" && m === "pop" ? "pop" : null;
    if (!pop) return false;
    // each name must be new here and have exactly the type of what comes out of the container
    const plain = t => JSON.stringify(t, (k, x) => (k === "cap" ? undefined : x));
    const want = tg.type === "Name" ? [qv.t.e] : qv.t.e.k === "tuple" && qv.t.e.items.length === names.length ? qv.t.e.items : null;
    if (!want) return false;
    for (let i = 0; i < names.length; i++) {
      const nm = names[i], v = c.vars.get(nm);
      if (nm === "_") continue;
      if (!v || v.mode !== "own" || v.u || c.declared.has(nm) || c.hoist.has(nm) || nm === s.test.id || plain(v.t) !== plain(want[i])) return false;
    }
    const pats = names.map(nm => {
      if (nm === "_") return "_";
      const v = c.vars.get(nm);
      c.declared.add(nm);
      c.vars.set(nm, { t: v.t, mode: "own", rs: v.rs });
      return (c.isMut(nm) ? "mut " : "") + v.rs;
    });
    M.stats.total++;
    line(c, `while let Some(${tg.type === "Name" ? pats[0] : `(${pats.join(", ")})`}) = ${qv.rs}.${pop}() {`);
    block(s.body.slice(1), c);
    line(c, "}");
    return true;
  }

  function stmtInner(s, c) {
    M.stats.total++;
    if ((s.type === "Expr" || s.type === "Assign") && typeOf(s.value, c).k === "skip") {
      // a call into a plotting library: kept as a comment so the rest still compiles
      M.stats.failed++;
      const src = M.lines.slice(s.line - 1, s.endLine || s.line);
      const cut = Math.min(...src.filter(l => l.trim()).map(l => l.length - l.trimStart().length));
      dropTrailing(s, c);
      if (c.skipEnd !== c.out.length) line(c, "// Plotting is not converted:");
      for (const l of src) line(c, ("// " + l.slice(Number.isFinite(cut) ? cut : 0)).trimEnd());
      c.skipEnd = c.out.length;
      return;
    }
    switch (s.type) {
      case "Assign": for (const tg of s.targets) assignOne(tg, s.value, s, c, false); return;
      case "AnnAssign": {
        if (!s.value) {
          if (s.target.type === "Name" && c.vars.has(s.target.id) && !c.declared.has(s.target.id)) { const v = c.vars.get(s.target.id); c.declared.add(s.target.id); line(c, `let ${c.isMut(s.target.id) ? "mut " : ""}${v.rs}: ${rsType(v.t)};`); }
          return;
        }
        return assignOne(s.target, s.value, s, c, true);
      }
      case "AugAssign": return augStmt(s, c);
      case "Expr": {
        const v = s.value;
        if (v.type === "Str") { for (const l of v.value.trim().split("\n")) line(c, ("// " + l.trim()).trimEnd()); return; }
        if (v.type === "Ellipsis") return;
        // closing a file that was read as a whole is nothing in Rust
        if (v.type === "Call" && v.func.type === "Attribute" && v.func.attr === "close" && !v.args.length) { const rt = typeOf(v.func.value, c); if (rt.k === "file" && rt.mode === "r") return; }
        c.stmtCall = v.type === "Call" ? v : null;
        const e = ex(v, c);
        c.stmtCall = null;
        if (e.lines) { for (const l of e.lines) line(c, l); return; }
        line(c, e.skipLine ? e.skipLine + ";" : e.p === P.low && /\}$/.test(e.c) ? e.c : e.c + ";");
        return;
      }
      case "If": {
        const ap = ifAssignPattern(s), av = ap && c.vars.get(ap.name);
        if (av && av.mode === "own" && !(c.initLocals && c.initLocals.size)) return ifAssign(s, ap, c);
        return ifStmt(s, c, false);
      }
      case "While": {
        const forever = (s.test.type === "Bool" && s.test.value) || (s.test.type === "Num" && s.test.value === 1);
        withElse(s, c, () => {
          if (whileLet(s, c)) return;
          line(c, forever ? "loop {" : `while ${cond(s.test, c).c} {`);
          block(s.body, c);
          line(c, "}");
        });
        return;
      }
      case "For": return forStmt(s, c);
      case "Return": {
        if (c.noReturn) return unsupported(s, c, "return inside __init__");
        line(c, retWrap(c, returnCode(s, c)));
        return;
      }
      case "Pass": return;
      case "Break": {
        const flag = c.loopFlags[c.loopFlags.length - 1];
        if (flag) line(c, `${flag} = false;`);
        line(c, "break;");
        return;
      }
      case "Continue": line(c, "continue;"); return;
      case "Raise": return raiseStmt(s, c);
      case "Try": return tryStmt(s, c);
      case "Assert": {
        const t = cond(s.test, c).c;
        if (!s.msg) line(c, `assert!(${t});`);
        else if (s.msg.type === "Str") line(c, `assert!(${t}, "${fmtEsc(s.msg.value)}");`);
        else { const f = fmtBuild([s.msg.type === "FStr" ? { parts: s.msg.parts } : { expr: s.msg }], "", c); line(c, `assert!(${t}, "${f.fmt}"${f.args.map(a => ", " + a).join("")});`); }
        return;
      }
      case "Delete":
        for (const tg of s.targets) {
          if (tg.type !== "Subscript") { unsupported(s, c, "del of a name or attribute"); continue; }
          let o = ex(tg.value, c);
          if (o.t.k === "opt") o = unwrapR(o);
          const base = par(o, 14);
          if (o.t.k === "dict") line(c, `${base}.remove(${keyRef(ex(tg.index, c), o.t.key)});`);
          else if (o.t.k === "list" && tg.index.type !== "Slice") line(c, `${base}.remove(${idx(tg.index, c, base)});`);
          else unsupported(s, c, "this del statement");
        }
        return;
      case "Import": case "ImportFrom": M.stats.total--; return;
      case "Global": return unsupported(s, c, `${s.kw} variables are not converted`);
      case "With": {
        // `with open(...) as f`: the handle lives in a plain `let`; Rust closes a file when the variable goes out of scope
        if (!s.items.every(it => it.v && it.v.type === "Name" && typeOf(it.ctx, c).k === "file")) return unsupported(s, c, "with blocks other than `with open(...) as f` are not converted");
        const scope = [];
        for (const it of s.items) {
          const t = typeOf(it.ctx, c), e = ex(it.ctx, c), rs = rid(it.v.id);
          line(c, `let ${t.mode === "r" ? "" : "mut "}${rs} = ${e.c};`);
          bindVar(c, scope, it.v.id, { t, mode: "own", rs });
          if (t.mode === "r") { const rd = lineReader(it.v.id, c); if (rd) line(c, `let mut ${rd} = ${rs}.split_inclusive('\\n');`); }
        }
        c.ind--; block(s.body, c); c.ind++;
        unbind(c, scope);
        return;
      }
      case "FunctionDef": return unsupported(s, c, `the nested function ${s.name}() is not converted${s.nestedWhy ? `: ${s.nestedWhy}` : ""}`);
      case "ClassDef": return unsupported(s, c, "nested classes are not converted");
      case "Unsupported": return unsupported(s, c, s.reason);
    }
    unsupported(s, c, `${s.type} statement`);
  }
  function block(stmts, c) {
    c.ind++;
    let prev = null;
    for (const s of stmts) {
      const first = s.comments && s.comments.length ? Math.min(s.line, s.comments[0].line) : s.line;
      if (prev && first - (prev.endLine || prev.line) > 1 && c.out.length && c.out[c.out.length - 1] !== "") line(c, "");
      stmt(s, c);
      prev = s;
    }
    c.ind--;
  }

  // ── functions ──
  function paramType(p) {
    const t = p.type;
    if (p.u && t.k === "int") return "usize";
    if (isCopy(t) || p.own) return rsType(t);
    if (t.k === "str") return "&str";
    if (t.k === "fn") return `impl ${fnSig(t)}`;
    if (t.k === "arr" && !p.mut) { const d = t.d === 2 ? 2 : 1; nd("ArrayView" + d); return `ArrayView${d}<${rsType(t.e)}>`; }
    if (t.k === "list" && !p.mut) return `&[${rsType(t.e)}]`;
    return (p.mut ? "&mut " : "&") + rsType(t);
  }
  function fnCtx(sig, ind) {
    const info = sig.info || { assigns: new Map(), mutated: new Set() };
    const c = { M, sig, cls: sig.cls || null, env: new Map(sig.env), vars: new Map(), declared: new Set(), usedTmp: new Set(), loopFlags: [], out: [], ind, fallible: sig.fallible, tryDepth: 0, tryRet: false, hoist: sig.hoist || new Set(), frozen: true, fixed: new Set(), excVar: null };
    c.isMut = name => (info.assigns.get(name) || 0) > 1 || info.mutated.has(name) || c.hoist.has(name);
    const uvars = sig.uvars || new Set();
    for (const [name, t] of sig.env) c.vars.set(name, { t: t && t.k === "iter" ? tList(t.e) : t || T.unk, mode: "own", rs: rid(name), u: uvars.has(name) });
    for (const p of sig.params) {
      c.declared.add(p.name);
      const copy = isCopy(p.type);
      c.vars.set(p.name, { u: !!p.u, t: p.type, mode: copy || p.reassigned || p.own || p.type.k === "fn" ? "own" : p.mut ? "refmut" : p.type.k === "arr" ? "view" : "ref", rs: rid(p.name), slice: !copy && !p.mut && (p.type.k === "str" || p.type.k === "list") });
    }
    return c;
  }
  function docLines(doc, prefix, ind) {
    return doc.trim().split("\n").map(l => ("    ".repeat(ind) + prefix + " " + l.trim()).trimEnd());
  }
  function prologue(sig, c) {
    for (const p of sig.params) {
      if (isCopy(p.type) || !p.reassigned) continue;
      const rs = rid(p.name);
      M.notes.add("clone");
      line(c, `let mut ${rs} = ${rs}.${p.type.k === "str" ? "to_string" : p.type.k === "list" ? "to_vec" : p.type.k === "arr" ? "to_owned" : "clone"}();`);
    }
    for (const name of c.hoist) {
      const v = c.vars.get(name);
      if (!v || v.t.k === "skip") continue;
      c.declared.add(name);
      const d = defaultVal(v.t);
      typeNote(v.t, `'${name}'`, sig.node.line);
      line(c, d === null ? `let mut ${v.rs}: ${declType(v)};` : `let mut ${v.rs}: ${declType(v)} = ${d};`);
    }
  }
  function bodyOf(sig, c, stmts) {
    // emits statements, turning a final `return x` into a tail expression
    c.ind--;
    const last = stmts[stmts.length - 1];
    const tail = last && last.type === "Return" && !c.sig.isMain && !c.noReturn ? last : null;
    const rt = sig.ret || T.none;
    if (!tail && last && last.type === "If" && rt.k !== "none" && !c.sig.isMain && !c.noReturn && tailable([last], c)) {
      block(stmts.slice(0, -1), c);
      c.ind++;
      if (last.comments) for (const cm of last.comments) line(c, "// " + cm.text.replace(/^ /, ""));
      M.stats.total++;
      ifStmt(last, c, true);
      return;
    }
    block(tail ? stmts.slice(0, -1) : stmts, c);
    c.ind++;
    if (tail) {
      if (tail.comments) for (const cm of tail.comments) line(c, "// " + cm.text.replace(/^ /, ""));
      M.stats.total++;
      const before = M.stats.todos, code = returnCode(tail, c);
      if (M.stats.todos > before) { M.stats.failed++; line(c, (/todo!\(("(?:[^"\\]|\\.)*")?\)/.exec(code) || ["todo!()"])[0]); }
      else {
        // `text = ...; return text` needs no variable (clippy: let_and_return)
        const pad = "    ".repeat(c.ind), prev = c.out.length ? c.out[c.out.length - 1] : "";
        const m = code && !tail.comments ? /^let ([A-Za-z_][A-Za-z0-9_]*) = (.+);$/.exec(prev.startsWith(pad) ? prev.slice(pad.length) : "") : null;
        const value = m && m[1] === code ? m[2] : code;
        if (value !== code) c.out.pop();
        if (c.fallible) line(c, `Ok(${value || "()"})`);
        else if (value) line(c, value);
      }
    } else if (alwaysReturns(stmts) && last && last.type === "With" && !sig.isMain && !c.noReturn && c.out.length) {
      const pad = "    ".repeat(c.ind), m = /^return (.+);$/.exec(c.out[c.out.length - 1].startsWith(pad) ? c.out[c.out.length - 1].slice(pad.length) : "");
      if (m) c.out[c.out.length - 1] = pad + m[1];
    } else if (!alwaysReturns(stmts)) {
      if (rt.k === "opt" && !sig.isMain) line(c, c.fallible ? "Ok(None)" : "None");
      else if (rt.k !== "none" && !sig.isMain && !c.noReturn) { line(c, "unreachable!()"); }
      else if (c.fallible && !c.noReturn) line(c, "Ok(())");
    }
  }
  function emitFn(sig, ind, selfKind, rsName) {
    const node = sig.node, out = [];
    let stmts = node.body;
    if (node.comments) for (const cm of node.comments) out.push("    ".repeat(ind) + "// " + cm.text.replace(/^ /, ""));
    if (stmts.length && stmts[0].type === "Expr" && stmts[0].value.type === "Str") { out.push(...docLines(stmts[0].value.value, "///", ind)); stmts = stmts.slice(1); }
    if (node.liftedFrom) out.push("    ".repeat(ind) + `// Nested inside ${node.liftedFrom}() in the Python source.`);
    if (node.superOf) out.push("    ".repeat(ind) + `// ${node.inheritedFrom}'s version of ${node.superOf}(), reached through super() in Python.`);
    const c = fnCtx(sig, ind + 1);
    const params = selfKind ? [selfKind] : [];
    for (const p of sig.params) {
      typeNote(p.type, `parameter '${p.name}' of ${sig.name}()`, node.line);
      params.push(`${isCopy(p.type) && p.reassigned ? "mut " : ""}${rid(p.name)}: ${paramType(p)}`);
    }
    let ret = sig.retStatic ? "&'static str" : sig.ret && sig.ret.k !== "none" ? rsType(sig.ret) : null;
    if (sig.ret) typeNote(sig.ret, `the return value of ${sig.name}()`, node.line);
    if (sig.fallible) { M.needErr = true; ret = `Result<${ret || "()"}, ${ERR}>`; }
    out.push("    ".repeat(ind) + `fn ${rsName || rid(sig.name)}(${params.join(", ")})${ret ? " -> " + ret : ""} {`);
    prologue(sig, c);
    bodyOf(sig, c, stmts);
    out.push(...c.out, "    ".repeat(ind) + "}");
    return out;
  }

  // ── classes ──
  function emitClass(ci) {
    const out = [], node = ci.node;
    if (node.comments) for (const cm of node.comments) out.push("// " + cm.text.replace(/^ /, ""));
    if (ci.isExc) {
      if ([...ci.methods.keys()].length) M.diag(node.line, "warn", `methods of exception class ${ci.name} are dropped; only the kind and the message are kept`);
      out.push(M.raisedKinds.has(ci.name) ? `// The exception class ${ci.name} is the variant ${ERR}::${errVariant(ci.name)} of the error enum.` : `// The exception class ${ci.name} is never raised in the converted code.`);
      return out;
    }
    for (const b of ci.bases) if (b !== node.parent && !["object", "ABC", "Protocol", "Generic"].includes(b)) M.diag(node.line, "error", `class ${ci.name} inherits from ${b}, which is not defined in this file; the base class is ignored`);
    if (node.parent) out.push(`// ${ci.name} extends ${node.parent}: the fields and methods it inherits are repeated here.`);
    if (ci.doc) out.push(...docLines(ci.doc, "///", 0));
    const fields = [...ci.fields];
    for (const [name, f] of fields) typeNote(f.type, `field '${name}' of ${ci.name}`, node.line);
    out.push(ci.ordered === "derive" ? "#[derive(Debug, Clone, PartialEq, PartialOrd)]" : "#[derive(Debug, Clone, PartialEq)]");
    if (!fields.length) out.push(`struct ${ci.name};`);
    else { out.push(`struct ${ci.name} {`); for (const [name, f] of fields) out.push(`    ${rid(name)}: ${rsType(f.type)},`); out.push("}"); }
    out.push("", `impl ${ci.name} {`);
    const body = [];
    if (ci.consts.size) {
      const kc = fnCtx(M.mainSig, 1);
      body.push([...ci.consts.values()].map(k => { M.stats.total++; return `    const ${k.rs}: ${k.t.k === "str" ? "&'static str" : rsType(k.t)} = ${coerce(ex(k.node, kc), k.t).c};`; }));
    }
    body.push(emitNew(ci));
    for (const [name, sig] of ci.methods) {
      if (name === "__init__") continue;
      if (name === "__str__" || name === "__repr__") { if (!ci.display || name === "__str__") ci.display = sig; continue; }
      if (name === "__eq__") { M.diag(sig.node.line, "info", `${ci.name}.__eq__ is replaced by #[derive(PartialEq)], which compares all fields`); continue; }
      if (/^__.*__$/.test(name) && !DUNDER_RS[name]) { M.stats.failed++; M.stats.total++; M.diag(sig.node.line, "error", `special method ${name} of ${ci.name} is not converted`); body.push([`    // TODO: not converted (special method ${name})`]); continue; }
      body.push(emitFn(sig, 1, sig.static ? null : sig.selfMut ? "&mut self" : "&self", DUNDER_RS[name] || null));
    }
    body.forEach((b, i) => { if (i) out.push(""); out.push(...b); });
    out.push("}");
    if (ci.ordered === "lt") {
      // sort(), min() and max() need an order; Python derives it from __lt__ alone, and so does this impl
      const lt = ci.methods.get("__lt__"), p = lt && lt.params[0];
      if (lt && !lt.selfMut && !lt.fallible && p && p.type.k === "class" && p.type.name === ci.name && !p.mut && !p.own) {
        out.push("", `impl PartialOrd for ${ci.name} {`, "    fn partial_cmp(&self, other: &Self) -> Option<std::cmp::Ordering> {",
          "        // Python orders objects with __lt__ alone; the other comparisons follow from it",
          "        if self.lt(other) {", "            Some(std::cmp::Ordering::Less)", "        } else if other.lt(self) {", "            Some(std::cmp::Ordering::Greater)",
          "        } else {", "            Some(std::cmp::Ordering::Equal)", "        }", "    }", "}");
      } else ci.ordered = null;
    }
    if (ci.display) {
      M.uses.add("fmt");
      const sig = ci.display, stmts = sig.node.body.filter(s => !(s.type === "Expr" && s.value.type === "Str"));
      out.push("", `impl fmt::Display for ${ci.name} {`, "    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {");
      const c = fnCtx(sig, 2);
      if (stmts.length === 1 && stmts[0].type === "Return" && stmts[0].value) {
        const v = stmts[0].value;
        const fb = fmtBuild([v.type === "Str" ? { lit: v.value } : v.type === "FStr" ? { parts: v.parts } : { expr: v }], "", c);
        out.push(`        write!(f, "${fb.fmt}"${fb.args.map(a => ", " + a).join("")})`);
        M.stats.total++;
      } else {
        const saved = sig.ret; sig.ret = T.str;
        const inner = fnCtx(sig, 3);
        prologue(sig, inner); bodyOf(sig, inner, stmts);
        sig.ret = saved;
        out.push("        let text: String = {", ...inner.out, "        };", '        write!(f, "{}", text)');
        if (containsReturn(stmts.slice(0, -1))) M.diag(sig.node.line, "error", `${sig.name} of ${ci.name} has early returns; check the generated Display impl`);
      }
      out.push("    }", "}");
    }
    return out;
  }
  function emitNew(ci) {
    const sig = ci.newSig, out = [], fields = [...ci.fields];
    const c = fnCtx(sig, 2);
    const params = sig.params.map(p => { typeNote(p.type, `parameter '${p.name}' of ${ci.name}()`, ci.node.line); return `${isCopy(p.type) && p.reassigned ? "mut " : ""}${rid(p.name)}: ${paramType(p)}`; });
    if (sig.fallible) M.needErr = true;
    const head = `    fn new(${params.join(", ")}) -> ${sig.fallible ? `Result<Self, ${ERR}>` : "Self"} {`;
    const wrap = s => (sig.fallible ? `Ok(${s})` : s);
    const lit = inits => {
      if (!fields.length) return [wrap("Self")];
      const parts = fields.map(([name]) => { const code = inits.get(name); return code === rid(name) ? rid(name) : `${rid(name)}: ${code}`; });
      const one = `Self { ${parts.join(", ")} }`;
      if (one.length <= 72) return [wrap(one)];
      return [sig.fallible ? "Ok(Self {" : "Self {", ...parts.map(p => "    " + p + ","), sig.fallible ? "})" : "}"];
    };
    const missing = (name, f, inits) => {
      const d = f.def ? ownedAs(f.def, f.type, c) : defaultVal(f.type);
      if (!f.def) M.diag(ci.node.line, "warn", `field '${name}' of ${ci.name} is not set in __init__; it starts with a default value`);
      inits.set(name, d === null ? "todo!()" : d);
    };
    if (sig.synthetic) {
      const inits = new Map();
      for (const [name, f] of fields) { if (f.classLevel) inits.set(name, rid(name)); else missing(name, f, inits); }
      out.push(head, ...lit(inits).map(l => "        " + l), "    }");
      return out;
    }
    let stmts = sig.node.body;
    const pre = [];
    if (sig.node.comments) for (const cm of sig.node.comments) pre.push("    // " + cm.text.replace(/^ /, ""));
    if (stmts.length && stmts[0].type === "Expr" && stmts[0].value.type === "Str") { pre.push(...docLines(stmts[0].value.value, "///", 1)); stmts = stmts.slice(1); }
    const selfAttr = t => t.type === "Attribute" && t.value.type === "Name" && t.value.id === "self";
    const readsSelf = n => { let r = false; walkExpr(n, x => { if (x.type === "Name" && x.id === "self") r = true; }); return r; };
    const isSuper = s => s.type === "Expr" && s.value.type === "Call" && callee(s.value.func, c).kind === "super";
    const simple = stmts.every(s => s.type === "Pass" || isSuper(s) || (s.type === "Assign" && s.targets.length === 1 && selfAttr(s.targets[0]) && !readsSelf(s.value)) || (s.type === "AnnAssign" && selfAttr(s.target) && s.value && !readsSelf(s.value)));
    const seen = new Set();
    const dup = stmts.some(s => { const t = s.type === "Assign" ? s.targets[0] : s.type === "AnnAssign" ? s.target : null; if (!t || !selfAttr(t)) return false; if (seen.has(t.attr)) return true; seen.add(t.attr); return false; });
    if (simple && !dup) {
      const inits = new Map();
      for (const s of stmts) {
        if (s.type === "Pass" || isSuper(s)) continue;
        const tg = s.type === "Assign" ? s.targets[0] : s.target, f = ci.fields.get(tg.attr);
        M.stats.total++;
        inits.set(tg.attr, ownedAs(s.value, f.type, c));
      }
      for (const [name, f] of fields) if (!inits.has(name)) missing(name, f, inits);
      out.push(...pre, head, ...lit(inits).map(l => "        " + l), "    }");
      return out;
    }
    // general constructor: fields live in locals until the struct is built
    c.initLocals = new Map();
    c.noReturn = true;
    const pnames = new Set(sig.params.map(p => p.name));
    const inits = new Map();
    // how each field is used while the object is being built
    const use = new Map(fields.map(([name]) => [name, { count: 0, top: false, mut: false }]));
    const fieldOf = n => { while (n.type === "Attribute" || n.type === "Subscript") { if (selfAttr(n)) return n.attr; n = n.value; } return null; };
    const scan = (body, top) => {
      for (const s of body) {
        const tgs = s.type === "Assign" ? s.targets : s.type === "AnnAssign" && s.value ? [s.target] : s.type === "AugAssign" ? [s.target] : [];
        for (const tg of tgs) {
          const u = use.get(fieldOf(tg));
          if (!u) continue;
          if (selfAttr(tg) && s.type !== "AugAssign") { if (!u.count) u.top = top; u.count++; } else u.mut = true;
        }
        for (const e of stmtExprs(s)) walkExpr(e, n => {
          if (n.type === "Call" && n.func.type === "Attribute") { const u = use.get(fieldOf(n.func.value)); if (u && !selfAttr(n.func)) u.mut = true; }
        });
        stmtBodies(s).forEach(b => scan(b, false));
      }
    };
    scan(stmts, true);
    for (const [name, f] of fields) {
      const rs = pnames.has(name) || sig.env.has(name) ? rid(name) + "_" : rid(name), u = use.get(name);
      const loc = { t: f.type, mode: "own", rs, declared: !u.top, mut: u.count > 1 || u.mut };
      c.initLocals.set(name, loc);
      inits.set(name, rs);
      if (u.top) continue;
      const d = f.def ? ownedAs(f.def, f.type, c) : defaultVal(f.type);
      if (!u.count && !f.def) M.diag(ci.node.line, "warn", `field '${name}' of ${ci.name} is not set in __init__; it starts with a default value`);
      line(c, d === null ? `let ${rs}: ${rsType(f.type)};` : `let mut ${rs}: ${rsType(f.type)} = ${d};`);
    }
    prologue(sig, c);
    c.ind--; block(stmts.filter(s => !isSuper(s)), c); c.ind++;
    for (const l of lit(inits)) line(c, l);
    out.push(...pre, head, ...c.out, "    }");
    return out;
  }

  // ── a base class with subclasses: an enum over the concrete classes, with the shared methods and fields that are used ──
  function emitEnum(ci, use) {
    const vs = M.variants(ci.name), en = enumName(ci.name), out = [];
    out.push(`/// Any kind of ${ci.name}: the ${ci.instantiated ? "class itself and its" : ""} subclasses of the Python source are the variants.`.replace("the  sub", "the sub"),
      "#[derive(Debug, Clone, PartialEq)]", `enum ${en} {`, ...vs.map(v => `    ${v.name}(${v.name}),`), "}");
    const fns = [];
    const dispatch = (head, arm) => [`    ${head} {`, "        match self {", ...vs.map(v => `            Self::${v.name}(${/\bv\b/.test(arm(v)) ? "v" : "_"}) => ${arm(v)},`), "        }", "    }"];
    for (const m of use.methods) {
      const sig = vs[0].methods.get(m), rsName = DUNDER_RS[m] || rid(m);
      const params = [...(sig.static ? [] : [sig.selfMut ? "&mut self" : "&self"]), ...sig.params.map(p => `${rid(p.name)}: ${paramType(p)}`)];
      let ret = sig.ret && sig.ret.k !== "none" ? rsType(sig.ret) : null;
      if (sig.fallible) ret = `Result<${ret || "()"}, ${ERR}>`;
      fns.push(dispatch(`fn ${rsName}(${params.join(", ")})${ret ? " -> " + ret : ""}`, () => `v.${rsName}(${sig.params.map(p => rid(p.name)).join(", ")})`));
    }
    for (const f of use.fields) { const t = vs[0].fields.get(f).type, cp = isCopy(t); fns.push(dispatch(`fn ${rid(f)}(&self) -> ${cp ? "" : "&"}${t.k === "str" ? "str" : rsType(t)}`, () => `${cp ? "" : "&"}v.${rid(f)}`)); }
    for (const f of use.fieldsMut) { const t = vs[0].fields.get(f).type; fns.push(dispatch(`fn ${rid(f + "_mut")}(&mut self) -> &mut ${rsType(t)}`, () => `&mut v.${rid(f)}`)); }
    for (const k of use.consts) { const t = vs[0].consts.get(k).t; fns.push(dispatch(`fn ${rid(k)}(&self) -> ${t.k === "str" ? "&'static str" : rsType(t)}`, v => `${v.name}::${v.consts.get(k).rs}`)); }
    if (fns.length) { out.push("", `impl ${en} {`); fns.forEach((f, i) => { if (i) out.push(""); out.push(...f); }); out.push("}"); }
    if (use.display) {
      M.uses.add("fmt");
      out.push("", `impl fmt::Display for ${en} {`, "    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {", "        match self {",
        ...vs.map(v => `            Self::${v.name}(v) => fmt::Display::fmt(v, f),`), "        }", "    }", "}");
    }
    return out;
  }

  // ── an Enum class is a Rust enum; name(), value() and the list of all members are added when the code uses them ──
  function emitPyEnum(ci) {
    const out = [], use = ci.enumUse, n = ci.name, ms = ci.members;
    for (const cm of ci.node.comments || []) out.push("// " + cm.text.replace(/^ /, ""));
    if (ci.doc) out.push(...docLines(ci.doc, "///", 0));
    M.stats.total += ms.length;
    out.push("#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord)]", `enum ${n} {`, ...ms.map(m => `    ${m.rs},`), "}");
    if (use.has("from_value")) { use.add("value"); use.add("all"); }
    if (use.has("display")) use.add("name");
    const fns = [], vt = ci.valueType, kc = fnCtx(M.mainSig, 1);
    const table = (head, arm) => [`    ${head} {`, "        match self {", ...ms.map(m => `            ${n}::${m.rs} => ${arm(m)},`), "        }", "    }"];
    if (use.has("all")) fns.push([`    const ALL: [${n}; ${ms.length}] = [${ms.map(m => `${n}::${m.rs}`).join(", ")}];`]);
    if (use.has("name")) fns.push(table("fn name(self) -> &'static str", m => rsStr(m.name)));
    if (use.has("value") && vt) fns.push(table(`fn value(self) -> ${vt.k === "str" ? "&'static str" : rsType(vt)}`, m => ex(m.value, kc).c));
    if (use.has("from_value") && vt) fns.push([`    fn from_value(value: ${vt.k === "str" ? "&str" : rsType(vt)}) -> Option<${n}> {`, "        Self::ALL.into_iter().find(|member| member.value() == value)", "    }"]);
    if (fns.length) { out.push("", `impl ${n} {`); fns.forEach((f, i) => { if (i) out.push(""); out.push(...f); }); out.push("}"); }
    if (use.has("display")) {
      M.uses.add("fmt");
      out.push("", `impl fmt::Display for ${n} {`, "    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {", `        write!(f, "${n}.{}", self.name())`, "    }", "}");
    }
    return out;
  }

  // ── module ──
  // Functions whose every return is a string literal return &'static str. (Methods keep String: a base class and its
  // subclasses must agree on one signature. Functions passed around as values keep String as well.)
  {
    const lits = n => n.type === "Str" || (n.type === "IfExp" && lits(n.body) && lits(n.orelse)) ||
      (n.type === "Call" && n.func.type === "Name" && !n.keywords.length && M.fns.has(n.func.id) && M.fns.get(n.func.id).retStatic && !M.classes.has(n.func.id));
    for (let changed = true; changed;) {
      changed = false;
      for (const sig of M.fns.values()) {
        if (sig.retStatic || !sig.ret || sig.ret.k !== "str" || !sig.node || sig.cls || M.fnValues.has(sig.name)) continue;
        const rets = [];
        let shadow = false;
        eachStmt(sig.node.body, s => { if (s.type === "Return") rets.push(s); });
        for (const r of rets) rewriteNodes([r.value], n => { if (n && n.type === "Call" && n.func.type === "Name" && sig.env && sig.env.has(n.func.id)) shadow = true; });
        if (!shadow && rets.length && rets.every(r => r.value && lits(r.value)) && alwaysReturns(sig.node.body)) { sig.retStatic = true; changed = true; }
      }
    }
  }
  const items = [];
  for (const it of M.order) {
    if (it.kind === "fn") items.push(emitFn(M.fns.get(it.name), 0, null));
    else if (it.kind === "class") { const ci = M.classes.get(it.name); items.push(ci.isEnum || (ci.subs.length && !ci.instantiated && !ci.isExc) ? [] : emitClass(ci)); }
    else if (it.kind === "skipped") {
      const c = fnCtx(M.mainSig, 0);
      if (it.node.comments) for (const cm of it.node.comments) line(c, "// " + cm.text.replace(/^ /, ""));
      M.stats.total++;
      unsupported(it.node, c, it.node.reason);
      items.push(c.out);
    } else {
      const k = M.consts.get(it.name), c = fnCtx(M.mainSig, 0);
      const pre = (it.node.comments || []).map(cm => "// " + cm.text.replace(/^ /, ""));
      const e = coerce(ex(k.node, c), k.t);
      M.stats.total++;
      if (k.rs !== it.name) M.diag(it.node.line, "info", `global '${it.name}' became the constant ${k.rs}`);
      items.push([...pre, `const ${k.rs}: ${k.t.k === "str" ? "&str" : rsType(k.t)} = ${e.c};`]);
    }
  }
  const mc = fnCtx(M.mainSig, 1);
  prologue(M.mainSig, mc);
  bodyOf(M.mainSig, mc, M.mainBody);
  if (!M.mainBody.length) M.diag(0, "info", "the script has no top-level code, so main() is empty");
  for (const cm of M.tailComments) mc.out.push("    // " + cm.text.replace(/^ /, ""));
  const mainFn = mc.out.length ? [`fn main()${M.mainSig.fallible ? ` -> Result<(), ${ERR}>` : ""} {`, ...mc.out, "}"] : ["fn main() {}"];
  // base classes: now that all code is generated it is known which of them are used as "any subclass"
  M.order.forEach((it, i) => {
    if (it.kind !== "class") return;
    const ci = M.classes.get(it.name);
    if (ci.isEnum) { items[i] = emitPyEnum(ci); return; }
    if (!ci.subs.length || ci.isExc) return;
    const use = M.polyUse.get(ci.name), names = M.variants(ci.name).map(v => v.name);
    const pre = (ci.node.comments || []).map(cm => "// " + cm.text.replace(/^ /, ""));
    if (use) items[i] = [...items[i], ...(items[i].length ? [""] : [...pre, ...(ci.doc ? docLines(ci.doc, "///", 0) : [])]), ...emitEnum(ci, use)];
    else if (!ci.instantiated) items[i] = [...pre, `// ${ci.name} is only a base class in the Python source: ${names.join(", ")} each carry the fields and methods it defines.`];
  });

  const head = [];
  if (M.doc) { head.push(...docLines(M.doc, "//!", 0), ""); }
  const useList = names => { const xs = [...new Set(names)].sort((a, b) => (/^[a-z]/.test(a) ? 0 : 1) - (/^[a-z]/.test(b) ? 0 : 1) || (a < b ? -1 : 1)); return xs.length > 1 ? `{${xs.join(", ")}}` : xs[0]; };
  const allSigs = [...M.all, M.mainSig];
  if (allSigs.some(sg => [...sg.params.map(p => p.name), ...sg.env.keys()].some(nm => /[A-Z]/.test(nm) && !M.consts.has(nm) && !M.classes.has(nm) && !M.fns.has(nm) && !M.imports.has(nm)))) head.push("#![allow(non_snake_case)]", "");
  const ndUses = [...M.uses].filter(x => x.startsWith("nd:")).map(x => x.slice(3));
  if (ndUses.length) head.push(`use ndarray::${useList(ndUses)};`);
  const coll = ["HashMap", "HashSet", "VecDeque"].filter(x => M.uses.has(x));
  if (coll.length) head.push(`use std::collections::${coll.length > 1 ? `{${coll.join(", ")}}` : coll[0]};`);
  if (M.uses.has("fmt") || M.needErr) head.push("use std::fmt;");
  const fsUses = [...(M.uses.has("fs") ? ["self"] : []), ...["File", "OpenOptions"].filter(x => M.uses.has(x))];
  if (fsUses.length) head.push(fsUses.length === 1 ? `use std::fs${fsUses[0] === "self" ? "" : "::" + fsUses[0]};` : `use std::fs::{${fsUses.join(", ")}};`);
  if (M.needInput || M.uses.has("io::Write")) head.push("use std::io::Write;");
  if (head.length && head[head.length - 1] !== "") head.push("");
  if (M.needErr) {
    const kinds = [...M.errKinds];
    if (!kinds.length) kinds.push(["Exception", "Exception"]);
    const alts = kinds.map(([, v]) => `${ERR}::${v}(msg)`);
    head.push(
      "/// What can go wrong in this program: one variant per Python exception class, each carrying the message.",
      "#[derive(Debug, Clone, PartialEq)]", `enum ${ERR} {`,
      ...kinds.flatMap(([k, v]) => [`    /// Python's \`${k === "*" ? "Exception" : k}\`.`, `    ${v}(String),`]), "}", "",
      `impl fmt::Display for ${ERR} {`, "    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {", "        match self {",
      ...(alts.join(" | ").length <= 60 ? [`            ${alts.join(" | ")} => write!(f, "{msg}"),`] : [`            ${alts[0]}`, ...alts.slice(1, -1).map(a => `            | ${a}`), `            | ${alts[alts.length - 1]} => write!(f, "{msg}"),`]),
      "        }", "    }", "}", "",
      `impl std::error::Error for ${ERR} {}`, "");
  }
  // stand-ins for Python's library go below main(), so the file starts with the converted program
  const tail = [];
  if (M.needRandom) {
    tail.push(
      "/// Small pseudo-random generator standing in for Python's `random` module.",
      "/// The sequence differs from Python's. Use the `rand` crate for serious work.",
      "#[allow(dead_code)]",
      "mod random {",
      "    use std::sync::atomic::{AtomicU64, Ordering};",
      "",
      "    static STATE: AtomicU64 = AtomicU64::new(0x9E37_79B9_7F4A_7C15);",
      "",
      "    pub fn seed(n: i64) {",
      "        STATE.store((n as u64) ^ 0x9E37_79B9_7F4A_7C15, Ordering::Relaxed);",
      "    }",
      "",
      "    fn next() -> u64 {",
      "        // splitmix64",
      "        let mut z = STATE.fetch_add(0x9E37_79B9_7F4A_7C15, Ordering::Relaxed).wrapping_add(0x9E37_79B9_7F4A_7C15);",
      "        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);",
      "        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);",
      "        z ^ (z >> 31)",
      "    }",
      "",
      "    pub fn random() -> f64 {",
      "        (next() >> 11) as f64 / (1u64 << 53) as f64",
      "    }",
      "",
      "    pub fn uniform(a: f64, b: f64) -> f64 {",
      "        a + (b - a) * random()",
      "    }",
      "",
      "    pub fn randint(a: i64, b: i64) -> i64 {",
      "        a + (next() % ((b - a + 1) as u64)) as i64",
      "    }",
      "",
      "    pub fn gauss(mu: f64, sigma: f64) -> f64 {",
      "        // Box-Muller transform",
      "        let (u1, u2) = (1.0 - random(), random());",
      "        mu + sigma * (-2.0 * u1.ln()).sqrt() * (2.0 * std::f64::consts::PI * u2).cos()",
      "    }",
      "",
      "    pub fn shuffle<T>(xs: &mut [T]) {",
      "        for i in (1..xs.len()).rev() {",
      "            let j = (next() % (i as u64 + 1)) as usize;",
      "            xs.swap(i, j);",
      "        }",
      "    }",
      "",
      "    pub fn choice<T: Clone>(xs: &[T]) -> T {",
      "        xs[(next() % xs.len() as u64) as usize].clone()",
      "    }",
      "",
      "    pub fn permutation(n: i64) -> Vec<i64> {",
      "        let mut order: Vec<i64> = (0..n).collect();",
      "        shuffle(&mut order);",
      "        order",
      "    }",
      "}", "");
  }
  if (M.npHelpers.size) tail.push(...npModule(M.npHelpers, useList), "");
  if (M.needRange) {
    tail.push(
      "/// Python's range(start, stop, step) for a step that is only known at run time (it may be negative).",
      "fn range_step(start: i64, stop: i64, step: i64) -> impl Iterator<Item = i64> {",
      '    assert!(step != 0, "range() arg 3 must not be zero");',
      "    let span = if step > 0 { stop - start } else { start - stop };",
      "    let count = if span > 0 { (span - 1) / step.abs() + 1 } else { 0 };",
      "    (0..count).map(move |k| start + k * step)", "}", "");
  }
  if (M.statFns && M.statFns.size) {
    const want = nm => M.statFns.has(nm), body = [];
    if (want("mean") || want("variance")) body.push([
      "pub fn mean(xs: &[f64]) -> f64 {", "    xs.iter().sum::<f64>() / xs.len() as f64", "}"]);
    if (want("median")) body.push([
      "pub fn median(xs: &[f64]) -> f64 {", "    let mut sorted = xs.to_vec();", "    sorted.sort_by(f64::total_cmp);", "    let mid = sorted.len() / 2;",
      "    if sorted.len() % 2 == 1 { sorted[mid] } else { (sorted[mid - 1] + sorted[mid]) / 2.0 }", "}"]);
    if (want("variance")) body.push([
      "/// `ddof` is 1 for a sample (variance, stdev) and 0 for a whole population (pvariance, pstdev).",
      "pub fn variance(xs: &[f64], ddof: usize) -> f64 {", "    let m = mean(xs);", "    xs.iter().map(|x| (x - m).powi(2)).sum::<f64>() / (xs.len() - ddof) as f64", "}"]);
    tail.push("/// Stand-ins for Python's `statistics` module; they work on f64 values.", "mod statistics {");
    body.forEach((fn, i) => { if (i) tail.push(""); for (const l of fn) tail.push("    " + l); });
    tail.push("}", "");
  }
  if (M.needGroup) {
    tail.push(
      "/// Python's `,` and `_` in a format spec: groups of three digits in front of the decimal point.",
      "fn group_digits(number: String, sep: char) -> String {",
      "    let start = number.find(|ch: char| ch.is_ascii_digit()).unwrap_or(0);",
      "    let end = number[start..].find(|ch: char| !ch.is_ascii_digit()).map_or(number.len(), |p| start + p);",
      "    let mut out = String::from(&number[..start]);",
      "    for (i, ch) in number[start..end].chars().enumerate() {",
      "        if i > 0 && (end - start - i) % 3 == 0 {", "            out.push(sep);", "        }",
      "        out.push(ch);", "    }",
      "    out + &number[end..]", "}", "");
  }
  if (M.needSci) {
    tail.push(
      "/// Python's `e` format: the exponent carries a sign and at least two digits (1.5e+03, 2.0e-07).",
      "fn sci(x: f64, precision: usize, upper: bool) -> String {",
      '    let text = format!("{x:.precision$e}");',
      "    let (mantissa, exponent) = text.split_once('e').unwrap();",
      "    let exponent: i32 = exponent.parse().unwrap();",
      '    format!("{mantissa}{}{}{:02}", if upper { \'E\' } else { \'e\' }, if exponent < 0 { \'-\' } else { \'+\' }, exponent.abs())',
      "}", "");
  }
  if (M.needCenter) {
    tail.push(
      "/// Python's `str.center`: when the padding cannot be split evenly, Python decides the side from the width.",
      "fn center(text: &str, width: usize, fill: char) -> String {",
      "    let len = text.chars().count();",
      "    if width <= len {", "        return text.to_string();", "    }",
      "    let pad = width - len;",
      "    let left = pad / 2 + (pad & width & 1);",
      '    format!("{}{text}{}", fill.to_string().repeat(left), fill.to_string().repeat(pad - left))', "}", "");
  }
  if (M.needCap) {
    tail.push(
      "/// Python's str.capitalize(): first character upper case, the rest lower case.",
      "fn capitalize(text: &str) -> String {", "    let mut chars = text.chars();", "    match chars.next() {",
      "        Some(first) => first.to_uppercase().collect::<String>() + &chars.as_str().to_lowercase(),", "        None => String::new(),", "    }", "}", "");
  }
  if (M.needInput) {
    tail.push(
      "/// Python's input(): print a prompt, read one line from stdin.",
      "fn input(prompt: &str) -> String {", '    print!("{}", prompt);', "    std::io::stdout().flush().unwrap();",
      "    let mut line = String::new();", "    std::io::stdin().read_line(&mut line).unwrap();", "    line.trim_end_matches(['\\n', '\\r']).to_string()", "}", "");
  }
  const outLines = [...head];
  let prevConst = false;
  for (let i = 0; i < items.length; i++) {
    const isConst = M.order[i].kind === "const";
    if (i && !(isConst && prevConst)) outLines.push("");
    outLines.push(...items[i]);
    prevConst = isConst;
  }
  if (items.length) outLines.push("");
  outLines.push(...mainFn);
  while (tail.length && tail[tail.length - 1] === "") tail.pop();
  if (tail.length) outLines.push("", "// ── Support code: stands in for the Python library functions used above ──", "", ...tail);
  return wrapRust(outLines.join("\n").replace(/\n{3,}/g, "\n\n")) + "\n";
}

// ───────────────────────── Public entry point ─────────────────────────
const NOTE_TEXT = {
  int: "Python integers never overflow; here they are i64, and overflow panics in debug builds.",
  euclid: "// and % became div_euclid / rem_euclid. They match Python whenever the divisor is positive.",
  hashorder: "A Python dict or set keeps insertion order; HashMap and HashSet do not. Sort the keys or switch to BTreeMap if the order matters.",
  clone: "Values are cloned wherever ownership is unclear. That is safe, but two Python names for the same list or object become independent copies. Remove clones where a value can be moved or borrowed.",
  debugfmt: "Lists, tuples, dicts and structs are printed with {:?}, so strings inside them show double quotes and structs show Rust syntax.",
  index: "List indexing panics when out of range, and a negative index held in a variable is not wrapped around as in Python.",
  slice: "Slices with out-of-range bounds panic in Rust; Python would clamp them.",
  unwrap: "Optional values are unwrapped where a plain value is needed; that panics on None, where Python would raise a TypeError or AttributeError.",
  round: "round(x, n) is computed as (x * 10^n).round() / 10^n, which can differ from Python in the last digit.",
  bytes: "str.find() returns a byte offset here; it equals Python's character index only for ASCII text.",
  fsum: "sum() of floats adds them one after the other. Python 3.12 and later also corrects the rounding error on the way, so the last digit can differ: 0.1 + 0.2 + 0.3 gives 0.6 there and 0.6000000000000001 here.",
  floatexp: "Floats below 0.0001 or from 1e16 on print as 1e-5 and 1e16; Python writes 1e-05 and 1e+16.",
  arrfmt: "Arrays print in ndarray's layout, [1, 2.5, 3] with commas and no trailing dot, where NumPy prints [1.  2.5 3. ].",
};
function convert(src) {
  let tk, ast;
  try {
    tk = tokenize(src);
    ast = new Parser(tk.toks).module();
  } catch (e) {
    if (e instanceof PyError) return { ok: false, error: e.message, line: e.line };
    throw e;
  }
  try {
    const notes = desugar(ast);
    // The analysis decorates the tree it works on, so each round gets a copy of the clean one. A round can show that a
    // function is called with different kinds of values; it is then copied once per kind and the analysis starts over.
    const st = { n: 0, applied: [], banned: new Set() };
    tagNodes(ast.body, st);
    let M;
    for (let round = 0; ; round++) {
      M = buildModule(cloneAst(ast), src, tk.comments);
      for (const nt of notes.concat(specializeNotes(st))) M.diag(nt.line, nt.level, nt.msg);
      analyze(M);
      if (round >= 6 || !specialize(ast, M, st)) break;
    }
    reportShapeClashes(M);
    const rust = generate(M);
    const diags = M.diags.slice().sort((a, b) => ({ error: 0, warn: 1, info: 2 }[a.level] - { error: 0, warn: 1, info: 2 }[b.level]) || a.line - b.line);
    for (const k of Object.keys(NOTE_TEXT)) if (M.notes.has(k)) diags.push({ line: 0, level: "note", msg: NOTE_TEXT[k] });
    if (M.crates.size) diags.push({ line: 0, level: "note", msg: `This program uses ${[...M.crates].map(([k, v]) => `the ${k} crate (${v})`).join(" and ")}, so it is built with Cargo (cargo run), not with rustc alone. The matching Cargo.toml comes with the result.` });
    const cargo = M.crates.size ? ["[package]", 'name = "converted"', 'version = "0.1.0"', 'edition = "2021"', "", "[dependencies]", ...[...M.crates].map(([k, v]) => `${k} = "${v}"`)].join("\n") + "\n" : null;
    return { ok: true, rust, cargo, diags, stats: M.stats };
  } catch (e) {
    if (e instanceof PyError) return { ok: false, error: e.message, line: e.line };
    return { ok: false, error: "The converter hit an internal error on this input: " + e.message, line: 0, internal: true, stack: e.stack };
  }
}
