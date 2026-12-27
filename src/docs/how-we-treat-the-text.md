---
title: How we treat the text
summary: What we correct in an old book, what we leave alone, and how you can tell.
order: 5
draft: true
---

<div class="to-decide">

**Before this page is published.** The text is your edited draft of 27 December, with only the working notes removed. It
describes corrections with a **[corrected]** note, which are still waiting to be merged, and books listed before then still
have their misprints as printed. Say so here, or finish going back over them first.

</div>

A Porism edition is a remaster. When a studio remasters an old film, it cleans up the picture and the sound for a modern audience. It does not recut scenes or add new effects. We treat books the same way: we repair the printing, and we leave the author's work alone.

So we fix clear typos, restore damaged text, and set everything in a form that can be searched, resized and read aloud. The words, the arguments and the mathematics stay the author's, including the parts that turned out to be wrong. Whenever we correct the wording or a formula, a note tells you what was printed.

## Where did it go wrong?

What we do about something that looks wrong depends on where it went wrong.

| Where | Example | What we do |
| --- | --- | --- |
| In the printing | Hardy's *Orders of Infinity* prints "tben" for "then" | Correct it, and give the printed version in a note |
| In the author's mathematics | A theorem is false as stated | Keep it, and say what is wrong in a note |
| In this copy, or its scan | A folded corner hides the ends of four lines in Fisher's *Genetical Theory* | Recover what was printed, from another copy if need be |
| In our transcription | We wrote < where the page has ≺ | Fix it |

So the first step is always to look closely at the page image. Many apparent typos turn out to be ours: the OCR read "cquation" where the page plainly says "equation".

## Typos

We correct a clear typo in the text and say so in a short note: "The original prints *tben*, an apparent typo." Everyone then reads "then", including someone listening with a screen reader, and the printed version is still on record.

We also correct small slips in formulas: a wrong sign, letter, subscript or bracket. The test is whether the publisher would have listed it on an errata page and fixed it in a second printing.

For example, equation (325) in Gibbs's *Statistical Mechanics* is printed as $(\psi + \bar\varepsilon)/\Theta = \bar\eta$. The plus sign has to be a minus sign. Gibbs uses (325) to get from (324) to (326), which works only with a minus, and (331) needs the same minus. So we print $(\psi - \bar\varepsilon)/\Theta = \bar\eta$, with this note: "The original prints $\psi + \bar\varepsilon$, an apparent misprint. Equations (326) and (331) require the minus sign."

A wrong correction to a formula does more harm than a typo left alone, so we want to be as sure as we are about "tben". We correct a formula only when all five of these hold:

