# Python → Rust converter

A rule-based converter that turns Python scripts, classes and NumPy code into Rust.
It runs entirely in the browser: one HTML file, no AI model, no server. The code you paste never leaves the page.

**Open the app:** <https://abka0002.github.io/python-to-rust/>

The Rust appears while you type. A report next to it lists every line that was not converted, with the reason.

## What converts

**Python**

- Functions, with or without type hints. Types are inferred from how values are used.
- A function that is called with different kinds of values is written once per kind.
- Module-level data that a function reads is handed to it as an argument.
- Numbers, text, lists, dicts, sets, tuples, comprehensions, f-strings.
- Classes and dataclasses, inheritance with `super()`, lists that mix subclasses, `Enum`.
- Generators that end, nested functions, lambdas, functions passed as arguments.
- Text files with `open` and `with`.
- `raise` and `try/except`, as `Result` with an error `enum`.
- `match` on values, `*args`, keyword arguments.
- `math`, `random`, `statistics`, `Counter`, `defaultdict`, `deque`.

**NumPy → [`ndarray`](https://crates.io/crates/ndarray)**

- Arrays with one or two dimensions: `np.array`, `zeros`, `linspace`, arithmetic with broadcasting, `@` and `dot`.
- Slices and boolean masks; `sum`, `mean`, `std` along an axis; `argmax`, `argsort`, `where`, `clip`, `hstack`, `triu`.
- `linalg.solve`, `inv`, `det`; `random`.
- A function used for single numbers, vectors and matrices gets one version of each (`predict`, `predict_1d`).
- The app shows the `Cargo.toml` that the result needs.

## What does not convert

- pandas, scikit-learn, PyTorch, `json`, `re` and other libraries. The report names a Rust crate to look at.
- Plotting calls. They stay in the Rust as comments.
- `async`, decorators, generators that never end, `global`, class-level counters, `**kwargs`.
- Lists or dicts that mix values of different types.
- Arrays with more than two dimensions.

Known differences in what a converted program prints:

- Random numbers follow another sequence than Python's.
- Strings inside printed lists show double quotes.
- Arrays print in `ndarray`'s layout.
- Very small floats print as `1e-5` instead of `1e-05`.
- `sum()` of floats can differ in the last digit.

Always compile the result. The page cannot run `rustc`, and code outside the patterns above can still be rejected by the compiler.

## How it is checked

`./test.sh` converts 65 programs, compiles the Rust and compares what it prints with Python.

- 63 programs print exactly what Python prints.
- 2 programs (`t09_unsupported`, `t27_libs_unsupported`) contain constructs that are not converted on purpose. They are only compiled.
- A program that passes must not be reported as "not converted" anywhere, otherwise the test fails.

`node fuzz.js FOLDER` runs the converter over a folder of Python files and reports crashes and false syntax errors.

## Build and test

```sh
./build.sh            # src/*.js  →  out/py2rs.js
python3 build_app.py  # template + converter + examples  →  index.html
./test.sh             # all test programs
node run.js file.py   # convert one file on the command line
python3 check_page.py # open index.html in a headless browser and walk through the examples
```

The tests need a Unix shell, Node, Python 3 with NumPy, and Rust with Cargo. `check_page.py` needs Playwright.

## Layout

| Path | Content |
|---|---|
| `index.html` | The app. This is the page that GitHub Pages serves. |
| `src/` | The converter: parser, rewrites, type inference, Rust generation, line wrapping. |
| `app/template.html` | The page around the converter. |
| `examples/` | The examples offered in the app. |
| `tests/`, `nptests/py/` | Test programs without and with NumPy. |
| `nptests/Cargo.toml` | The Cargo project that compiles the NumPy tests. |

© 2026 [Dr.-Ing. Kawther Aboalam](https://www.linkedin.com/in/kawther-aboalam-b7102a1a/)  and AI Agents
