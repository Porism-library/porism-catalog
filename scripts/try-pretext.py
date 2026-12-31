#!/usr/bin/env python3
"""Try a PreTeXt version on real books before every book gets it.

Builds a sample of books with the old and the new version, web and PDF, from the same source,
and reports what differs: failed builds, validation messages, the words on each web page, its
markup (changes of one kind are counted together), how pages look in a browser, and every PDF
page.  Nothing here uses AI, and no book is changed.

    python3 scripts/try-pretext.py --new 2.60.0 --out /tmp/try
    python3 scripts/try-pretext.py --new 2.60.0 --out /tmp/try --books hardy-orders-infinity-1910

    python3 scripts/try-pretext.py --new 2.60.0 --out /tmp/every --every

builds and validates every book there is, and reports only what the new version complains of that
the old one did not: failures, warnings, deprecated markup.  That says which books' source an
upgrade needs changed; the ten above show what it changes on the page.

--old and --old-prefig default to pretext-version.json, the versions the books build with now.
It needs git, jing and TeX Live with the fonts pages.yml installs, and Chromium for the
screenshots (`<out>/env-new/bin/playwright install chromium`, or CHROMIUM naming a program);
without Chromium the screenshots are skipped, and the report says so.  Everything is kept in
--out; delete it to start afresh.  The report is report.md, with the pictures beside it.

The .github/workflows/try-pretext.yml workflow runs this on a pull request that changes
pretext-version.json.

    python3 scripts/try-pretext.py --pin 2.60.0

only writes a version into pretext-version.json, with the commit of PreTeXt it contains (the
worker checks transcriptions with that commit).  Merging that change upgrades every book.
"""
import argparse
import concurrent.futures as cf
import difflib
import functools
import http.server
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
# Chosen to differ: what each one is here for.
SAMPLE = {
    "hardy-orders-infinity-1910": "short book, redrawn figures (the template's canary)",
    "annals-of-mathematics-1912-v14": "journal in English, numbered as printed",
    "mathematische-annalen-1928-v100": "journal in German",
    "lebesgue-integration-1904": "French",
    "archimedes-works-archimedes-1897": "Greek, unusual characters",
    "whitehead-russell-principia-mathematica-v1-1925": "the largest book, its own symbols",
    "dickson-linear-groups-1901": "parts, printed section numbers",
    "veblen-young-projective-geometry-1910": "many redrawn figures",
    "richardson-weather-prediction-by-1922": "wide tables",
    "lefschetz-topology-1930": "long chapters, Introduction as Chapter 0",
}
WEB_PAGES_SHOWN = 4      # pages of each book looked at in a browser
PICTURES = 3             # side-by-side pictures kept per book and edition


def run(cmd, cwd=None, env=None, log=None, timeout=3600):
    t = time.time()
    try:
        r = subprocess.run(cmd, cwd=cwd, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                           text=True, errors="replace", timeout=timeout)
        code, out = r.returncode, r.stdout
    except subprocess.TimeoutExpired as e:
        code, out = 124, f"{(e.stdout or b'').decode(errors='replace')}\nstopped after {timeout} s"
    if log:
        Path(log).write_text(out)
    return code, out, round(time.time() - t)


def core_commit(version: str) -> str:
    """The commit of PreTeXtBook/pretext inside a release of the PreTeXt CLI, from PyPI."""
    import io
    import urllib.request
    import zipfile
    with urllib.request.urlopen(f"https://pypi.org/pypi/pretext/{version}/json", timeout=60) as r:
        urls = json.load(r)["urls"]
    wheel = next(u["url"] for u in urls if u["packagetype"] == "bdist_wheel")
    with urllib.request.urlopen(wheel, timeout=300) as r:
        text = zipfile.ZipFile(io.BytesIO(r.read())).read("pretext/__init__.py").decode()
    return re.search(r'^CORE_COMMIT = "([0-9a-f]{40})"', text, re.M).group(1)


# ---------------------------------------------------------------- building

