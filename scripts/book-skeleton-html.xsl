<?xml version="1.0" encoding="UTF-8"?>
<!-- Porism additions to the web edition ("pretext build web").                  -->
<!-- The CLI puts PreTeXt's own stylesheets in ./core next to this file.        -->
<xsl:stylesheet version="1.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform">

<xsl:import href="./core/pretext-html.xsl"/>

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
