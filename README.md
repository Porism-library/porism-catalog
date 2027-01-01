# Porism catalog

The catalog of [Porism](https://github.com/porism-library/porism-catalog): reviewed PreTeXt editions of public-domain
and openly licensed mathematics, and the queue of volumes waiting to be converted. The site is static, built by
GitHub Actions and served by GitHub Pages. It links to editions hosted elsewhere and hosts no scans.

The site is live at [porism-library.org](https://porism-library.org/). Its
[Browse page](https://porism-library.org/browse/) shows every volume and how far along it is.

**To read the books or to help, you do not need this page.** See [About](https://porism-library.org/about/),
[Contribute](https://porism-library.org/contribute/) and the [Docs](https://porism-library.org/docs/), or ask on the
[discussion board](https://github.com/orgs/porism-library/discussions). This file is for people who maintain the catalog or
change its code.

### Where to write what

Each fact has one home, and other places link to it.

| Place | For someone who | What goes there |
| --- | --- | --- |
| [About](https://porism-library.org/about/) | just wants to learn more | What Porism is, why, what the badges mean, rights |
| [How it works](https://porism-library.org/how-it-works/) | is curious how a book gets made | The steps from scan to edition |
| [Contribute](https://porism-library.org/contribute/) | wants to learn how to help | The ways to help, each in a few lines, with links |
| [Lend your AI](https://porism-library.org/lend-your-ai/) | wants to run the worker | The install steps, API credits, what the AI can do on your computer |
| [Docs](https://porism-library.org/docs/) (`src/docs/`) | is doing something, or wants a policy in full | Step-by-step guides, costs, troubleshooting, how we treat the text |
| The READMEs here and in the [worker](https://github.com/porism-library/porism-worker) | reads or changes the code | How the software works and how to run it |
| A book's README | landed on one book's repository | What the book is, where to read it, how to report a problem |

The menu is in `src/_includes/menu.njk`: a new page gets a line in one of its groups.

If a volunteer needs it and never opens the code, it goes in the Docs. If only someone who changes the code needs it, it goes
in a README, and changes in the same pull request as the code.

## How it is organized

| Path | What it holds |
| --- | --- |
| `books/<id>.yml` | One record per volume: a book or one journal volume. Chapters or articles are entries in `contents`. |
| `schema/book.schema.json` | The record format, with a description of every field. |
| `sources.yml` | The scan providers workers may use, each `fetch: auto` or `fetch: manual`. |
| `curated.yml` | The maintainers' most-wanted list, highest first: whole volumes, or single articles of a journal volume. |
| `priority.yml` | How much work to keep ready at each stage, which orders the queue. |
| `cited.yml` | Works before the cutoff that are still cited today, most cited first, with what each is cited for. |
| `citations.csv` | Every citation in the transcribed books: where it is printed, what it names, and where it leads if the library has the work. Written by a workflow. |
| `often-cited.csv` | Works that three or more of our own volumes cite and the catalog did not have, with a scan for the scouts. Written by a workflow. |
| `msc.yml` | Names of the top-level MSC2020 subjects, for browsing. |
| `site.yml` | Site name, URL, repository and contact address. |
| `scripts/` | Validation, the work queue, and the claim bot. |
| `src/` | Site templates (Eleventy, Nunjucks) and the stylesheet. |
| `src/posts/` | Blog posts, one Markdown file each (see "Blog"). |
| `.github/` | Request form and the workflows (Maintainer review asks for a review on rights-bearing files). |

## Work locally

```sh
npm install
npm test            # claim logic
npm run validate    # every record against the schema and the catalog's rules
npm run serve       # build into _site/ and serve it at http://localhost:8080
```

Search needs the built site served over HTTP (Pagefind loads its index with `fetch`), so open the served site,
not the files.

## What the site publishes

- A page per volume, a browse table, the Stacks (every listed volume on bookcases, by subject), the wanted list, and in-browser search with filters
  ([Pagefind](https://pagefind.app)).
- `queue.json`: the open jobs for workers, with each job's issue number and current claim.
- `catalog.json` and `catalog.csv`: every record, CC0.
- `feed.xml`: an Atom feed of newly listed volumes, each dated the day it was first listed.
- `/blog/` and its own Atom feed, `/blog/feed.xml`.

## Blog

A post is one Markdown file in `src/posts/`, named `YYYY-MM-DD-short-title.md`: the name gives its date and its address,
`/blog/short-title/`. It starts with a `title` and a one-sentence `summary`, and may name an `author` (otherwise "Porism",
set in `src/posts/posts.11tydata.js`). `src/posts/2026-12-25-sample-post.md` shows how to write links, math (LaTeX between
dollar signs, shown by MathJax), footnotes (`[^name]`; `src/assets/notes.js` opens them in place), tables, boxes and images, which go in `src/posts/images/` and need alt text. The line
`<!-- proofreading animation -->`, on its own between blank lines, puts in the animation of two Theon robots proofreading
three real pages (`src/_includes/proofread.njk`), and `<!-- scouting animation -->` puts in the one of Theon choosing
books (`src/_includes/scout.njk`). `<!-- figure animation -->` shows Theon redrawing a figure (`redraw.njk`), and
`<!-- skills animation -->` shows how its instructions improve (`skills.njk`). The How it works page
(`src/how-it-works.njk`) has them all. Feed readers do not show them.

Merging a post publishes it. A post with `draft: true` stays off the site, and one dated ahead appears at the first site
build on or after its day (UTC); both can be read in this public repository meanwhile. `npm run serve` shows them. The Blog
link in the navigation appears with the first published post. `npm run validate` checks every post (`scripts/blog.mjs`).

## Docs

A guide is one Markdown file in `src/docs/`; the file's name gives its address, `/docs/short-title/`. It starts with a
`title`, a one-sentence `summary` and an `order`, its place in the list at `/docs/`. Links and math work as in a post, and a
guide can also show values the site knows, such as `{{ worker.tag }}`. A guide with `draft: true` stays off the site
(`npm run serve` shows it), links to it from other guides become plain text, and the Docs link in the navigation appears with
the first published guide. A question still open stands in a box, `<div class="to-decide">`; `npm run validate` refuses to
publish a guide that has one (`scripts/docs.mjs`).

## Requests, jobs and claims

People request volumes with the issue form. To take one on, a maintainer labels the request `accepted`. The *Accept a
request* workflow (`scripts/accept-request.mjs`) then drafts the catalog record from the form and the scan's Internet Archive
entry, and opens a pull request assigned to the rights checker. Merging it, after a look at the scan's title page, is the
rights sign-off, and the survey joins the queue at the next sync. If the form lacks something the record needs, or the
catalog already has the scan, a comment on the request says so; edit the request, then take the label off and put it back. A
request for one article adds its whole journal volume. No AI looks at the scan before the survey. The thumbs-ups a request
has when it is accepted become its votes in the queue. Merging closes the request, unless it still lacks a scan. To turn a
request down, close the issue with a word on why. Each new request gets a comment that tells reviewers all this in short.

New volumes also come from the backlog, `backlog.csv`: Internet Archive texts on mathematics dated before the cutoff,
seeded by `node scripts/seed-backlog.mjs` (lending-library items are left out). It searches for the subject
"mathematics", for topics such as "calculus" or "number theory", and for German, French and Italian titles and subjects,
since many scans are not filed under "mathematics". Scouts take the first scan of each work before school books, and
both before further copies of a work already proposed or waiting; within each step the most downloaded comes first
(`scoutOrder` in `scripts/backlog.mjs`). The queue keeps up to three **scout** jobs of ten backlog items each.
A worker checks each item (a free, downloadable scan;
title page and imprint dated before the cutoff; not a later reprint, revised edition or translation), then opens one pull
request that proposes a record for each item that qualifies and marks every item in the batch `proposed` or
`rejected` with the reason. Merging that pull request is the approval: nothing enters the queue on its own.

Works still cited today go first. Backlog items named in `cited.yml` get up to two scout batches of their own, ahead of
the rest of the backlog, and the record made from one of them (matched by its scan) ranks after the most-wanted list and before votes.
Works that our own books cite often come next, one batch at a time (`often-cited.csv`; see "Links between books").

### Priority

Each stage keeps the next one supplied: scouting finds books to survey, and a survey finds chapters to transcribe. At
every sync the catalog counts what is ready, compares it with the targets in `priority.yml`, and moves just enough work
up to fill a gap (`scripts/priority.mjs`). The number goes into each job issue (`<!-- porism-priority: N -->`), and
workers take the highest first, whatever the kind of job:

| Priority | Jobs |
| --- | --- |
| 7000 | Accepted skill lessons |
| 6000 to 6999 | Readers' reports on listed editions, answered questions, and the reviews of their fixes |
| 5000 to 5999 | Reviews of submitted entries |
| 4000 to 4999 | Transcription of partly listed volumes, before the day set by `finish_partial_books_until` |
| 3000 to 3999 | Figures of finished books with `small_set` figures or fewer, and one batch a day from a bigger set |
| 2000 to 2999 | Surveys of the most-wanted books, and others, as many as it takes to fill the gap, while fewer than `chapters_to_transcribe` chapters are ready |
| 1000 to 1999 | Scout batches, as many as it takes to fill the gap, while fewer than `books_to_survey` books are ready |
| 0 to 999 | Other transcription |
| -2000 to -1001 | Other surveys |
| -3000 to -2001 | Other figures |
| -4000 to -3001 | Other scout batches |

Within a step, the book's rank decides: the most-wanted list, then books still cited today, then votes. When `curated.yml` names one article
(`volume` and `article`, its title), the volume's survey and that article get the rank, and its other articles keep their own. "Ready" means not
claimed. Books in open scout pull requests count as ready to survey, since more scouting would not help while they wait
for a person.

What no worker can clear is said in one issue, "Needs a person", assigned to the maintainer (`scripts/attention.mjs`): when
`warn_when_reviews_waiting` reviews wait, when books run short while scout pull requests are open, or when a job stays
first in the queue, unclaimed, for more than a day. It closes itself. (Each sync notes in the first job's issue since when
it has been first: `<!-- porism-first-since: ... -->`.)

`scripts/sync-jobs.mjs` runs on every push to `main` and hourly. It opens one issue (label `job`) for every job in the
queue, closes issues whose job has left the queue, and records each job's claim for `queue.json`.

Workers claim jobs by commenting on the job's issue: `/claim`, `/renew` (at least every 6 hours), `/release <note>`,
`/submit <pull request link>`. `scripts/claim-bot.mjs` replays the whole comment history on every comment, so the
first claim in comment order always wins, and keeps one status comment naming the holder. A lease lasts 48 hours.

One account may hold 3 jobs at once (10 for the accounts in `reviewers.yml`), not counting those handed in, and may renew
a claim for 7 days; `claims` in `site.yml` sets the numbers. The bot turns down a command over a limit by quoting it in
its own comment with the reason, so that it no longer reads as a command to anyone who replays the history. Several
claims made in the same few seconds can slip past the limit, since each is checked by a run of its own.

### Review jobs and the merge

An entry job ends when its worker comments `/submit` with the entry's pull request. From then on the queue holds a
**review job** for that pull request (`<book>/<entry>/review`, made by `sync-jobs.mjs`, which runs at once after a
submission), until the pull request is merged or closed. If the pull request was closed without being merged (more than an
hour ago), does not exist, or is not in the volume's repository, the sync closes the entry's issue and opens a new one, so
the job can be claimed again. Fix jobs work the same way. Only the accounts listed in `reviewers.yml` may claim it
(anyone else's `/claim` is refused, so nobody can sit on a review job either): it reviews the transcription
against the scan with a fresh session, corrects what it finds, pushes the corrections and the record of the review
(`transcription/review/<entry>.yml`), and comments `/submit` with the pull request on the review job. A reviewer who
cannot push to the transcriber's fork hands in a pull request of their own that holds the transcriber's commits.

Nobody needs the right to merge. On a submitted review, `scripts/merge-bot.mjs` (in the Claims workflow, as the
organization's GitHub App) merges the pull request when all of this holds, and otherwise says on the review job
what is missing (`scripts/reviews.mjs`, `mergeDecision`):

- the review job was handed in by an account in `reviewers.yml` (membership is by invitation, as in Tau Ceti,
  whose merge queue counts only its reviewers team; adding a name is a pull request a maintainer merges);
- it is the pull request the entry job handed in (or one that holds its commits), in the volume's own repository,
  open, on the branch `entry/<entry>`, against the default branch, with no conflict;
- every check on its last commit has passed, and at least one has run (the book repository's `check.yml`, which
  runs the rules from the base branch on the pull request's files);
- it changes nothing under `.github/` (those pull requests are merged by a maintainer, since the check
  workflow runs from the pull request's own branch);
- the review record is in it, for this entry, with its list of decisions.

Commenting `/check` on the review job makes the bot look again. `site.yml` may set `review: {allow_self: false}`
to refuse a review by the entry's own transcriber; it is allowed for now, since a review is a fresh session
whoever runs it. A maintainer's worker still reviews and merges its own entries on the spot.

### Readers' reports

Every page of a published edition ends with a **Report a problem** link to its book repository's issue form
(`.github/ISSUE_TEMPLATE/report.yml`); the link fills in the page and its entry (`xsl/porism-html.xsl`), and the
catalog's book page has one per listed entry. Reports are issues labelled `report` in the book repository, so
anyone with a GitHub account can file one, and the edition's repository must be public (it is, for Pages).
At each sync, `scripts/reports.mjs` turns the open reports of every edition in the book organization into jobs:

- a transcription error: a **fix job** per entry, `<book>/<entry>/fix-<n>`;
- a figure: a **figure job** per entry, `<book>/<entry>/figures-<n>`;

where `n` is the oldest open report in the job. They come before all but skill jobs, since
the text is already listed. A display problem, a report of "something else", one whose entry cannot be told, or one labelled
`needs-person` waits for a maintainer, on the list of open questions; `not-planned`, `duplicate`, `invalid`, `wontfix` and `spam` are ignored.

An AI review's questions are issues in the book's repository: one per entry about what the page prints, and one per
book about rules for the whole book (both labelled `question`), and one per entry about possible errors of the
author's mathematics (labelled `mathematics`). Each question gives the printed page and the words before the place, a
picture of the line beside sure examples of each sign (`transcription/review/pictures/`, unless the scan's images may
not be published), and lettered answers, so that `1A 2B` is an answer. `scripts/questions.mjs` keeps two lists of them
in the catalog, for a person and for a mathematician.

An entry's question joins the entry's fix job once an account in
`reviewers.yml` has answered it in a comment. A fix job only settles whether the text says what the scan prints:
the worker leaves any other report or answer (layout, structure, figures, a rule for the whole book) for a person,
says so on the issue and labels it `needs-person`. Only reviewers can claim fix jobs, since they change text that
is already published.

A fix job's worker checks every report against the scan, and opens one pull request from `fix/<entry>` that
says `Fixes #n` for each report it corrected and `Closes #n` for each it found matches the original (the
edition keeps the original's own mistakes). A submitted fix gets a review job (`<book>/<entry>/fix-<n>/review`,
record `transcription/review/<entry>-fix-<n>.yml`) and the bot merges it as it does an entry; the merge closes
the reports and the job leaves the queue. A figure job works the same way from the branch `figures/<entry>`, but its
review happens inside the job (recorded in `figures.yml`), so it gets no separate review job. A report that arrives after the pull request was handed in starts a
new job.

### Figures jobs

Entries keep each figure as a crop of the scan. Once every entry of a book is listed, the queue holds one
**figures job** for the book (`<book>/figures`, `scripts/figures.mjs`) until each figure is settled: redrawn in
PreFigure, or left as the crop after two tries or because it is no line drawing. The book repository's
`figures.yml`, written by the worker, says where they stand (read by `sync-jobs.mjs` with the App's token);
before it exists, the crops in the repository give the count. Figures never
hold back an entry or a listing.

Two settings in `priority.yml` say when figures come up. A set of `small_set` figures or fewer moves ahead of new
surveys as soon as its book is finished. A bigger set is redrawn `daily_batch` figures at a time: the job's issue tells
the worker how many to take (`<!-- porism-figures-limit: N -->`), and when that batch is merged a new job opens for the
next. Once no small set waits, one batch a day (UTC) moves up, from the best-ranked book, and its issue keeps the day
(`<!-- porism-figures-day: ... -->`), so that a finished batch still counts. A batch nobody finishes stays up, and no other
joins it. A set or batch that a worker gave back with `/release` does not hold up the next one. The rest of the figures wait behind transcription and surveys, so that workers do not draw figures all day.

The review is inside the job: a fresh agent compares each redraw with the crop, and the result is recorded in
`figures.yml`. So a figures job gets no review job, and the bot merges only figures pull requests handed in by an
account in `reviewers.yml`; anyone else's wait for a maintainer. On `/submit`, `scripts/figures-merge-bot.mjs` merges the pull
request (branch `figures/redraw`) when its checks pass and every figure it marks as redrawn has a review with no
must-fix finding, then closes the job; the next sync opens a fresh one if figures are left to try. A readers'
report about a figure (`<book>/<entry>/figures-<n>`) is handled the same way from the branch `figures/<entry>`.
The book template's `check_pr.py` lets a `figures/*` branch change an entry only inside its `<image>` elements,
and its Pages and Release workflows install PreFigure (and `librsvg2-bin` for the PDF).

### Skill lessons

Every review leaves a record of what it found: the fixing agent's decisions in the book repository's
`transcription/review/<entry>.yml` (each with a `cause`, and for a misread symbol the pair in `glyphs`), and what
each figure's reviewer caught in `figures.yml` (`review.caught`). Each Monday the **Skill lessons** workflow
(`scripts/sync-lessons.mjs`, no AI) reads those records from every worker edition and groups the decisions that
share a cause: the same symbol misread, the same kind of false alarm from one reviewer, the same figure mistake.
A pattern seen in at least three entries (or figures) becomes an issue labelled `skill-lesson`, with links to
its examples and the files a change would go in; it is kept up to date each week, at most five new ones a run.
Records written before decisions named a cause are grouped by a few phrases of their notes, and the issue says so.

A maintainer labels a lesson `accepted` to queue a **skill job** (`skill/lesson-<n>`, ahead of everything else). Like review
jobs, only accounts in `reviewers.yml` may claim it. The worker reads the examples, drafts the smallest change to
the skill (the scan-to-pretext skill, the worker's prompts, or its figure-redraw skill) and opens a pull request
that closes the lesson. A person always merges it: no bot merges a skill change, because a wrong rule would
quietly affect every later job. Closing a lesson as not planned drops it for good; one closed as done gets a
comment if new examples keep arriving, which says whether the change worked.

## Who approves what

A person signs off each volume's rights, once. For a scouted volume, `site.yml`'s `rights_checker`
does it by merging the scout pull request that adds the record: check each proposal's title page
and date before merging. The same goes for the pull request that an accepted request opens. Any other volume (a record added by hand) is signed off at
its first listing, a pull request assigned to the checker that lists the entries transcribed so far.
Entries are listed as they merge: the catalog's hourly sync (`scripts/listing.mjs`) opens the
listing pull requests, and once the rights are signed off it merges them itself. A volume with entries still to come shows as "Partially listed", and their jobs stay in the queue.
Everything between is done and merged by AI workers: the survey and
its AI review, the book's first (pilot) entry and the conventions its review settles, every
other entry, and the two AI reviews of each entry, whose fixes the worker checks on the page
image before it merges. What an AI cannot settle becomes an issue labelled `question` in the
book's repository, for a person to answer while the work goes on. The entry is listed meanwhile with
the likeliest reading; where the doubt could change the meaning, the page carries a note marked
**[?]** that says so and links to the question. (In the source it is a footnote whose `xml:id` holds
`-reading-`; `xsl/porism-html.xsl` and `porism-latex.xsl` show it as ours, without a number.) A slip of
the original that is certain (a typo, a wrong sign, one of the author's own errata) is corrected, with a
note marked **[corrected]** that gives what was printed; its `xml:id` holds `-corrected-`. The sync
keeps one catalog issue listing every open question, assigned to the maintainer (`scripts/questions.mjs`).

## Links from the Internet Archive

`node scripts/archive-links.mjs` shows the review it would post on the Internet Archive scan behind each finished
volume (every entry listed), linking to our edition. With `--post` it posts them, one per scan, from the project's own
Archive account; add record ids to post only those. Running it again skips reviews that are already up and updates
ones whose text has changed.

`--daily` posts at most four, ten minutes apart: first the reviews whose text is out of date, then the missing ones. It
stops if the Archive refuses a post (503 or 429), since it did so for hours after five quick posts, and the next day's run goes on.

It runs once a day on a maintainer's computer (below). Workers and workflows never run it, so the account's keys stay
on that one computer. To set up:

```sh
uv tool install internetarchive
mkdir -p ~/.config/porism && touch ~/.config/porism/ia.ini
ia --config-file ~/.config/porism/ia.ini configure   # asks for the Porism account's email and password
```

That file holds the account's keys, readable only by you. A personal Archive sign-in, kept elsewhere, is not touched.

The daily run is a macOS launch agent, `~/Library/LaunchAgents/org.porism-library.archive-links.plist`. At 10 AM (or when
the Mac next wakes) it updates its own checkout of this repository, `~/ptx-experiments/archive-links-catalog`, to `main`,
then runs `node scripts/archive-links.mjs --daily`. Its log is `~/Library/Logs/porism-archive-links.log`. To turn it off:
`launchctl bootout gui/$(id -u)/org.porism-library.archive-links`, and delete the file.

## Releases

Each listing names the commit of the book's repository that its review covers (`review.release`). The sync tags that
commit there, `v1` for the first listing it sees and one more for each later one, and the tag makes the book's `release.yml`
build the PDF and attach it to a GitHub Release (`scripts/releases.mjs`). If that fails, the sync tries once more with the
workflow as it is on the book's `main`; after that the tag stays without a PDF until someone runs Actions → Release by hand.
The web edition and its PDF follow `main`, which also takes corrections, redrawn figures and template updates, so the book page
links the release and marks each listed entry whose text or images differ from it as "Changed since review" (links
added between entries do not count: `scripts/links.mjs`). The next
listing makes a new release, and the marks start again from there.

## Listing rules

Enforced by `scripts/validate.mjs`, except the order and naming of authors:

- A journal volume's `title` is made from its `periodical`, in English for every journal: `Mathematische Annalen, Volume 69`,
  `Annals of Mathematics, Second Series, Volume 14`. The web edition and its PDF show only the title.
- A book's `authors` are all its authors in the title page's order, or alphabetical by surname where that order is unclear.
  Its id names one or two authors (`whittaker-watson-modern-analysis-1915`), and three or more by the first:
  `smith-et-al-theory-sets-1899`. A volume of a set has its number before the year: `…-principia-mathematica-v3-1927`.
  A book that already has a repository keeps an older id, because the id is also the book's web address and repository name.
- An entry is listed only when an edition covering it is at least `ai-reviewed`, with the release it applies to and
  the AI reviewer named.
- A listed volume needs a rights checker's name (`rights.checked_by`). The listing pull request writes the
  checker's GitHub login and the `checked_on` date of the sign-off. A Wikidata
  id is recommended (it links the record to library metadata) but only warns when missing.
- `hidden: true` takes a volume out of the site (its page, Browse, Search, the shelf, `catalog.json`), the queue, and
  every workflow, whatever its `status`. The record stays, so scouts do not propose the volume again. Removing the line
  brings it back. The book's own repository is not touched: if it has been made private, make it public before removing the
  line, and the *Book repositories* workflow then turns its web edition back on. A review on its Internet Archive scan
  has to be deleted by hand: `ia --config-file ~/.config/porism/ia.ini reviews --delete <item>`.
- `people` gives the year each author, translator and editor died, with a source, for countries where copyright
  lasts for the author's life plus 70 years. `node scripts/life-plus-70.mjs` lists the volumes this affects, those
  with a year nobody could find, and those whose authors have not been looked up (the survey and the scouts do not
  fill `people` in). The years stay in the records: the
  site and `catalog.json` leave them out.
- Worth a look at any time: the volume's glyph sheet, `surveys/<id>-glyphs.png` (made by the worker
  with the survey): each rule the transcription follows for look-alike glyphs (a and α, ≺ and <) beside the places
  in the scan it was read from. A rule read the wrong way round is wrong all through the book, and this picture
  is where it shows. Listing pull requests link it. (Volumes surveyed before the
  sheet existed have none.)
- `us-public-domain-by-age` covers volumes published before the current year minus 95 (1931 in 2026, 1932 in
  2027). The cutoff is computed when the validator runs, so it moves each January 1 with no edits.

## Roadmap

Future ideas, small and large, are collected in [ROADMAP.md](ROADMAP.md). Suggest new ones with the Idea issue form.

## Decisions the catalog follows

From the catalog plan: the record unit is the volume; version 1 accepts works
in the US public domain by age (before 1931 in 2026) plus CC0, CC BY and CC BY-SA; listing follows one adversarial AI review, with human proofreading
and verification as later badges; editions live in a shared organization; YAML records plus issues are the source of
truth; scans that volunteers make themselves go to the Internet Archive first.

A scan does not have to be on the Internet Archive. When the only usable scan is at HathiTrust, the record names it
there (`provider: hathitrust`), and links go to HathiTrust. Anyone can read a public-domain volume there page by page, but
downloading the whole PDF can need a login at a member library, so a volunteer who has access downloads it and gives it to
their own worker (`theon add-scan`). HathiTrust passes on Google's request that page images Google digitized not be
re-hosted or redistributed: do not upload those to the Internet Archive or commit them to a repository. The request does
not cover text transcribed from them.

The code here is MIT (see `LICENSE`) and the catalog data is CC0. Takedown requests and rights questions
go to the `contact` address in `site.yml`.

What contributors add to an edition is CC0, which its colophon says. The colophon's text is `bibinfo()` in
`scripts/book-skeleton.mjs`; it becomes each book's `source/bibinfo.ptx`, so a change of wording reaches every
book through the template sync. No lawyer has reviewed the wording yet.

## The site's address

The site is at porism-library.org. GitHub serves that domain from the repository named after the
organization, `org_site` in `site.yml`. Each deploy builds the site here and puts it there
(`scripts/publish-org-site.sh`) as a single commit that replaces the last one, and that repository's own
workflow publishes it. Its Pages source must be **GitHub Actions**, and the custom domain is set in its Pages
settings. The domain also covers every book's site, at `<books_url>/<book id>/`, and GitHub redirects the
old `porism-library.github.io` addresses to it.

This repository's own Pages site, under `/porism-catalog/`, is where the catalog used to be. It now holds a
redirect for each page and a copy of the data files and feeds (`scripts/old-address.mjs`). porismlibrary.org
redirects to porism-library.org by a rule at Cloudflare, where both names are registered.

## Book repositories

Each surveyed volume gets its own repository in the `book_org` of `site.yml` (porism-library), named after
its record id, e.g. `porism-library/hardy-orders-infinity-1910`. Volunteers never create repositories: when a
survey is merged, the **Book repositories** workflow (`scripts/book-repos.mjs`) creates the repository and seeds
it with a README, `porism.yml` (which record it belongs to), the survey, and a PreTeXt skeleton
(`scripts/book-skeleton.mjs`): a book whose every entry is its own file, `source/entries/<entry id>.ptx`,
holding a placeholder until a worker transcribes it, so entry pull requests never touch each other. Workers then send each entry as a
pull request to it; entry jobs in the queue name it as `repo`. New repositories are public (set the
repository variable `BOOK_REPO_VISIBILITY` to `private` to change that). For every public book repository
the workflow also turns on GitHub Pages (source: GitHub Actions), starting one deploy when it does, and
copies this repository's **Protect main** ruleset onto it: main cannot be deleted or force-pushed and
changes only through pull requests, with the same people allowed to bypass, plus the App so later seeds
can still add files. The merge bots only merge pull requests, so the ruleset does not stop them.

Every book repository starts with its own checks and builds, copied from `scripts/book-template/` (with
the PreTeXt and PreFigure versions in `pretext-version.json`; see "Upgrading PreTeXt"):

- `.github/workflows/check.yml` runs on every pull request (`pull_request`, since GitHub blocks
  `pull_request_target` in public repositories by default from December 2026). It takes the rules from
  the base branch's commit, and the merge bots refuse any pull request that changes `.github/`, so a pull
  request cannot change its own rules and still be merged automatically: `.github/scripts/check_pr.py` (an `entry/<id>` or `fix/<id>` branch touches only that entry's
  files; ids carry the entry's prefix; `main.ptx` changes only by added macros, none defined twice;
  no elements that run code or embed other sites), then PreTeXt's validation of the whole book (`pretext validate`,
  with jing; experimental markup is allowed), then a build of the web edition. A second job, beside it, builds
  the PDF, so a formula that LaTeX stops at is caught before the merge.
- `.github/workflows/pages.yml` builds the web edition and the PDF on GitHub's servers and publishes both;
  the PDF is at `<pages url>/<book id>.pdf`, which is what an edition's `pdf` field should name.
- `.github/workflows/release.yml` attaches the PDF to a GitHub Release when a tag `v*` is made (see "Releases"), or,
  run by hand, for an existing tag that has no PDF yet.
- `.github/ISSUE_TEMPLATE/report.yml` is the readers' report form (see "Readers' reports").

The web edition of a journal volume uses PreTeXt's theme `boulder`, in a color that all volumes of its journal share
(`scripts/book-themes.mjs`, one color for light mode and one for dark). Give a new journal its color there; `npm test`
fails until it has one. Books use PreTeXt's standard theme, `default-modern`,
in peacock and rust, set in the same file.

LaTeX leaves a character blank when the PDF's font lacks it. `xsl/porism-latex.xsl` therefore takes such
characters from CMU Serif (Greek, Cyrillic), STIX Two (symbols) or FreeSerif (rarer letters, such as Coptic), and the
book's build shows a warning listing any that none of them has. A book can draw one of those itself with `\newunicodechar` in `<latex-image-preamble>`, in
`source/main.ptx`; its own definition wins.

A seed never overwrites a file. To bring existing books up to date, the **template sync**
(`.github/workflows/template-sync.yml`, `scripts/template-sync.mjs`) runs whenever the template changes on
`main`, hourly, and by hand (Actions → Template sync → Run workflow, optionally for one book or as a dry
run). It renders the template files for each book (the files above, `xsl/porism-*.xsl`, `project.ptx`,
`publication/publication.ptx`, `source/bibinfo.ptx`, `.gitignore`; see `MANAGED_FILES` in `scripts/template.mjs`) and, for
each repository that differs, opens or refreshes one pull request from the branch `template-sync`. The book's own web settings (chunking level, chapter
section lists) are read from its `project.ptx` and `publication.ptx` and kept; entries, `main.ptx`,
conventions, the survey and the README are never touched. Each repository records the template version
its files came from in `.github/porism-template.yml` (catalog commit, template version and git blob ids),
so the next pull request can say which files the template changed and which were edited in the book
repository and would be replaced.

The template change itself is reviewed once, when it is merged into the catalog; the sync then **merges
its pull requests itself**, in stages. It merges only a pull request it can prove carries nothing else:
opened by the App, one commit by the App on the book's latest `main`, only template files changed, every
file exactly what the template renders for that book, the record present, no file edited in the book
repository since the last sync, and its checks passed. The pull request's check builds with the base
branch's XSL, so a new template version (`templateHash` in `scripts/template.mjs`) is first merged into
one canary book (`template_canary` in `site.yml`, else the first ready book), and into the rest only once
the canary's build on `main` has passed. GitHub runs the hourly schedule only every few hours, so each
run keeps checking the books it is waiting on (up to 45 minutes) and normally carries a whole rollout
through; what is left, the next run picks up. If the build after a sync merge fails where it had passed just
before, every merge stops and the catalog gets an issue "Template sync halted", assigned to the
`rights_checker`; merging resumes once that build passes or a new template version replaces it. A pull
request the sync cannot prove gets a comment saying why and waits for a person. Set the repository
variable `TEMPLATE_SYNC_AUTOMERGE` to `off` to stop merging (pull requests are still opened), and
`TEMPLATE_SYNC_REVIEWERS` (comma-separated logins) to have people assigned and asked to review. The App
needs Checks read for this, besides Contents, Pull requests and Workflows write. A template change that alters book content (numbering, transcription
rules) cannot be copied this way; it becomes re-review work for the workers.

**Links between entries.** An entry is written before the entries it refers to may exist, so such a
reference stays printed words with an `XREF` comment beside it. Every day `.github/workflows/link-references.yml`
(`scripts/link-references.mjs`) runs the worker's `theon xrefs` on each surveyed book and opens, or refreshes,
one pull request from the branch `link-references` that turns the comments whose target now exists into links.
It uses no AI, changes no printed word, and leaves anything ambiguous as a comment, with the reason in the
pull request. It checks that nothing but links differs and merges each pull request once its checks pass; set the
repository variable `LINK_REFERENCES_AUTOMERGE` to `off` to merge them by hand. The workflow never overwrites or
merges a branch that a person has committed to. The App needs Contents and Pull requests write, and Checks read.

**Links between books.** The same daily run then reads the citations of all the books together (the worker's
`theon citations`, no AI). It writes every one to `citations.csv`, and turns those to a page, article or book
the library has into links, in the same pull requests. So when a volume is listed, the next runs link the
citations of it that are already in other books. A record's `cited_as` says how others cite the book:
other titles it goes by, and whether page or article numbers can be trusted when a citation names no edition
(`schema/book.schema.json`). A page that needs an `xml:id` gets it first, and its links come once the site shows it.

A work that at least three of our volumes cite and the catalog lacks goes into `often-cited.csv`
(`scripts/often-cited.mjs`), which looks for a scan at Internet Archive and adds it to `backlog.csv`. These get a scout
batch of their own, after the still-cited works, and their records rank after those. A person still approves
each record. The index, `often-cited.csv` and the new backlog rows arrive as one pull request in this repository, from
the branch `citations-index`, merged like the others once its checks pass.

The workflow runs as an organization-owned GitHub App, because an Action's own token cannot create
repositories. Until the App is set up it only prints what it would do. To set it up (an organization owner,
once):

1. Open https://github.com/organizations/porism-library/settings/apps/new.
2. **GitHub App name**: anything unique, e.g. "Porism Library Bot". **Homepage URL**: this repository's URL.
3. Under **Webhook**, untick **Active**.
4. Under **Repository permissions**, set **Administration**, **Contents**, **Workflows**, **Pull requests**,
   **Pages** and **Actions** to *Read and write*, and **Checks** to *Read-only* (Metadata becomes read-only by itself). Leave everything
   else at *No access*. Pages and Actions let it turn on a new book's web edition and start its first deploy
   (without them it warns, and a person does it in the book's settings). Workflows is what lets the App add the checks and builds below; without it the rest of
   the seed still lands, with a warning. Pull requests and Checks are what let it merge a reviewed entry: it
   reads the pull request's checks and merges it. After changing an App's permissions, an organization owner
   must accept them (organization Settings, GitHub Apps, Configure), or the App keeps its old ones.
5. **Where can this GitHub App be installed?**: *Only on this account*. Click **Create GitHub App**.
6. On the App's page, note the **App ID**, then under **Private keys** click **Generate a private key**; a
   `.pem` file downloads.
7. In the left sidebar click **Install App**, install it on porism-library, and choose **All repositories**
   (so it can seed the repositories it creates).
8. In this repository: **Settings → Secrets and variables → Actions**. On the **Variables** tab add
   `PORISM_APP_ID` with the App ID. On the **Secrets** tab add `PORISM_APP_PRIVATE_KEY` with the whole
   contents of the `.pem` file. Then delete the `.pem` from your computer.
9. **Actions → Book repositories → Run workflow** creates the repositories for volumes already surveyed.

If a later feature needs more permissions, GitHub asks an owner to approve the change.

### Upgrading PreTeXt

Every book builds with the versions of PreTeXt and PreFigure in `pretext-version.json`, and nothing upgrades by itself.
The worker reads the same file and checks transcriptions with the commit of PreTeXt (`core`) that this release of
the PreTeXt CLI contains, so changing the file changes the books and the worker together. To upgrade:

1. `python3 scripts/try-pretext.py --pin 2.60.0` (add `--new-prefig` for a new PreFigure), and open a pull request with
   that change alone.
2. The **Try a PreTeXt version** workflow (`.github/workflows/try-pretext.yml`) builds ten varied books with the old and
   the new version, web and PDF, and compares them: validation, the words and markup of every web page, pages seen
   in a browser, and every PDF page. Beside that it builds and validates every book, and lists those with new errors,
   warnings or deprecated markup, and where: the books whose source the upgrade needs changed. Both reports are on the
   run's page, the pictures in its `ten books compared` download. It fails only when something that built before no longer does; the other differences are for a
   person to judge. If our own style sheets (`scripts/book-skeleton-*.xsl`) need a change for the new version, make it in the
   same pull request: the comparison uses them.
3. Merging the pull request upgrades every book, through the template sync (above): the canary first, the rest once its
   build passes. Workers follow at their next job.

To look at a version without a pull request, run the workflow by hand (Actions → Try a PreTeXt version), or
`scripts/try-pretext.py` on your own machine.
