---
title: A sample post
summary: How to write a post for the Porism blog. This draft never appears on the live site.
draft: true
---

Copy this file to start a post. The file name gives the date and the address: `2027-01-12-hard-launch.md` becomes
`/blog/hard-launch/`, dated January 12, 2027. Delete the `draft` line when the post is ready.

## Words, links and lists

This is **bold**, this is *italic*, and this is [a link to the Browse page](/browse/). Link to a book by its full
address, such as [Hardy's *Orders of Infinity*](https://porism-library.org/hardy-orders-infinity-1910/).

- A list item
- Another one, with `code` in it

> A quotation, perhaps from a preface.

## Math

Put a formula in a sentence between single dollar signs: $a_1 + b_1 < c_1$, or $\{x_{{n}}\}$. Put a displayed formula
between double ones:

$$
\sum_{n=1}^{\infty} \frac{1}{n^2} = \frac{\pi^2}{6}
$$

Prices are safe: a book that cost $5 and one that cost $10.

## Images

Put the picture in `src/posts/images/` and describe it for readers who cannot see it:

![A scanned page of Hardy's Orders of Infinity, 1910: section 9, with formulas set in old type.](/assets/img/hardy-scan.jpg)

## Footnotes

Put a mark in the text[^euler] and write the note on a line of its own, anywhere below. A short note can also go right in
the sentence.^[Like this one, with math in it: $e^{i\pi} = -1$.] The numbers take care of themselves. A reader who clicks a
number sees the note right there, and all the notes are listed at the end.

[^euler]: A note can have *emphasis*, math such as $\zeta(2)$, and [links](/browse/).

    It can also have a second paragraph, if you indent it by four spaces.

## Tables

| Book | Year |
| --- | ---: |
| *Orders of Infinity* | 1910 |
| *Foundations of Potential Theory* | 1929 |

## A picture with a caption

Put the picture in `src/posts/images/`. For one without a caption, `![What the picture shows](images/shelf.png)` is enough.
With a caption, use this form:

```html
<figure>
  <img src="images/shelf.png" alt="What the picture shows">
  <figcaption>Three old books, photographed by a friend.</figcaption>
</figure>
```

## A box, and a part that opens

<div class="callout callout-short">

A box for something that should stand out. Leave the blank lines around this text, so that **Markdown** works inside it.

</div>

<details>
<summary>Click to see the details</summary>

These are hidden until a reader asks for them.

</details>
