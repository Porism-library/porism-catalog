---
title: Using Codex instead of Claude
summary: How to run the worker with Codex and a ChatGPT plan.
order: 5
---

The worker uses Claude Code unless you say otherwise. If you have a ChatGPT plan, it can use OpenAI's Codex instead. Set up
the worker as the [Contribute page](/contribute/#worker) says, but install Codex in place of Claude Code.

## Set it up

1. Install Codex: `brew install codex` on a Mac, or `npm i -g @openai/codex` on any system. (On a Mac with the Codex or
   ChatGPT app, you can skip this step, because the worker finds the copy inside the app.)
2. Log in with your ChatGPT account: `codex login`.
3. Check that all is well: `theon doctor --agent codex`.

## Run it

```
theon work --loop --agent codex --model gpt-6.1-sol
```

Always name the model. The worker ignores your own Codex settings, and Codex's default changes from release to release: it
can be too light for mathematics, or the most expensive one there is. ([Which models can do the
work](/docs/costs-plans-models/#which-models-can-do-the-work) has the list.)

To avoid typing this every time, set it once in your shell:

```
export THEON_AGENT=codex THEON_CODEX_MODEL=gpt-6.1-sol THEON_CODEX_EFFORT=medium
theon work --loop
```

`THEON_CODEX_EFFORT` says how long the model thinks. Medium is what we use ourselves.

## What is different

- **Your limit works the same way,** with the same `--max` and `--pace`. `theon usage --agent codex` shows where you stand.
  If your plan charges credits for heavier models, the worker cannot see those, so keep an eye on them yourself.
- **We have no cost figures.** Codex reports tokens, not dollars, so the dollar figures on the [costs
  page](/docs/costs-plans-models/#what-a-chapter-costs-with-claude) are for Claude only.
- **It never switches models on you.** If OpenAI answers with a different model from the one you named, the worker stops.
- **Codex can read more of your computer.** It cannot change files outside the job's folder or use the network, but it can
  read files elsewhere. If that worries you, read [What the AI can do on your computer](/contribute/#safety) first.
