// A footnote opens beside its number, so the reader keeps their place.  Esc, or a click anywhere
// else, closes it.  Without this script, or in a browser without popovers, the number is an
// ordinary link to the list of notes at the end of the page.
(() => {
  if (!HTMLElement.prototype.showPopover) return;
  const pop = document.createElement("div");
  pop.className = "note-pop";
  pop.popover = "auto";
  pop.tabIndex = -1;
  pop.setAttribute("role", "note");
  document.body.append(pop);
  for (const a of document.querySelectorAll(".note-ref a")) {
    a.addEventListener("click", (e) => {
      const note = document.getElementById(a.hash.slice(1));
      if (!note || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      pop.replaceChildren(...note.cloneNode(true).childNodes);
      for (const el of pop.querySelectorAll(".note-back")) el.remove();
      for (const el of pop.querySelectorAll("[id]")) el.removeAttribute("id");
      pop.setAttribute("aria-label", a.getAttribute("aria-label"));
      pop.showPopover();
      const at = a.getBoundingClientRect();
      const left = Math.min(at.left, document.documentElement.clientWidth - pop.offsetWidth - 16);
      const below = at.bottom + 8 + pop.offsetHeight < innerHeight;
      pop.style.left = `${scrollX + Math.max(16, left)}px`;
      pop.style.top = `${scrollY + (below ? at.bottom + 8 : Math.max(8, at.top - pop.offsetHeight - 8))}px`;
      pop.focus({ preventScroll: true });
    });
  }
})();
