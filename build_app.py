#!/usr/bin/env python3
"""Assemble the single-file app: app/template.html + converter + examples -> index.html (the published page)."""
import json, pathlib, subprocess
root = pathlib.Path(__file__).parent
subprocess.run([str(root / "build.sh")], check=True)
examples = [
    ("np1_regression.py", "Linear regression (NumPy)"),
    ("np2_logistic.py", "Logistic regression class (NumPy)"),
    ("np3_kmeans.py", "k-means clustering (NumPy)"),
    ("ex8_algorithms.py", "Classic algorithms (search, sieve, graph, text)"),
    ("ex6_shapes.py", "Shapes (inheritance, one list of subclasses)"),
    ("ex7_report.py", "Exam report (files, generator, closure)"),
    ("ex3_inventory.py", "Inventory (classes and exceptions)"),
    ("ex5_limits.py", "What does not convert"),
]
data = [{"label": label, "code": (root / "examples" / name).read_text()} for name, label in examples]
js = (root / "out" / "py2rs.js").read_text()
assert "</script" not in js.lower()
html = (root / "app" / "template.html").read_text()
html = html.replace("/*__PY2RS_JS__*/", js).replace("/*__EXAMPLES_JSON__*/", json.dumps(data).replace("<", "\\u003c"))
(root / "index.html").write_text(html)
print("index.html", len(html), "bytes")
