// The Stacks: rearranging the books, and the walk down the aisle.  Without scripts the page is
// complete, arranged by subject.  Both views use the same list of links, so a screen reader or
// the keyboard finds the same books in either.
(() => {
  const room = document.querySelector(".stacks-room"), aisle = room.querySelector(".aisle");
  const signs = document.querySelector(".stacks-signs ul"), main = document.getElementById("main");
  const books = [...aisle.querySelectorAll(".spine")];
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const NAMES = ["A–E", "F–J", "K–O", "P–T", "U–Z"];
  const groupOf = {
    case: (d) => d.case,
    decade: (d) => d.year < 1800 ? "Before 1800" : d.year < 1900 ? "The 1800s" : `The ${Math.floor(d.year / 10) * 10}s`,
    author: (d) => d.author ? NAMES[Math.min(4, Math.floor((d.author.normalize("NFD").toUpperCase().charCodeAt(0) - 65) / 5))] : "Journals",
    language: (d) => d.language,
  };
  let at = -1;

  function arrange(by) {
    const from = new Map(books.map((b) => [b, b.getBoundingClientRect()]));
    const list = by === "case" ? books : [...books].sort((a, b) =>
      (by === "author" ? (!a.dataset.author - !b.dataset.author) || a.dataset.author.localeCompare(b.dataset.author) : 0) || a.dataset.year - b.dataset.year);
    const groups = new Map();
    for (const b of list) { const g = groupOf[by](b.dataset); groups.set(g, [...(groups.get(g) || []), b]); }
    const cases = [...groups].map(([name, vols], i) => {
      const s = document.createElement("section"), h = document.createElement("h2"), ul = document.createElement("ul");
      s.className = "bookcase"; s.id = `case-${i}`; h.className = "sign"; h.id = `sign-${i}`; h.textContent = name;
      ul.className = "shelves"; ul.append(...vols); s.setAttribute("aria-labelledby", h.id); s.append(h, ul);
      return s;
    });
    aisle.replaceChildren(...cases);
    signs.replaceChildren(...cases.map((s) => {
      const li = document.createElement("li"), a = document.createElement("a");
      a.href = `#${s.id}`; a.textContent = s.querySelector("h2").textContent; li.append(a); return li;
    }));
    if (walking()) { place(); go(-1); return; }
    if (calm.matches) return;
    for (const b of books) { // slide each book from where it stood
      const o = from.get(b), n = b.getBoundingClientRect();
      b.animate([{ transform: `translate(${o.left - n.left}px, ${o.top - n.top}px)` }, { transform: "none" }], { duration: 900, easing: "cubic-bezier(.4,0,.2,1)" });
    }
  }

  // The aisle: cases stand in pairs, facing each other, and the reader turns to face one.
  const HALF = 420, PITCH = 640, BACK = 960;
  const walking = () => main.classList.contains("walking");
  const cases = () => [...aisle.children];
  function place() {
    cases().forEach((c, i) => {
      const side = i % 2 ? 1 : -1, z = -Math.floor(i / 2) * PITCH;
      c.style.transform = `translate3d(${side * HALF}px, 0, ${z}px) rotateY(${-side * 90}deg)`;
    });
  }
  // Place -1 is the door, looking down the whole aisle.
  function go(i) {
    const n = cases().length;
    at = i < -1 ? n - 1 : i >= n ? -1 : i;
    const side = at % 2 ? 1 : -1, z = -Math.floor(at / 2) * PITCH;
    aisle.style.transform = at < 0 ? "translate3d(0, 0, 60px)"
      : `translateZ(900px) rotateY(${side * 72}deg) translate3d(${side * (BACK - HALF)}px, 0, ${-(z + 300)}px)`;
  }
  function walk(on) {
    main.classList.toggle("walking", on);
    document.getElementById("stacks-walk").setAttribute("aria-pressed", String(on));
    document.querySelector(".walk-tools").hidden = !on;
    if (on) { place(); go(-1); room.scrollIntoView({ block: "center" }); } else { aisle.style.transform = ""; cases().forEach((c) => { c.style.transform = ""; }); }
  }

  document.querySelector(".stacks-tools").hidden = false;
  document.getElementById("stacks-by").addEventListener("change", (e) => arrange(e.target.value));
  document.getElementById("stacks-walk").addEventListener("click", () => walk(!walking()));
  document.getElementById("walk-back").addEventListener("click", () => go(at - 1));
  document.getElementById("walk-on").addEventListener("click", () => go(at + 1));
  signs.addEventListener("click", (e) => {
    const a = e.target.closest("a");
    if (a && walking()) { e.preventDefault(); go(cases().findIndex((c) => `#${c.id}` === a.getAttribute("href"))); }
  });
  // Tabbing to a book turns the reader to its bookcase.
  aisle.addEventListener("focusin", (e) => { room.scrollTo(0, 0); if (walking()) go(cases().indexOf(e.target.closest(".bookcase"))); });
  room.addEventListener("keydown", (e) => { if (walking() && ["ArrowLeft", "ArrowRight"].includes(e.key)) { e.preventDefault(); go(at + (e.key === "ArrowRight" ? 1 : -1)); } });
})();
