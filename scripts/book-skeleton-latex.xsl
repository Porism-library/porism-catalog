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

<!-- The PDF's numbers come from LaTeX counters: in a journal volume they  -->
<!-- lose the chapter prefix too, and a block numbered by its printed     -->
<!-- numeral shows the numeral and gives its step of the counter back.    -->
<xsl:param name="latex.preamble.late">
    <!-- Every PDF: Latin Modern, PreTeXt's text font, has no Greek or Cyrillic letters, -->
    <!-- primes or symbols outside math, and LaTeX leaves a character blank when the    -->
    <!-- font lacks it.  XeLaTeX has no fallback fonts of its own, so these lines take  -->
    <!-- each such character from CMU Serif (Computer Modern with Greek and Cyrillic)   -->
    <!-- or STIX Two (symbols), and rarer letters, such as Coptic, from FreeSerif.       -->
    <!-- pages.yml installs them and warns if one is still missing.                      -->
    <xsl:text>%% Porism: fallback fonts for characters the text font lacks&#xa;</xsl:text>
    <xsl:text>\makeatletter&#xa;</xsl:text>
    <xsl:text>\ifdefined\XeTeXversion&#xa;</xsl:text>
    <xsl:text>\IfFontExistsTF{CMU Serif}{\newfontfamily\porism@letters{CMU Serif}}{\let\porism@letters\relax}&#xa;</xsl:text>
    <xsl:text>\IfFontExistsTF{STIX Two Text}{\newfontfamily\porism@symbols{STIX Two Text}}{\let\porism@symbols\relax}&#xa;</xsl:text>
    <xsl:text>\IfFontExistsTF{STIX Two Math}{\newfontfamily\porism@math{STIX Two Math}}{\let\porism@math\relax}&#xa;</xsl:text>
    <xsl:text>\IfFontExistsTF{FreeSerif}{\newfontfamily\porism@rare{FreeSerif}}{\let\porism@rare\relax}&#xa;</xsl:text>
    <xsl:text>%% Try the current font, then each fallback in the current shape, then each upright;&#xa;</xsl:text>
    <xsl:text>%% if none has the character, print it as it is, so LaTeX reports it as missing&#xa;</xsl:text>
    <xsl:text>\protected\def\porism@try#1#2#3{#1\iffontchar\font`#2 #2\else#3\fi}&#xa;</xsl:text>
    <xsl:text>\protected\def\porism@draw#1{\iffontchar\font`#1 #1\else{%&#xa;</xsl:text>
    <xsl:text>  \porism@try\porism@letters#1{\porism@try\porism@symbols#1{\upshape\mdseries&#xa;</xsl:text>
    <xsl:text>  \porism@try\porism@letters#1{\porism@try\porism@symbols#1{\porism@try\porism@math#1{\porism@try\porism@rare#1{\normalfont#1}}}}}}}\fi}&#xa;</xsl:text>
    <xsl:text>\protected\def\porism@char#1{\ifmmode\text{\porism@draw#1}\else\porism@draw#1\fi}&#xa;</xsl:text>
    <xsl:text>{\normalfont\expandafter\global\expandafter\let\expandafter\porism@main\the\font}&#xa;</xsl:text>
    <xsl:text>{\normalfont\scshape\expandafter\global\expandafter\let\expandafter\porism@caps\the\font}&#xa;</xsl:text>
    <xsl:text>%% A character that is already active was defined by the book itself, in source/main.ptx&#xa;</xsl:text>
    <xsl:text>\def\porism@fallback#1{\ifnum\catcode#1=13 \else&#xa;</xsl:text>
    <xsl:text>  \@tempswafalse&#xa;</xsl:text>
    <xsl:text>  \iffontchar\porism@main#1 \else\@tempswatrue\fi&#xa;</xsl:text>
    <xsl:text>  \iffontchar\porism@caps#1 \else\@tempswatrue\fi&#xa;</xsl:text>
    <xsl:text>  \if@tempswa&#xa;</xsl:text>
    <xsl:text>    \edef\porism@c{\Ucharcat#1 12 }\catcode#1=13&#xa;</xsl:text>
    <xsl:text>    \begingroup\lccode`\~=#1 \lowercase{\endgroup\protected\edef~}{%&#xa;</xsl:text>
    <xsl:text>      \noexpand\texorpdfstring{\noexpand\porism@char\porism@c}{\porism@c}}%&#xa;</xsl:text>
    <xsl:text>  \fi\fi}&#xa;</xsl:text>
    <xsl:text>\def\porism@range#1#2{\@tempcnta=#1 \loop\porism@fallback\@tempcnta&#xa;</xsl:text>
    <xsl:text>  \ifnum\@tempcnta&lt;#2 \advance\@tempcnta\@ne\repeat}&#xa;</xsl:text>
    <xsl:text>%% Latin; Greek and Cyrillic; phonetic letters, more Latin and Greek; punctuation, primes;&#xa;</xsl:text>
    <xsl:text>%% superscripts, subscripts, currency; letterlike signs, arrows, operators, symbols; Coptic, more Latin.&#xa;</xsl:text>
    <xsl:text>%% Left out: combining accents, special spaces and right-to-left scripts.&#xa;</xsl:text>
    <xsl:text>\porism@range{"A1}{"AC}\porism@range{"AE}{"2FF}&#xa;</xsl:text>
    <xsl:text>\porism@range{"370}{"482}\porism@range{"48A}{"52F}&#xa;</xsl:text>
    <xsl:text>\porism@range{"1D00}{"1DBF}\porism@range{"1E00}{"1FFF}&#xa;</xsl:text>
    <xsl:text>\porism@range{"2010}{"2027}\porism@range{"2030}{"205E}&#xa;</xsl:text>
    <xsl:text>\porism@range{"2070}{"20CF}\porism@range{"2100}{"2BFF}&#xa;</xsl:text>
    <xsl:text>\porism@range{"2C60}{"2CEE}\porism@range{"2CF2}{"2CFF}\porism@range{"A720}{"A7FF}&#xa;</xsl:text>
    <xsl:text>\fi&#xa;</xsl:text>
    <xsl:text>\makeatother&#xa;</xsl:text>
    <xsl:text>%% Dots in a title: amsmath's look at the token after them, which stops LaTeX when it writes the PDF bookmark&#xa;</xsl:text>
    <xsl:text>\pdfstringdefDisableCommands{\def\dots{...}\let\ldots\dots\let\cdots\dots\let\dotsc\dots\let\dotsb\dots\let\dotsm\dots\let\dotsi\dots\let\dotso\dots}&#xa;</xsl:text>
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

<!-- Our own notes (see porism-html.xsl): footnotes marked [?] or [corrected] that take no number. -->
<xsl:template match="fn[contains(@xml:id, '-reading-')]">
    <xsl:text>\begingroup\renewcommand{\thefootnote}{[?]}\footnote{\textbf{Uncertain reading (Porism note, not in the original).} </xsl:text>
    <xsl:apply-templates/>
    <xsl:apply-templates select="." mode="label"/>
    <xsl:text>}\endgroup\addtocounter{footnote}{-1}</xsl:text>
</xsl:template>

<xsl:template match="fn[contains(@xml:id, '-corrected-')]">
    <xsl:text>\begingroup\renewcommand{\thefootnote}{[corrected]}\footnote{\textbf{Corrected (Porism note, not in the original).} </xsl:text>
    <xsl:apply-templates/>
    <xsl:apply-templates select="." mode="label"/>
    <xsl:text>}\endgroup\addtocounter{footnote}{-1}</xsl:text>
</xsl:template>

</xsl:stylesheet>
