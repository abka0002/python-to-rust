// ───────────────────────── AST rewrites: Python constructs brought into a shape the converter handles ─────────────────────────
// All of these run on the parsed tree before any analysis. They never guess: when a pattern does not fit, the code is left alone
// and the usual "not converted" path reports it.
const RENAMES = new Map(); // Python name → Rust name, for the few names that have to change (main → run)
const cloneAst = n => JSON.parse(JSON.stringify(n));
const mkName = (id, line) => ({ type: "Name", id, line });
const mkAttr = (value, attr, line) => ({ type: "Attribute", value, attr, line });
const mkCall = (func, args, line) => ({ type: "Call", func, args, keywords: [], line });
const isDoc = s => !!s && s.type === "Expr" && s.value.type === "Str";

// every statement of a body, without entering nested functions or classes
function eachStmt(stmts, f) {
  for (const s of stmts) { f(s, stmts); for (const b of stmtBodies(s)) eachStmt(b, f); }
}
// replace statements in place; f returns the replacement list, or null to keep the statement
function mapStmts(stmts, f) {
  for (let i = 0; i < stmts.length; i++) {
    for (const b of stmtBodies(stmts[i])) mapStmts(b, f);
    const r = f(stmts[i]);
    if (r) { stmts.splice(i, 1, ...r); i += r.length - 1; }
  }
}
// visit every node of a subtree (statements and expressions, nested functions included); f may return a replacement
function rewriteNodes(node, f) {
  if (!node || typeof node !== "object") return node;
  if (Array.isArray(node)) { for (let i = 0; i < node.length; i++) node[i] = rewriteNodes(node[i], f); return node; }
  for (const k of Object.keys(node)) { const v = node[k]; if (v && typeof v === "object" && k !== "comments") node[k] = rewriteNodes(v, f); }
  if (node.type) { const r = f(node); if (r !== undefined) return r; }
  return node;
}
function namesIn(node) {
  const out = new Set();
  rewriteNodes(node, n => { if (n.type === "Name") out.add(n.id); else if (n.type === "FunctionDef") { out.add(n.name); n.params.forEach(p => out.add(p.name)); } });
  return out;
}
const freshName = (taken, ...candidates) => { for (const c of candidates) if (!taken.has(c)) return c; let k = 2; while (taken.has(candidates[0] + k)) k++; return candidates[0] + k; };

// ── generators: collect the yielded values in a list ──
function genToList(fn, notes) {
  let endless = false, yields = 0;
  const hasYield = body => { let y = false; eachStmt(body, s => { if (s.type === "Yield" || s.type === "YieldFrom") y = true; }); return y; };
  const hasBreak = body => body.some(s => s.type === "Break" || (s.type !== "For" && s.type !== "While" && stmtBodies(s).some(hasBreak)));
  const hasReturn = body => { let r = false; eachStmt(body, s => { if (s.type === "Return") r = true; }); return r; };
  eachStmt(fn.body, s => {
    if (s.type === "Yield" || s.type === "YieldFrom") yields++;
    if (s.type === "While" && ((s.test.type === "Bool" && s.test.value) || (s.test.type === "Num" && s.test.value === 1)) && hasYield(s.body) && !hasBreak(s.body) && !hasReturn(s.body)) endless = true;
  });
  if (!yields) return fn;
  if (endless) return { type: "Unsupported", line: fn.line, endLine: fn.endLine, reason: `${fn.name}() is a generator that never ends (while True: yield …). That is not supported: in Rust it needs a hand-written Iterator` };
  const acc = freshName(namesIn(fn), "items", "values", "collected");
  mapStmts(fn.body, s => {
    const at = { line: s.line, endLine: s.endLine, comments: s.comments };
    if (s.type === "Yield") return [{ type: "Expr", ...at, value: mkCall(mkAttr(mkName(acc, s.line), "append", s.line), [s.value || { type: "NoneLit", line: s.line }], s.line) }];
    if (s.type === "YieldFrom") return [{ type: "Expr", ...at, value: mkCall(mkAttr(mkName(acc, s.line), "extend", s.line), [s.value], s.line) }];
    if (s.type === "Return") return [{ type: "Return", ...at, value: mkName(acc, s.line) }];
    return null;
  });
  const first = isDoc(fn.body[0]) ? 1 : 0, at = fn.body[first] ? fn.body[first].line : fn.line;
  fn.body.splice(first, 0, { type: "Assign", targets: [mkName(acc, at)], value: { type: "List", elts: [], line: at }, line: at, endLine: at });
  if (!alwaysReturns(fn.body)) fn.body.push({ type: "Return", value: mkName(acc, fn.endLine), line: fn.endLine, endLine: fn.endLine });
  fn.isGen = false;
  fn.wasGen = true;
  notes.push({ line: fn.line, level: "info", msg: `${fn.name}() is a generator. Here it collects all its values in a Vec and returns it, so the values are no longer produced one at a time` });
  return fn;
}
function desugarGenerators(stmts, notes) {
  for (let i = 0; i < stmts.length; i++) {
    const s = stmts[i];
    if (s.type === "FunctionDef") { desugarGenerators(s.body, notes); if (s.isGen) stmts[i] = genToList(s, notes); }
    else if (s.type === "ClassDef") desugarGenerators(s.body, notes);
    else for (const b of stmtBodies(s)) desugarGenerators(b, notes);
  }
}

