#!/usr/bin/env python3
"""
Bundles the modular DN2 Patch Breeder files from src/ into a single
self-contained offline HTML file (DN2_patch_breeder_offline.html).
"""

import json
import os
import re

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.dirname(SCRIPT_DIR)
SRC_DIR = os.path.join(ROOT_DIR, "src")
FACTORY_PRESETS_FILE = os.path.join(SRC_DIR, "factory-presets.json")
OUTPUT_FILE = os.path.join(ROOT_DIR, "DN2_patch_breeder_offline.html")

JS_FILES = [
    "dn2-map.js",
    "midi-engine.js",
    "presets.js",
    "genetics.js",
    "profile.js", "studio.js",
    "app.js",
]

OFFLINE_SW_GUARD_JS = ""


def read_file(name):
    path = os.path.join(SRC_DIR, name)
    with open(path, "r", encoding="utf-8") as f:
        return f.read()


def build():
    html = read_file("index.html")
    css = read_file("style.css")

    html = re.sub(
        r'<link\s+rel="manifest"\s+href="manifest\.json"\s*/?>\s*',
        "",
        html,
    )

    html = re.sub(
        r'<link\s+rel="stylesheet"\s+href="style\.css"\s*/?>',
        lambda _: f"<style>\n{css}\n</style>",
        html,
        count=1,
    )

    for js_file in JS_FILES:
        html = re.sub(
            rf'<script\s+src="{re.escape(js_file)}"\s*>\s*</script>\s*',
            "",
            html,
        )

    with open(FACTORY_PRESETS_FILE, "r", encoding="utf-8") as f:
        factory_presets_data = json.load(f)

    embedded_factory_js = (
        f"window.__EMBEDDED_FACTORY_PRESETS__ = {json.dumps(factory_presets_data, ensure_ascii=False)};"
    )

    bundled_js = "\n\n".join(
        [embedded_factory_js]
        + [f"// === {js_file} ===\n{read_file(js_file)}" for js_file in JS_FILES]
        + [f"// === Offline SW Guard ===\n{OFFLINE_SW_GUARD_JS}"]
    )
    html = html.replace("</body>", f"<script>\n{bundled_js}\n</script>\n</body>", 1)

    with open(OUTPUT_FILE, "w", encoding="utf-8") as f:
        f.write(html)

    print(f"Generated: {OUTPUT_FILE}")


if __name__ == "__main__":
    build()
