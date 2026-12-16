#!/usr/bin/env python3
"""Build the single-file deploy bundle: css + game JS inlined into index.html.

The ChatGPT Sites upload path is one attachment per file, so the v4 build is
shipped as one self-contained index.html that still loads vendor/three.min.js
(unchanged on the server) through a relative path.
"""
import os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "_deploy", "veloce-gt-v4-index.html")

html = open(os.path.join(ROOT, "index.html"), encoding="utf-8").read()

# 1. inline the stylesheet
css = open(os.path.join(ROOT, "css", "hud.css"), encoding="utf-8").read()
html = html.replace('<link rel="stylesheet" href="css/hud.css" />', "<style>\n" + css + "\n</style>")

# 2. inline every game script except the three.js vendor build
def inline(match):
    path = match.group(1)
    if path.startswith("vendor/"):
        return match.group(0)
    full = os.path.join(ROOT, path)
    src = open(full, encoding="utf-8").read()
    return "<script>/* " + path + " */\n" + src + "\n</script>"

html = re.sub(r'<script src="([^"]+)"></script>', inline, html)
open(OUT, "w", encoding="utf-8").write(html)
print("wrote", OUT, len(html.encode("utf-8")), "bytes")
