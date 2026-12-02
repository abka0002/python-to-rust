#!/bin/sh
# Concatenate the converter sources into one script usable from Node and from the page.
cd "$(dirname "$0")"
mkdir -p out
{
  echo 'const Py2Rs = (() => {'
  echo '"use strict";'
  cat src/0_wrap.js src/1_parse.js src/1b_desugar.js src/2_analyze.js src/2b_numpy.js src/3_gen_expr.js src/3b_gen_numpy.js src/3c_np_helpers.js src/4_gen_stmt.js
  echo 'return { convert };'
  echo '})();'
  echo 'if (typeof module !== "undefined") module.exports = Py2Rs;'
} > out/py2rs.js
node --check out/py2rs.js
