---
title: When something goes wrong
summary: What the worker's messages mean, and what to do about each one.
order: 3
---

Start with `theon doctor`. It checks your tools and your logins, and it finds most problems by itself. If it is happy, look
for the worker's message below.

Nothing you do here can damage a book. Everything is reviewed before it is added, and a job that fails goes back to the
queue.

## Setting up

- **`setup FAILED: the skill's Python environment is not there`**. On Ubuntu and Debian, some packages are missing. Run
  `sudo apt install python3-venv python3-dev libcairo2-dev pkg-config`, then `theon setup` again.
- **The worker refuses to run on Windows.** It runs only inside Ubuntu (WSL2). Follow the
  [Windows steps](/lend-your-ai/#windows), and type every command in the Ubuntu window.
- **`theon doctor` finds a Windows copy of a program.** Ubuntu needs its own copy, even if Windows already has one. Install
  it again from the Ubuntu window.
- **The sandbox does not start on Ubuntu 24.04 or later.** (This does not affect WSL2.) Ubuntu's own security settings can
  stop `bubblewrap`, which keeps your AI's commands inside the job's folder. The worker will not run without it. Ubuntu has
  to be told to allow "unprivileged user namespaces", which needs administrator rights.

## The worker will not start a job

- **`no job this worker can take right now`**. Usually the lines above it, which begin with `skipping`, say why. With
  `--loop`, the worker looks again later by itself.
- **`waiting for the book's first entry and its conventions to be merged`**. A new book's first chapter settles its
  notation, and the other chapters wait for it. Choose another book.
- **`review jobs are for the catalog's reviewers`**. This is normal. Reviewing is by invitation.
- **`Tesseract has no … language data`**. The book is in a language that your computer cannot read yet. On a Mac, run
  `brew install tesseract-lang`. On Ubuntu, run `sudo apt install tesseract-ocr-all`.
- **`validate PreTeXt offline with jing, which is not installed`**. On a Mac, run `brew install jing-trang`. On Ubuntu,
  run `sudo apt install jing`.
- **`not starting: … need Claude Opus 5.5 or later …`**. Your AI would run a model that is too light for mathematics. Add
  `--model opus`, or with Codex `--model gpt-6.1-sol`. ([Why?](/docs/costs-plans-models/#which-models-can-do-the-work))
- **`pausing … minutes`**. Your plan has reached the limit you set. The worker continues when there is room. To allow more,
  see [How much of your plan it uses](/docs/costs-plans-models/#how-much-of-your-plan-it-uses).
- **`usage cannot be read (counts as full)`**. The worker cannot see how much of your plan is used, so it waits. Run `claude`
  (or `codex`) once and check that you are logged in with your plan. If you have only an API key, add `--api` and a
  [budget](/docs/costs-plans-models/#paying-with-an-api-key).
- **`--api needs a key`**, or the API turned the key down. Copy the key again from the
  [Claude Console](https://platform.claude.com/settings/keys), and check that its organization has credit.
- **`it may cost $…, more than the budget … allows`**. The job is too big for your budget, so the worker leaves it to others. Raise
  the budget if you want it.
- **`the catalog turned down the claim`**. You hold as many jobs as one account may
  ({{ catalog.claimLimits.jobs_per_account }}). With `--loop`, the worker tries again in an hour.
- **`not ours`**. Someone else claimed the job first, or our bot did not answer in time. Choose another job, or try again in
  a few minutes.

## A job stopped halfway

- **`job failed: …`** and then **`released`**. The job went back to the queue, and your work so far is still on your
  computer. The worker carries on with other jobs. If the message is about your network or login, fix that and try the same
  job again with `--job` and its number. If not, please tell us.
- **`jobs in a row failed with an error; stopping`**. The cause is probably on your computer, such as a login
  that has expired. Run `theon doctor`.
- **`GitHub did not answer`**. The worker tries again by itself.
- **You closed the laptop, or the computer restarted.** Start the worker again. It goes back to the job you hold first.
- **You want to give a job back.** Run `theon release` and the job's number.

## Trouble with a scan

- **The scan does not match the catalog's record.** The library may have changed the file. Please tell us, and choose
  another book.
- **The book's scan is at HathiTrust.** The worker cannot download those by itself, so it skips them. If you can download the
  whole book yourself, you can [give it to the worker](/docs/hathitrust-scans/).

## The worker takes up a lot of disk space

The worker keeps a full log of every AI run in `~/.local/state/theon/logs`. A log is about 13 MB on average, and one job can
have several. After weeks of steady work, that can reach tens of gigabytes! Run this now and then:

```
theon clean
```

It shows how much space is taken by logs and job folders that have not been used for a week, and deletes them if you say yes. It
is safe while a worker runs. Add `--scans` to delete downloaded scans too. (Scans that you added yourself are always kept.) If
a job failed and you plan to ask us about it, wait until we have answered. An unfinished job in those folders would start over.

`theon clean` came with version `v2026.12.29.1947`. If yours is older, [update](#updating) first.

## Updating

When a new version is out, the worker says so and prints the command that installs it. Run that command, then
`theon setup`. (`uv tool upgrade` does nothing here, because each version is installed by its own name.) The current version
is `{{ worker.tag }}`.

## Ask for help

Send us three things:

1. what `theon --version` prints,
2. what `theon doctor` prints, and
3. the worker's last twenty lines or so.

For a job that failed, the worker also prints the name of a `traceback` file in `~/.local/state/theon/logs`. Please add it.
The board is public, so take out anything that you would rather not share. (File paths often contain your name.)

Post them in [Q&A]({{ catalog.site.discussions }}/categories/q-a) on our discussion board. No question is too small.

If the problem is a mistake in a *book*, use the **Report a problem** link on that page of the book.