// ── `name = lambda …` is a def ──
function lambdaDefs(stmts) {
  for (let i = 0; i < stmts.length; i++) {
    const s = stmts[i];
    if (s.type === "FunctionDef" || s.type === "ClassDef") lambdaDefs(s.body);
    else for (const b of stmtBodies(s)) lambdaDefs(b);
    if (s.type === "Assign" && s.targets.length === 1 && s.targets[0].type === "Name" && s.value.type === "Lambda") {
      const lam = s.value;
      stmts[i] = {
        type: "FunctionDef", name: s.targets[0].id, params: lam.params.map(p => ({ name: p.name, ann: null, def: p.def })), vararg: null, kwarg: null, returns: null,
        body: [{ type: "Return", value: lam.body, line: s.line, endLine: s.endLine }], decorators: [], line: s.line, endLine: s.endLine, comments: s.comments, fromLambda: true,
      };
    }
  }
}

// ── nested functions: lifted to module level, with the outer variables they read passed as extra arguments ──
function fnScope(fn) {
  const locals = new Set(fn.params.map(p => p.name)), reads = new Set(), declared = new Set(), nested = [];
  if (fn.vararg) locals.add(fn.vararg);
  if (fn.kwarg) locals.add(fn.kwarg);
  const read = (n, bound) => {
    if (!n) return;
    if (n.type === "Name") { if (!bound || !bound.has(n.id)) reads.add(n.id); return; }
    if (["ListComp", "SetComp", "GenExp", "DictComp"].includes(n.type)) {
      const b = new Set(bound || []);
      for (const g of n.gens) { read(g.iter, b); targetNames(g.target).forEach(x => b.add(x)); g.ifs.forEach(x => read(x, b)); }
      if (n.type === "DictComp") { read(n.key, b); read(n.value, b); } else read(n.elt, b);
      return;
    }
    if (n.type === "Lambda") { const b = new Set(bound || []); n.params.forEach(p => { read(p.def, bound); b.add(p.name); }); read(n.body, b); return; }
    if (n.type === "NamedExpr") { read(n.value, bound); locals.add(n.target); return; }
    for (const k of exprKids(n)) read(k, bound);
  };
  const target = t => {
    if (t.type === "Name") locals.add(t.id);
    else if (t.type === "Tuple" || t.type === "List") t.elts.forEach(target);
    else if (t.type === "Starred") target(t.value);
    else read(t);
  };
  const visit = stmts => {
    for (const s of stmts) {
      switch (s.type) {
        case "FunctionDef": locals.add(s.name); nested.push(s); s.params.forEach(p => read(p.def)); break;
        case "ClassDef": locals.add(s.name); break;
        case "Assign": s.targets.forEach(target); read(s.value); break;
        case "AugAssign": target(s.target); if (s.target.type === "Name") reads.add(s.target.id); read(s.value); break;
        case "AnnAssign": target(s.target); read(s.value); break;
        case "For": target(s.target); read(s.iter); break;
        case "With": s.items.forEach(it => { read(it.ctx); if (it.v) target(it.v); }); break;
        case "Try": s.handlers.forEach(h => { if (h.name) locals.add(h.name); }); break;
        case "Global": s.names.forEach(nm => declared.add(nm)); break;
        case "Import": s.names.forEach(nm => locals.add(nm.as || nm.mod.split(".")[0])); break;
        case "ImportFrom": s.names.forEach(nm => locals.add(nm.as || nm.name)); break;
        default: stmtExprs(s).forEach(e => read(e));
      }
      stmtBodies(s).forEach(visit);
    }
  };
  visit(fn.body);
  return { locals, reads, declared, nested };
}
// names a function reads but does not define itself (its own nested functions included)
function freeNames(fn) {
  const sc = fnScope(fn), out = new Set();
  for (const r of sc.reads) if (!sc.locals.has(r)) out.add(r);
  for (const g of sc.nested) for (const r of freeNames(g)) if (!sc.locals.has(r)) out.add(r);
  return out;
}
function liftNested(ast, notes) {
  const taken = new Set();
  for (const s of ast.body) { if (s.type === "FunctionDef" || s.type === "ClassDef") taken.add(s.name); }
  // `outer` = names visible from the enclosing functions; `lifted` collects the new module-level functions
  const process = (fn, outer, lifted, label) => {
    const sc = fnScope(fn);
    const scope = new Set([...outer, ...sc.locals]);
    const found = [];
    eachStmt(fn.body, (s, list) => { if (s.type === "FunctionDef") found.push({ g: s, list }); });
    if (!found.length) return;
    for (const { g } of found) process(g, scope, lifted, label + "_" + g.name);
    // which nested functions are only ever called directly?
    const cands = [];
    for (const { g, list } of found) {
      const gs = fnScope(g);
      const callFuncs = new Set();
      let valueUse = false, defs = 0;
      rewriteNodes(fn.body, n => { if (n.type === "Call" && n.func.type === "Name" && n.func.id === g.name) callFuncs.add(n.func); });
      rewriteNodes(fn.body, n => { if (n.type === "Name" && n.id === g.name && !callFuncs.has(n)) valueUse = true; if (n.type === "FunctionDef" && n.name === g.name) defs++; });
      const why = g.isGen ? "it is a generator" : g.decorators.length ? "it has a decorator" : g.vararg || g.kwarg ? "it takes *args or **kwargs" : gs.declared.size ? "it rebinds outer variables (nonlocal)"
        : valueUse ? "it is passed around as a value" : defs > 1 ? "it is defined more than once" : null;
      if (why) { g.nestedWhy = why; continue; }
      cands.push({ g, list, caps: new Set([...freeNames(g)].filter(nm => scope.has(nm) && nm !== g.name)) });
    }
    // a nested function that calls a sibling also needs what the sibling needs
    for (let changed = true; changed;) {
      changed = false;
      for (const a of cands) {
        const calls = namesIn(a.g.body), own = fnScope(a.g).locals;
        for (const b of cands) if (b !== a && calls.has(b.g.name)) for (const nm of b.caps) if (!a.caps.has(nm) && !own.has(nm)) { a.caps.add(nm); changed = true; }
      }
    }
    for (const cd of cands) {
      const { g, list } = cd, caps = [...cd.caps];
      const name = freshName(taken, `${label}_${g.name}`.replace(/^_+/, ""));
      taken.add(name);
      const capParam = nm => (nm === "self" ? "this" : nm);
      rewriteNodes(fn.body, n => {
        if (n.type === "Call" && n.func.type === "Name" && n.func.id === g.name) { n.func.id = name; n.args.unshift(...caps.map(nm => mkName(nm, n.line))); }
      });
      list.splice(list.indexOf(g), 1);
      if (caps.includes("self")) rewriteNodes(g.body, n => { if (n.type === "Name" && n.id === "self") n.id = "this"; });
      g.params = [...caps.map(nm => ({ name: capParam(nm), ann: null, def: null })), ...g.params];
      g.liftedFrom = fn.name;
      g.pyName = g.name;
      g.name = name;
      lifted.push(g);
      notes.push({ line: g.line, level: "info", msg: `the nested function ${g.pyName}() became the separate function ${name}()${caps.length ? `; the outer variable${caps.length > 1 ? "s" : ""} it reads (${caps.join(", ")}) ${caps.length > 1 ? "are" : "is"} passed in as extra argument${caps.length > 1 ? "s" : ""}` : ""}` });
    }
  };
  for (let i = 0; i < ast.body.length; i++) {
    const s = ast.body[i], lifted = [];
    if (s.type === "FunctionDef") process(s, new Set(), lifted, s.name);
    else if (s.type === "ClassDef") { for (const m of s.body) if (m.type === "FunctionDef") process(m, new Set(), lifted, s.name.toLowerCase() + "_" + m.name.replace(/^_+|_+$/g, "")); }
    if (lifted.length) { ast.body.splice(i, 0, ...lifted); i += lifted.length; }
  }
}

