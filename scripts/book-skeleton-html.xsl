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
<xsl:stylesheet version="1.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform">

<xsl:import href="./core/pretext-html.xsl"/>

<xsl:param name="porism.chapter-toc" select="'no'"/>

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

</xsl:stylesheet>
