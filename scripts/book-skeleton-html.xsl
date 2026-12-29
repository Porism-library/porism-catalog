<?xml version="1.0" encoding="UTF-8"?>
<!-- Porism house style for the web edition ("pretext build web").              -->
<!-- Two additions: a list of sections under each chapter heading, and the     -->
<!-- page and entry in each page's "Report a problem" link (at the end).       -->
<!-- The CLI puts PreTeXt's own stylesheets in ./core next to this file.        -->
<!--                                                                            -->
<!-- Chapter section list: when a chapter (or appendix) is a page of its own,   -->
<!-- a short list of its sections, linked, is printed under its heading.        -->
<!-- PreTeXt has no publisher switch for this (its only lists of sections are   -->
<!-- the sidebar and the "summary" pages it makes when sections are pages of    -->
<!-- their own), so it is added here.  The survey chooses it per book, through  -->
<!-- the string parameter  porism.chapter-toc  in project.ptx:                  -->
<!--   no      no list (the default)                                            -->
<!--   titled  a list only in chapters where at least one section has a title;  -->
<!--           an untitled section shows only its number                        -->
<!--   all     a list in every chapter with two or more sections                -->
<xsl:stylesheet version="1.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform" xmlns:pi="http://pretextbook.org/2020/pretext/internal" exclude-result-prefixes="pi">

<xsl:import href="./core/pretext-html.xsl"/>

<xsl:param name="porism.chapter-toc" select="'no'"/>