// ── def main(): Rust's entry point has that name already ──
function mergeMain(ast, notes) {
  const fn = ast.body.find(s => s.type === "FunctionDef" && s.name === "main");
  if (!fn) return;
  let refs = 0;
  rewriteNodes(ast.body, n => { if (n.type === "Name" && n.id === "main") refs++; });
  const isGuard = s => s.type === "If" && s.test.type === "Compare" && s.test.left.type === "Name" && s.test.left.id === "__name__";
  const isCall = v => v.type === "Call" && v.func.type === "Name" && v.func.id === "main" && !v.args.length && !v.keywords.length;
  const isExit = v => v.type === "Call" && v.args.length === 1 && isCall(v.args[0]) && ((v.func.type === "Attribute" && v.func.attr === "exit") || (v.func.type === "Name" && (v.func.id === "exit" || v.func.id === "SystemExit")));
  let spot = null;
  for (const list of [ast.body, ...ast.body.filter(isGuard).map(s => s.body)]) {
    const k = list.findIndex(s => (s.type === "Expr" && (isCall(s.value) || isExit(s.value))) || (s.type === "Raise" && s.exc && isExit(s.exc)));
    if (k >= 0) spot = { list, k };
  }
  let returnsValue = false;
  eachStmt(fn.body, s => { if (s.type === "Return" && s.value && s.value.type !== "NoneLit") returnsValue = true; });
  if (spot && refs === 1 && !fn.params.length && !fn.vararg && !fn.kwarg && !fn.decorators.length && !fn.isGen && !returnsValue) {
    // the usual `if __name__ == "__main__": main()`: its body simply is the Rust main
    spot.list.splice(spot.k, 1, ...fn.body);
    ast.body.splice(ast.body.indexOf(fn), 1);
    return;
  }
  const taken = new Set(ast.body.filter(s => s.type === "FunctionDef" || s.type === "ClassDef").map(s => s.name));
  const name = freshName(taken, "run", "run_main", "main_fn");
  RENAMES.set("main", name);
  notes.push({ line: fn.line, level: "info", msg: `Python's main() is called ${name}() here: fn main is already the entry point of a Rust program` });
}