def environment(out: Path, side: str, version: str, prefig: str) -> dict:
    venv = out / f"env-{side}"
    stamp, want = venv / "versions", f"{version} {prefig}"
    if not stamp.exists() or stamp.read_text() != want:
        shutil.rmtree(venv, ignore_errors=True)
        subprocess.run([sys.executable, "-m", "venv", str(venv)], check=True)
        subprocess.run([str(venv / "bin/pip"), "install", "-q", "--disable-pip-version-check",
                        f"pretext=={version}", f"prefig=={prefig}", "pymupdf", "playwright"], check=True)
        subprocess.run([str(venv / "bin/prefig"), "init"], check=True, stdout=subprocess.DEVNULL)
        stamp.write_text(want)
    # Each side keeps PreTeXt's unpacked files in a home of its own, and the PDF's dates are fixed.
    home = out / f"home-{side}"
    home.mkdir(exist_ok=True)
    return {**os.environ, "PATH": f"{venv}/bin:{os.environ['PATH']}", "HOME": str(home),
            "SOURCE_DATE_EPOCH": "1767225600", "NO_COLOR": "1"}


def offline_services(home: Path) -> None:
    """Where runestone.academy cannot be reached, PreTeXt stops although it has a copy."""
    for f in home.glob(".ptx/*/rs_cache/runestone_services.xml"):
        if not f.with_name("rs_services.xml").exists():
            shutil.copy(f, f.with_name("rs_services.xml"))


def build(out: Path, side: str, book: str, env: dict, xsl: "Path | None", pdf: bool, clean: bool = False) -> dict:
    d = out / side / book
    shutil.rmtree(d, ignore_errors=True)
    shutil.copytree(out / "books" / book, d, ignore=shutil.ignore_patterns(".git"))
    if xsl:
        for kind in ("html", "latex"):
            shutil.copy(xsl / f"book-skeleton-{kind}.xsl", d / f"xsl/porism-{kind}.xsl")
    logs = out / "logs" / side
    logs.mkdir(parents=True, exist_ok=True)
    res = {}
    code, text, secs = run(["pretext", "build", "web"], d, env, logs / f"{book}.web.log")
    if code and "services_xml" in text:
        offline_services(Path(env["HOME"]))
        code, text, secs = run(["pretext", "build", "web"], d, env, logs / f"{book}.web.log")
    res["web"] = {"ok": code == 0, "seconds": secs, "messages": messages(text)}
    code, text, secs = run(["pretext", "validate", "web", "--report-form", "terse"], d, env, logs / f"{book}.validate.log")
    report = d / "logs/main-validation.txt"
    res["validate"] = {"ok": code == 0, "messages": report.read_text().splitlines() if report.exists() else [] if code == 0 else messages(text)}
    if pdf:
        code, text, secs = run(["pretext", "build", "print"], d, env, logs / f"{book}.print.log")
        lost = sorted(set(re.findall(r"Missing character: There is no (.+?) in font", text)))
        res["pdf"] = {"ok": code == 0 and (d / "output/print/main.pdf").exists(), "seconds": secs,
                      "messages": messages(text), "lost": lost}
    if clean:       # only the messages are wanted, and dozens of built books fill a disk
        shutil.rmtree(d, ignore_errors=True)
    print(f"  {side} {book}: " + ", ".join(f"{k} {'ok' if v['ok'] else 'FAILED'}" for k, v in res.items()), flush=True)
    return res


def messages(text: str) -> list:
    """The warnings and errors of a build, without what changes from run to run."""
    text = re.sub(r"\x1b\[[0-9;]*m", "", text)
    got = []
    for l in text.splitlines():
        if re.match(r"\s*(warning|error|critical|fatal|\* PTX:\w+|PTX:\w+|! )", l, re.I):
            got.append(re.sub(r"\S*/(old|new)/", "", l.strip()))
        elif got and (m := re.match(r'\*\s+located within: "([^"]+)"', l.strip())) and "[in " not in got[-1]:
            got[-1] += f" [in {m.group(1)}]"      # the place comes on a line of its own
    # the schema's messages are read from its own report, so its summary here is left out
    skip = r"rs services file|new version|schema validation|schema-errors|schema-assembled|`pretext validate`"
    return [l for l in got if not re.search(skip, l, re.I)]


# ---------------------------------------------------------------- the web edition

