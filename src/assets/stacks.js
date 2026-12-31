// The Stacks: a row of bookcases seen from the end.  Choosing one turns it to face the reader.
// Without scripts the page shows every bookcase in full, under a list of links to them.
(() => {
  const holder = document.querySelector(".cases"), nav = document.querySelector(".stacks-signs");
  const books = [...holder.querySelectorAll(".spine")];
  const row = document.createElement("ul");
  row.className = "stacks-row";
  nav.replaceChildren(row);

  const LETTERS = ["A–E", "F–J", "K–O", "P–T", "U–Z"];
  const groupOf = {
    case: (d) => d.case,
    decade: (d) => d.year < 1800 ? "Before 1800" : d.year < 1900 ? "The 1800s" : `The ${Math.floor(d.year / 10) * 10}s`,
    author: (d) => d.author ? LETTERS[Math.min(4, Math.floor((d.author.normalize("NFD").toUpperCase().charCodeAt(0) - 65) / 5))] : "Journals",
    language: (d) => d.language,
  };
  const make = (tag, className, text) => { const e = document.createElement(tag); if (className) e.className = className; if (text) e.textContent = text; return e; };

  // The end of one bookcase: its sign, and a sliver of its shelves in its books' own colors.
  function rangeOf(section) {
    const vols = [...section.querySelectorAll(".spine")];
    const years = vols.map((v) => +v.dataset.year), first = Math.min(...years), last = Math.max(...years);
    const button = make("button", "range"), end = make("span", "range-end"), side = make("span", "range-side");
    const sign = make("span", "range-sign", section.querySelector(".sign").textContent);
    sign.append(" ", make("small", "", `${vols.length} volume${vols.length > 1 ? "s" : ""}`), " ", make("small", "", first === last ? String(first) : `${first}–${last}`));
    side.setAttribute("aria-hidden", "true");
    for (let s = 0; s < 3; s++) {
      const shelf = make("span");
      for (const v of vols.slice(s * 5, s * 5 + 5)) { const i = make("i"); i.style.cssText = `--spine: ${v.style.getPropertyValue("--spine")}; --h: ${v.style.getPropertyValue("--h")}`; shelf.append(i); }
      side.append(shelf);
    }
    button.type = "button";
    button.setAttribute("aria-expanded", "false");
    button.setAttribute("aria-controls", section.id);
    end.append(sign); button.append(end, side);
    button.addEventListener("click", () => show(section.classList.contains("open") ? null : section, true));
    const li = make("li"); li.append(button); return li;
  }

  function show(section, byHand) {
    for (const c of holder.children) c.classList.toggle("open", c === section);
    for (const b of row.querySelectorAll("button")) {
      const on = b.getAttribute("aria-controls") === section?.id;
      b.setAttribute("aria-expanded", String(on));
      if (on) { // turn about the place where the bookcase stands in the row
        const r = row.getBoundingClientRect(), q = b.getBoundingClientRect();
        section.style.setProperty("--from", `${100 * (q.left + q.width / 2 - r.left) / r.width}%`);
      }
    }
    if (!byHand) return;
    history.replaceState(null, "", section ? `#${section.id}` : location.pathname);
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    section?.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
  }

  function fill() { row.replaceChildren(...[...holder.children].map(rangeOf)); }

  function arrange(by) {
    const list = by === "case" ? books : [...books].sort((a, b) =>
      (by === "author" ? (!a.dataset.author - !b.dataset.author) || a.dataset.author.localeCompare(b.dataset.author) : 0) || a.dataset.year - b.dataset.year);
    const groups = new Map();
    for (const b of list) { const g = groupOf[by](b.dataset); groups.set(g, [...(groups.get(g) || []), b]); }
    holder.replaceChildren(...[...groups].map(([name, vols]) => {
      const s = make("section", "bookcase"), h = make("h2", "sign", name), ul = make("ul", "shelves");
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      s.id = `case-${slug}`; h.id = `sign-${slug}`; s.setAttribute("aria-labelledby", h.id);
      ul.append(...vols); s.append(h, ul); return s;
    }));
    fill();
  }

  holder.classList.add("one");
  document.querySelector(".stacks-tools").hidden = false;
  document.getElementById("stacks-by").addEventListener("change", (e) => arrange(e.target.value));
  fill();
  show([...holder.children].find((c) => `#${c.id}` === location.hash) || null);
})();