// ── inheritance: every class gets its own copy of what it inherits ──
function flattenClasses(ast, notes) {
  const classes = new Map();
  for (const s of ast.body) if (s.type === "ClassDef") classes.set(s.name, s);
  const baseNames = c => c.bases.map(b => (b.type === "Name" ? b.id : b.type === "Attribute" ? b.attr : "?"));
  const isExc = (name, seen = new Set()) => BUILTIN_EXC.has(name) || (classes.has(name) && !seen.has(name) && baseNames(classes.get(name)).some(b => isExc(b, seen.add(name))));
  const isSuperCall = (n, method, parent) => n.type === "Call" && n.func.type === "Attribute" && n.func.attr === method &&
    ((n.func.value.type === "Call" && n.func.value.func.type === "Name" && n.func.value.func.id === "super") ||
      (n.func.value.type === "Name" && n.func.value.id === parent && n.args.length && n.args[0].type === "Name" && n.args[0].id === "self"));
  const superArgs = n => (n.func.value.type === "Name" ? n.args.slice(1) : n.args);
  const done = new Set();
  const subst = (body, from, to) => rewriteNodes(body, n => (n.type === "Name" && n.id === from ? { ...cloneAst(to), line: n.line } : undefined));

  function inlineInit(mine, baseInit, cls, parent) {
    const params = baseInit.params.slice(1);
    const used = namesIn(mine);
    let inlined = false;
    mapStmts(mine.body, s => {
      if (s.type !== "Expr" || !isSuperCall(s.value, "__init__", parent)) return null;
      const call = s.value, args = superArgs(call), pre = [];
      const body = cloneAst(baseInit.body.filter((x, i) => !(i === 0 && isDoc(x))));
      const baseLocals = new Set(), reassigned = new Set();
      eachStmt(body, x => {
        const tgs = x.type === "Assign" ? x.targets : x.type === "AugAssign" || x.type === "AnnAssign" || x.type === "For" ? [x.target] : [];
        for (const tg of tgs) for (const nm of targetNames(tg)) (params.some(p => p.name === nm) ? reassigned : baseLocals).add(nm);
      });
      for (const nm of baseLocals) if (used.has(nm)) subst(body, nm, mkName(nm + "_base", s.line));
      params.forEach((p, i) => {
        const kw = call.keywords.find(k => k.name === p.name);
        const a = i < args.length ? args[i] : kw ? kw.value : p.def ? cloneAst(p.def) : null;
        if (!a) { notes.push({ line: s.line, level: "error", msg: `super().__init__() in ${cls.name} gives no value for '${p.name}'` }); return; }
        const simple = ["Name", "Num", "Str", "Bool", "NoneLit"].includes(a.type) && !reassigned.has(p.name) && !(a.type === "Name" && baseLocals.has(a.id));
        if (simple) { if (!(a.type === "Name" && a.id === p.name)) subst(body, p.name, a); return; }
        const tmp = used.has(p.name) ? freshName(used, p.name + "_") : p.name;
        used.add(tmp);
        pre.push({ type: "Assign", targets: [mkName(tmp, s.line)], value: a, line: s.line, endLine: s.line });
        if (tmp !== p.name) subst(body, p.name, mkName(tmp, s.line));
      });
      for (const x of [...pre, ...body]) { x.line = s.line; x.endLine = s.endLine; delete x.comments; }
      if (s.comments && (pre[0] || body[0])) (pre[0] || body[0]).comments = s.comments;
      inlined = true;
      return [...pre, ...body];
    });
    return inlined;
  }

  const flatten = c => {
    if (done.has(c.name)) return;
    done.add(c.name);
    if (isExc(c.name)) return;
    // only a plain name can be a class of this file (module.Class comes from elsewhere)
    const parents = c.bases.filter(b => b.type === "Name" && b.id !== c.name && classes.has(b.id) && !isExc(b.id)).map(b => b.id);
    if (!parents.length) return;
    if (parents.length > 1) notes.push({ line: c.line, level: "error", msg: `class ${c.name} has several base classes; only ${parents[0]} is taken into account` });
    const P = classes.get(parents[0]);
    flatten(P);
    for (let up = P, depth = 0; up; up = classes.get(up.parent), depth++) if (up === c || depth > 50) return; // a cycle is not valid Python
    c.parent = P.name;
    const own = new Map(), ownAttrs = new Set(), taken = new Set();
    for (const s of c.body) {
      if (s.type === "FunctionDef") { own.set(s.name, s); taken.add(s.name); }
      else if (s.type === "Assign") s.targets.forEach(t => targetNames(t).forEach(x => ownAttrs.add(x)));
      else if (s.type === "AnnAssign") targetNames(s.target).forEach(x => ownAttrs.add(x));
    }
    for (const s of P.body) if (s.type === "FunctionDef") taken.add(s.name);
    const attrs = [], methods = [];
    for (const s of P.body) {
      if (s.type === "FunctionDef") {
        const mine = own.get(s.name);
        if (!mine) { const copy = cloneAst(s); copy.inheritedFrom = s.inheritedFrom || P.name; delete copy.comments; methods.push(copy); continue; }
        if (s.name === "__init__") { inlineInit(mine, s, c, P.name); continue; }
        let usesSuper = false;
        rewriteNodes(mine.body, n => { if (isSuperCall(n, s.name, P.name)) usesSuper = true; });
        if (!usesSuper) continue;
        const helper = freshName(taken, `${P.name.toLowerCase()}_${s.name.replace(/^_+|_+$/g, "")}`);
        taken.add(helper);
        const copy = cloneAst(s);
        copy.name = helper; copy.inheritedFrom = P.name; copy.superOf = s.name; delete copy.comments;
        methods.push(copy);
        rewriteNodes(mine.body, n => {
          if (!isSuperCall(n, s.name, P.name)) return undefined;
          n.args = superArgs(n);
          n.func = mkAttr(mkName("self", n.line), helper, n.line);
          return undefined;
        });
      } else if (s.type === "Assign" || s.type === "AnnAssign") {
        const names = s.type === "Assign" ? s.targets.flatMap(t => targetNames(t)) : targetNames(s.target);
        if (names.length && names.every(nm => !ownAttrs.has(nm))) { const copy = cloneAst(s); delete copy.comments; attrs.push(copy); }
      }
    }
    const doc = isDoc(c.body[0]) ? [c.body[0]] : [];
    c.body = [...doc, ...attrs, ...c.body.slice(doc.length), ...methods];
  };
  for (const c of classes.values()) flatten(c);
}

// ── `global x` inside a function: Rust has no freely mutable module state, so the function is reported as a whole ──
function globalFns(ast) {
  ast.body = ast.body.map(s => {
    if (s.type !== "FunctionDef") return s;
    const names = [];
    eachStmt(s.body, x => { if (x.type === "Global" && x.kw === "global") for (const nm of x.names) if (!names.includes(nm)) names.push(nm); });
    if (!names.length) return s;
    const what = names.length > 1 ? `the module-level variables ${names.join(", ")}` : `the module-level variable ${names[0]}`;
    return { type: "Unsupported", line: s.line, endLine: s.endLine, comments: s.comments,
      reason: `${s.name}() changes ${what} (global). Rust has no freely mutable globals: pass the value in as a parameter and return the new one` };
  });
}

