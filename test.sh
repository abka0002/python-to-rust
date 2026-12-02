#!/bin/sh
# Convert each test program, compile the Rust (rustc, or cargo when the output needs the ndarray crate), run it,
# and compare what it prints with Python. Needs: node, python3 with numpy, rustc and cargo.
# Usage: ./test.sh            all programs
#        ./test.sh FILE.py…  only these
cd "$(dirname "$0")"
./build.sh || exit 1
mkdir -p out nptests/src/bin
pass=0; fail=0
for py in ${@:-tests/t*.py nptests/py/n*.py examples/ex[1-4678]*.py}; do
  name=$(basename "$py" .py)
  if ! node run.js "$py" > "out/$name.rs" 2> "out/$name.diag"; then echo "CONVERT FAIL  $name"; head -5 "out/$name.diag"; fail=$((fail+1)); continue; fi
  if grep -q '^use ndarray' "out/$name.rs"; then
    cp "out/$name.rs" "nptests/src/bin/$name.rs"
    if ! (cd nptests && cargo build --quiet --bin "$name" 2> "../out/$name.err"); then echo "COMPILE FAIL  $name"; grep -A14 '^error' "out/$name.err" | head -${ERRLINES:-45}; fail=$((fail+1)); continue; fi
    bin="nptests/target/debug/$name"
  else
    if ! rustc --edition 2021 -A warnings -o "out/$name.bin" "out/$name.rs" 2> "out/$name.err"; then echo "COMPILE FAIL  $name"; grep -A12 '^error' "out/$name.err" | head -40; fail=$((fail+1)); continue; fi
    bin="out/$name.bin"
  fi
  python3 "$py" > "out/$name.exp" 2>/dev/null
  "./$bin" > "out/$name.got" 2>/dev/null
  case "$name" in *unsupported*) : > "out/$name.exp"; : > "out/$name.got";; esac  # compile-only
  # a program that compiles and prints the right thing must not be reported as "not converted" anywhere
  case "$name" in *unsupported*) falsely=0;; *) falsely=$(grep -c '^\[error\]' "out/$name.diag");; esac
  if ! cmp -s "out/$name.exp" "out/$name.got"; then echo "OUTPUT DIFF   $name"; diff "out/$name.exp" "out/$name.got" | head -${DIFFLINES:-10}; fail=$((fail+1));
  elif [ "$falsely" != "0" ]; then echo "FALSE REPORT  $name"; grep '^\[error\]' "out/$name.diag" | head -5; fail=$((fail+1));
  else pass=$((pass+1)); echo "ok            $name"; fi
done
echo "passed $pass, failed $fail"
