---
title: What you are installing
summary: Each program that the worker needs, who makes it, and what the worker uses it for.
order: 4
draft: true
---

The [Contribute page](/contribute/#worker) asks you to install a dozen programs with one command, and it is reasonable to
ask what they are. All of them cost nothing to install. Most are ordinary tools that you can use for other things, and you can remove any
of them later in the way you installed it.

<div class="table-scroll"><table>
<thead><tr><th scope="col">Software</th><th scope="col">What it is</th></tr></thead>
<tbody>
<tr><th scope="row"><a href="https://brew.sh/"><code>brew</code></a></th><td><strong>[Mac only]</strong> Homebrew, a package manager for macOS: it installs and updates other programs from the command line.</td></tr>
<tr><th scope="row"><a href="https://learn.microsoft.com/en-us/windows/wsl/about">WSL2</a></th><td><strong>[Windows only]</strong> Windows Subsystem for Linux, Microsoft's own way to run Linux inside Windows. Ubuntu is the version of Linux it runs here.</td></tr>
<tr><th scope="row"><a href="https://git-scm.com/"><code>git</code></a></th><td>Keeps track of changes to files. The worker uses it to download a book's files and record its work.</td></tr>
<tr><th scope="row"><a href="https://cli.github.com/"><code>gh</code></a></th><td>GitHub's command-line program. The worker uses it to claim jobs and open pull requests under your account.</td></tr>
<tr><th scope="row"><a href="https://code.claude.com/docs/en/overview">Claude Code</a> (<code>claude</code>)</th><td>Anthropic's AI assistant for the command line. It does the transcribing and reviewing, using your own Claude plan. <a href="https://github.com/openai/codex">Codex</a>, from OpenAI, can take its place.</td></tr>
<tr><th scope="row"><a href="https://github.com/tesseract-ocr/tesseract"><code>tesseract</code></a></th><td>Reads printed text from page images (OCR), giving the AI a first draft to check against the scan. <code>tesseract-lang</code> or <code>tesseract-ocr-all</code> adds languages besides English.</td></tr>
<tr><th scope="row"><a href="https://docs.astral.sh/uv/"><code>uv</code></a></th><td>Installs programs written in Python, including the worker itself.</td></tr>
<tr><th scope="row"><a href="https://github.com/relaxng/jing-trang"><code>jing</code></a></th><td>Checks that a transcription is valid PreTeXt. On a Mac it is part of <code>jing-trang</code>.</td></tr>
<tr><th scope="row"><a href="https://nodejs.org/"><code>node</code></a></th><td>Node.js runs JavaScript outside a browser. It typesets the mathematical labels in redrawn figures. Linux lists its installer, <code>npm</code>, separately.</td></tr>
<tr><th scope="row"><a href="https://gitlab.gnome.org/GNOME/librsvg"><code>librsvg</code></a></th><td>Turns a redrawn figure into an image, so the AI can compare it with the scan. On Linux it is <code>librsvg2-bin</code>.</td></tr>
<tr><th scope="row"><a href="https://github.com/containers/bubblewrap"><code>bubblewrap</code></a>, <code>socat</code></th><td><strong>[Linux and Windows]</strong> Build the sandbox for the commands the AI runs, which blocks the network and changes to your files outside the job's folder. macOS has its own. It has <a href="/contribute/#safety">limits</a>.</td></tr>
<tr><th scope="row"><code>python3-venv</code>, <code>python3-dev</code>, <code>libcairo2-dev</code>, <code>pkg-config</code></th><td><strong>[Linux and Windows]</strong> Standard Ubuntu packages that <code>theon setup</code> needs to install its Python tools.</td></tr>
<tr><th scope="row"><a href="https://github.com/porism-library/porism-worker"><code>theon</code></a></th><td>The Porism worker. <code>theon setup</code> also downloads <a href="https://pretextbook.org/">PreTeXt</a> and the <a href="/contribute/#skills">skills</a> the AI follows.</td></tr>
</tbody>
</table></div>

What your AI may and may not do on your computer is on the [Contribute page](/contribute/#safety).
