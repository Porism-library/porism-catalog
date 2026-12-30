#!/usr/bin/env python3
"""Server-side checks on a book repository, the same rules the worker applies on a
volunteer's machine, so that a pull request made by hand or by an altered worker meets them
too.  Standard library only.

    check_pr.py --head DIR [--base DIR] [--branch NAME]

DIR is a checkout of the book.  With --base (the branch the pull request targets) the checks
compare the two: which files changed, and what changed in source/main.ptx.  --branch is the
pull request's branch; `entry/<id>` may touch only that entry's files, and so may `fix/<id>`
(a fix answering readers' reports on a published entry); `figures/<name>` (a figures job's
redraws) only the figures inside the entries, `figures.yml` and its own working papers.

This script is always run from the base branch's checkout, never from the pull request's,
so a pull request cannot change the rules it is judged by.
"""
import argparse
import filecmp
import fnmatch
import os
import re
import sys
import xml.etree.ElementTree as ET

XML_ID = "{http://www.w3.org/XML/1998/namespace}id"
XI_INCLUDE = "{http://www.w3.org/2001/XInclude}include"
# Entry ids PreTeXt will not take as an xml:id ("index" clashes with the HTML build's index.html);
# the same map as the catalog's book-skeleton.mjs and the worker's RESERVED_XML_IDS.
RESERVED_XML_IDS = {"index": "book-index"}
# Elements that put running code, forms or other sites' content into the published pages.
# A faithful transcription of a printed book needs none of them.
FORBIDDEN = {"script", "interactive", "slate", "iframe", "webwork", "sage", "sageplot", "video", "audio",
             "datafile", "myopenmath", "stack", "program", "console", "instructions", "embed", "object"}
SKIP_DIRS = {".git", "output", "generated-assets", ".cache", "node_modules"}
MACRO = re.compile(r"\\(?:re)?newcommand\s*\{?\\([A-Za-z]+)\}?(.*)$|\\DeclareMathOperator\*?\s*\{?\\([A-Za-z]+)\}?(.*)$")


def tree_files(root):
    out = {}
    for d, dirs, files in os.walk(root):
        dirs[:] = [x for x in dirs if x not in SKIP_DIRS]
        for f in files:
            p = os.path.join(d, f)
            out[os.path.relpath(p, root).replace(os.sep, "/")] = p
    return out


def changed_files(base, head):
    b, h = tree_files(base), tree_files(head)
    return sorted(f for f in set(b) | set(h)
                  if f not in b or f not in h or not filecmp.cmp(b[f], h[f], shallow=False))


def allowed_for_entry(eid):
    return [f"source/entries/{eid}.ptx", "source/main.ptx", f"assets/{eid}-*",
            f"transcription/entries/{eid}/*", f"transcription/review/{eid}.yml",
            f"transcription/review/{eid}-fix-*.yml", f"transcription/review/pictures/{eid}-q*.jpg",
            "transcription/conventions.md"]


IMAGE_ELEMENT = re.compile(r"<image\b[^>]*?(?:/>|>.*?</image>)", re.S)
REDRAWN_FROM = re.compile(r"<!-- Redrawn in PreFigure from the scan's crop, assets/([\w.-]+\.pdf)")


def allowed_for_figures(name):
    entries = "source/entries/*.ptx" if name == "redraw" else f"source/entries/{name}.ptx"
    return [entries, "figures.yml", "transcription/figures/*"]


def without_images(text):
    return IMAGE_ELEMENT.sub("<image/>", text)


def figures_errors(base, head, changed):
    """A figures pull request changes an entry only inside its <image> elements, and every
    redrawn figure names its crop, which stays in assets/."""
    errors = []
    for f in changed:
        if not (f.startswith("source/entries/") and f.endswith(".ptx")):
            continue
        new_path, old_path = os.path.join(head, f), os.path.join(base, f)
        if not os.path.exists(old_path) or not os.path.exists(new_path):
            errors.append(f"{f}: a figures pull request may not add or remove an entry")
            continue
        new, old = read(new_path), read(old_path)
        if without_images(new) != without_images(old):
            errors.append(f"{f}: a figures pull request may change an entry only inside its <image> elements")
        for m in IMAGE_ELEMENT.finditer(new):
            if "<prefigure" in m.group(0):
                crop = REDRAWN_FROM.search(m.group(0))
                if not crop:
                    errors.append(f"{f}: a redrawn figure must name the crop it was drawn from")
                elif not os.path.exists(os.path.join(head, "assets", crop.group(1))):
                    errors.append(f"{f}: the crop assets/{crop.group(1)} of a redrawn figure is missing")
    return errors


def macro_lines(main_text):
    m = re.search(r"<macros>(.*?)</macros>", main_text, re.S)
    return [l.strip() for l in (m.group(1) if m else "").splitlines() if l.strip()]


def without_macros(main_text):
    return re.sub(r"<macros>.*?</macros>", "<macros/>", main_text, flags=re.S)


