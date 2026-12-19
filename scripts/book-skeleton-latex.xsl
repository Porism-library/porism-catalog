<?xml version="1.0" encoding="UTF-8"?>
<!-- Porism house style for the PDF ("pretext build print").                    -->
<!-- Running heads in small caps, instead of PreTeXt's slanted capitals.        -->
<!-- The CLI puts PreTeXt's own stylesheets in ./core next to this file.        -->
<xsl:stylesheet version="1.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform">

<xsl:import href="./core/pretext-latex.xsl"/>

<xsl:template match="book" mode="titleps-style">
    <xsl:text>%% Plain pages should have the same font for page numbers&#xa;</xsl:text>
    <xsl:text>\renewpagestyle{plain}{%&#xa;</xsl:text>
    <xsl:text>\setfoot{}{\pagefont\thepage}{}%&#xa;</xsl:text>
    <xsl:text>}%&#xa;</xsl:text>
    <xsl:choose>
        <xsl:when test="not($b-latex-two-sides)">
            <xsl:text>%% Single pages: chapter in small caps, page number at right&#xa;</xsl:text>
            <xsl:text>\renewpagestyle{headings}{%&#xa;</xsl:text>
            <xsl:text>\sethead{\pagefont\scshape\ifthechapter{\chaptertitlename\space\thechapter.\space}{}\chaptertitle}{}{\pagefont\thepage}%&#xa;</xsl:text>
            <xsl:text>}%&#xa;</xsl:text>
        </xsl:when>
        <xsl:otherwise>
            <xsl:text>%% Two-page spread: chapter on the left, section on the right, in small caps&#xa;</xsl:text>
            <xsl:text>\renewpagestyle{headings}{%&#xa;</xsl:text>
            <xsl:text>\sethead%&#xa;</xsl:text>
            <xsl:text>[\pagefont\thepage]%&#xa;</xsl:text>
            <xsl:text>[]&#xa;</xsl:text>
            <xsl:text>[\pagefont\scshape\ifthechapter{\chaptertitlename\space\thechapter.\space}{}\chaptertitle]%&#xa;</xsl:text>
            <xsl:text>{\pagefont\scshape\ifthesection{\thesection.\space\sectiontitle}{}}%&#xa;</xsl:text>
            <xsl:text>{}%&#xa;</xsl:text>
            <xsl:text>{\pagefont\thepage}%&#xa;</xsl:text>
            <xsl:text>}%&#xa;</xsl:text>
        </xsl:otherwise>
    </xsl:choose>
    <xsl:text>\pagestyle{headings}&#xa;</xsl:text>
</xsl:template>

</xsl:stylesheet>