// ── `def softmax(x, axis=-1)`: NumPy needs the axis as a constant. When no call sets the parameter,
//    its default value takes its place and the parameter disappears. ──
function foldAxisParams(ast, notes) {
  const isConst = d => !!d && (d.type === "Num" || d.type === "NoneLit" || (d.type === "UnaryOp" && d.op === "-" && d.operand.type === "Num"));
  const fold = (fn, callsOf, label) => {
    for (const p of [...fn.params]) {
      if (!isConst(p.def)) continue;
      let asAxis = false, assigned = false;
      rewriteNodes(fn.body, n => { if (n.type === "Call") for (const k of n.keywords) if (k.name === "axis" && k.value.type === "Name" && k.value.id === p.name) asAxis = true; });
      if (!asAxis) continue;
      eachStmt(fn.body, s => {
        const tgs = s.type === "Assign" ? s.targets : s.type === "AugAssign" || s.type === "AnnAssign" || s.type === "For" ? [s.target] : [];
        if (tgs.some(t => namesIn(t).has(p.name))) assigned = true;
      });
      const idx = fn.params.indexOf(p);
      if (assigned || !callsOf(idx, p.name)) continue;
      fn.params.splice(idx, 1);
      const def = p.def;
      rewriteNodes(fn.body, n => (n.type === "Name" && n.id === p.name ? { ...cloneAst(def), line: n.line } : undefined));
      notes.push({ line: fn.line, level: "info", msg: `the parameter ${p.name} of ${label} always has its default value in this program. NumPy needs the axis as a constant, so the default is built into the function and the parameter is gone` });
    }
  };
  for (const s of ast.body) {
    if (s.type !== "FunctionDef" || s.vararg || s.kwarg || s.decorators.length) continue;
    // true when every use of the function is a direct call that leaves parameter number idx alone
    const callsOf = (idx, pname) => {
      const funcs = new Set();
      let ok = true;
      rewriteNodes(ast.body, n => {
        if (n.type !== "Call" || n.func.type !== "Name" || n.func.id !== s.name) return;
        funcs.add(n.func);
        if (n.args.length > idx || n.args.some(a => a.type === "Starred") || n.keywords.some(k => !k.name || k.name === pname)) ok = false;
      });
      rewriteNodes(ast.body, n => { if (n.type === "Name" && n.id === s.name && !funcs.has(n)) ok = false; });
      return ok;
    };
    fold(s, callsOf, s.name + "()");
  }
}

