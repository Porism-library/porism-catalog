---
title: Books scanned at HathiTrust
summary: How to give the worker a scan that only a person can download.
order: 6
draft: true
---

Most of our scans come from the Internet Archive, and the worker downloads those by itself. Some books are only at
[HathiTrust](https://www.hathitrust.org/). Anyone can read them there page by page, but downloading a whole book can need a
login from a member library, such as a university's. If you have one, you can open up books that nobody else can work on!

## Give the worker the file

1. In the [work queue](/queue/), find a book marked **manual download**, and follow the link to its scan. (There are only a
   few of these, and on some days there are none.)
2. Download the whole book as a PDF. Do not change the file.
3. Tell the worker about it:

```
theon add-scan hathitrust:uc1.b4319248 FILE.pdf --certify "who supplies it and why it is free to use"
```

Put your file's name in place of `FILE.pdf`, and the book's own HathiTrust number in place of `uc1.b4319248`. (It is the part
of the scan's web address after `id=`.) Between the quotation marks, say who you are and why the book is free to use, for
example "Downloaded by J. Smith through the university library; published in the US in 1912".

From then on the worker takes that book's jobs like any others.

## What to know

- **Keep the file's copy in the worker.** Later jobs for the same book, such as reviews and figures, need it too. Unless
  someone else adds their own download, your worker is the only one that can do them.
- **Do not upload the scan anywhere,** to the Internet Archive or to GitHub. When Google made the page images, HathiTrust
  asks that they not be shared again. The text we transcribe from them is not covered by this. The worker follows the
  same rule by itself, and publishes no pictures cut from those pages.
- **If a page is missing,** scan it from another copy and put it in its place in the PDF. Leave HathiTrust's own pages as
  they are, so that the worker can tell which one you added.