def page_lines(path: Path):
    """A page's words, one block per line, and its markup, one tag per line; scripts and the
    head's links (which name versions) are left out, and MathJax's formulas are plain text here."""
    import lxml.html
    from lxml import etree
    doc = lxml.html.parse(str(path)).getroot()
    for e in doc.xpath("//script|//style|//link|//meta|//comment()|//noscript"):
        e.drop_tree() if isinstance(e.tag, str) else (e.getparent() is not None and _drop_comment(e))
    words, tags = [], []

    def walk(e):
        if not isinstance(e.tag, str):
            return
        attrs = " ".join(f'{k}="{v}"' for k, v in sorted(e.attrib.items()))
        tags.append(f"<{e.tag}{' ' + attrs if attrs else ''}>")
        if e.text and e.text.strip():
            words.append(" ".join(e.text.split()))
        for c in e:
            walk(c)
            if c.tail and c.tail.strip():
                words.append(" ".join(c.tail.split()))
        tags.append(f"</{e.tag}>")
    sys.setrecursionlimit(10000)
    walk(doc)
    return words, tags


def _drop_comment(e):
    p, prev = e.getparent(), e.getprevious()
    if e.tail:
        if prev is not None:
            prev.tail = (prev.tail or "") + e.tail
        else:
            p.text = (p.text or "") + e.tail
    p.remove(e)


def hunks(a: list, b: list):
    if a == b:
        return
    for op, i, j, k, l in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes() if len(a) * len(b) < 4e6 \
            else _coarse(a, b):
        if op != "equal":
            yield a[i:j], b[k:l]


def _coarse(a, b):
    """For long pages: git's own line diff, which stays fast."""
    import tempfile
    with tempfile.TemporaryDirectory() as t:
        for n, x in (("a", a), ("b", b)):
            Path(t, n).write_text("\n".join(s.replace("\n", " ") for s in x) + "\n")
        out = subprocess.run(["git", "diff", "--no-index", "--no-ext-diff", "--no-color", "-U0", f"{t}/a", f"{t}/b"],
                             capture_output=True, text=True).stdout
    for m in re.finditer(r"^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@", out, re.M):
        i, n, k, o = (int(x) if x is not None else 1 for x in m.groups())
        i, k = i - (n > 0), k - (o > 0)
        yield "replace", i, i + n, k, k + o


def kind_of_change(old: list, new: list) -> str:
    """The same change in many places, as one kind: numbers and values that both sides share go."""
    def strip(s, other):
        def attr(m):
            return "" if m.group(0) in other else re.sub(r"\d+", "N", m.group(0))
        return re.sub(r'\s[\w:-]+="[^"]*"', attr, s)
    o, n = " ".join(old), " ".join(new)
    a, b = strip(o, n), strip(n, o)
    return f"{a[:300]}  =>  {b[:300]}"