// ── module-level variables read inside functions ──
// A Rust function cannot see the variables of main(). Plain literals become consts (buildModule decides that);
// every other module-level variable a function reads is handed to it as an extra leading argument, at each call.
function globalsToParams(ast, notes) {
  const isLit = n => n.type === "Num" || n.type === "Str" || n.type === "Bool" || (n.type === "UnaryOp" && n.op === "-" && n.operand.type === "Num") ||
    (n.type === "BinOp" && "+-*/".includes(n.op) && isLit(n.left) && isLit(n.right) && n.left.type !== "Str" && n.right.type !== "Str");
  // `a, b = 1, 2` at module level: two plain assignments, so that both can become consts
  for (let i = 0; i < ast.body.length; i++) {
    const s = ast.body[i], tg = s.type === "Assign" && s.targets.length === 1 ? s.targets[0] : null;
    if (!tg || tg.type !== "Tuple" || s.value.type !== "Tuple" || tg.elts.length !== s.value.elts.length || !tg.elts.every(e => e.type === "Name") || !s.value.elts.every(isLit)) continue;
    if (new Set(tg.elts.map(e => e.id)).size !== tg.elts.length) continue;
    const parts = tg.elts.map((t, k) => ({ type: "Assign", targets: [t], value: s.value.elts[k], line: s.line, endLine: s.endLine }));
    ast.body.splice(i, 1, ...parts);
    i += parts.length - 1;
  }
  const fns = new Map(), taken = new Set();
  for (const s of ast.body) {
    if (s.type === "FunctionDef") fns.set(s.name, s);
    if (s.type === "FunctionDef" || s.type === "ClassDef") taken.add(s.name);
    if (s.type === "Import") s.names.forEach(nm => taken.add(nm.as || nm.mod.split(".")[0]));
    if (s.type === "ImportFrom") s.names.forEach(nm => taken.add(nm.as || nm.name));
  }
  if (!fns.size) return;
  const isGuard = s => s.type === "If" && s.test.type === "Compare" && s.test.left.type === "Name" && s.test.left.id === "__name__";
  const top = [];
  for (const s of ast.body) { if (s.type === "FunctionDef" || s.type === "ClassDef") continue; if (isGuard(s)) top.push(...s.body); else top.push(s); }
  // the variables of the script, in the order they first appear; `plain` counts the way buildModule does for consts
  const vars = [], plain = new Map(), litOnce = new Set();
  const add = nm => { if (!vars.includes(nm) && !taken.has(nm)) vars.push(nm); };
  eachStmt(top, s => {
    const tgs = s.type === "Assign" ? s.targets : s.type === "AugAssign" || s.type === "AnnAssign" || s.type === "For" ? [s.target] : s.type === "With" ? s.items.map(it => it.v).filter(Boolean) : [];
    for (const tg of tgs) targetNames(tg).forEach(add);
    if (s.type === "Try") for (const h of s.handlers) if (h.name) add(h.name);
    const names = s.type === "Assign" ? s.targets.filter(t => t.type === "Name").map(t => t.id) : (s.type === "AugAssign" || s.type === "AnnAssign") && s.target.type === "Name" ? [s.target.id] : [];
    for (const nm of names) plain.set(nm, (plain.get(nm) || 0) + (s.type === "AugAssign" ? 2 : 1));
  });
  for (const s of ast.body) {
    const tg = s.type === "Assign" && s.targets.length === 1 ? s.targets[0] : s.type === "AnnAssign" ? s.target : null;
    if (tg && tg.type === "Name" && s.value && isLit(s.value) && plain.get(tg.id) === 1) litOnce.add(tg.id);
  }
  const globals = new Set(vars.filter(nm => !litOnce.has(nm)));
  if (!globals.size) return;
  // what each function reads directly, and whom it calls
  const needs = new Map(), calls = new Map(), locals = new Map();
  for (const [name, f] of fns) {
    needs.set(name, new Set([...freeNames(f)].filter(nm => globals.has(nm))));
    locals.set(name, fnScope(f).locals);
    const cs = new Set();
    rewriteNodes(f.body, n => { if (n.type === "Call" && n.func.type === "Name" && fns.has(n.func.id) && !locals.get(name).has(n.func.id)) cs.add(n.func.id); });
    calls.set(name, cs);
  }
  // functions that cannot take extra arguments: passed around as values, decorated, or called from a class
  const fixed = new Set();
  {
    const callFuncs = new Set();
    rewriteNodes(ast.body, n => { if (n.type === "Call" && n.func.type === "Name" && fns.has(n.func.id)) callFuncs.add(n.func); });
    rewriteNodes(ast.body, n => { if (n.type === "Name" && fns.has(n.id) && !callFuncs.has(n)) fixed.add(n.id); });
    for (const [name, f] of fns) if (f.decorators.length || f.kwarg) fixed.add(name);
    for (const s of ast.body) if (s.type === "ClassDef") rewriteNodes(s.body, n => { if (n.type === "Call" && n.func.type === "Name" && fns.has(n.func.id)) fixed.add(n.func.id); });
  }
  // a caller hands on what its callees need; where it cannot (it is fixed, or uses the name for something of its own), the callee stays as it is
  const out = new Set();
  for (let changed = true; changed;) {
    changed = false;
    for (const [f, cs] of calls) for (const g of cs) {
      if (out.has(g) || !needs.get(g).size) continue;
      const clash = [...needs.get(g)].some(nm => locals.get(f).has(nm));
      if (clash || out.has(f) || (fixed.has(f) && [...needs.get(g)].some(nm => !needs.get(f).has(nm)))) { out.add(g); changed = true; continue; }
      for (const nm of needs.get(g)) if (!needs.get(f).has(nm)) { needs.get(f).add(nm); changed = true; }
    }
    for (const f of fixed) if (needs.get(f).size && !out.has(f)) { out.add(f); changed = true; }
  }
  for (const [name, f] of fns) {
    if (out.has(name) || !needs.get(name).size) continue;
    const names = vars.filter(nm => needs.get(name).has(nm));
    f.params.unshift(...names.map(nm => ({ name: nm, ann: null, def: null })));
    rewriteNodes(ast.body, n => { if (n.type === "Call" && n.func.type === "Name" && n.func.id === name) n.args.unshift(...names.map(nm => mkName(nm, n.line))); });
    notes.push({ line: f.line, level: "info", msg: `${f.pyName || name}() reads the module-level variable${names.length > 1 ? "s" : ""} ${names.join(", ")}. A Rust function cannot see the variables of main(), so ${names.length > 1 ? "they are" : "it is"} passed in as extra argument${names.length > 1 ? "s" : ""}` });
  }
}

// ── np.c_[a, b] and np.r_[a, b]: NumPy's indexing shorthands for joining arrays ──
function numpyJoinTricks(ast) {
  const aliases = new Set();
  for (const s of ast.body) if (s.type === "Import") for (const nm of s.names) if (nm.mod === "numpy") aliases.add(nm.as || "numpy");
  if (!aliases.size) return;
  rewriteNodes(ast.body, n => {
    if (n.type !== "Subscript" || n.value.type !== "Attribute" || n.value.value.type !== "Name" || !aliases.has(n.value.value.id)) return undefined;
    const f = n.value.attr === "c_" ? "column_stack" : n.value.attr === "r_" ? "concatenate" : null;
    const parts = n.index.type === "Tuple" ? n.index.elts : [n.index];
    if (!f || parts.some(p => p.type === "Slice")) return undefined;
    return mkCall(mkAttr(mkName(n.value.value.id, n.line), f, n.line), [{ type: "Tuple", elts: parts, line: n.line }], n.line);
  });
}

