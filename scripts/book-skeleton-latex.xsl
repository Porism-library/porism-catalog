<?xml version="1.0" encoding="UTF-8"?>
<!-- Porism house style for the PDF ("pretext build print").                    -->
<!-- Running heads in small caps, instead of PreTeXt's slanted capitals, and    -->
<!-- printed numbers in a journal volume (porism.numbering, below).             -->
<!-- The CLI puts PreTeXt's own stylesheets in ./core next to this file.        -->
<xsl:stylesheet version="1.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform" xmlns:pi="http://pretextbook.org/2020/pretext/internal" exclude-result-prefixes="pi">

<xsl:import href="./core/pretext-latex.xsl"/>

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
            <xsl:variable name="chapter" select="generate-id(ancestor::chapter[1])"/>
            <xsl:variable name="before" select="preceding::*[self::theorem or self::lemma or self::proposition or self::corollary or self::claim or self::fact or self::conjecture or self::axiom or self::principle or self::definition or self::example or self::remark][generate-id(ancestor::chapter[1]) = $chapter][normalize-space(title) != ''][translate(normalize-space(title), 'IVXLC', '') = '']"/>
            <xsl:value-of select="@pi:serial - count($before)"/>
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

<!-- The PDF's numbers come from LaTeX counters: in a journal volume they  -->
<!-- lose the chapter prefix too, and a block numbered by its printed     -->
<!-- numeral shows the numeral and gives its step of the counter back.    -->
<xsl:param name="latex.preamble.late">
    <xsl:if test="$porism.numbering = 'article'">
        <xsl:text>%% Porism: a journal volume, numbered as printed (porism.numbering = article)&#xa;</xsl:text>
        <xsl:text>\makeatletter&#xa;</xsl:text>
        <xsl:text>\renewcommand{\thesection}{\arabic{section}}&#xa;</xsl:text>
        <xsl:text>\renewcommand{\theequation}{\arabic{equation}}&#xa;</xsl:text>
        <xsl:text>\let\porism@label\@empty&#xa;</xsl:text>
        <xsl:text>\renewcommand{\thetcb@cnt@block}{\ifx\porism@label\@empty\arabic{tcb@cnt@block}\else\porism@label\fi}&#xa;</xsl:text>
        <xsl:text>\@ifundefined{c@tcb@cnt@figuredistinct}{}{\renewcommand{\thetcb@cnt@figuredistinct}{\arabic{tcb@cnt@figuredistinct}}}&#xa;</xsl:text>
        <xsl:text>%% tcolorbox copied the old number format into every box sharing a counter&#xa;</xsl:text>
        <xsl:text>\def\porism@share#1#2{\@ifundefined{thetcb@cnt@#1}{}{\expandafter\global\expandafter\let\csname thetcb@cnt@#1\endcsname#2}}&#xa;</xsl:text>
        <xsl:text>\@for\porism@n:=theorem,lemma,corollary,proposition,claim,fact,identity,algorithm,conjecture,axiom,principle,heuristic,hypothesis,assumption,definition,example,question,problem,remark,convention,note,observation,warning,insight,computation,technology,data,inlineexercise,project,activity,exploration,investigation\do{\expandafter\porism@share\expandafter{\porism@n}{\thetcb@cnt@block}}&#xa;</xsl:text>
        <xsl:text>\@ifundefined{c@tcb@cnt@figuredistinct}{}{\@for\porism@n:=figureptx,tableptx,listingptx,listptx\do{\expandafter\porism@share\expandafter{\porism@n}{\thetcb@cnt@figuredistinct}}}&#xa;</xsl:text>
        <xsl:text>%% An article is not a chapter: its heading and its contents line show the title alone&#xa;</xsl:text>
        <xsl:text>\titleformat{\chapter}[display]{\divisionfont\huge\bfseries}{}{0pt}{\Huge#1}[{\Large\authorsptx}]&#xa;</xsl:text>
        <xsl:text>\titlecontents{chapter}[0pt]{\contentsmargin{0em}\addvspace{1pc}\contentsfont\bfseries}{\large}{\large}{\hfill\bfseries\thecontentspage}[\addvspace{.5pc}]&#xa;</xsl:text>
        <xsl:text>\newcommand{\porismlabel}[1]{\gdef\porism@label{#1}}&#xa;</xsl:text>
        <xsl:text>\newcommand{\porismunlabel}{\global\let\porism@label\@empty\addtocounter{tcb@cnt@block}{-1}}&#xa;</xsl:text>
        <xsl:text>\makeatother&#xa;</xsl:text>
    </xsl:if>
</xsl:param>

<xsl:template match="theorem[title]|lemma[title]|proposition[title]|corollary[title]|claim[title]|fact[title]|conjecture[title]|axiom[title]|principle[title]|definition[title]|example[title]|remark[title]">
    <xsl:variable name="label">
        <xsl:call-template name="porism-is-label-block"/>
    </xsl:variable>
    <xsl:if test="$label = 'yes'">
        <xsl:text>\porismlabel{</xsl:text>
        <xsl:value-of select="normalize-space(title)"/>
        <xsl:text>}%&#xa;</xsl:text>
    </xsl:if>
    <xsl:apply-imports/>
    <xsl:if test="$label = 'yes'">
        <xsl:text>\porismunlabel%&#xa;</xsl:text>
    </xsl:if>
</xsl:template>

<!-- ================================================================== -->
<!-- Printed article numbers (porism.section-number = printed): as in   -->
<!-- the web edition, a division with an xml:id <entry>-art-<n> shows   -->
<!-- "§ n" in its heading, the contents and the running head; others    -->
<!-- keep PreTeXt's number.  See book-skeleton-html.xsl.                 -->
<!-- ================================================================== -->
<xsl:param name="porism.section-number" select="'pretext'"/>

<xsl:template match="section|exercises|subsection">
    <xsl:variable name="art" select="substring-after(@xml:id, '-art-')"/>
    <xsl:choose>
        <xsl:when test="$porism.section-number = 'printed' and $art != '' and translate($art, '0123456789', '') = ''">
            <xsl:variable name="cmd">
                <xsl:choose>
                    <xsl:when test="self::subsection or parent::section">\thesubsection</xsl:when>
                    <xsl:otherwise>\thesection</xsl:otherwise>
                </xsl:choose>
            </xsl:variable>
            <!-- keep the usual definition, show the printed number, then put it back -->
            <xsl:value-of select="concat('\let\porismthe', $cmd, '\renewcommand{', $cmd, '}{\S\,', $art, '}%&#xa;')"/>
            <xsl:apply-imports/>
            <xsl:value-of select="concat('\let', $cmd, '\porismthe%&#xa;')"/>
        </xsl:when>
        <xsl:otherwise>
            <xsl:apply-imports/>
        </xsl:otherwise>
    </xsl:choose>
</xsl:template>

<xsl:template match="book" mode="titleps-style">
    <xsl:text>%% Plain pages should have the same font for page numbers&#xa;</xsl:text>
    <xsl:text>\renewpagestyle{plain}{%&#xa;</xsl:text>
    <xsl:text>\setfoot{}{\pagefont\thepage}{}%&#xa;</xsl:text>
    <xsl:text>}%&#xa;</xsl:text>
    <xsl:choose>
        <xsl:when test="not($b-latex-two-sides)">
            <xsl:text>%% Single pages: chapter in small caps, page number at right&#xa;</xsl:text>
            <xsl:text>\renewpagestyle{headings}{%&#xa;</xsl:text>
            <xsl:choose>
                <xsl:when test="$porism.numbering = 'article'">
                    <xsl:text>\sethead{\pagefont\scshape\chaptertitle}{}{\pagefont\thepage}%&#xa;</xsl:text>
                </xsl:when>
                <xsl:otherwise>
                    <xsl:text>\sethead{\pagefont\scshape\ifthechapter{\chaptertitlename\space\thechapter.\space}{}\chaptertitle}{}{\pagefont\thepage}%&#xa;</xsl:text>
                </xsl:otherwise>
            </xsl:choose>
            <xsl:text>}%&#xa;</xsl:text>
        </xsl:when>
        <xsl:otherwise>
            <xsl:text>%% Two-page spread: chapter on the left, section on the right, in small caps&#xa;</xsl:text>
            <xsl:text>\renewpagestyle{headings}{%&#xa;</xsl:text>
            <xsl:text>\sethead%&#xa;</xsl:text>
            <xsl:text>[\pagefont\thepage]%&#xa;</xsl:text>
            <xsl:text>[]&#xa;</xsl:text>
            <xsl:choose>
                <xsl:when test="$porism.numbering = 'article'">
                    <xsl:text>[\pagefont\scshape\chaptertitle]%&#xa;</xsl:text>
                </xsl:when>
                <xsl:otherwise>
                    <xsl:text>[\pagefont\scshape\ifthechapter{\chaptertitlename\space\thechapter.\space}{}\chaptertitle]%&#xa;</xsl:text>
                </xsl:otherwise>
            </xsl:choose>
            <xsl:text>{\pagefont\scshape\ifthesection{\thesection.\space\sectiontitle}{}}%&#xa;</xsl:text>
            <xsl:text>{}%&#xa;</xsl:text>
            <xsl:text>{\pagefont\thepage}%&#xa;</xsl:text>
            <xsl:text>}%&#xa;</xsl:text>
        </xsl:otherwise>
    </xsl:choose>
    <xsl:text>\pagestyle{headings}&#xa;</xsl:text>
</xsl:template>

<!-- Uncertain readings (see porism-html.xsl): a footnote marked [?] that takes no number. -->
<xsl:template match="fn[contains(@xml:id, '-reading-')]">
    <xsl:text>\begingroup\renewcommand{\thefootnote}{[?]}\footnote{\textbf{Uncertain reading (Porism note, not in the original).} </xsl:text>
    <xsl:apply-templates/>
    <xsl:apply-templates select="." mode="label"/>
    <xsl:text>}\endgroup\addtocounter{footnote}{-1}</xsl:text>
</xsl:template>

</xsl:stylesheet>