def compare_web(out: Path, book: str) -> dict:
    a, b = (out / s / book / "output/web" for s in ("old", "new"))
    pa, pb = ({p.relative_to(d).as_posix() for p in d.rglob("*.html") if "_static" not in p.parts} for d in (a, b))
    words, kinds, where = [], Counter(), {}
    changed = defaultdict(int)
    for p in sorted(pa & pb):
        (wa, ta), (wb, tb) = page_lines(a / p), page_lines(b / p)
        for o, n in hunks(wa, wb):
            words.append({"page": p, "old": " ".join(o)[:300], "new": " ".join(n)[:300]})
        for o, n in hunks(ta, tb):
            k = kind_of_change(o, n)
            kinds[k] += 1
            changed[p] += 1
            where.setdefault(k, p)
    files = {}
    for s, d in (("old", a), ("new", b)):
        files[s] = {p.relative_to(d).as_posix(): p.read_bytes() for p in d.rglob("*") if p.is_file()
                    and ("generated" in p.parts or "external" in p.parts)}
    fa, fb = files["old"], files["new"]
    css = sorted({p.name for p in a.rglob("*.css")} | {p.name for p in b.rglob("*.css")})
    read = lambda d, n: b"".join(p.read_bytes() for p in sorted(d.rglob(n)))
    return {"pages": len(pb), "gone": sorted(pa - pb), "added": sorted(pb - pa), "words": words,
            "kinds": [{"kind": k, "times": n, "first": where[k]} for k, n in kinds.most_common()],
            "pictures": sorted(f for f in fa.keys() | fb.keys() if fa.get(f) != fb.get(f)),
            "css": [n for n in css if n.startswith("theme") and read(a, n) != read(b, n)],
            "most_changed": sorted(changed, key=lambda p: -changed[p])}


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def look(out: Path, book: str, web: dict) -> dict:
    """The same pages in a browser, old and new, compared picture by picture."""
    from playwright.sync_api import sync_playwright
    pages = sorted((p for p in (out / "new" / book / "output/web").glob("*.html")), key=lambda p: -p.stat().st_size)
    pages = [p.name for p in pages if (out / "old" / book / "output/web" / p.name).exists()]
    figures = [p for p in pages if "<svg" in (t := (out / "new" / book / "output/web" / p).read_text()) or "image-box" in t]
    # the longest page that is not enormous, one with a figure, the index and a page in the middle
    order = pages[len(pages) // 4:len(pages) // 4 + 1] + figures[-1:] + [p for p in pages if p.startswith("book-")][:1] + pages[len(pages) // 2:]
    chosen = list(dict.fromkeys(order))[:WEB_PAGES_SHOWN]
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(out)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    res, shots = [], out / "pictures"
    shots.mkdir(exist_ok=True)
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM") or None)
            for p in chosen:
                pics, errors, math, typeset = {}, {}, {}, True

                def photograph(side):
                    page = browser.new_page(viewport={"width": 1200, "height": 900})
                    errors[side], lost = [], []
                    page.on("pageerror", lambda e: errors[side].append(str(e)[:200]))
                    page.on("requestfailed", lambda q: lost.append(q.url))
                    page.goto(f"http://127.0.0.1:{server.server_port}/{side}/{book}/output/web/{p}", wait_until="load", timeout=120000)
                    settle(page)
                    math[side] = page.evaluate("[document.querySelectorAll('mjx-container').length, document.querySelectorAll('mjx-merror, [data-mjx-error]').length]")
                    height = min(6000, page.evaluate("document.documentElement.scrollHeight"))
                    page.set_viewport_size({"width": 1200, "height": height})
                    settle(page)
                    pics.setdefault(side, []).append(page.screenshot())
                    page.close()
                    return not any("mathjax" in u.lower() for u in lost)
                for side in ("old", "new"):
                    typeset = photograph(side) and typeset
                share, joined = differ(pics["old"][0], pics["new"][0])
                if share:      # a slow font or formula can do that: look again before saying so
                    photograph("old")
                    photograph("new")
                    share, joined = min((differ(o, n) for o in pics["old"] for n in pics["new"]), key=lambda x: x[0])
                res.append({"page": p, "share": share, "errors": errors, "math": math, "typeset": typeset})
                if share and sum(1 for r in res if r.get("picture")) < PICTURES:
                    name = f"{book}--{Path(p).stem}.png"
                    joined.save(shots / name)
                    res[-1]["picture"] = f"pictures/{name}"
            browser.close()
    finally:
        server.shutdown()
    return {"looked": res}


def settle(page, most: int = 60) -> None:
    """Wait until formulas, fonts and layout have not changed for two seconds."""
    seen, same = None, 0
    for _ in range(2 * most):
        now = page.evaluate("[document.querySelectorAll('mjx-container').length, document.documentElement.scrollHeight, "
                            "document.documentElement.scrollWidth, document.fonts.status]")
        same = same + 1 if now == seen else 0
        seen = now
        if same >= 4 and now[3] == "loaded":
            return
        page.wait_for_timeout(500)


def differ(old: bytes, new: bytes):
    """How much of two pictures differs (0 to 1), and the two side by side with the changes in red."""
    import io
    from PIL import Image, ImageChops
    a, b = (Image.open(io.BytesIO(x)).convert("RGB") for x in (old, new))
    w, h = max(a.width, b.width), max(a.height, b.height)
    a, b = (_pad(x, w, h) for x in (a, b))
    mask = ImageChops.difference(a, b).convert("L").point(lambda v: 255 if v > 40 else 0)
    n = mask.histogram()[255]
    if not n:
        return 0.0, None
    red = Image.new("RGB", (w, h), (220, 0, 0))
    both = Image.new("RGB", (2 * w + 20, h), (120, 120, 120))
    both.paste(a, (0, 0))
    both.paste(Image.composite(red, b, mask), (w + 20, 0))
    return n / (w * h), both


def _pad(im, w, h):
    from PIL import Image
    if im.size == (w, h):
        return im
    big = Image.new("RGB", (w, h), (255, 255, 255))
    big.paste(im, (0, 0))
    return big


# ---------------------------------------------------------------- the PDF

def compare_pdf(out: Path, book: str) -> dict:
    import pymupdf
    a, b = (pymupdf.open(out / s / book / "output/print/main.pdf") for s in ("old", "new"))
    res = {"pages": [len(a), len(b)], "changed": [], "words": [], "pictures": []}
    # Pages are paired by their words, so one page more does not make every later page differ.
    ta, tb = ([p.get_text() for p in d] for d in (a, b))
    pairs = []
    for op, i, j, k, l in difflib.SequenceMatcher(None, ta, tb, autojunk=False).get_opcodes():
        pairs += [(i + n if i + n < j else None, k + n if k + n < l else None) for n in range(max(j - i, l - k))]
    (out / "pictures").mkdir(exist_ok=True)
    for i, k in pairs:
        if i is None or k is None:
            res["changed"].append(f"{'new' if i is None else 'gone'}:{(k if i is None else i) + 1}")
            continue
        for o, n in hunks(ta[i].split(), tb[k].split()):
            res["words"].append({"page": k + 1, "old": " ".join(o)[:300], "new": " ".join(n)[:300]})
        pa, pb = a[i].get_pixmap(dpi=60), b[k].get_pixmap(dpi=60)
        if pa.samples == pb.samples:
            continue
        share, _ = differ(pa.tobytes("png"), pb.tobytes("png"))
        if share:
            res["changed"].append(k + 1)
            if len(res["pictures"]) < PICTURES:
                _, joined = differ(a[i].get_pixmap(dpi=110).tobytes("png"), b[k].get_pixmap(dpi=110).tobytes("png"))
                name = f"{book}--pdf-{k + 1}.png"
                if joined:
                    joined.save(out / "pictures" / name)
                    res["pictures"].append(f"pictures/{name}")
    return res


# ---------------------------------------------------------------- every book

def every_book() -> list:
    """The books that have a repository: the surveyed ones, without those marked `hidden: true`."""
    def shown(record: Path) -> bool:
        return record.exists() and not re.search(r"^hidden: *true\b", record.read_text(encoding="utf-8"), re.M)
    return sorted(p.stem for p in (ROOT / "surveys").glob("*.yml") if shown(ROOT / "books" / p.name))


def complaints(r: dict) -> list:
    """What the new version says of a book that the old one did not: (kind, place) pairs."""
    out = []
    for k in r["new"]:
        old, new = r["old"][k], r["new"][k]
        if old["ok"] and not new["ok"]:
            out.append((f"**{k} fails**", ""))
        for m in (Counter(new["messages"]) - Counter(old["messages"])).elements():
            cols = m.split("\t")
            if len(cols) >= 5:            # the schema's report: file, place, line, check, message
                out.append((re.sub(r";.*", "", cols[4]), cols[0]))
            else:
                place = re.search(r" \[in ([^]]+)\]$", m)
                out.append((re.sub(r" \[in [^]]+\]$| \(\d+ times?\)", "", m), place.group(1) if place else ""))
        gained = sorted(set(new.get("lost", [])) - set(old.get("lost", [])))
        if gained:
            out.append((f"the PDF leaves characters blank: {', '.join(gained)}", ""))
    return out


def report_every(built: dict, versions: str) -> str:
    kinds, books = defaultdict(lambda: defaultdict(Counter)), set()
    for b, r in built.items():
        for kind, place in complaints(r):
            kinds[kind][b][place] += 1
            books.add(b)
    both = {b: [k for k in r["new"] if not r["new"][k]["ok"] and not r["old"][k]["ok"]] for b, r in built.items()}
    out = [f"# {versions}: every book", ""]
    if not books:
        out.append(f"**The new version has no new complaint about any of the {len(built)} books.**")
    else:
        out += [f"**{len(books)} of {len(built)} books have new errors, warnings or deprecated markup.**", "",
                "| Message | Books | Where |", "|---|---|---|"]
        for kind, where in sorted(kinds.items(), key=lambda x: -len(x[1])):
            text = kind if kind.startswith("**") else code(kind, 300)
            places = "; ".join(f"{b} {', '.join(p for p, _ in c.most_common(3) if p)}{' …' if len(c) > 3 else ''}".strip()
                               for b, c in list(where.items())[:12])
            out.append(f"| {text} | {len(where)} | {places}{' …' if len(where) > 12 else ''} |")
    if any(both.values()):
        out += ["", "Failing with both versions, so not the upgrade's doing: "
                + "; ".join(f"{b} ({', '.join(k)})" for b, k in both.items() if k)]
    return "\n".join(out) + "\n"


# ---------------------------------------------------------------- the report

def compare(out: Path, book: str, built: dict, pdf: bool) -> dict:
    old, new = built[book]["old"], built[book]["new"]
    res = {"built": {"old": old, "new": new}}
    if old["web"]["ok"] and new["web"]["ok"]:
        res["web"] = compare_web(out, book)
        try:
            res["web"].update(look(out, book, res["web"]))
        except Exception as e:
            res["web"]["not_looked"] = str(e).splitlines()[0][:200]
    if pdf and old["pdf"]["ok"] and new["pdf"]["ok"]:
        res["pdf"] = compare_pdf(out, book)
    return res


def cell(old_ok, new_ok, same, text):
    if not new_ok:
        return "**fails now**" if old_ok else "fails with both"
    return ("builds now" if not old_ok else "same" if same else text)


def plural(n, word):
    return f"{n} {word}{'' if n == 1 else 's'}"


def report(results: dict, a, versions: str) -> str:
    out = [f"# {versions}", "",
           "Each book is built twice from the same source. \"Same\" means nothing differs.", "",
           "| Book | Web build | Words on the web | Look in a browser | Validation | PDF |", "|---|---|---|---|---|---|"]
    broken, kinds = [], Counter()
    for book, r in results.items():
        o, n = r["built"]["old"], r["built"]["new"]
        web, pdf = r.get("web"), r.get("pdf")
        for k in n:
            if o[k]["ok"] and not n[k]["ok"]:
                broken.append(f"{book}: {k}")
        looked = web.get("looked") if web else None
        seen = [x for x in looked or [] if x["share"]]
        va, vb = Counter(o["validate"]["messages"]), Counter(n["validate"]["messages"])
        new_v = sum((vb - va).values())
        if "pdf" not in n:
            pcell = "not built"
        else:
            pcell = cell(o["pdf"]["ok"], n["pdf"]["ok"], pdf and not pdf["changed"] and not pdf["words"],
                         f"{plural(len(pdf['changed']), 'page')} of {pdf['pages'][1]} differ" if pdf else "")
        out.append("| " + " | ".join([
            f"{book}: {SAMPLE[book]}" if book in SAMPLE else book,
            cell(o["web"]["ok"], n["web"]["ok"], True, ""),
            "" if not web else "same" if not web["words"] and not web["gone"] and not web["added"] else
            f"{plural(len(web['words']), 'place')}, {len(web['added'])} pages added, {len(web['gone'])} gone",
            "" if not web else "not looked at" if looked is None else
            (f"{len(seen)} of {plural(len(looked), 'page')} differ" if seen else f"same ({plural(len(looked), 'page')})")
            + f", {sum(x['math']['new'][0] for x in looked)} formulas typeset",
            cell(o["validate"]["ok"], n["validate"]["ok"], va == vb, f"{plural(new_v, 'new message')}, {sum((va - vb).values())} fewer"),
            pcell]) + " |")
        for k in (web or {}).get("kinds", []):
            kinds[k["kind"]] += k["times"]
    out[2:2] = [("**Broken by the new version:** " + "; ".join(broken)) if broken else "**Nothing that built before fails now.**", ""]
    if kinds:
        out += ["", "## Changes in the web pages' markup, all books together", "",
                "| Times | Old | New |", "|---|---|---|"]
        for k, n in kinds.most_common(40):
            o, _, w = k.partition("  =>  ")
            out.append(f"| {n} | {code(o)} | {code(w)} |")
        if len(kinds) > 40:
            out.append(f"\n{len(kinds) - 40} rarer kinds are in results.json.")
    for book, r in results.items():
        lines = details(r)
        if lines:
            out += ["", f"## {book}", ""] + lines
    return "\n".join(out) + "\n"


def code(s, n=220):
    s = " ".join(str(s).split()).replace("`", "'").replace("|", "\\|")
    return f"`{s[:n]}{'…' if len(s) > n else ''}`" if s else "(nothing)"


def details(r: dict) -> list:
    lines, o, n = [], r["built"]["old"], r["built"]["new"]
    for k in n:
        a, b = Counter(o[k]["messages"]), Counter(n[k]["messages"])
        for what, c in (("New", b - a), ("No longer given", a - b)):
            for m, times in list(c.items())[:8]:
                lines.append(f"- {what} in {k}{f' ({times} times)' if times > 1 else ''}: {code(m)}")
            if len(c) > 8:
                lines.append(f"- {what} in {k}: {len(c) - 8} more kinds")
    if "pdf" in n:
        gained = sorted(set(n["pdf"]["lost"]) - set(o["pdf"]["lost"]))
        if gained:
            lines.append(f"- Characters the PDF now leaves blank: {', '.join(gained)}")
    web, pdf = r.get("web") or {}, r.get("pdf") or {}
    if web.get("not_looked"):
        lines.append(f"- No browser: {code(web['not_looked'])}")
    if any(not s["typeset"] for s in web.get("looked", [])):
        lines.append("- MathJax could not be reached here, so the browser's pages show formulas as plain text")
    for what in ("gone", "added"):
        if web.get(what):
            lines.append(f"- Web pages {what}: {', '.join(web[what][:10])}")
    if web.get("pictures"):
        lines.append(f"- Picture files that differ: {len(web['pictures'])}, e.g. {code(web['pictures'][0])}")
    if web.get("css"):
        lines.append(f"- Style sheets that differ: {', '.join(web['css'])}")
    for w in web.get("words", [])[:10]:
        lines.append(f"- Web, {w['page']}: {code(w['old'])} became {code(w['new'])}")
    for s in web.get("looked", []):
        if s["errors"]["new"] and s["errors"]["new"] != s["errors"]["old"]:
            lines.append(f"- Script error on {s['page']}: {code(s['errors']['new'][0])}")
        if s["math"]["old"] != s["math"]["new"]:
            lines.append(f"- Formulas on {s['page']} (all, with errors): {s['math']['old']} became {s['math']['new']}")
        if s["share"]:
            pic = f", [picture]({s['picture']})" if s.get("picture") else ""
            lines.append(f"- {s['page']} looks different in {100 * s['share']:.2f}% of its area{pic}")
    if pdf:
        if pdf["pages"][0] != pdf["pages"][1]:
            lines.append(f"- PDF: {pdf['pages'][0]} pages became {pdf['pages'][1]}")
        if pdf["changed"]:
            pics = ", ".join(f"[picture]({p})" for p in pdf["pictures"])
            lines.append(f"- PDF pages that differ: {', '.join(map(str, pdf['changed'][:30]))}{' …' if len(pdf['changed']) > 30 else ''} {pics}")
        for w in pdf["words"][:10]:
            lines.append(f"- PDF page {w['page']}: {code(w['old'])} became {code(w['new'])}")
    return lines


def main() -> int:
    pin = json.loads((ROOT / "pretext-version.json").read_text())
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--old", default=pin["pretext"], help="PreTeXt version to compare with (default: the books' own)")
    ap.add_argument("--new", help="PreTeXt version to try")
    ap.add_argument("--old-prefig", default=pin["prefig"])
    ap.add_argument("--new-prefig", help="default: the same as --old-prefig")
    ap.add_argument("--books", nargs="+", default=list(SAMPLE), help="repository names (default: a varied ten)")
    ap.add_argument("--out", type=Path)
    ap.add_argument("--every", action="store_true", help="every book, and only the new version's messages about it")
    ap.add_argument("--pin", help="write this version into pretext-version.json, and do nothing else")
    ap.add_argument("--new-xsl", type=Path, help="a scripts/ folder whose book-skeleton-*.xsl the new side uses, "
                    "for an upgrade that needs our style sheets changed too")
    ap.add_argument("--no-pdf", action="store_true")
    ap.add_argument("--jobs", type=int, default=os.cpu_count() or 2)
    ap.add_argument("--compare-only", action="store_true", help=argparse.SUPPRESS)
    ap.add_argument("--one", help=argparse.SUPPRESS)
    a = ap.parse_args()
    a.new_prefig = a.new_prefig or a.old_prefig
    if a.pin:
        pin.update(pretext=a.pin, core=core_commit(a.pin), prefig=a.new_prefig)
        (ROOT / "pretext-version.json").write_text(json.dumps(pin, indent=2) + "\n")
        print(json.dumps(pin))
        return 0
    if not a.new or not a.out:
        ap.error("--new and --out are needed")
    if not a.one and a.new == pin["pretext"] and core_commit(a.new) != pin["core"]:
        ap.error(f"pretext-version.json names the wrong commit for {a.new}: run --pin {a.new}")
    out = a.out = a.out.resolve()
    if a.one:      # one book's comparison, in the environment that has the packages for it
        built = json.loads((out / "built.json").read_text())
        (out / "compared").mkdir(exist_ok=True)
        (out / "compared" / f"{a.one}.json").write_text(json.dumps(compare(out, a.one, built, not a.no_pdf)))
        return 0
    out.mkdir(parents=True, exist_ok=True)
    if a.every:
        a.books = every_book()
    for b in a.books:
        if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", b):
            ap.error(f"not a book repository's name: {b}")
    if not a.compare_only:
        prepare_and_build(a)
    built = json.loads((out / "built.json").read_text())
    versions = f"PreTeXt {a.old} and {a.new}" + (f", PreFigure {a.old_prefig} and {a.new_prefig}" if a.old_prefig != a.new_prefig else "")
    if a.every:
        (out / "report.md").write_text(report_every(built, versions))
        print(f"Report: {out / 'report.md'}")
        return int(any(o["ok"] and not r["new"][k]["ok"] for r in built.values() for k, o in r["old"].items()))
    shutil.rmtree(out / "pictures", ignore_errors=True)
    print("Comparing", flush=True)
    args = [str(out / "env-new/bin/python"), __file__, "--new", a.new, "--out", str(out)] + (["--no-pdf"] if a.no_pdf else [])
    with cf.ThreadPoolExecutor(a.jobs) as ex:
        list(ex.map(lambda b: subprocess.run(args + ["--one", b], check=True), a.books))
    results = {b: json.loads((out / "compared" / f"{b}.json").read_text()) for b in a.books}
    (out / "results.json").write_text(json.dumps(results, indent=1, ensure_ascii=False))
    (out / "report.md").write_text(report(results, a, versions))
    print(f"Report: {out / 'report.md'}")
    # Differences are for a person to judge; only a build that used to work fails the run.
    return int(any(r["built"]["old"][k]["ok"] and not v["ok"] for r in results.values() for k, v in r["built"]["new"].items()))


def prepare_and_build(a) -> None:
    out = a.out
    envs = {"old": environment(out, "old", a.old, a.old_prefig), "new": environment(out, "new", a.new, a.new_prefig)}
    org = re.search(r"^book_org:\s*(\S+)", (ROOT / "site.yml").read_text(), re.M).group(1)
    (out / "books").mkdir(exist_ok=True)
    for b in a.books:
        if not (out / "books" / b).exists():
            subprocess.run(["git", "clone", "-q", "--depth", "1", f"https://github.com/{org}/{b}", str(out / "books" / b)], check=True)
    print("Building", flush=True)
    built = {b: {} for b in a.books}
    todo = [(s, b) for b in a.books for s in ("old", "new")]
    one = lambda t: build(out, t[0], t[1], envs[t[0]], a.new_xsl if t[0] == "new" else None, not a.no_pdf, a.every)
    # The first book by itself: PreTeXt unpacks its files on the first build.
    with cf.ThreadPoolExecutor(2) as ex:
        for (s, b), r in zip(todo[:2], ex.map(one, todo[:2])):
            built[b][s] = r
    with cf.ThreadPoolExecutor(a.jobs) as ex:
        for (s, b), r in zip(todo[2:], ex.map(one, todo[2:])):
            built[b][s] = r
    (out / "built.json").write_text(json.dumps(built))


if __name__ == "__main__":
    sys.exit(main())
