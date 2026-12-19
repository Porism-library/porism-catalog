# Porism roadmap

Ideas for the future, gathered from the planning documents and conversations so far. Nothing here is promised.
New ideas are welcome: open an issue with the **Idea** form, and it gets the `idea` label. When an idea is
accepted, it moves into this file; when it is built, it moves out.

Plans: [project plan](https://claude.ai/artifact/Tp4s8va6k3Dw7ZPheGqaVD) ·
[catalog plan](https://claude.ai/artifact/BQjsTsYf77DnvtpAiTHArN) ·
[worker plan](https://claude.ai/artifact/81rcDjaxZJdh58bLMsM6YG)

## Before launch

- [ ] Take one volume through the whole pipeline by hand (Hardy, *Orders of Infinity*, is the pilot), to measure the
      real cost per page and find what the records are missing.
- [ ] Decide the licenses: catalog data CC0 and code MIT are proposed; edition markup is still open. Ask the PreTeXt
      maintainers first.
- [ ] Set the takedown and rights contact address in `site.yml`.
- [ ] Make the repository public and turn on GitHub Pages.
- [ ] Name at least one rights checker besides Zach.
- [ ] Add Wikidata ids to the records, creating items where they are missing.
- [ ] Introduce the project to the PreTeXt community (pretext-dev and pretext-support), and propose a scanned-books
      mode for pdf-to-pretext upstream.
- [ ] Ask a librarian to read the rights rules once.

## Catalog

- Seed a backlog from HathiFiles: public-domain mathematics volumes ranked by zbMATH and Wikidata signals, kept in
  one `backlog.csv` rather than as records.
- Add "full work available at URL" to each listed edition's Wikidata item, and offer links to zbMATH Open.
- A request form that needs no GitHub account.
- A proofreading view: scan page beside built page, with a checkbox per page, so proofreading can be shared.
- Show "changed since review" when an edition has commits after its reviewed release.
- Bring 1931 to 1963 works into scope, with renewal checks (NYPL records) and care for foreign works whose US
  copyright was restored.
  - Make the rights rule roll forward each year: `us-published-before-1931` stops covering newly free works on
    1 January 2027. A basis such as "published at least 96 years ago", checked against the current year, would not
    need editing every January.
  - First candidates, with the date each enters the US public domain under the 95-year term. US-published items
    may be free sooner if their copyright was never renewed; British and Dutch items had their US copyright
    restored and run the full term.
    - 1 January 2027: Ramsey, *The Foundations of Mathematics* (ed. Braithwaite, 1931; Braithwaite's editorial
      text stays in UK copyright until 2060); Veblen, *Analysis Situs*, 2nd ed. (AMS Colloquium 5, 1931);
      Birkhoff, "Proof of the ergodic theorem" (PNAS 17, 1931).
    - 1 January 2028: R. L. Moore, *Foundations of Point Set Theory* (AMS Colloquium 13, 1932; first edition
      only); von Neumann's mean ergodic theorem (PNAS 18, 1932); Church, "A set of postulates for the foundation
      of logic" (Annals 33, 1932); Lewis and Langford, *Symbolic Logic* (1932).
    - 1 January 2031: Erdős and Szekeres, "A combinatorial problem in geometry" (Compositio 2, 1935);
      P. Hall, "On representatives of subsets" (J. LMS 10, 1935); Kleene and Rosser, "The inconsistency of
      certain formal logics" (Annals 36, 1935).
    - 1 January 2032: Church, "An unsolvable problem of elementary number theory" (Amer. J. Math. 58, 1936) and
      "A note on the Entscheidungsproblem" (JSL 1, 1936); Post, "Finite combinatory processes—formulation 1"
      (JSL 1, 1936); Turing, "On computable numbers" (Proc. LMS 42, 1936–37; 2032 or 2033 by issue date, and
      already free in the UK since 2025).
- Move search to Pagefind's newer Component UI.

## Editions

- Toggleable margin notes in PreTeXt editions: known typos, mathematical errors, and links to later work. PreTeXt's
  `aside` already shows as a margin note in HTML; the show/hide toggle could be proposed upstream.
- Redraw figures as PreFigure diagrams, keeping the crop from the scan beside each one.
- A second home for listed editions, such as Runestone Academy, which hosts PreTeXt books.
- Outputs PreTeXt can already produce beyond HTML and PDF, such as braille and EPUB, listed on each book page.

## Maintenance of the editions

Books in the organization need care after they are listed: PreTeXt releases can break builds, readers find errors,
external links rot, and corrections need a fresh review. The proposal is to treat maintenance as more jobs in the
same queue, done by the same worker, rather than a separate kind of worker:

- **fix** jobs, opened from error reports on a book's repository (already a job kind).
- **rebuild** jobs: a scheduled Action in each book repository builds it against the latest PreTeXt and opens a job
  when the build breaks or validation warnings appear.
- **re-review** jobs for the pages a fix changed, so the review badge stays honest.
- A weekly link check of every record, and a mirror check for editions kept outside the organization.

A volunteer could choose to run the worker in "maintenance only" mode.

## Big ideas

- **Translations.** Translate a listed edition into other languages, as its own edition linked to the original,
  which stays beside it. A translation needs a reviewer who reads both languages, and its own open license.
- A commentary layer: historical notes, modern notation, and connections to later results, kept apart from the
  faithful text.
- Partnerships with digital libraries, so their records link back to the PreTeXt editions.
- Hosting the editions directly, if the project finds funding.
