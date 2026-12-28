---
title: Costs, plans and models
summary: What a chapter uses, how much of your plan the worker may take, and which AI models can do the work.
order: 2
draft: true
---

Porism pays for nothing and charges nothing. The worker uses the Claude or ChatGPT plan that you already have, and it takes
no new job once you reach the limit you set.

## Which plan you need

- **Claude:** a paid plan. Claude Code comes with Pro and the larger plans, and all of them can use Opus, the model that
  the worker needs. [Anthropic's help page](https://support.claude.com/en/articles/11145838-use-claude-code-with-your-pro-max-or-ultra-plan)
  has the details. What you do in the Claude app counts against the same limits.
- **ChatGPT:** a plan that includes Codex and a model from the list [below](#which-models-can-do-the-work). [OpenAI's
  help page](https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan) lists the plans.

<div class="to-decide">

**To decide: is the smallest plan enough?** We have not tried a whole chapter on a Claude Pro or ChatGPT Plus plan. We also
do not know how a chapter's cost in dollars (below) turns into a share of a plan's limit. One short chapter on a Pro account
would answer both. Do you know someone who could try it?

</div>

If you have an API key in your environment (`ANTHROPIC_API_KEY`), Claude Code uses it instead of your plan, and you
pay for what you use. If you did not mean to, remove the key before you start the worker.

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

## What a chapter costs

You do not get a bill for this. The figures below are what the same work would cost at Anthropic's public prices, which is
the only measure we have. They come from our own worker in December 2026.

| Job | At public prices |
| --- | --- |
| A short chapter, with its review and corrections | about $1 to $3 |
| A long chapter, transcription only | about $8 to $12 |
| A survey of a whole book, before work starts | about $1.40 to $4.40 |
| Redrawing one figure | usually about $1.30, and far more for a difficult one |

<div class="to-decide">

**To decide: do we publish these figures?** They come from a few dozen jobs on one account, and the worker has become
cheaper since. I would publish them, because it is the first thing people will ask. If you prefer, this section can say only
that a short chapter is a small job and a long one is not.

</div>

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

Lighter models are cheaper and look fine at first. The trouble is that they confuse symbols that look alike, such as α and a,
or ≻ and >, and no automatic check can catch that. In one trial chapter, a lighter model made six mistakes that changed the
meaning.

If Claude Code starts on a lighter model, the worker says so before it takes a job. Add `--model opus`:

```
theon work --loop --model opus
```

With Codex you always name the model ([more about Codex](/docs/codex/)):

```
theon work --loop --agent codex --model gpt-6.1-sol
```

Some jobs run on any model: looking for new books, and redrawing figures (where a second look at the scan catches mistakes).
To do only those, use `theon work --loop --kinds figures,scout`.
