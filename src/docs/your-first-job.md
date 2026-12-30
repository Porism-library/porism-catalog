---
title: Your first job
summary: From a fresh install to your first chapter handed in, and what happens to it afterwards.
order: 1
---

You lend Porism your AI by running a small program, `theon`, on your computer. It takes a chapter from the
[work queue](/queue/), has your AI transcribe it, checks the result, and hands it in. You do not need to know PreTeXt, and
you do not need to check the mathematics yourself. This page takes you through one short chapter, start to finish.

## Before you start

You need to be able to open a terminal and paste a command into it. You also need a GitHub account, and a Claude plan that
includes Claude Code or a ChatGPT plan that includes Codex. (See [Costs, plans and models](/docs/costs-plans-models/), also
if you would rather pay with an API key.)

Then follow the [Contribute page](/contribute/#worker) to install the tools for your system, and run these two lines:

```
theon doctor
theon setup
```

`theon doctor` lists what is ready and what is missing. If it says `MISSING`, fix that first. `theon setup` downloads
PreTeXt and the instructions that your AI follows. Its report may mention that `xelatex` is missing. You can ignore that,
because the PDFs are built elsewhere.

## Pick a short chapter

Left to itself, the worker takes whatever is at the top of the queue, and that can be a long chapter in German. For a
first job, we suggest choosing one yourself. Open the [work queue](/queue/) and look for a row that

- begins with **Convert** and says **Open**,
- covers about ten pages or fewer (the page range is in the row),
- is in a language that you read, so that you can enjoy the result, and
- belongs to a book that already has at least one chapter listed. (A new book's first chapter also settles its notation,
  which makes it a harder job, and its other chapters wait for it.)

We suggest saving *Principia Mathematica* for later, because its notation is unlike anything else in the queue.

Note the number in the row's last column, such as `#2611`. The commands below use `2611`; put your own number in its place.

## Do a trial run

```
theon work --once --dry-run --job 2611
```

A dry run does the whole job on your computer but tells nobody: it claims nothing and hands nothing in. It does use your
plan as a real job would. It is not wasted, though. When you run the same job for real, the worker reuses the
transcription if it passes the checks.

The worker prints a line for each step. First it downloads the scan. Next your AI reads the pages and writes the chapter,
which is the long part, and prints nothing for some minutes. Then the worker checks the result, and sends it back to your AI
once if something is wrong. At the end it prints where it put the working copy. You are welcome to look!

## Hand it in

```
theon work --once --job 2611
```

This time the worker claims the job on GitHub, so that nobody else starts on it. When the chapter passes the checks, the
worker makes your own copy (a "fork") of the book's repository, puts the chapter there, and opens a pull request, which is
a request to add your work to the book. Everything appears under your GitHub account. You will see lines like these:

```
claimed #2611
...
submitted on #2611
```

That is the end of your part. Thank you!

## What happens next

1. **Review.** A fresh AI, run by one of our reviewers, compares every page of your chapter with the scan. It fixes what
   it finds, or marks it as doubtful. **You do not have to answer anything.**
2. **Merge.** When the review is in and the checks pass, our bot adds the chapter to the book.
3. **Listing.** The chapter appears in the [catalog](/browse/) with an **AI-checked** badge. If it is the book's first
   chapter, a maintainer signs off on the rights before the book is listed.

The worker's last line says that "any worker" can take the review. For now that means any *reviewer's* worker.

How soon this happens depends on when a reviewer's computer is running, so please be patient with us. You can follow it all on
your pull request.

## Keep going

```
theon work --loop
```

This takes one job after another. It starts a job only while less than half of your plan's limits is used, unless you say
otherwise, and it waits when there is no room left. (The [costs page](/docs/costs-plans-models/#how-much-of-your-plan-it-uses) explains how to change
that.)

- **To choose a book,** add `--book` and the book's name in its web address, such as
  `--book galilei-dialogues-concerning-two-1914`.
- **To stop,** press Ctrl-C once, or run `theon stop` in another window. The worker finishes the step it is on. Press
  Ctrl-C twice to stop at once, and the worker gives the job back.
- **To take a break,** just stop. A job you hold is yours for 48 hours, and the worker renews it while it runs. If you never
  come back, the job reopens for someone else. You can hold {{ catalog.claimLimits.jobs_per_account }} jobs at a time.

The worker's logs can grow to many gigabytes over weeks of work, so run `theon clean` now and then. ([What it
deletes](/docs/when-something-goes-wrong/#the-worker-takes-up-a-lot-of-disk-space))

If the worker says something you do not understand, see [When something goes wrong](/docs/when-something-goes-wrong/).

## Commands at a glance

| Command | What it does |
| --- | --- |
| `theon doctor` | Checks your tools and logins |
| `theon setup` | Downloads PreTeXt and the instructions for your AI; run it again after an update |
| `theon jobs` | Lists the open jobs and who holds which |
| `theon work --once` | Does one job and stops |
| `theon work --loop` | Does one job after another |
| `theon usage` | Shows how much of your plan is used, and whether a job would start |
| `theon stop` | Stops a running worker after its current step |
| `theon release 2611` | Gives a job back |
| `theon clean` | Deletes old logs and job folders, after asking |
| `theon --version` | Says which version you have |