1. **The page is clear.** We check the full-size photograph, and another copy if anything is marked or worn. (In our copy of Gibbs, a reader's pencil covers the top of that plus sign. Two unmarked copies plainly show a plus.)
2. **Only one correction works.** If two different changes would repair the formula, we make neither.
3. **The mathematics around it forces the change.** The note says how, so that a reader can check.
4. **Nothing else has to change.** If later steps rely on what is printed, the mistake is the author's, and the next section applies.
5. **A second reviewer agrees,** after working it out independently, without being told the proposed correction. For now the second reviewer is usually another AI.

If we suspect a typo, in words or in a formula, but are not certain, we keep what is printed and say what looks wrong in a note. Some oddities are deliberate. In § 11 of the *Grundlagen der Geometrie*, Hilbert's formula for length looks as if a stray term slipped in, but the strange length is the whole point of the section.

An old spelling is not a typo. "Coördinates" keeps its diaeresis.

## Mathematical errors

Sometimes the page says what the author meant, and it is false. Fixing that would be recutting the film. We keep the text and add a note that says what is wrong and, if we can, gives a correction or a reference.

- **The bar is high.** A note needs a specific false statement or a gap that breaks the proof, along with a reason a reader can check. A human mathematician confirms it before it appears.
- **Old standards are not errors.** An argument that was acceptable in 1850 and would need more care today gets no note.
- **We do not referee.** We note the errors we come across. The absence of a note does not mean that we checked the proof.

<div class="to-decide">

**Not true yet.** No edition has a note of this kind, and there is no place yet for you to confirm one.

</div>

## The author's own corrections

Many books end with a list of errata. Those are changes the author asked for, so we make them in the text, each with a note, and we also transcribe the list itself. We check each one first, because errata lists contain mistakes too. In the first section of the *Disquisitiones*, for example, the page prints $(A - a)/m$, and Gauss's errata change it to $(a - A)/m$. We print $(a - A)/m$, and the note gives the original version.

Longer additions, such as a new argument or a reference, stay in the author's list, with a link from the place they concern.

## Damaged, missing and doubtful text

A flaw in one copy is not part of the book. We want what the printer printed, so we work down this list and stop at the first step that settles it.

1. **Worn but clear.** If a letter is broken or blotted and the word is still certain, we write the word. A comment in the source records what the page shows.
2. **Unclear in our scan.** We look at the full-size photograph, and then at another copy of the same printing. A comment in the source says which copy settled it. (A later edition may differ, so it can suggest a reading but never settle one.)
3. **Lost, but forced by the sense.** If no copy shows it and only one reading is possible, we supply it, and a note says that we did.
4. **Two possible readings.** If the choice could change the meaning, we print the likelier one with a **[?]** note that says what is in doubt.
5. **Lost.** We leave a visible gap and say roughly how much is missing. We never guess, and we never close up the gap as if nothing were there.

<div class="to-decide">

**Not true yet.** Our editions have no way to show a gap, and words that we supplied are recorded only in the source. The
worker also looks at one copy only. We should build these, or say that they are planned.

</div>

Library stamps, bookplates and readers' pencil marks belong to the copy, so we leave them out.

## Old words, old notation, old ideas

We keep the author's spelling, grammar and notation, even where they are inconsistent or long out of fashion. *Principia Mathematica* keeps its dots.

We also keep passages whose views we find wrong or offensive. (Several chapters of Fisher's *Genetical Theory* argue for eugenics.) Reproducing a book is not an endorsement of it, and softening it would misrepresent the record.

## The look of the page

We reproduce the text and the mathematics. We do not reproduce the look of the page, because the point of a new edition is that it can be searched, resized and read aloud.

- **Dropped:** line and page breaks, end-of-line hyphens, running heads and printed page numbers. The source records where each printed page begins.
- **Restyled:** typefaces, spacing, small type, quotation marks, and long s (ſ), which becomes s.
- **Labeled:** a statement that is plainly a theorem is marked as one, so it may gain a heading that the original lacks.
- **Renumbered:** journal articles keep their printed numbers. Books usually take PreTeXt's numbering by chapter, and cross-references are updated to match.
- **Linked:** references inside the book become links.

<div class="to-decide">

**To decide: the printed numbers.** Older papers cite equations by the numbers in the book, which readers of our edition
cannot see. Should we show them?

</div>

Where one of these choices would affect the mathematics, the mathematics wins. Each book also has a public conventions file that records choices particular to it, such as which symbol stands for each unusual glyph.

## Figures

A redrawn figure shows what the original shows, no more and no less, with the same labels in the same places. Mistakes follow the same rules as in the text: we correct a clear slip, such as a wrong label, with a note, and we keep anything that is part of the mathematics. The descriptions written for screen readers are ours.

## Our notes

Every note from Porism looks different from the author's footnotes, says that it is ours, and does not disturb the original numbering. A note labeled **[corrected]** gives the printed version and the reason for the change. A note labeled **[?]** marks a reading that we are not sure of. Notes are for corrections and problems: typos we fixed, mathematical errors, and doubtful or missing words. Historical commentary, modern notation and links to later work would be welcome someday, as a separate layer.

## If you are not sure

- **Volunteers and their AI assistants:** keep what the page shows, record the doubt, and let someone else look. Never correct anything silently, however obvious it seems.
- **Readers:** use the **Report a problem** link on any page. We check each report against the scan. If the mistake is ours, we fix it. If it is a typo in the original, we correct it with a note. If it is the author's own error, we add a note.

Every change to a published edition is public, in the history of the book's repository.