// ── round(x, ndigits=2), text.split(sep=","), np.round(a, decimals=2): the same call with the argument in its place ──
const KW_BUILTIN = { round: ["number", "ndigits"], int: ["x", "base"], sum: ["iterable", "start"], enumerate: ["iterable", "start"], pow: ["base", "exp"], open: ["file", "mode"] };
const KW_METHOD = {
  split: ["sep", "maxsplit"], rsplit: ["sep", "maxsplit"], strip: ["chars"], lstrip: ["chars"], rstrip: ["chars"], replace: ["old", "new", "count"],
  center: ["width", "fillchar"], ljust: ["width", "fillchar"], rjust: ["width", "fillchar"], zfill: ["width"], get: ["key", "default"], setdefault: ["key", "default"],
  round: ["decimals"], astype: ["dtype"], dot: ["b"], most_common: ["n"],
};
const KW_NUMPY = {
  round: ["a", "decimals"], around: ["a", "decimals"], allclose: ["a", "b", "rtol", "atol"], linspace: ["start", "stop", "num"], full: ["shape", "fill_value"],
  where: ["condition", "x", "y"], dot: ["a", "b"], maximum: ["x1", "x2"], minimum: ["x1", "x2"], power: ["x1", "x2"], arange: ["start", "stop", "step"],
  zeros: ["shape"], ones: ["shape"], eye: ["N"], identity: ["n"], clip: ["a", "a_min", "a_max"], reshape: ["a", "newshape"], outer: ["a", "b"],
};
function kwToPositional(ast) {
  const own = new Set(), methods = new Set(), np = new Set();
  for (const s of ast.body) {
    if (s.type === "FunctionDef" || s.type === "ClassDef") own.add(s.name);
    if (s.type === "ClassDef") eachStmt(s.body, m => { if (m.type === "FunctionDef") methods.add(m.name); });
    if (s.type === "Import") for (const nm of s.names) if (nm.mod === "numpy") np.add(nm.as || "numpy");
  }
  rewriteNodes(ast.body, n => {
    if (n.type !== "Call" || !n.keywords.length || n.args.some(a => a.type === "Starred")) return undefined;
    const f = n.func;
    // dict(lr=0.1, epochs=10) is the literal {"lr": 0.1, "epochs": 10}
    if (f.type === "Name" && f.id === "dict" && !own.has("dict") && !n.args.length && n.keywords.every(k => k.name))
      return { type: "Dict", keys: n.keywords.map(k => ({ type: "Str", value: k.name, line: n.line })), values: n.keywords.map(k => k.value), line: n.line };
    const sig = f.type === "Name" ? (own.has(f.id) ? null : KW_BUILTIN[f.id])
      : f.type !== "Attribute" ? null
      : f.value.type === "Name" && np.has(f.value.id) ? KW_NUMPY[f.attr]
      : methods.has(f.attr) ? null : KW_METHOD[f.attr];
    if (!sig) return undefined;
    // only while there is no gap: f(a, third=…) keeps its keyword
    for (;;) {
      const k = n.keywords.findIndex(x => x.name === sig[n.args.length]);
      if (k < 0) break;
      n.args.push(n.keywords[k].value);
      n.keywords.splice(k, 1);
    }
    return undefined;
  });
}