def macro_clashes(lines):
    bodies = {}
    for line in lines:
        m = MACRO.match(line)
        if m:
            name, body = (m.group(1), m.group(2)) if m.group(1) else (m.group(3), m.group(4))
            bodies.setdefault(name, set()).add(re.sub(r"\s+", "", body))
    return sorted(n for n, b in bodies.items() if len(b) > 1)


def read(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


def check(head, base=None, branch=None):
    errors = []
    # 1. Which files a pull request may touch.
    if base:
        changed = changed_files(base, head)
        m = re.fullmatch(r"(?:entry|fix)/([a-z0-9]+(?:-[a-z0-9]+)*)", branch or "")
        fm = re.fullmatch(r"figures/([a-z0-9]+(?:-[a-z0-9]+)*)", branch or "")
        if fm:
            allow = allowed_for_figures(fm.group(1))
            for f in changed:
                if not any(fnmatch.fnmatchcase(f, pat) for pat in allow):
                    errors.append(f"{f}: a figures pull request ({branch}) may not change this file")
            errors += figures_errors(base, head, changed)
        elif m:
            allow = allowed_for_entry(m.group(1))
            for f in changed:
                if not any(fnmatch.fnmatchcase(f, pat) for pat in allow):
                    errors.append(f"{f}: an entry pull request ({branch}) may not change this file")
        else:
            for f in changed:
                if f.startswith(".github/"):
                    print(f"note: {f} changes the repository's own checks or builds; a maintainer should look")
    # 2. Every entry file: well-formed, its own id, ids that cannot collide, nothing active.
    entries = os.path.join(head, "source", "entries")
    for name in sorted(os.listdir(entries)) if os.path.isdir(entries) else []:
        if not name.endswith(".ptx"):
            errors.append(f"source/entries/{name}: only .ptx files belong here")
            continue
        eid, rel = name[:-4], f"source/entries/{name}"
        try:
            root = ET.parse(os.path.join(entries, name)).getroot()
        except ET.ParseError as e:
            errors.append(f"{rel}: not well-formed XML: {e}")
            continue
        want = RESERVED_XML_IDS.get(eid, eid)
        if root.get(XML_ID) != want:
            errors.append(f'{rel}: the root element\'s xml:id is "{root.get(XML_ID)}"; it must be "{want}"')
        bad = sorted({e.get(XML_ID) for e in root.iter()
                      if e is not root and e.get(XML_ID) and not e.get(XML_ID).startswith(eid + "-")})
        if bad:
            errors.append(f'{rel}: xml:id values that do not begin with "{eid}-": {", ".join(bad[:8])}')
        for e in root.iter():
            tag = e.tag.split("}")[-1] if isinstance(e.tag, str) else ""
            if tag in FORBIDDEN:
                errors.append(f"{rel}: <{tag}> is not allowed in a transcription")
            if e.tag == XI_INCLUDE:
                errors.append(f"{rel}: an entry may not include other files")
            src = e.get("source") or ""
            if tag == "image" and (re.match(r"[a-z]+:", src, re.I) or src.startswith("/") or ".." in src):
                errors.append(f"{rel}: image source {src!r} must be a file in assets/")
            if tag == "image" and src and not src.startswith(eid + "-"):
                errors.append(f"{rel}: image source {src!r} must begin with \"{eid}-\"")
    # 3. main.ptx: includes stay inside source/, macros are only added, none defined twice.
    main_path = os.path.join(head, "source", "main.ptx")
    if os.path.exists(main_path):
        main = read(main_path)
        for href in re.findall(r"<xi:include\b[^>]*\bhref=\"([^\"]*)\"", main):
            if href != "bibinfo.ptx" and not re.fullmatch(r"entries/[a-z0-9-]+\.ptx", href):
                errors.append(f"source/main.ptx: include of {href!r}; only bibinfo.ptx and entries/<id>.ptx may be included")
        clashes = macro_clashes(macro_lines(main))
        if clashes:
            errors.append("source/main.ptx: macros defined twice with different bodies: "
                          + ", ".join("\\" + c for c in clashes))
        base_main_path = os.path.join(base, "source", "main.ptx") if base else None
        if base_main_path and os.path.exists(base_main_path) and re.fullmatch(r"(?:entry|fix)/.+", branch or ""):
            old = read(base_main_path)
            if without_macros(old) != without_macros(main):
                errors.append("source/main.ptx: an entry pull request may change only docinfo/macros")
            gone = [l for l in macro_lines(old) if l not in macro_lines(main)]
            if gone:
                errors.append(f"source/main.ptx: macros already in the book were changed or removed: {gone[:3]}")
    return errors


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--head", required=True)
    ap.add_argument("--base")
    ap.add_argument("--branch")
    a = ap.parse_args()
    problems = check(a.head, a.base, a.branch)
    for p in problems:
        print(f"::error::{p}")
    print(f"{len(problems)} problem(s)")
    sys.exit(1 if problems else 0)
