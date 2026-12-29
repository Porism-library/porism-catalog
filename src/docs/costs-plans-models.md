---
title: Costs, plans and models
summary: What a chapter uses, how much of your plan the worker may take, and which AI models can do the work.
order: 2
---

Porism pays for nothing and charges nothing. The worker uses the Claude or ChatGPT plan that you already have, and it takes
no new job once you reach the limit you set. With Claude, you can use an [API key](#paying-with-an-api-key) instead.

## Which plan you need

- **Claude:** a paid plan. Claude Code comes with Pro and the larger plans, and all of them can use Opus, the model that
  the worker needs. [Anthropic's help page](https://support.claude.com/en/articles/11145838-use-claude-code-with-your-pro-max-or-ultra-plan)
  has the details. What you do in the Claude app counts against the same limits.
- **ChatGPT:** a plan that includes Codex and a model from the list [below](#which-models-can-do-the-work). [OpenAI's
  help page](https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan) lists the plans.

We have not yet tried a whole chapter on the smallest plans (Claude Pro and ChatGPT Plus). If you have one of them, start with
a short chapter, and please [tell us how it went]({{ catalog.site.discussions }}/categories/q-a)!

## How much of your plan it uses

A plan has limits for a few hours and for a week. By default the worker starts a job only while less than half of each is
used, with 5% kept back for the job itself. Your own use counts too: if you have already used half of the week's limit
yourself, the worker waits.

| To allow | Add to `theon work` |
| --- | --- |
| Up to 80% of each limit | `--max 80` |
| A little at first and more later: 10% at the start of each window, 40% halfway through, 60% at the end | `--pace 0:10,50:40,100:60` |

`theon usage` shows where you stand.

The limit decides when a job may *start*. A job that is already running is not cut off, so a long chapter can end a little
over the line. If you need your plan for something else this afternoon, stop the worker with `theon stop`.

If the worker cannot read your usage, it treats the limit as reached and waits.

## Paying with an API key

The worker can bill an Anthropic API key instead of using your plan. It never does this unless you add `--api` and set a
budget. (If you happen to have a key in your environment, the worker leaves it alone.) Claude Max, Ultra, and Team plans
include monthly API credits, which you have to claim, and the Contribute page shows [how to claim and use
them](/contribute/#api-credits). This works with Claude Code only.

```
theon work --loop --api --budget 20/day
```

- **The budget** can be per day, week, or month (`20/day`, `100/week`, `300/month`), which means the last 24 hours, 7 days, or
  30 days. A plain number such as `50` is a total: when it is spent, the worker stops.
- **A job starts only if the budget should last to its end,** because a chapter cut off halfway is money wasted. The worker
  keeps free about the most that such a job has cost: $2 plus 65 cents a page for a chapter ($15 for 20 pages), $11 for a survey, and
  $3 for looking for new books. Most jobs cost less. If a job is too big for what is left, the worker takes a smaller one or waits.
- **To see what you have spent,** run `theon usage --api --budget 20/day`. It counts only what the worker spent on this computer.
  Your bill is on the [Claude Console](https://platform.claude.com/), where you can also set a spending limit of your own.
- **If the key is refused or the credit runs out,** the worker stops.

## What a chapter costs with Claude

**These figures are for Claude only.** We have none for Codex, because it tells the worker how many tokens it used but not what
they cost. Please do not carry Claude's figures over to a ChatGPT plan. (OpenAI's [rate
card](https://help.openai.com/en/articles/20001106-codex-rate-card) says how Codex counts usage.)

On a Claude plan, you do not get a bill for this. The figures are what the work costs at Anthropic's public prices, which is
also what you pay with an Anthropic API key. They come from our own worker in December 2026.

| Job | With Claude, at public prices |
| --- | --- |
| A short chapter, with its review and corrections | about $1 to $3 |
| A long chapter, transcription only | about $8 to $12 |
| A long chapter, with its review and corrections | $15 or more |
| A survey of a whole book, before work starts | about $1.40 to $4.40 |
| Redrawing one figure | usually about $1.30, and far more for a difficult one |

## How long a chapter takes

This is the time from claiming a chapter to handing it in, for 114 recent chapters on our own machines.

| Pages | Typical (median) | Slowest |
| --- | --- | --- |
| 1 to 5 | 3 minutes | 8 minutes |
| 6 to 12 | 11 minutes | 20 minutes |
| 13 to 25 | 17 minutes | 31 minutes |
| 26 to 60 | 25 minutes | 56 minutes |
| More than 60 | 47 minutes | 80 minutes |

Your first job in a book takes longer, because the worker has to download the scan. The computer has to stay awake.

## Which models can do the work

Transcribing and reviewing need a strong model:

- with Claude Code, **Claude Opus 5.5** or later, or **Claude Fable 5** or later;
- with Codex, **GPT-6.1 Sol** or later, or **GPT-6 Astra** or later.

Lighter models are cheaper and look fine at first. The trouble is that they can confuse symbols that look alike, such as α and
a, or ≻ and >, and no automatic check can catch that. In one trial chapter, a lighter model made six mistakes that changed
the meaning.

If Claude Code starts on a lighter model, the worker says so before it takes a job. Add `--model opus`:

```
theon work --loop --model opus
```

**To spend less,** let Claude Sonnet (5.6 or later) write the transcription, and keep Opus for everything else:

```
theon work --loop --model opus --transcriber sonnet
```

The reviewer is told that Sonnet wrote it, and looks more closely. In our trial on two chapters, Sonnet read as well as Opus, and the whole
job cost 22% less. In a third chapter it mixed up a and α in places, which is why the closer review matters.

With Codex you always name the model ([more about Codex](/docs/codex/)):

```
theon work --loop --agent codex --model gpt-6.1-sol
```

Some jobs run on any model: looking for new books, and redrawing figures (where a second look at the scan catches mistakes).
To do only those, use `theon work --loop --kinds figures,scout`.