<!-- ================================================================== -->
<!-- Printed numbers in a journal volume (porism.numbering = article).  -->
<!-- Each chapter is an article that restarts its own numbering, so     -->
<!-- numbers inside it are shown without the chapter's prefix:          -->
<!-- equation (1), Theorem 8, Section 3, Figure 2, as the page prints.  -->
<!-- A block whose title is only a Roman numeral (a printed "Theorem    -->
<!-- I." or "Property IV.") shows that numeral as its number, and takes -->
<!-- nothing from the counter the other blocks share.  Books keep       -->
<!-- PreTeXt's own numbering (porism.numbering = book, the default).    -->
<!-- Labels no counter can make, (15a), (A), a run restarted in each §, -->
<!-- are written by hand with \tag in the display.                      -->
<!-- ================================================================== -->
<xsl:param name="porism.numbering" select="'book'"/>

<xsl:template match="*[ancestor::chapter]" mode="structure-number">
    <xsl:choose>
        <xsl:when test="$porism.numbering = 'article'"/>
        <xsl:otherwise>
            <xsl:apply-imports/>
        </xsl:otherwise>
    </xsl:choose>
</xsl:template>

<!-- The key holds each chapter's blocks whose title is a numeral, which   -->
<!-- take no number of their own.  Looking back over the whole volume with -->
<!-- "preceding::" for them made the time grow with the square of its      -->
<!-- length (20 minutes for a long one).  Comparing @pi:serial relies on   -->
<!-- blocks being numbered through the chapter in a journal volume.        -->
<xsl:key name="porism-label-block" match="*[self::theorem or self::lemma or self::proposition or self::corollary or self::claim or self::fact or self::conjecture or self::axiom or self::principle or self::definition or self::example or self::remark][normalize-space(title) != '' and translate(normalize-space(title), 'IVXLC', '') = '']" use="generate-id(ancestor::chapter[1])"/>

<!-- The blocks that share the one block counter (the figure-like ones -->
<!-- have their own, distinct counter in a journal volume).             -->
<xsl:template name="porism-is-label-block">
    <xsl:variable name="t" select="normalize-space(title)"/>
    <xsl:if test="$porism.numbering = 'article' and ancestor::chapter and $t != '' and translate($t, 'IVXLC', '') = ''">yes</xsl:if>
</xsl:template>

<xsl:template match="theorem|lemma|proposition|corollary|claim|fact|conjecture|axiom|principle|definition|example|remark|note|observation|question|problem|algorithm|assumption|hypothesis|identity|heuristic|convention|warning|insight|computation|technology|exploration|activity|investigation|project" mode="serial-number">
    <xsl:variable name="label">
        <xsl:call-template name="porism-is-label-block"/>
    </xsl:variable>
    <xsl:choose>
        <xsl:when test="$label = 'yes'">
            <xsl:value-of select="normalize-space(title)"/>
        </xsl:when>
        <xsl:when test="$porism.numbering = 'article' and ancestor::chapter and not(@pi:serial = '')">
            <xsl:variable name="labelled" select="key('porism-label-block', generate-id(ancestor::chapter[1]))"/>
            <xsl:value-of select="@pi:serial - count($labelled[@pi:serial &lt; current()/@pi:serial])"/>
        </xsl:when>
        <xsl:otherwise>
            <xsl:apply-imports/>
        </xsl:otherwise>
    </xsl:choose>
</xsl:template>

<!-- The numeral is the number, so it is not printed again as a title. -->
<xsl:template match="theorem[title]|lemma[title]|proposition[title]|corollary[title]|claim[title]|fact[title]|conjecture[title]|axiom[title]|principle[title]|definition[title]|example[title]|remark[title]" mode="title-full">
    <xsl:variable name="label">
        <xsl:call-template name="porism-is-label-block"/>
    </xsl:variable>
    <xsl:if test="not($label = 'yes')">
        <xsl:apply-imports/>
    </xsl:if>
</xsl:template>

<!-- ================================================================== -->
<!-- Printed article numbers (porism.section-number = printed).         -->
<!-- Some books number their articles straight through the book (§ 1   -->
<!-- to § 300 in Dickson) and cite them that way, so a section's        -->
<!-- heading, sidebar entry and chapter list show "§ 29" rather than    -->
<!-- PreTeXt's 3.1.  The number is the one in the division's xml:id,    -->
<!-- <entry>-art-<n>, which entry jobs give each printed article.  A    -->
<!-- division without such an id keeps PreTeXt's number.  Every         -->
<!-- reference to an article is custom text ("§ 29"), so no reference   -->
<!-- is changed by this.  The default, pretext, changes nothing.        -->
<!-- ================================================================== -->
<xsl:param name="porism.section-number" select="'pretext'"/>

<xsl:template match="section|exercises|subsection" mode="number">
    <xsl:variable name="art" select="substring-after(@xml:id, '-art-')"/>
    <xsl:choose>
        <xsl:when test="$porism.section-number = 'printed' and $art != '' and translate($art, '0123456789', '') = ''">
            <xsl:text>§&#xa0;</xsl:text>
            <xsl:value-of select="$art"/>
        </xsl:when>
        <xsl:otherwise>
            <xsl:apply-imports/>
        </xsl:otherwise>
    </xsl:choose>
</xsl:template>

<!-- An article of a journal volume is not a chapter: it has no number   -->
<!-- and no "Chapter" label, in its heading, the contents or a reference; -->
<!-- its title (and authors) stand alone, as in the printed volume.       -->
<xsl:template match="chapter" mode="serial-number">
    <xsl:choose>
        <xsl:when test="$porism.numbering = 'article'"/>
        <xsl:otherwise>
            <xsl:apply-imports/>
        </xsl:otherwise>
    </xsl:choose>
</xsl:template>

<xsl:template match="chapter" mode="heading-content">
    <xsl:choose>
        <xsl:when test="$porism.numbering = 'article'">
            <span class="title">
                <xsl:apply-templates select="." mode="title-full"/>
            </span>
        </xsl:when>
        <xsl:otherwise>
            <xsl:apply-imports/>
        </xsl:otherwise>
    </xsl:choose>
</xsl:template>

<!-- A block numbered by its printed numeral: "Theorem I."  (Matched by  -->
<!-- shape alone; in a book the title follows PreTeXt's number as usual.) -->
<xsl:template match="*[self::theorem or self::lemma or self::proposition or self::corollary or self::claim or self::fact or self::conjecture or self::axiom or self::principle or self::definition or self::example or self::remark][ancestor::chapter][normalize-space(title) != ''][translate(normalize-space(title), 'IVXLC', '') = '']" mode="heading-full">
    <xsl:param name="b-make-link" select="false()"/>
    <xsl:param name="heading-level"/>
    <xsl:apply-templates select="." mode="heading-generic">
        <xsl:with-param name="b-make-link" select="$b-make-link"/>
        <xsl:with-param name="heading-level" select="$heading-level"/>
        <xsl:with-param name="heading-title">
            <span class="type">
                <xsl:apply-templates select="." mode="type-name"/>
            </span>
            <xsl:call-template name="space-styled"/>
            <span class="codenumber">
                <xsl:apply-templates select="." mode="number"/>
            </span>
            <xsl:if test="not($porism.numbering = 'article')">
                <xsl:call-template name="space-styled"/>
                <span class="title">
                    <xsl:apply-templates select="." mode="title-full"/>
                </span>
            </xsl:if>
            <xsl:if test="$porism.numbering = 'article'">
                <xsl:call-template name="period-styled"/>
            </xsl:if>
        </xsl:with-param>
    </xsl:apply-templates>
</xsl:template>

<!-- PreTeXt calls this right after a division's heading, on every division, -->
<!-- so the list goes after the byline, before the chapter's own text.       -->
<xsl:template match="chapter|appendix" mode="author-byline">
    <xsl:apply-imports/>
    <xsl:variable name="chunk">
        <xsl:apply-templates select="." mode="is-chunk"/>
    </xsl:variable>
    <xsl:variable name="sections" select="section"/>
    <xsl:variable name="b-wanted">
        <xsl:choose>
            <xsl:when test="not($chunk = 'true')">no</xsl:when>
            <xsl:when test="count($sections) &lt; 2">no</xsl:when>
            <xsl:when test="$porism.chapter-toc = 'all'">yes</xsl:when>
            <xsl:when test="$porism.chapter-toc = 'titled' and $sections[normalize-space(title) != '']">yes</xsl:when>
            <xsl:otherwise>no</xsl:otherwise>
        </xsl:choose>
    </xsl:variable>
    <xsl:if test="$b-wanted = 'yes'">
        <nav class="porism-chapter-toc" aria-label="Sections of this chapter">
            <style>
                .porism-chapter-toc { margin: 0.5em 0 1.5em; padding: 0.4em 1em; border-left: 3px solid var(--toc-border, #ccc); }
                .porism-chapter-toc ol { list-style: none; margin: 0; padding: 0; }
                .porism-chapter-toc li { margin: 0.2em 0; }
                .porism-chapter-toc .codenumber { display: inline-block; min-width: 2.2em; }
            </style>
            <ol>
                <xsl:apply-templates select="$sections" mode="porism-chapter-toc-item"/>
            </ol>
        </nav>
    </xsl:if>
</xsl:template>

<xsl:template match="section" mode="porism-chapter-toc-item">
    <xsl:variable name="url">
        <xsl:apply-templates select="." mode="url"/>
    </xsl:variable>
    <li>
        <a href="{$url}" class="internal">
            <span class="codenumber">
                <xsl:apply-templates select="." mode="number"/>
            </span>
            <xsl:if test="normalize-space(title) != ''">
                <xsl:text> </xsl:text>
                <span class="title">
                    <xsl:apply-templates select="." mode="title-short"/>
                </span>
            </xsl:if>
        </a>
    </li>
</xsl:template>

<!-- The "Report a problem" link at the foot of every page (publication file:    -->
<!-- html/feedback/@href, the book repository's issue form).  PreTeXt gives      -->
<!-- every page the same link; this one also names the page and its entry        -->
<!-- (the chapter, article, appendix or preface it belongs to), which fill in    -->
<!-- the form's `entry` and `page` fields, so a report says where it came from.  -->
<xsl:template match="*" mode="feedback-button">
    <xsl:if test="$b-has-feedback-button">
        <xsl:variable name="entry" select="ancestor-or-self::*[parent::book or parent::part or parent::frontmatter or parent::backmatter][not(self::part)][1]/@xml:id"/>
        <xsl:variable name="file">
            <xsl:apply-templates select="." mode="containing-filename"/>
        </xsl:variable>
        <xsl:variable name="separator">
            <xsl:choose>
                <xsl:when test="contains($feedback-button-href, '?')">&amp;</xsl:when>
                <xsl:otherwise>?</xsl:otherwise>
            </xsl:choose>
        </xsl:variable>
        <a class="feedback-link" target="_blank" href="{$feedback-button-href}{$separator}entry={$entry}&amp;page={$file}">
            <xsl:choose>
                <xsl:when test="not($feedback-button-text = '')">
                    <xsl:value-of select="$feedback-button-text"/>
                </xsl:when>
                <xsl:otherwise>
                    <xsl:apply-templates select="." mode="type-name">
                        <xsl:with-param name="string-id" select="'feedback'"/>
                    </xsl:apply-templates>
                </xsl:otherwise>
            </xsl:choose>
        </a>
    </xsl:if>
</xsl:template>

<!-- ================================================================== -->
<!-- Dark mode and PreFigure diagrams.  An explorable PreFigure diagram  -->
<!-- (diagcess) is drawn inline on a white ground, and its MathJax       -->
<!-- labels are painted in the text colour, which dark mode makes pale.  -->
<!-- Keep the diagram's ink black, as on paper, in either mode.          -->
<!-- ================================================================== -->
<xsl:template name="diagcess-header">
    <xsl:if test="$b-has-prefigure-annotations">
        <script src="{$html.js.dir}/diagcess/diagcess.js"></script>
        <style>.ChemAccess-element { color: #000; }</style>
    </xsl:if>
    <!-- Small capitals for init, as in the PDF: a book writes the Roman   -->
    <!-- numerals its citations print in small capitals (Crelle, LVI.) as  -->
    <!-- init, and PreTeXt's own style leaves them as full capitals.  A    -->
    <!-- smaller size, not font-variant: the text font has only some small -->
    <!-- capitals, and XXVII. came out in two heights.                     -->
    <xsl:if test="$document-root//init">
        <style>.initialism { font-size: 0.82em; }</style>
    </xsl:if>
    <!-- The theme boulder is made for a single article, and hides the bar  -->
    <!-- with the title above the page.  In a journal volume that bar is    -->
    <!-- the only place an article's page names the journal and volume.     -->
    <xsl:if test="$html-theme-name = 'boulder'">
        <style>.ptx-masthead { display: block; }</style>
    </xsl:if>
</xsl:template>

<!-- ================================================================== -->
<!-- Our own notes.  A footnote whose xml:id holds "-reading-" or         -->
<!-- "-corrected-" is ours, not the author's.                             -->
<!--   reading:    the scan leaves a doubt that could change the          -->
<!--               mathematics; the note says so and links to the         -->
<!--               question.  Shown as [?].                               -->
<!--   corrected:  the text mends a slip of the original (a typo, a wrong -->
<!--               sign, one of the author's errata); the note gives what -->
<!--               was printed.  Shown as [corrected].                    -->
<!-- They take no number, so the author's own footnotes keep theirs.      -->
<!-- The key finds our notes in the current document only.  "preceding::"  -->
<!-- would not do: libxslt walks on into PreTeXt's earlier copies of the   -->
<!-- source and counts each note about ten times.  Comparing @pi:serial    -->
<!-- relies on footnotes being numbered through the whole book (level 0).  -->
<!-- ================================================================== -->
<xsl:key name="porism-note" match="fn[contains(@xml:id, '-reading-') or contains(@xml:id, '-corrected-')]" use="'yes'"/>

<xsl:template match="fn[contains(@xml:id, '-reading-')]">
    <details class="ptx-footnote porism-reading" aria-live="polite">
        <xsl:apply-templates select="." mode="html-id-attribute"/>
        <summary class="ptx-footnote__number" title="Uncertain reading: a note from Porism, not in the original" style="color: #b35900;">
            <sup>&#x2009;[?]&#x2009;</sup>
        </summary>
        <xsl:apply-templates select="." mode="body"/>
    </details>
</xsl:template>

<xsl:template match="fn[contains(@xml:id, '-corrected-')]">
    <details class="ptx-footnote porism-corrected" aria-live="polite">
        <xsl:apply-templates select="." mode="html-id-attribute"/>
        <summary class="ptx-footnote__number" title="Corrected: a note from Porism, not in the original" style="color: #2e7d6b;">
            <sup>&#x2009;[corrected]&#x2009;</sup>
        </summary>
        <xsl:apply-templates select="." mode="body"/>
    </details>
</xsl:template>

<xsl:template match="fn[contains(@xml:id, '-reading-')]" mode="wrapped-content">
    <strong>Uncertain reading (Porism note, not in the original). </strong>
    <xsl:apply-imports/>
</xsl:template>

<xsl:template match="fn[contains(@xml:id, '-corrected-')]" mode="wrapped-content">
    <strong>Corrected (Porism note, not in the original). </strong>
    <xsl:apply-imports/>
</xsl:template>

<xsl:template match="fn[contains(@xml:id, '-reading-')]" mode="serial-number">
    <xsl:text>?</xsl:text>
</xsl:template>

<xsl:template match="fn[contains(@xml:id, '-corrected-')]" mode="serial-number">
    <xsl:text>corrected</xsl:text>
</xsl:template>

<xsl:template match="fn[not(contains(@xml:id, '-reading-') or contains(@xml:id, '-corrected-'))]" mode="serial-number">
    <xsl:value-of select="@pi:serial - count(key('porism-note', 'yes')[@pi:serial &lt; current()/@pi:serial])"/>
</xsl:template>

<!-- ================================================================== -->
<!-- Authors on the contents page.  PreTeXt prints a chapter's "author"    -->
<!-- as a byline on the chapter's own page, but its page of links to the   -->
<!-- chapters gives only their titles.  A chapter with an "author" (an     -->
<!-- article of a journal volume) names its authors there too.  This is    -->
<!-- PreTeXt's own template (pretext-html.xsl, mode "summary-nav") with    -->
<!-- the byline added, so compare the two when PreTeXt is upgraded.        -->
<!-- ================================================================== -->
<xsl:template match="chapter[author]" mode="summary-nav">
    <xsl:variable name="num">
        <xsl:apply-templates select="." mode="number"/>
    </xsl:variable>
    <xsl:variable name="url">
        <xsl:apply-templates select="." mode="url"/>
    </xsl:variable>
    <li>
        <a href="{$url}" class="internal">
            <xsl:if test="not($num = '')">
                <span class="codenumber">
                    <xsl:value-of select="$num"/>
                    <xsl:apply-templates select="." mode="division-number-separator"/>
                </span>
                <xsl:text> </xsl:text>
            </xsl:if>
            <span class="title">
                <xsl:apply-templates select="." mode="title-short"/>
            </span>
            <!-- The one addition to PreTeXt's own template. -->
            <span class="byline" style="display: block; font-size: 0.75em;">
                <xsl:apply-templates select="author" mode="name-list"/>
            </span>
        </a>
    </li>
</xsl:template>

</xsl:stylesheet>