// ── a function that is called with different kinds of values ──
// def predict(X) works for one row and for a whole matrix in NumPy, and def show(x) takes a number or a text in Python.
// A Rust function takes one type. After a first analysis has shown which call passes what, the function is copied once per
// kind (predict and predict_1d) and every call is pointed at its copy. Then the analysis runs again.
function tagNodes(root, state) {
  rewriteNodes(root, n => { if ((n.type === "Call" || n.type === "FunctionDef") && n.uid === undefined) n.uid = ++state.n; return undefined; });
}
const SHAPE_WORD = { num: "a single number", str: "text", "1d": "a 1-D array", "2d": "a 2-D array", dict: "a dict" };
const SHAPE_MANY = { num: "numbers", str: "strings", "1d": "1-D arrays", "2d": "2-D arrays", dict: "dicts" };
const shapeMany = k => SHAPE_MANY[k] || (k.startsWith("list_") ? "lists" : k.startsWith("set_") ? "sets" : k.startsWith("obj_") ? k.slice(4) + " objects" : k);
const shapeWord = k => SHAPE_WORD[k] || (k.startsWith("list_") ? "a list of " + shapeMany(k.slice(5)) : k.startsWith("set_") ? "a set of " + shapeMany(k.slice(4)) : k.startsWith("obj_") ? `${/^[AEIOU]/.test(k.slice(4)) ? "an" : "a"} ${k.slice(4)}` : k);
// the ending of a copy's name: predict_1d, show_str, first_str (a list of strings next to a list of numbers)
function shapeSuffix(kind, mainKind) {
  if (kind.startsWith("list_") && mainKind.startsWith("list_")) return shapeSuffix(kind.slice(5), mainKind.slice(5));
  if (kind.startsWith("set_") && mainKind.startsWith("set_")) return shapeSuffix(kind.slice(4), mainKind.slice(4));
  if (kind === "num") return mainKind === "1d" || mainKind === "2d" ? "scalar" : "num";
  return kind.startsWith("list_") ? "list" : kind.startsWith("set_") ? "set" : kind.startsWith("obj_") ? kind.slice(4).toLowerCase() : kind;
}
function specialize(ast, M, st) {
  const sigOf = (cls, name) => (cls ? (M.classes.get(cls) ? M.classes.get(cls).methods.get(name) : null) : M.fns.get(name));
  const plain = sig => JSON.stringify(sig.params.map(p => p.type), (k, v) => (k === "cap" ? undefined : v));
  const byUid = new Map(), homes = [ast.body];
  rewriteNodes(ast.body, n => { if (n.uid !== undefined) byUid.set(n.uid, n); return undefined; });
  for (const s of ast.body) if (s.type === "ClassDef") homes.push(s.body);
  const homeOf = def => homes.find(h => h.includes(def));
  const point = (uid, name) => { const call = byUid.get(uid); if (!call) return; if (call.func.type === "Name") call.func.id = name; else if (call.func.type === "Attribute") call.func.attr = name; };
  // 1. a copy that turned out to have the same types as its original (an earlier guess was thrown off by the very
  //    mix-up that has been sorted out since) is taken back
  let undone = false;
  for (const ap of st.applied) {
    if (ap.undone) continue;
    const a = sigOf(ap.cls, ap.orig), b = sigOf(ap.cls, ap.name);
    const used = [...M.callShapes.values()].some(r => r.sig === b);
    if (a && b && used && plain(a) !== plain(b)) continue;
    for (const uid of ap.calls) point(uid, ap.orig);
    const def = byUid.get(ap.defUid), home = def && homeOf(def);
    if (home) home.splice(home.indexOf(def), 1);
    ap.undone = true;
    st.banned.add(ap.key);
    undone = true;
  }
  if (undone) return true;
  // 2. new copies
  const bySig = new Map();
  for (const [uid, r] of M.callShapes) { if (!bySig.has(r.sig)) bySig.set(r.sig, []); bySig.get(r.sig).push({ uid, cls: r.cls }); }
  let made = 0;
  for (const [sig, calls] of bySig) {
    if (made >= 6 || st.applied.filter(a => !a.undone).length >= 12) break;
    const def = sig.node && sig.node.uid !== undefined ? byUid.get(sig.node.uid) : null, home = def && homeOf(def);
    if (!def || !home || /^__.*__$/.test(sig.name) || sig.params.some(p => p.vararg) || def.decorators.some(d => !["staticmethod"].includes(d.type === "Name" ? d.id : ""))) continue;
    const cls = sig.cls ? sig.cls.name : null;
    if (cls ? !!(sig.cls.parent || sig.cls.subs.length || sig.isProp) : M.fnValues.has(sig.name)) continue;
    if (calls.some(cl => !byUid.has(cl.uid))) continue;
    // parameters that are given different kinds of values (a list where an array is expected is converted, not a clash)
    const clash = [];
    sig.params.forEach((p, i) => {
      const kinds = new Set(calls.map(cl => cl.cls[i]).filter(Boolean));
      if (kinds.size < 2 || (p.annotated && p.type.k !== "arr")) return;
      const arr = [...kinds].some(k => k === "1d" || k === "2d"), lists = [...kinds].some(k => k.startsWith("list_"));
      if (!(arr && lists)) clash.push(i);
    });
    if (!clash.length) continue;
    const keyOf = cl => clash.map(i => cl.cls[i] || "?").join("|"), groups = new Map();
    for (const cl of calls) { const k = keyOf(cl); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(cl); }
    // calls whose kind is not known yet stay with the original; the original keeps the kind used most (a matrix before a vector before a number)
    const rank = k => (k.includes("?") ? -1 : groups.get(k).length * 10 + (k.startsWith("2d") ? 3 : k.startsWith("1d") ? 2 : k.startsWith("num") ? 0 : 1));
    const main = [...groups.keys()].sort((x, y) => rank(y) - rank(x))[0];
    const taken = new Set(cls ? home.filter(s => s.type === "FunctionDef").map(s => s.name) : ast.body.filter(s => s.type === "FunctionDef" || s.type === "ClassDef").map(s => s.name));
    const kinds = [main];
    for (const [k, list] of groups) {
      if (k === main || k.includes("?")) continue;
      const key = `${cls || ""}.${sig.name}:${k}`;
      if (st.banned.has(key) || made >= 6) continue;
      // a copy for this kind exists already (made in an earlier round): the calls join it
      const have = st.applied.find(a => !a.undone && a.key === key);
      if (have) { for (const cl of list) { point(cl.uid, have.name); have.calls.push(cl.uid); } made++; continue; }
      const first = k.split("|")[0], mainFirst = main.split("|")[0];
      let name = `${sig.name}_${shapeSuffix(first, mainFirst)}`;
      while (taken.has(name)) name += "_";
      taken.add(name);
      const copy = cloneAst(def);
      copy.name = name;
      rewriteNodes([copy], n => { if (n.uid !== undefined) delete n.uid; return undefined; });
      tagNodes([copy], st);
      home.splice(home.indexOf(def) + 1, 0, copy);
      for (const cl of list) point(cl.uid, name);
      st.applied.push({ key, cls, orig: sig.name, name, defUid: copy.uid, calls: list.map(cl => cl.uid), line: def.line, param: sig.params[clash[0]].name, kind: first, mainKind: mainFirst });
      kinds.push(k);
      made++;
    }
  }
  return made > 0;
}
function specializeNotes(st) {
  const groups = new Map();
  for (const ap of st.applied) { if (ap.undone) continue; const k = `${ap.cls || ""}.${ap.orig}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(ap); }
  const notes = [];
  for (const list of groups.values()) {
    const a = list[0], names = [a.orig + "()", ...list.map(x => x.name + "()")];
    const kinds = [shapeWord(a.mainKind), ...list.map(x => shapeWord(x.kind))];
    notes.push({ line: a.line, level: "info", msg: `${a.orig}() is called with ${kinds.slice(0, -1).join(", ")} and with ${kinds[kinds.length - 1]} for '${a.param}'. A Rust function takes one kind of value, so there are ${["two", "three", "four", "five"][names.length - 2] || names.length} versions of it: ${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` });
  }
  return notes;
}

function desugar(ast) {
  const notes = [];
  RENAMES.clear();
  kwToPositional(ast);
  numpyJoinTricks(ast);
  globalFns(ast);
  foldAxisParams(ast, notes);
  lambdaDefs(ast.body);
  desugarGenerators(ast.body, notes);
  flattenClasses(ast, notes);
  liftNested(ast, notes);
  mergeMain(ast, notes);
  globalsToParams(ast, notes);
  return notes;
}
