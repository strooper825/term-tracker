"""Checks on the built static site for the full-Congress preview; prints a report to the log.

python scripts/check-full-preview.py <static dir> <live site address>
"""

import base64
import csv
import difflib
import html
import re
import subprocess
import sys
import threading
import urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

root, live = Path(sys.argv[1]), sys.argv[2].rstrip("/")


def text(page: str) -> list[str]:
    page = re.sub(r"<(script|style)\b.*?</\1>", "", page, flags=re.S)
    page = re.sub(r"</?(p|div|li|tr|td|th|h\d|section|span|a|button|dt|dd)\b[^>]*>", "\n", page)
    lines = (html.unescape(re.sub(r"<[^>]+>", "", x)).strip() for x in page.split("\n"))
    return [x for x in lines if x]


def file_of(path: str) -> Path | None:
    path = path.split("#")[0].split("?")[0].strip("/")
    for name in [f"{path}.html", path, f"{path}/index.html"] if path else ["index.html"]:
        if (root / name).is_file():
            return root / name
    return None


members = sorted((root / "members").glob("*.html"))
print(f"## Pages\nmember pages: {len(members)}")
print("heaviest pages (MB):")
for p in sorted(root.rglob("*.html"), key=lambda p: -p.stat().st_size)[:8]:
    print(f"  {p.stat().st_size / 1e6:.2f} {p.relative_to(root)}")
for name in ("index.html", "members.html", "bills.html", "congress.html"):
    print(f"  {(root / name).stat().st_size / 1e6:.2f} {name}")

print("## Internal links")
broken: Counter[str] = Counter()
seen: dict[str, bool] = {}
pages = [*members, *(p for p in root.glob("*.html")), *list((root / "bills").rglob("*.html"))[::40]]
for p in pages:
    for href in set(re.findall(r'href="(/[^"/][^"]*|/)"', p.read_text())):
        href = html.unescape(href)
        if href not in seen:
            seen[href] = file_of(href) is not None
        if not seen[href]:
            broken[href.split("#")[0]] += 1
print(f"{len(pages)} pages, {len(seen)} distinct links, {len(broken)} broken")
for href, n in broken.most_common(20):
    print(f"  {href} (on {n} pages)")

print("## Pages with NaN, undefined or null in the text")
for p in pages:
    bad = [x for x in text(p.read_text()) if re.search(r"\b(NaN|undefined|Infinity|null)\b", x)]
    if bad and "bills" not in p.parts:
        print(f"  {p.relative_to(root)}: {bad[:3]}")

print("## Special cases")
for who in ("H001082", "B000944", "M001218", "M001208", "J000299"):
    p = root / "members" / f"{who}.html"
    found = " | ".join(text(p.read_text())[:60])[:700] if p.exists() else "MISSING"
    print(f"--- {who}: {found}")

print("## The 66 members already live: what reads differently")
with open("dbt/seeds/tracked_members.csv", encoding="utf-8") as f:
    first = [r["bioguide_id"] for r in csv.DictReader(f)][:66]


def compare(who: str) -> tuple[str, list[str]]:
    try:
        with urllib.request.urlopen(f"{live}/members/{who}", timeout=30) as r:
            old = text(r.read().decode())
    except Exception as exc:  # noqa: BLE001 - reported, not fatal
        return who, [f"live page not read: {exc}"]
    new = text((root / "members" / f"{who}.html").read_text())
    diff = difflib.unified_diff(old, new, lineterm="", n=0)
    return who, [x for x in diff if x[0] in "+-" and x[:3] not in ("+++", "---")]


with ThreadPoolExecutor(6) as pool:
    results = list(pool.map(compare, first))
print(f"same text: {sum(not d for _, d in results)} of {len(results)}")
common = Counter(x for _, d in results for x in d)
for line, n in common.most_common(15):
    print(f"  {n}x {line[:160]}")
for who, d in [r for r in results if r[1]][:8]:
    print(f"  {who} ({len(d)} lines): " + " || ".join(x[:90] for x in d[:10]))


class Site(SimpleHTTPRequestHandler):
    def translate_path(self, path: str) -> str:
        found = file_of(path)
        return str(found or root / "404.html")

    def log_message(self, *args: object) -> None:
        pass


server = ThreadingHTTPServer(("127.0.0.1", 8123), partial(Site, directory=str(root)))
threading.Thread(target=server.serve_forever, daemon=True).start()
SHOTS = (
    ("home", "/", "1280,1500"),
    ("members", "/members", "1280,1500"),
    ("members-phone", "/members", "500,1100"),
    ("hern", "/members/H001082", "1280,1500"),
    ("hern-trades", "/members/H001082#stock-trades", "1280,1500"),
    ("brown", "/members/B000944", "1280,900"),
)


def shoot(shot: tuple[str, str, str]) -> None:
    name, path, size = shot
    chrome = ["google-chrome", "--headless=new", "--no-sandbox", "--hide-scrollbars"]
    chrome += [f"--user-data-dir=/tmp/chrome-{name}", f"--window-size={size}"]
    chrome += ["--virtual-time-budget=8000", f"--screenshot=/tmp/{name}.png"]
    try:
        subprocess.run(
            [*chrome, f"http://127.0.0.1:8123{path}"], capture_output=True, timeout=60, check=False
        )
    except subprocess.TimeoutExpired:
        print(f"no picture of {path}: timed out")
    subprocess.run(
        ["convert", f"/tmp/{name}.png", "-quality", "60", f"/tmp/{name}.jpg"], check=False
    )


with ThreadPoolExecutor(3) as pool:
    list(pool.map(shoot, SHOTS))
for name, _, _ in SHOTS:
    jpg = Path(f"/tmp/{name}.jpg")
    if jpg.exists():
        data = base64.b64encode(jpg.read_bytes()).decode()
        for i in range(0, len(data), 4000):
            print(f"IMG {name} {data[i : i + 4000]}")
