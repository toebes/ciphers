/**
 * ciphertestlatexer.ts
 *
 * Converts a ciphers-app test (sourceTestData) directly into two LaTeX strings:
 * one for the student exam and one for the answer key.
 *
 * The ciphertext itself is produced by the SAME encoder classes the printed
 * test uses: each question state is restored into a CipherPrintFactory handler
 * (exactly like ciphertest.ts printTestQuestion does) and the handler's own
 * string-level encoding methods are called.  This file only formats those
 * strings into the LaTeX templates, so the .tex output always matches the
 * rendered/printed test.
 */

import { CipherHandler, IState, ITest, ITestType } from '../common/cipherhandler';
import { ICipherType } from '../common/ciphertypes';
import { CipherPrintFactory } from './cipherfactory';
import { cryptarithmParsed, parseCryptarithm } from '../common/cryptarithm';
import { sourceTestData } from './ciphertest';
import { SetPiece } from './cipherbaconianencoder';

// ─── Types ────────────────────────────────────────────────────────────────────

/** A binary file referenced by the generated .tex, relative to the project root */
export interface LatexImage {
    path: string;
    /** Base64-encoded PNG data */
    base64: string;
}

interface QuestionData {
    latex: string;
    /** Image files the question's LaTeX references (Baconian symbols) */
    images?: LatexImage[];
    answer: string;
    answerBold: boolean;
    keyword: string | null;
    isBonus: boolean;
    points: number;
    questionText: string;
}

// ─── Utility helpers ─────────────────────────────────────────────────────────

// Accented characters (Xenocrypt plaintext) rendered as LaTeX accent commands so
// they survive regardless of the input encoding of the pasted .tex file.
const LATEX_ACCENTS: Record<string, string> = {
    'á': "\\'{a}", 'é': "\\'{e}", 'í': "\\'{\\i}", 'ó': "\\'{o}", 'ú': "\\'{u}",
    'Á': "\\'{A}", 'É': "\\'{E}", 'Í': "\\'{I}", 'Ó': "\\'{O}", 'Ú': "\\'{U}",
    'à': '\\`{a}', 'è': '\\`{e}', 'ì': '\\`{\\i}', 'ò': '\\`{o}', 'ù': '\\`{u}',
    'ä': '\\"{a}', 'ë': '\\"{e}', 'ï': '\\"{\\i}', 'ö': '\\"{o}', 'ü': '\\"{u}',
    'Ä': '\\"{A}', 'Ë': '\\"{E}', 'Ï': '\\"{I}', 'Ö': '\\"{O}', 'Ü': '\\"{U}',
    'ñ': '\\~{n}', 'Ñ': '\\~{N}', 'ç': '\\c{c}', 'Ç': '\\c{C}',
    '¿': '\\textquestiondown{}', '¡': '\\textexclamdown{}',
};

function latexEscape(s: string): string {
    return String(s ?? '')
        .replace(/\\/g, '\\textbackslash{}')
        .replace(/&/g, '\\&')
        .replace(/%/g, '\\%')
        .replace(/\$/g, '\\$')
        .replace(/#/g, '\\#')
        .replace(/\^/g, '\\^{}')
        .replace(/_/g, '\\_')
        .replace(/\{/g, '\\{')
        .replace(/\}/g, '\\}')
        .replace(/~/g, '\\textasciitilde{}')
        .replace(/[áéíóúÁÉÍÓÚàèìòùäëïöüÄËÏÖÜñÑçÇ¿¡]/g, (c) => LATEX_ACCENTS[c] ?? c);
}

/** Answer-key text: the plaintext exactly as entered (punctuation and sentence
 *  case intact), with whitespace collapsed to single spaces. */
function keyAnswerText(pt: string): string {
    return pt.replace(/\s+/g, ' ').trim();
}

/** Inline ciphertext-font run, used for cribs, keywords and cipher units
 *  quoted in question text so they match the ciphertext blocks. */
function ctf(s: string): string {
    return `{\\ctfont ${s}}`;
}

function ordinal(n: number): string {
    if (n % 100 >= 11 && n % 100 <= 13) return `${n}th`;
    return `${n}${{ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th'}`;
}

/**
 * Return the list of cipher-type phrases to search for in s.question, ordered
 * from most specific (e.g. "K1 Patristocrat") to least specific ("Patristocrat").
 * The first phrase that matches the question text is the one that gets bolded.
 */
function getCipherTypePhrases(s: IState): string[] {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const st = s as any;
    const rawEncode = (st.encodeType as string) ?? '';
    const encodeUpper = rawEncode.toUpperCase().replace('RANDOM', '').trim();
    const alphLabel = encodeUpper ? `${encodeUpper} ` : '';
    // Xenocrypts are stored with cipherType='aristocrat' but curlang !== 'en'
    const isXenoByLang = (st.curlang as string | undefined) && st.curlang !== 'en';

    const phrases: string[] = [];
    switch (s.cipherType) {
        case ICipherType.Aristocrat: {
            if (isXenoByLang) {
                if (alphLabel) phrases.push(`${alphLabel}Xenocrypt`);
                phrases.push('Xenocrypt');
            } else {
                if (alphLabel) phrases.push(`${alphLabel}Aristocrat`);
                phrases.push('Aristocrat');
            }
            break;
        }
        case ICipherType.Patristocrat:
            if (alphLabel) phrases.push(`${alphLabel}Patristocrat`);
            phrases.push('Patristocrat');
            break;
        case ICipherType.Xenocrypt:
            if (alphLabel) phrases.push(`${alphLabel}Xenocrypt`);
            phrases.push('Xenocrypt');
            break;
        case ICipherType.Atbash:
            phrases.push('Atbash');
            break;
        case ICipherType.Caesar:
            phrases.push('Caesar');
            break;
        case ICipherType.Baconian:
            phrases.push('Baconian');
            break;
        case ICipherType.Hill:
            phrases.push('Hill');
            break;
        case ICipherType.NihilistSubstitution:
            phrases.push('Nihilist Substitution');
            phrases.push('Nihilist');
            break;
        case ICipherType.Porta:
            phrases.push('Porta');
            break;
        case ICipherType.Affine:
            phrases.push('Affine');
            break;
        case ICipherType.FractionatedMorse:
            phrases.push('Fractionated Morse');
            phrases.push('Fractionated');
            break;
        case ICipherType.Checkerboard:
            phrases.push('Checkerboard');
            break;
        case ICipherType.Homophonic:
            phrases.push('Homophonic');
            break;
        case ICipherType.CompleteColumnar:
            phrases.push('Complete Columnar');
            phrases.push('Columnar');
            break;
        case ICipherType.Cryptarithm:
            phrases.push('cryptarithm');
            break;
        default:
            break;
    }
    return phrases;
}

/**
 * Apply LaTeX bolding to the question text stored in IState.question.
 * IState.question is raw innerHTML, so HTML tags and entities are stripped first.
 * Then:
 *  0. Global cleanup: collapse superscript ordinal suffixes left by HTML tag
 *     stripping (e.g. "27 th" → "27th").
 *  1. Bold the cipher type phrase (state-derived, most-specific first).
 *  2. For FractionatedMorse: convert Unicode Morse symbols to LaTeX math mode
 *     before any splitting, so math blocks are untouched by later passes.
 *  3. In non-already-bolded text segments:
 *     - Set 2+ consecutive UPPERCASE letters (keywords, cribs, samples) in
 *       the ciphertext font ({\ctfont ...}).
 *     - Bold K1/K2/K3/K4 alphabet indicators.
 *     - NihilistSubstitution: set two-digit cipher unit groups in parentheses
 *       in the ciphertext font
 *       (removing stray leading/trailing spaces); bold ordinal position
 *       ranges and "keyword length of N" phrases.
 *     - Homophonic / Checkerboard: ciphertext-font number/pair groups in
 *       parentheses (removing stray spaces); bold ordinal position ranges.
 *     - Porta: ciphertext-font letter groups in parentheses (removing stray
 *       spaces); bold ordinal position ranges.
 *     - FractionatedMorse: ciphertext-font space-separated single-letter
 *       cipher sequences of three or more characters (e.g. "R Q Q B L S T").
 */
function applyQuestionBolding(text: string, s: IState): string {
    // Strip HTML tags and decode HTML entities → clean plain text.
    // Inline formatting tags (<b>, <span>, <sup>, ...) vanish without adding a
    // space, so "<b>Aristocrat</b>, with" stays "Aristocrat, with"; any other
    // tag (<p>, <br>, <div>, ...) breaks words apart like the browser does.
    let q = text
        .replace(/<\/?(?:b|strong|i|em|u|s|span|sup|sub|a|font|mark|small|code)\b[^>]*>/gi, '')
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&ndash;/gi, '\u2013')   // en-dash  → Morse dash symbol
        .replace(/&times;/gi, '\u00D7')   // ×        → Morse cross symbol
        .replace(/&#160;/gi, ' ')
        .replace(/&#(\d+);/g, (_m, code: string) => String.fromCharCode(parseInt(code, 10)))
        .replace(/\s+/g, ' ')
        .replace(/ +([.,;:!?])/g, '$1')    // remove stray spaces before punctuation
        // Collapse superscript ordinal suffixes rendered as a separate word by HTML
        // tag stripping (e.g. "27<sup>th</sup>" → "27 th" → "27th")
        .replace(/(\d+) +(st|nd|rd|th)\b/gi, '$1$2')
        .trim();

    if (!q) return q;

    // Step 1: bold the cipher type phrase (most-specific match wins)
    for (const phrase of getCipherTypePhrases(s)) {
        const esc = phrase.replace(/[-[\]{}()*+?.,\\^$|#]/g, '\\$&');
        const regex = new RegExp(esc, 'i');
        if (regex.test(q)) {
            q = q.replace(regex, (m) => `\\textbf{${m}}`);
            break;
        }
    }

    // Step 2 (FracMorse only): convert Unicode Morse symbol assignments to LaTeX math
    // before any \textbf{} splitting, so the $...$ blocks stay intact.
    // Symbols after entity decoding: ● (U+25CF) = \newmoon, × (U+00D7) = \times,
    // – (U+2013) or plain - = math dash.
    if (s.cipherType === ICipherType.FractionatedMorse) {
        q = q.replace(
            /\b([A-Z]) = ([\u25CF\u00D7\u2013\-]+)/g,
            (_, letter: string, symbols: string) => {
                const latex = Array.from(symbols)
                    .map((c) => {
                        if (c === '\u25CF') return '\\newmoon';   // ●
                        if (c === '\u00D7') return '\\times';     // ×
                        return '-';                                // – or -
                    })
                    .join('');
                return `${letter} = $${latex}$`;
            },
        );
    }

    // Step 3: per-segment bold passes (skip spans already inside \textbf{...})
    const parts = q.split(/(\\textbf\{[^}]*\})/);
    q = parts
        .map((part, i) => {
            if (i % 2 !== 0) return part; // already bolded
            let p = part;

            // 2+ consecutive uppercase letters (keywords, cribs, etc.) go in
            // the ciphertext font
            p = p.replace(/\b([A-Z]{2,})\b/g, (_, w: string) => ctf(w));

            // Single letters named after "letter(s)": "the letters H, I, and T"
            p = p.replace(
                /\b(letters?)((?:,? (?:and |or )?[A-Z](?![A-Za-z{]))+)/g,
                (_, word: string, list: string) =>
                    word + list.replace(/\b([A-Z])(?![A-Za-z])/g, (_m, c: string) => ctf(c)),
            );

            // Bold K1–K4 alphabet type indicators (Aristocrat family and universal)
            p = p.replace(/\b(K[1-4])\b/g, '\\textbf{$1}');

            if (s.cipherType === ICipherType.NihilistSubstitution) {
                // Bold two-digit cipher unit groups in parens; strip stray inner spaces
                p = p.replace(
                    /\(\s*(\d{2}(?:\s+\d{2})*)\s*\)/g,
                    (_, nums: string) => `(${ctf(nums.replace(/\s+/g, ' ').trim())})`,
                );
                // Bold ordinal position ranges: "31st through 44th"
                p = p.replace(
                    /\b(\d+(?:st|nd|rd|th) through \d+(?:st|nd|rd|th))\b/gi,
                    '\\textbf{$1}',
                );
                // Bold "keyword length of N"
                p = p.replace(/(keyword length of \d+)/gi, '\\textbf{$1}');
            }

            if (
                s.cipherType === ICipherType.Homophonic ||
                s.cipherType === ICipherType.Checkerboard
            ) {
                // Bold number groups in parens; strip stray inner spaces
                // (Homophonic codes are 2-digit; Checkerboard codes are 2-char pairs).
                // Homophonic single digits get a leading 0 to match the ciphertext.
                const homophonic = s.cipherType === ICipherType.Homophonic;
                p = p.replace(
                    /\(\s*(\d+(?:\s+\d+)*)\s*\)/g,
                    (_, nums: string) =>
                        `(${ctf(
                            nums
                                .trim()
                                .split(/\s+/)
                                .map((n) => (homophonic && n.length === 1 ? '0' + n : n))
                                .join(' '),
                        )})`,
                );
                // Checkerboard letter-pair groups: the generic uppercase pass has
                // already wrapped each pair, so collapse "( {\ctfont OP} {\ctfont BC} )"
                // into "({\ctfont OP BC})", dropping the stray spaces inside the parens
                p = p.replace(
                    /\(\s*((?:\{\\ctfont [A-Z]{2}\}\s*)+)\)/g,
                    (_, grp: string) => `(${ctf((grp.match(/[A-Z]{2}/g) ?? []).join(' '))})`,
                );
                // Bold ordinal position ranges: "27th through 35th"
                p = p.replace(
                    /\b(\d+(?:st|nd|rd|th) through \d+(?:st|nd|rd|th))\b/gi,
                    '\\textbf{$1}',
                );
            }

            if (s.cipherType === ICipherType.Porta) {
                // Bold letter groups in parens; strip stray spaces from HTML tag removal
                p = p.replace(
                    /\(\s*([A-Z](?:\s*[A-Z])*)\s*\)/g,
                    (_, letters: string) => `(${ctf(letters.replace(/\s+/g, ''))})`,
                );
                // Bold ordinal position ranges: "27th through 35th"
                p = p.replace(
                    /\b(\d+(?:st|nd|rd|th) through \d+(?:st|nd|rd|th))\b/gi,
                    '\\textbf{$1}',
                );
            }

            if (s.cipherType === ICipherType.FractionatedMorse) {
                // Space-separated single-letter cipher sequences of 3+ letters
                p = p.replace(/\b([A-Z](?: [A-Z]){2,})\b/g, (_, seq: string) => ctf(seq));
            }

            return p;
        })
        .join('');

    return q;
}

/**
 * Build the full \question[pts] intro line for a cipher question.
 * Uses s.question (plain text entered by the test author) with automatic
 * bolding applied via applyQuestionBolding.  Falls back to the supplied
 * `fallback` string only when s.question is empty.
 */
function buildQuestionIntro(
    value: number,
    bonus: boolean,
    s: IState,
    fallback: string,
): string {
    // applyQuestionBolding strips HTML first, so an editor-empty question like
    // "<p><br></p>" collapses to "" and we correctly fall back to the generated text.
    const bolded = s.question ? applyQuestionBolding(s.question, s) : '';
    const base = bolded || fallback;
    return `\\normalsize \\question[${value}] ${bonusStar(bonus)}${base}`;
}

function bonusStar(bonus: boolean): string {
    return bonus
        ? '\\emph{$\\bigstar$\\textbf{This question is a special bonus question.}} '
        : '';
}

/**
 * Render ciphertext as a verbatim block that is centered on the page as a
 * whole while its lines stay left-aligned relative to each other.  fancyvrb's
 * BVerbatim typesets the lines as one box, which \begin{center} then centers
 * (a plain verbatim inside center would center every line individually).
 * Requires \usepackage{fancyvrb} in the preamble.
 *
 * Inside the exam `questions` list the text block is indented by the 20pt
 * \leftmargin (see \questionshook), so \begin{center} centers on a window
 * shifted 10pt right of the true text column center.  Prepending -20pt of
 * horizontal space (half of which centering redistributes) re-centers the box
 * on the full text width.  The timed question sits outside the list, so it
 * skips the compensation.
 */
function centeredVerbatim(body: string, inQuestionList = true, sizeCmd = '\\Large'): string {
    const shift = inQuestionList ? '\\hspace*{-20pt}' : '';
    // BVerbatim's box sits entirely above its baseline (height = whole block,
    // depth = 0) and picks up no vertical separation of its own, so without
    // explicit space it collides with the text above and below it.
    return `\\par\\vspace{\\baselineskip}\n{${sizeCmd}\n\\begin{center}\n${shift}\\begin{BVerbatim}[formatcom=\\ctfont]\n${body}\n\\end{BVerbatim}\n\\end{center}}\n\\par\\vspace{\\baselineskip}`;
}

/**
 * Wrap a space-separated string of tokens into lines no wider than `width`,
 * joining lines with `\n\n\n` (LaTeX verbatim blank-line spacing).
 */
function wordWrapVerb(text: string, width = 52): string {
    const words = text.trim().split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let line = '';
    for (const w of words) {
        if (line && line.length + 1 + w.length > width) {
            lines.push(line);
            line = w;
        } else {
            line = line ? `${line} ${w}` : w;
        }
    }
    if (line) lines.push(line);
    return lines.join('\n\n\n');
}

/**
 * Group `letters` (already uppercase, no spaces) into blocks of `bs`,
 * then word-wrap at `width`.
 */
function blockWrapVerb(letters: string, bs: number, width = 52): string {
    const blocks: string[] = [];
    for (let i = 0; i < letters.length; i += bs) blocks.push(letters.slice(i, i + bs));
    return wordWrapVerb(blocks.join(' '), width);
}

/**
 * Produce word-spaced output: replaces each space in the original with three
 * spaces, each letter pair/unit with `unit + ' '`, and wraps at 52 chars.
 */
function wordSpacedVerb(tokens: string[], origSpacing: boolean[]): string {
    const lines: string[] = [];
    let current = '';
    for (let i = 0; i < tokens.length; i++) {
        if (origSpacing[i]) {
            current = current.trimEnd() + '   ';
        } else {
            const tok = tokens[i] + ' ';
            if (current.length + tok.length > 52) {
                lines.push(current.trimEnd());
                current = tok;
            } else {
                current += tok;
            }
        }
    }
    if (current.trimEnd()) lines.push(current.trimEnd());
    return lines.join('\n\n\n');
}

/**
 * Single-letter ciphers with blocksize 0: keep letters within each word
 * contiguous and separate words with spaces.
 */
function wordsOnlyVerb(encoded: string, plaintext: string): string {
    const words: string[] = [];
    let idx = 0;
    let word = '';
    for (const ch of plaintext.toUpperCase()) {
        if (/[A-Z]/.test(ch)) {
            word += encoded[idx++];
        } else if (ch === ' ' && word) {
            words.push(word);
            word = '';
        }
    }
    if (word) words.push(word);
    return wordWrapVerb(words.join(' '));
}

// ─── Cipher encoding via the real encoder classes ─────────────────────────────

/** Width passed to the encoders' line-splitting logic so they return a single
 *  unsplit row; the LaTeX templates below do their own wrapping. */
const NOWRAP = 100000;

/**
 * Create the same print handler the PDF/print path uses (CipherPrintFactory +
 * restore, see ciphertest.ts GetPrintFactory) so the LaTeX export shares one
 * encoding implementation with the rendered test.
 */
function getPrintHandler(s: IState): CipherHandler {
    // Xenocrypts are normally stored as Aristocrat + curlang !== 'en'; map any
    // explicitly-typed Xenocrypt to Aristocrat because the factory has no
    // Xenocrypt entry and would fall back to a no-op encoder.
    const ctype = s.cipherType === ICipherType.Xenocrypt ? ICipherType.Aristocrat : s.cipherType;
    const handler = CipherPrintFactory(ctype, s.curlang);
    handler.restore(s, true);
    return handler;
}

/**
 * Substitution-family ciphertext (Aristocrat/Patristocrat/Xenocrypt, Atbash,
 * Caesar): a single aligned line with spacing/punctuation preserved, exactly
 * as the handler's makeReplacement produces for the printed test.  For
 * Patristocrats getEncodingString() already returns the text in blocks of 5.
 */
function substitutionCipherText(handler: CipherHandler): string {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const h = handler as any;
    h.genAlphabet();
    const strings: string[][] = h.makeReplacement(h.getEncodingString(), NOWRAP);
    return strings.map((r) => r[0]).join('');
}

// ─── Nihilist / Porta / Affine: word-spaced or block output ───────────────────

function formatNihilistOutput(encoded: number[], bs: number, plaintext: string): string {
    if (bs === 0) {
        const tokens: string[] = [];
        const spacings: boolean[] = [];
        let idx = 0;
        for (const ch of plaintext.toUpperCase()) {
            if (/[A-Z]/i.test(ch)) {
                tokens.push(String(encoded[idx++]));
                spacings.push(false);
            } else if (ch === ' ') {
                tokens.push('');
                spacings.push(true);
            }
        }
        return wordSpacedVerb(tokens, spacings);
    }
    let y = '';
    let z = 0;
    for (let i = 0; i < encoded.length; i++) {
        y += String(encoded[i]) + ' ';
        if ((i + 1) % bs === 0) {
            z++;
            if ((bs === 1 && z === 16) || (bs > 1 && bs < 7 && z === 3) || (bs >= 7 && z === 2)) {
                y += '\n\n\n';
                z = 0;
            } else {
                y += '   ';
            }
        }
    }
    return y;
}

function formatPortaOutput(encoded: string, bs: number, plaintext: string): string {
    if (bs === 0) {
        return wordsOnlyVerb(encoded, plaintext);
    }
    return blockWrapVerb(encoded, bs);
}

function formatCheckerboardOutput(pairs: string[], bs: number, plaintext: string): string {
    if (bs === 0) {
        const tokens: string[] = [];
        const spacings: boolean[] = [];
        let idx = 0;
        for (const ch of plaintext.toUpperCase()) {
            if (/[A-Z]/.test(ch)) {
                tokens.push(pairs[idx++]);
                spacings.push(false);
            } else if (ch === ' ') {
                tokens.push('');
                spacings.push(true);
            }
        }
        return wordSpacedVerb(tokens, spacings);
    }
    let y = '';
    let z = 0;
    for (let i = 0; i < pairs.length; i++) {
        y += pairs[i] + ' ';
        if ((i + 1) % bs === 0) {
            z++;
            if ((bs === 1 && z === 16) || (bs > 1 && bs < 7 && z === 3) || (bs >= 7 && z === 2)) {
                y += '\n\n\n';
                z = 0;
            } else {
                y += '   ';
            }
        }
    }
    return y;
}

function formatHomophonicOutput(encoded: string[], bs: number, plaintext: string): string {
    if (bs <= 0) {
        const tokens: string[] = [];
        const spacings: boolean[] = [];
        let idx = 0;
        for (const ch of plaintext.toUpperCase()) {
            if (/[A-Z]/.test(ch)) {
                tokens.push(encoded[idx++]);
                spacings.push(false);
            } else if (ch === ' ') {
                tokens.push('');
                spacings.push(true);
            }
        }
        return wordSpacedVerb(tokens, spacings);
    }
    let y = '';
    let z = 0;
    for (let i = 0; i < encoded.length; i++) {
        y += encoded[i] + ' ';
        if ((i + 1) % bs === 0) {
            z++;
            if ((bs === 1 && z === 16) || (bs > 1 && bs < 7 && z === 3) || (bs >= 7 && z === 2)) {
                y += '\n\n\n';
                z = 0;
            } else {
                y += '   ';
            }
        }
    }
    return y;
}

// ─── Static LaTeX table snippets ──────────────────────────────────────────────

/**
 * Column spec for the letter worksheet tables (frequency / replacement):
 * a 2.5cm Courier label column followed by `cols` centered 12pt letter
 * cells, all set in the ciphertext font.  The tables are typeset with a
 * 1.5pt \tabcolsep (see letterTableOpen) so 27 columns still fit the page.
 */
function letterTableSpec(cols: number): string {
    return (
        '{|>{\\ctfont\\hspace*{3pt}}m{2.5cm}|' +
        Array(cols).fill('>{\\ctfont\\centering\\arraybackslash}m{12pt}|').join('') +
        '}\n'
    );
}

/** Open a letter worksheet table inside the given environment. */
function letterTableOpen(env: string, cols: number): string {
    return `\\begin{${env}}\n\\setlength{\\tabcolsep}{1.5pt}\\begin{tabular}\n` + letterTableSpec(cols);
}

const MONO_TABLE_HEADER = '{\\normalsize\n' + letterTableOpen('center', 26);

const XENO_TABLE_HEADER = '{\\normalsize\n' + letterTableOpen('center', 27);

const FRAC_TABLE =
    '\n\\normalsize\n' +
    letterTableOpen('center', 26) +
    '\\hline\nReplacement&&&&&&&&&&&&&&&&&&&&&&&&&&\\\\\n\\hline\n' +
    '&$\\newmoon$&$\\newmoon$&$\\newmoon$&$\\newmoon$&$\\newmoon$&$\\newmoon$&$\\newmoon$&$\\newmoon$&$\\newmoon$&$-$&$-$&$-$&$-$&$-$&$-$&$-$&$-$&$-$&$\\times$&$\\times$&$\\times$&$\\times$&$\\times$&$\\times$&$\\times$&$\\times$\\\\\n' +
    '&$\\newmoon$&$\\newmoon$&$\\newmoon$&$-$&$-$&$-$&$\\times$&$\\times$&$\\times$&$\\newmoon$&$\\newmoon$&$\\newmoon$&$-$&$-$&$-$&$\\times$&$\\times$&$\\times$&$\\newmoon$&$\\newmoon$&$\\newmoon$&$-$&$-$&$-$&$\\times$&$\\times$\\\\\n' +
    '&$\\newmoon$&$-$&$\\times$&$\\newmoon$&$-$&$\\times$&$\\newmoon$&$-$&$\\times$&$\\newmoon$&$-$&$\\times$&$\\newmoon$&$-$&$\\times$&$\\newmoon$&$-$&$\\times$&$\\newmoon$&$-$&$\\times$&$\\newmoon$&$-$&$\\times$&$\\newmoon$&$-$\\\\\n' +
    '\\hline\n\\end{tabular}\n\\end{center}\n';

const NIH_TABLE =
    '\n\\begin{flushright}GRIDPULL{\\renewcommand{\\arraystretch}{1.2}\n\\begin{tabular}{|>{\\ctfont}C{18pt}|>{\\ctfont}C{18pt}|>{\\ctfont}C{18pt}|>{\\ctfont}C{18pt}|>{\\ctfont}C{18pt}|>{\\ctfont}C{18pt}|}\n' +
    '\\hline\n&1&2&3&4&5  \\\\\n\\hline\n' +
    '1&&&&&  \\\\\n\\hline\n2&&&&&  \\\\\n\\hline\n3&&&&&  \\\\\n\\hline\n4&&&&&  \\\\\n\\hline\n5&&&&&  \\\\\n\\hline\n' +
    '\\end{tabular}}\\end{flushright} \n';

const CB_TABLE =
    '\n\\begin{flushright}GRIDPULL{\\renewcommand{\\arraystretch}{1.2}\n\\begin{tabular}{>{\\ctfont}m{18pt}|>{\\ctfont}m{18pt}|>{\\ctfont}m{18pt}|>{\\ctfont}m{18pt}|>{\\ctfont}m{18pt}|>{\\ctfont}m{18pt}|}\n' +
    '\\cline{2-6}\n& \\multicolumn{1}{r|}{} &  &  &  &  \\\\ \\hline\n' +
    '\\multicolumn{1}{|l|}{} & \\multicolumn{1}{r|}{} &  &  &  &  \\\\ \\hline\n' +
    '\\multicolumn{1}{|l|}{} &&&&&\\\\ \\hline\n' +
    '\\multicolumn{1}{|l|}{} &&&&&\\\\ \\hline\n' +
    '\\multicolumn{1}{|l|}{} &&&&&\\\\ \\hline\n' +
    '\\multicolumn{1}{|l|}{} &&&&&\\\\ \\hline\n' +
    '\\end{tabular}}\\end{flushright} \n';

/**
 * The Nihilist and Checkerboard grids sit flush right and are pulled up
 * beside the last line of ciphertext.  When that line is long enough to reach
 * the grid, leave the grid below it instead.  39 characters of \\Large
 * Courier is about the most that fits to the left of the 6-column grid.
 */
function gridBeside(table: string, verbatimBody: string): string {
    const lines = verbatimBody.split('\n').filter((l) => l.trim() !== '');
    const last = lines.length ? lines[lines.length - 1].trimEnd() : '';
    return table.replace('GRIDPULL', last.length <= 39 ? '\\vspace{-0.7cm}' : '');
}

const BACON_TABLE =
    '\n{\\normalsize\n' +
    letterTableOpen('flushleft', 26) +
    '\\hline\n&A&B&C&D&E&F&G&H&I&J&K&L&M&N&O&P&Q&R&S&T&U&V&W&X&Y&Z\\\\\n' +
    '\\hline\nReplacement&&&&&&&&&&&&&&&&&&&&&&&&&&\\\\\n\\hline\n\\end{tabular}\n\\end{flushleft}}';

// Homophonic worksheet tables: 25 columns wide.  The decode version lists the
// codes 1–99 plus 00 with four blank working rows underneath; the crib version
// shows the 25-letter alphabet (I/J shared) above four blank working rows.
const HOM_COLS = '|' + Array(25).fill('>{\\ctfont}C{13pt}').join('|') + '|';
const HOM_BLANK_ROW = Array(25).fill('').join('&') + '\\\\ \\hline\n';

const HOM_NUM_TABLE = (() => {
    let rows = '';
    for (let r = 0; r < 4; r++) {
        const nums: string[] = [];
        for (let c = 1; c <= 25; c++) {
            const n = r * 25 + c;
            nums.push(n === 100 ? '00' : String(n).padStart(2, '0'));
        }
        rows += nums.join('&') + '\\\\ \\hline\n';
    }
    for (let r = 0; r < 4; r++) rows += HOM_BLANK_ROW;
    return (
        '\n{\\normalsize\\begin{center}{\\renewcommand{\\arraystretch}{1.2}\n' +
        `\\begin{tabular}{${HOM_COLS}}\n\\hline\n` +
        rows +
        '\\end{tabular}}\\end{center}}\n'
    );
})();

const HOM_LETTER_TABLE = (() => {
    const letters = 'ABCDEFGH'.split('').concat(['I/J']).concat('KLMNOPQRSTUVWXYZ'.split(''));
    // Header letters float above the grid (no cell borders on the header row)
    const header = letters.map((l) => `\\multicolumn{1}{c}{${l}}`).join('&') + '\\\\ \\hline\n';
    let rows = '';
    for (let r = 0; r < 4; r++) rows += HOM_BLANK_ROW;
    return (
        '\n{\\normalsize\\begin{center}{\\renewcommand{\\arraystretch}{1.2}\n' +
        `\\begin{tabular}{${HOM_COLS}}\n` +
        header +
        rows +
        '\\end{tabular}}\\end{center}}\n'
    );
})();

// ─── Frequency table builder ───────────────────────────────────────────────────

function aristoFreqTable(ctLetters: string, encodeType: string): string {
    const freq = (c: string): number => ctLetters.split('').filter((x) => x === c).length;
    if (encodeType === 'K2') {
        let o = 'Replacement';
        for (let i = 0; i < 26; i++) o += '&';
        o += '\\\\\n\\hline\nK2';
        for (let i = 0; i < 26; i++) o += '&' + String.fromCharCode(65 + i);
        o += '\\\\\n\\hline\nFrequency';
        for (let i = 0; i < 26; i++) o += '&' + freq(String.fromCharCode(65 + i));
        o += '\\\\';
        return o;
    }
    let o = encodeType;
    for (let i = 0; i < 26; i++) o += '&' + String.fromCharCode(65 + i);
    o += '\\\\\n\\hline\nFrequency';
    for (let i = 0; i < 26; i++) o += '&' + freq(String.fromCharCode(65 + i));
    o += '\\\\\n\\hline\nReplacement';
    for (let i = 0; i < 26; i++) o += '&';
    o += '\\\\';
    return o;
}

function xenoFreqTable(ctLetters: string, encodeType: string): string {
    const freq = (code: number): number =>
        ctLetters.split('').filter((x) => x.charCodeAt(0) === code).length;
    const Ntilde = '\u00D1'; // Ñ

    if (encodeType === 'K2') {
        let o = 'Replacement';
        for (let i = 0; i < 27; i++) o += '&';
        o += '\\\\\n\\hline\nK2';
        for (let i = 0; i < 14; i++) o += '&' + String.fromCharCode(65 + i);
        o += '&' + Ntilde;
        for (let i = 14; i < 26; i++) o += '&' + String.fromCharCode(65 + i);
        o += '\\\\\n\\hline\nFrequency';
        for (let i = 0; i < 14; i++) o += '&' + freq(65 + i);
        o += '&' + freq(209);
        for (let i = 14; i < 26; i++) o += '&' + freq(65 + i);
        o += '\\\\';
        return o;
    }
    let o = encodeType;
    for (let i = 0; i < 14; i++) o += '&' + String.fromCharCode(65 + i);
    o += '&' + Ntilde;
    for (let i = 14; i < 26; i++) o += '&' + String.fromCharCode(65 + i);
    o += '\\\\\n\\hline\nFrequency';
    for (let i = 0; i < 14; i++) o += '&' + freq(65 + i);
    o += '&' + freq(209);
    for (let i = 14; i < 26; i++) o += '&' + freq(65 + i);
    o += '\\\\\n\\hline\nReplacement';
    for (let i = 0; i < 27; i++) o += '&';
    o += '\\\\';
    return o;
}

// ─── Per-cipher LaTeX builders ────────────────────────────────────────────────

function buildAristocratLatex(s: IState): QuestionData {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const st = s as any;
    const pt = s.cipherString ?? '';
    const value = s.points ?? 100;
    const bonus = s.specialbonus ?? false;
    const rawEncode = (s.encodeType as string) ?? '';
    const encodeType = rawEncode.toUpperCase().replace('RANDOM', '');
    const keyword = (s.keyword ?? '').toUpperCase();
    const hint: string = st.hint ?? '';
    const hintType: string = st.hintType ?? (hint ? 'Word' : 'None');
    const operation = (s.operation as string) ?? 'decode';
    const extract = operation === 'keyword';
    // Xenocrypts are stored with cipherType='aristocrat' and curlang !== 'en'
    const isXeno = s.cipherType === ICipherType.Xenocrypt || (st.curlang && st.curlang !== 'en');
    const isPat = s.cipherType === ICipherType.Patristocrat;
    const ctype = isXeno ? 'Xenocrypt' : isPat ? 'Patristocrat' : 'Aristocrat';
    const alphLabel = encodeType && encodeType !== '' ? `${encodeType} ` : '';

    // Patristocrat states come back from getEncodingString() already in blocks
    // of 5, so the same wrap works for the whole family.
    const ct = substitutionCipherText(getPrintHandler(s));
    const ctLetters = ct.replace(/[^A-Z\u00D1]/g, '');
    const formatted = wordWrapVerb(ct);

    // Crib is stored separately from the hint text; use it for bolding begins/ends/contains
    const crib: string = ((st.crib ?? '') as string).toUpperCase().replace(/[^A-Z]/g, '');
    const ptClean = pt.replace(/[^A-Za-z]/g, '').toUpperCase();

    let introFallback: string;
    if (!extract) {
        let fb = `Solve this \\textbf{${alphLabel}${ctype}}`;
        if (crib && ptClean.includes(crib)) {
            if (ptClean.startsWith(crib)) {
                fb += `. You are told that the plaintext begins with ${ctf(crib)}.`;
            } else if (ptClean.endsWith(crib)) {
                fb += `. You are told that the plaintext ends with ${ctf(crib)}.`;
            } else {
                fb += `. You are told that the plaintext contains ${ctf(crib)}.`;
            }
        } else if (!hint || hintType === 'None') {
            fb += '.';
        } else if (hintType === 'Word' || hintType === 'Letters') {
            fb += `. You are told that \\textbf{${hint}}.`;
        } else if (hintType === 'Subject') {
            fb += ` about ${hint}.`;
        } else if (hintType === 'Word + Subject' || hintType === 'Letters + Subject') {
            const [h, subj] = hint.split(',', 2);
            fb += ` about ${(subj ?? '').trim()}. You are told that \\textbf{${(h ?? '').trim()}}.`;
        } else {
            fb += '.';
        }
        introFallback = fb;
    } else {
        const article = ctype === 'Aristocrat' ? 'an' : 'a';
        introFallback =
            `The following quote was encoded as ${article} ` +
            `\\textbf{${ctype}} with a ${alphLabel}alphabet. ` +
            `You are told that the keyword used is ${keyword.length} letters long. ` +
            `What is the keyword? $\\boxed{\\text{Box}}$ your final answer.`;
    }
    let intro = buildQuestionIntro(value, bonus, s, introFallback);
    if (extract) {
        // Keyword answer boxes: a blank line after the question text, then one
        // \kbox per character of each keyword word, 0.5cm between words.
        const boxLine = (s.keyword ?? '')
            .trim()
            .split(/\s+/)
            .filter((w) => w.length > 0)
            .map((w) => Array.from(w).map(() => '\\kbox').join(' '))
            .join('\\hspace{0.5cm}');
        if (boxLine) {
            intro += ` \\\\\\\\\n\\vspace{0.25cm}\\textbf{Keyword}: ${boxLine}`;
        }
    }
    intro += '\n';

    const tableHeader = isXeno ? XENO_TABLE_HEADER : MONO_TABLE_HEADER;
    const freqTable = isXeno
        ? xenoFreqTable(ctLetters, encodeType)
        : aristoFreqTable(ctLetters.replace(/[^A-Z]/g, ''), encodeType);

    const latex =
        intro +
        '\n' + centeredVerbatim(formatted) + '\n' +
        tableHeader +
        '\\hline\n' + freqTable + '\n\\hline\n\\end{tabular}\n\\end{center}}\n\\vfill\n\\uplevel{\\hrulefill}\n';

    return {
        latex,
        answer: keyAnswerText(pt),
        answerBold: extract,
        keyword: extract ? keyword : null,
        isBonus: bonus,
        points: value,
        questionText: s.question ?? '',
    };
}

function buildAtbashLatex(s: IState): QuestionData {
    const pt = s.cipherString ?? '';
    const value = s.points ?? 100;
    const bonus = s.specialbonus ?? false;
    const ct = substitutionCipherText(getPrintHandler(s));
    const formatted = formatPortaOutput(ct.replace(/[^A-Z]/g, ''), 0, pt);
    const q = buildQuestionIntro(value, bonus, s,
        `Decode this phrase that was encoded using the \\textbf{Atbash} cipher.`);
    const latex =
        `${q}\n` +
        `\n ${centeredVerbatim(formatted)}\n\\vfill\n\\uplevel{\\hrulefill}`;
    return {
        latex,
        answer: keyAnswerText(pt),
        answerBold: false,
        keyword: null,
        isBonus: bonus,
        points: value,
        questionText: s.question ?? '',
    };
}

function buildCaesarLatex(s: IState): QuestionData {
    const pt = s.cipherString ?? '';
    const value = s.points ?? 100;
    const bonus = s.specialbonus ?? false;
    const ct = substitutionCipherText(getPrintHandler(s));
    const formatted = blockWrapVerb(ct.replace(/[^A-Z]/g, ''), 5);
    const q = buildQuestionIntro(value, bonus, s,
        `Decode this phrase that was encoded using the \\textbf{Caesar} cipher.`);
    const latex =
        `${q}\n` +
        `\n${centeredVerbatim(formatted)}\n\\vfill\n\\uplevel{\\hrulefill}`;
    return {
        latex,
        answer: keyAnswerText(pt),
        answerBold: false,
        keyword: null,
        isBonus: bonus,
        points: value,
        questionText: s.question ?? '',
    };
}

async function buildBaconianLatex(s: IState, qnum: number): Promise<QuestionData> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const st = s as any;
    const pt = s.cipherString ?? '';
    const value = s.points ?? 100;
    const bonus = s.specialbonus ?? false;
    const operation = (s.operation as string) ?? 'let4let';
    const crib: string = (st.crib ?? '') as string;

    const ptClean = pt.replace(/[^A-Za-z ]/g, '').toUpperCase();

    if (operation === 'words') {
        // Word Baconian — pull the encoded word list from the real encoder so
        // slot word choices and punctuation match the printed test.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const handler = getPrintHandler(s) as any;
        const encoded = handler.makeBaconianReplacement(handler.getEncodingString(), NOWRAP);
        // cipherword is one chosen word per plaintext letter; lines[].ciphertext
        // carries the assembled display text including punctuation separators.
        const words: string[] = (encoded.cipherword ?? []) as string[];
        const wordsText = wordWrapVerb(
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            encoded.lines.map((line: any) => line.ciphertext.join('').trim()).join(' '),
            58,
        );
        const cribClean = crib.replace(/[^A-Z]/g, '').toUpperCase();

        let fallback = `Decode this phrase that was encoded using the \\textbf{Baconian} cipher.`;
        if (cribClean && ptClean.includes(cribClean)) {
            const idx = ptClean.indexOf(cribClean);
            if (ptClean.startsWith(cribClean)) {
                fallback += ` You are told that the plaintext begins with ${ctf(cribClean)}.`;
            } else if (ptClean.endsWith(cribClean)) {
                fallback += ` You are told that the plaintext ends with ${ctf(cribClean)}.`;
            } else {
                const cribWords = words.slice(idx, idx + cribClean.length).join(' ').toUpperCase();
                fallback += ` You are told that the plaintext contains ${ctf(cribClean)}, encoding to ${ctf(cribWords)}.`;
            }
        }
        const q = buildQuestionIntro(value, bonus, s, fallback);
        const latex =
            q +
            `\n\n ${centeredVerbatim(wordsText, true, WORDS_BACON_SIZE)}\n${BACON_TABLE}\n\\vfill\n\\uplevel{\\hrulefill}`;
        return {
            latex,
            answer: keyAnswerText(pt),
            answerBold: false,
            keyword: null,
            isBonus: bonus,
            points: value,
            questionText: s.question ?? '',
        };
    }

    // Letter / Sequence Baconian — the A/B symbols are typeset directly when
    // they are plain text, otherwise each distinct symbol becomes a PNG.
    const { body, images } = await baconianSymbolBlock(s, qnum);
    const q = buildQuestionIntro(value, bonus, s,
        `Decode this phrase that was encoded using the \\textbf{Baconian} cipher.`);
    const latex =
        q +
        `\n\n ${body}\n\\vfill\n\\uplevel{\\hrulefill}`;
    return {
        latex,
        images,
        answer: keyAnswerText(pt),
        answerBold: false,
        keyword: null,
        isBonus: bonus,
        points: value,
        questionText: s.question ?? '',
    };
}

// ─── Baconian symbols ────────────────────────────────────────────────────────

/** Font size for Words Baconian ciphertext: its lines run longer than the
 *  other ciphers' 52 characters, so \Large Courier would overflow the page. */
const WORDS_BACON_SIZE = '\\fontsize{12.6}{15.5}\\selectfont';

/** Medium-weight Courier, used when the Baconian A/B sets distinguish bold
 *  from regular text (the bold \ctfont would erase that difference). */
const BACON_PLAIN_FONT = '\\fontencoding{T1}\\fontfamily{qcr}\\fontseries{m}\\selectfont';

/** Rich-text tags that map straight onto LaTeX text commands */
const BACON_TAG_COMMANDS: Record<string, string> = {
    b: '\\textbf',
    strong: '\\textbf',
    i: '\\textit',
    em: '\\textit',
    u: '\\underline',
    sup: '\\textsuperscript',
    sub: '\\textsubscript',
};

/**
 * Typeset one Baconian A/B symbol as LaTeX text, or return null when it needs
 * an image (non-ASCII characters such as emoji or combining marks, colors,
 * font changes, or other inline styling).
 */
function nativeBaconSymbol(pieces: SetPiece[]): string | null {
    let out = '';
    for (const piece of pieces) {
        if (!/^[\x20-\x7E]*$/.test(piece.text)) {
            return null;
        }
        // Brace punctuation so Courier ligatures (--, ``, !`) cannot form, and
        // keep spaces at full character width.
        let t = Array.from(piece.text)
            .map((c) => {
                if (c === ' ') return '~';
                if (/[A-Za-z0-9]/.test(c)) return c;
                const esc = latexEscape(c);
                return esc === c ? `{${c}}` : esc;
            })
            .join('');
        for (let i = piece.wrappers.length - 1; i >= 0; i--) {
            const wrapper = piece.wrappers[i];
            if (wrapper.className !== null || wrapper.style) {
                return null;
            }
            if (wrapper.tag === 'span') {
                continue;
            }
            const cmd = BACON_TAG_COMMANDS[wrapper.tag];
            if (cmd === undefined) {
                return null;
            }
            t = `${cmd}{${t}}`;
        }
        out += t;
    }
    return out;
}

/**
 * Build the ciphertext block for a letter-for-letter or sequence Baconian.
 * The symbol sequence comes from the encoder's own makeBaconianReplacement,
 * split into lines at the question's Line Width exactly like the printed test.
 *
 * When every distinct symbol is plain (optionally bold/italic/underlined)
 * ASCII text it is typeset in Courier.  Otherwise every distinct symbol is
 * rendered to a PNG with the encoder's bitmap renderer (the same one the
 * printed test uses), sharing one baseline frame so the images line up, and
 * placed with \includegraphics at the surrounding text size.
 */
async function baconianSymbolBlock(
    s: IState,
    qnum: number
): Promise<{ body: string; images: LatexImage[] }> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const handler = getPrintHandler(s) as any;
    // Serialized HTML per symbol (not bitmaps) so symbols can be compared
    handler.state.bitmap = false;
    if (!handler.state.zoom) {
        handler.state.zoom = 100;
    }
    const encoded = handler.makeBaconianReplacement(handler.getEncodingString(), handler.getEncodeWidth());
    const lines: string[][] = encoded.lines.map((line: { ciphertext: string[] }) => line.ciphertext);

    const distinct: string[] = [];
    const index = new Map<string, number>();
    for (const line of lines) {
        for (const sym of line) {
            if (!index.has(sym)) {
                index.set(sym, distinct.length);
                distinct.push(sym);
            }
        }
    }
    const pieces: SetPiece[][] = distinct.map((sym) => ([] as SetPiece[]).concat(...handler.parseSetItems(sym)));

    let symbols: Array<string | null> = pieces.map((p) => nativeBaconSymbol(p));
    const images: LatexImage[] = [];
    let font = '\\ctfont';
    if (symbols.some((sym) => sym === null)) {
        // Combining characters are drawn with the encoder's alternate font
        handler.getFontClass();
        await handler.ensureAltFontReady();
        handler.setupCanvas();
        const defaultSize = (16 * handler.state.zoom) / 100;
        const bitmaps: string[] = handler.buildSetBitmaps(pieces);
        symbols = bitmaps.map((img, i) => {
            const m =
                /src="data:image\/png;base64,([^"]+)"\s+width="([\d.]+)"\s+height="([\d.]+)"\s+style="vertical-align:\s*-?([\d.]+)px;?"/.exec(
                    img
                );
            if (!m) {
                return '?';
            }
            const path = `images/baconian-q${qnum}-${i + 1}.png`;
            images.push({ path, base64: m[1] });
            // Scale so the encoder's default font size equals 1em here
            const height = (Number(m[3]) / defaultSize).toFixed(3);
            const drop = (Number(m[4]) / defaultSize).toFixed(3);
            return `\\raisebox{-${drop}em}{\\includegraphics[height=${height}em]{${path}}}`;
        });
    } else if (pieces.some((p) => p.some((piece) => piece.wrappers.some((w) => w.tag === 'b' || w.tag === 'strong')))) {
        font = BACON_PLAIN_FONT;
    }

    // One tabular row per cipher line with room below each to write in the
    // decoded letters (about two blank lines, like the verbatim ciphertext;
    // \baselineskip is zero inside a tabular, hence em); adjustbox shrinks the
    // block if a line is too wide.
    const rows = lines.map((line) => line.map((sym) => symbols[index.get(sym) as number]).join('')).join('\\\\[3.6em]\n');
    const body =
        `\\par\\vspace{\\baselineskip}\n{\\Large${font}\n\\begin{center}\n` +
        `\\hspace*{-20pt}\\begin{adjustbox}{max width=\\linewidth}\n` +
        `\\begin{tabular}{@{}l@{}}\n${rows}\n\\end{tabular}\n\\end{adjustbox}\n\\end{center}}\n` +
        `\\par\\vspace{\\baselineskip}`;
    return { body, images };
}

function buildHillLatex(s: IState): QuestionData {
    const pt = s.cipherString ?? '';
    const keyword = (s.keyword ?? '').toUpperCase().replace(/[^A-Z]/g, '');
    const value = s.points ?? 100;
    const bonus = s.specialbonus ?? false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const handler = getPrintHandler(s) as any;
    const vals = handler.getValidKey(handler.state.keyword);
    const ct: string = vals ? handler.computeHill(vals) : '';
    const formatted = wordWrapVerb(ct.split('').join(' '), 72);

    let matrix = '';
    const z = keyword.split('').map((c) => c.charCodeAt(0) - 65);
    if (keyword.length === 4) {
        matrix =
            `\\[\n\\begin{pmatrix}${keyword[0]}&${keyword[1]}\\\\${keyword[2]}&${keyword[3]}\\end{pmatrix}` +
            ` = \\begin{pmatrix}${z[0]}&${z[1]}\\\\${z[2]}&${z[3]}\\end{pmatrix}\n\\]`;
    } else if (keyword.length === 9) {
        const invDet = (() => {
            const a = z[4] * z[8] - z[5] * z[7], b = -(z[3] * z[8] - z[5] * z[6]), cc = z[3] * z[7] - z[4] * z[6];
            const d = -(z[1] * z[8] - z[2] * z[7]), ee = z[0] * z[8] - z[2] * z[6], f = -(z[0] * z[7] - z[1] * z[6]);
            const g = z[1] * z[5] - z[2] * z[4], h = -(z[0] * z[5] - z[2] * z[3]), ii = z[0] * z[4] - z[1] * z[3];
            const det3 = ((a * z[0] + b * z[1] + cc * z[2]) % 26 + 26) % 26;
            // modular inverse of det mod 26
            let inv = 0;
            for (let k = 1; k < 26; k++) { if ((det3 * k) % 26 === 1) { inv = k; break; } }
            return [a, d, g, b, ee, h, cc, f, ii].map(x => ((x % 26 + 26) % 26 * inv) % 26);
        })();
        matrix =
            `\\begin{align*}\n\\begin{pmatrix}${keyword[0]}&${keyword[1]}&${keyword[2]}\\\\${keyword[3]}&${keyword[4]}&${keyword[5]}\\\\${keyword[6]}&${keyword[7]}&${keyword[8]}\\end{pmatrix}` +
            `=\\begin{pmatrix}${z[0]}&${z[1]}&${z[2]}\\\\${z[3]}&${z[4]}&${z[5]}\\\\${z[6]}&${z[7]}&${z[8]}\\end{pmatrix}` +
            `\\qquad\\begin{pmatrix}${z[0]}&${z[1]}&${z[2]}\\\\${z[3]}&${z[4]}&${z[5]}\\\\${z[6]}&${z[7]}&${z[8]}\\end{pmatrix}^{-1}` +
            `=\\begin{pmatrix}${invDet[0]}&${invDet[1]}&${invDet[2]}\\\\${invDet[3]}&${invDet[4]}&${invDet[5]}\\\\${invDet[6]}&${invDet[7]}&${invDet[8]}\\end{pmatrix}\n\\end{align*}`;
    }

    const q = buildQuestionIntro(value, bonus, s,
        `Decode this phrase that was encoded using the \\textbf{Hill} cipher and the encoding key ${ctf(keyword)}.`);
    const latex =
        `${q}\n` +
        `${matrix}\n\n ${centeredVerbatim(formatted)}\n\\vfill\n\\uplevel{\\hrulefill}`;
    return {
        latex,
        answer: keyAnswerText(pt),
        answerBold: false,
        keyword: null,
        isBonus: bonus,
        points: value,
        questionText: s.question ?? '',
    };
}

function buildNihilistLatex(s: IState): QuestionData {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const st = s as any;
    const pt = s.cipherString ?? '';
    const value = s.points ?? 100;
    const bonus = s.specialbonus ?? false;
    const keyword = (s.keyword ?? '').toUpperCase();
    const polybiusKey: string = st.polybiusKey ?? '';
    const bs: number = st.blocksize ?? 5;
    const crib: string = (st.crib ?? '').toUpperCase().replace(/[^A-Z]/g, '');
    const operation: string = st.operation ?? 'decode';

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const handler = getPrintHandler(s) as any;
    // genQuestion relies on load() having built the polybius map; build it here
    handler.polybiusMap = handler.buildPolybiusMap();
    const seqsets: string[][][] = handler.buildNihilistSequenceSets(pt, NOWRAP);
    // Row 0 holds the cipher tokens; non-letter characters pass through verbatim
    const encoded: number[] = [];
    for (const line of seqsets) {
        for (const tok of line[0]) {
            if (/^\d+$/.test(tok)) encoded.push(Number(tok));
        }
    }
    const y = formatNihilistOutput(encoded, bs, pt);
    const ptClean = pt.toUpperCase().replace(/[^A-Z]/g, '').replace(/J/g, 'I');

    let fallback: string;
    if (crib && ptClean.includes(crib)) {
        const idx = ptClean.indexOf(crib);
        if (ptClean.startsWith(crib)) {
            fallback = `Decode this phrase that was encoded using the \\textbf{Nihilist Substitution} cipher. ` +
                `You are told that the keyword used is between 3 and 7 letters long and the plaintext begins with ${ctf(crib)}.`;
        } else if (ptClean.endsWith(crib)) {
            fallback = `Decode this phrase that was encoded using the \\textbf{Nihilist Substitution} cipher. ` +
                `You are told that the keyword used is between 3 and 7 letters long and the plaintext ends with ${ctf(crib)}.`;
        } else {
            const units = encoded.slice(idx, idx + crib.length).join(' ');
            fallback = `Decode this phrase that was encoded using the \\textbf{Nihilist Substitution} cipher. ` +
                `You are told the ${ordinal(idx + 1)} through ${ordinal(idx + crib.length)} cipher units (${ctf(units)}) decode to be ${ctf(crib)}.`;
        }
    } else if (operation === 'decode') {
        fallback = `Decode this phrase that was encoded using the \\textbf{Nihilist Substitution} cipher ` +
            `with a keyword of ${ctf(keyword)} and a Polybius key of ${ctf(polybiusKey)}.`;
    } else {
        fallback = `Decode this phrase that was encoded using the \\textbf{Nihilist Substitution} cipher.`;
    }
    const q = buildQuestionIntro(value, bonus, s, fallback);

    const latex =
        q + `\n\n \\Large{\n\\begin{Verbatim}[formatcom=\\ctfont]\n${y}\n\n\\end{Verbatim}\n}\n${gridBeside(NIH_TABLE, y)}\n\\vfill\n\\uplevel{\\hrulefill}`;
    return {
        latex,
        answer: keyAnswerText(pt),
        answerBold: false,
        keyword: null,
        isBonus: bonus,
        points: value,
        questionText: s.question ?? '',
    };
}

function buildPortaLatex(s: IState): QuestionData {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const st = s as any;
    const pt = s.cipherString ?? '';
    const value = s.points ?? 100;
    const bonus = s.specialbonus ?? false;
    const keyword = (s.keyword ?? '').toUpperCase();
    const bs: number = st.blocksize ?? 5;
    const crib: string = (st.crib ?? '').toUpperCase().replace(/[^A-Z]/g, '');
    const operation: string = st.operation ?? 'decode';

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const handler = getPrintHandler(s) as any;
    const strings: string[][] = handler.buildReplacementVigenere(pt, s.keyword ?? '', NOWRAP);
    const ctStr = strings.map((r) => r[0]).join('').replace(/[^A-Z]/g, '');
    const out = formatPortaOutput(ctStr, bs, pt);
    const ptClean = pt.toUpperCase().replace(/[^A-Z]/g, '');

    let fallback: string;
    if (crib && ptClean.includes(crib)) {
        const idx = ptClean.indexOf(crib);
        if (ptClean.startsWith(crib)) {
            fallback = `Decode this phrase that was encoded using the \\textbf{Porta} cipher. ` +
                `You are told the plaintext begins with ${ctf(crib)}.`;
        } else if (ptClean.endsWith(crib)) {
            fallback = `Decode this phrase that was encoded using the \\textbf{Porta} cipher. ` +
                `You are told the plaintext ends with ${ctf(crib)}.`;
        } else {
            const ctChunk = ctStr.slice(idx, idx + crib.length);
            fallback = `Decode this phrase that was encoded using the \\textbf{Porta} cipher. ` +
                `You are told the ${ordinal(idx + 1)} through ${ordinal(idx + crib.length)} cipher characters (${ctf(ctChunk)}) decode to be ${ctf(crib)}.`;
        }
    } else if (operation === 'decode') {
        fallback = `Decode this phrase that was encoded using the \\textbf{Porta} cipher ` +
            `with a keyword of ${ctf(keyword)}.`;
    } else {
        fallback = `Decode this phrase that was encoded using the \\textbf{Porta} cipher.`;
    }
    const q = buildQuestionIntro(value, bonus, s, fallback);

    const latex = q + `\n\n${centeredVerbatim(out)}\n\\vfill\n\\uplevel{\\hrulefill}`;
    return {
        latex,
        answer: keyAnswerText(pt),
        answerBold: false,
        keyword: null,
        isBonus: bonus,
        points: value,
        questionText: s.question ?? '',
    };
}

function buildAffineLatex(s: IState): QuestionData {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const st = s as any;
    const pt = s.cipherString ?? '';
    const value = s.points ?? 100;
    const bonus = s.specialbonus ?? false;
    const a: number = st.a ?? 1;
    const b: number = st.b ?? 0;
    const bs: number = st.blocksize ?? 5;
    const crib: string = (st.crib ?? '').toUpperCase().replace(/[^A-Z]/g, '');
    const hint: string = st.hint ?? '';
    const operation: string = st.operation ?? 'decode';

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const handler = getPrintHandler(s) as any;
    handler.genAlphabet();
    const strings: string[][] = handler.buildReplacement(pt, NOWRAP);
    const ctStr = strings.map((r) => r[0]).join('').replace(/[^A-Z]/g, '');
    const out = bs === 0
        ? formatPortaOutput(ctStr, 0, pt)
        : blockWrapVerb(ctStr, bs);
    const ptClean = pt.toUpperCase().replace(/[^A-Z]/g, '');

    let fallback: string;
    if (crib) {
        let nhint: string;
        if (crib.length === 2) {
            const ctCrib = crib.split('').map((c: string) => handler.affinechar(c)).join('');
            nhint = `ciphertext ${ctf(ctCrib)} decodes to ${ctf(crib)}`;
        } else {
            nhint = `the plaintext contains ${ctf(crib)}`;
        }
        fallback = `Decode this phrase that was encoded using the \\textbf{Affine} cipher. ` +
            `You are told that ${nhint}.`;
    } else if (operation === 'decode') {
        fallback = `Decode this phrase that was encoded using the \\textbf{Affine} cipher ` +
            `with $\\textrm{a}=${a}$ and $\\textrm{b}=${b}$.`;
    } else {
        fallback = `Decode this phrase that was encoded using the \\textbf{Affine} cipher.`;
    }
    const q = buildQuestionIntro(value, bonus, s, fallback);

    const latex = q + `\n\n${centeredVerbatim(out)}\n\\vfill\n\\uplevel{\\hrulefill}`;
    return {
        latex,
        answer: keyAnswerText(pt),
        answerBold: false,
        keyword: null,
        isBonus: bonus,
        points: value,
        questionText: s.question ?? '',
    };
}

function buildFracMorseLatex(s: IState): QuestionData {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const st = s as any;
    const pt = s.cipherString ?? '';
    const value = s.points ?? 100;
    const bonus = s.specialbonus ?? false;
    const crib: string = (st.crib ?? '').replace(/[^\w]/g, '').toUpperCase();
    const hint: string = st.hint ?? '';
    const hintType: string = st.hintType ?? 'None';

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const handler = getPrintHandler(s) as any;
    // setUIDefaults (skipped by restore(state, true)) normally widens the charset
    // to include digits; match it so quotes with numbers encode identically.
    handler.setCharset('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789');
    // Row 0 is the cipher line with each letter as " X " (3 chars); the handler
    // splits rows at word boundaries within maxEncodeWidth just like the PDF.
    const strings: string[][] = handler.makeReplacement(pt, handler.maxEncodeWidth);
    // test.tex rows carry one extra leading/trailing space vs the handler's format
    const display = strings.map((r) => ' ' + r[0] + ' ').join('\n\n\n');

    const ptClean = pt.replace(/[^\w]/g, '').toUpperCase();

    // Extra hint text (e.g. "G = -$\,$-$\,$-") is appended after the crib sentence
    const hintSuffix = hint ? ` ${hint}` : '';
    let fallback: string;
    if (crib && ptClean.includes(crib)) {
        if (ptClean.startsWith(crib)) {
            fallback = `Decode this phrase that was encoded using the \\textbf{Fractionated Morse} cipher. ` +
                `You are told the plaintext begins with ${ctf(crib)}.${hintSuffix}`;
        } else if (ptClean.endsWith(crib)) {
            fallback = `Decode this phrase that was encoded using the \\textbf{Fractionated Morse} cipher. ` +
                `You are told the plaintext ends with ${ctf(crib)}.${hintSuffix}`;
        } else {
            fallback = `Decode this phrase that was encoded using the \\textbf{Fractionated Morse} cipher. ` +
                `You are told the plaintext contains ${ctf(crib)}.${hintSuffix}`;
        }
    } else if (hint) {
        fallback = `Decode this phrase that was encoded using the \\textbf{Fractionated Morse} cipher. ${hint}`;
    } else {
        fallback = `Decode this phrase that was encoded using the \\textbf{Fractionated Morse} cipher.`;
    }
    const q = buildQuestionIntro(value, bonus, s, fallback);

    const latex =
        q + `\n\n ${centeredVerbatim(display)}\n${FRAC_TABLE}\n\\vfill\n\\uplevel{\\hrulefill}`;
    return {
        latex,
        answer: keyAnswerText(pt),
        answerBold: false,
        keyword: null,
        isBonus: bonus,
        points: value,
        questionText: s.question ?? '',
    };
}

function buildCheckerboardLatex(s: IState): QuestionData {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const st = s as any;
    const pt = s.cipherString ?? '';
    const value = s.points ?? 100;
    const bonus = s.specialbonus ?? false;
    const polyKey: string = st.polybiusKey ?? '';
    const bs: number = st.blocksize ?? 5;
    const crib: string = (st.crib ?? '').toUpperCase().replace(/[^A-Z]/g, '');
    const hint: string = (st.hint ?? '').toUpperCase().replace(/[^A-Z]/g, '');
    const operation: string = st.operation ?? 'decode';

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const handler = getPrintHandler(s) as any;
    const pbMap = handler.buildPolybiusMap();
    handler.polybiusMap = pbMap;
    const seqsets: string[][][] = handler.buildCheckerboardSequenceSets(pt, NOWRAP, 11, pbMap);
    // Row 0 holds the two-letter cipher pairs; non-letters pass through verbatim
    const pairs: string[] = [];
    for (const line of seqsets) {
        for (const tok of line[0]) {
            if (/^[A-Z]{2}$/.test(tok)) pairs.push(tok);
        }
    }
    const out = formatCheckerboardOutput(pairs, bs, pt);
    const ptClean = pt.toUpperCase().replace(/[^A-Z]/g, '').replace(/J/g, 'I');
    const cribTarget = crib || hint;

    let fallback: string;
    if (cribTarget && ptClean.includes(cribTarget)) {
        const idx = ptClean.indexOf(cribTarget);
        let c: string;
        if (ptClean.startsWith(cribTarget)) {
            c = `the plaintext begins with ${ctf(cribTarget)}`;
        } else if (ptClean.endsWith(cribTarget)) {
            c = `the plaintext ends with ${ctf(cribTarget)}`;
        } else {
            const cribPairs = pairs.slice(idx, idx + cribTarget.length).join(' ');
            c = `characters ${idx + 1}-${idx + cribTarget.length} (${ctf(cribPairs)}) decode to ${ctf(cribTarget)}`;
        }
        fallback = `Decode this phrase that was encoded using the \\textbf{Checkerboard} cipher. ` +
            `You are told that ${c}.`;
    } else {
        fallback = `Decode this phrase that was encoded using the \\textbf{Checkerboard} cipher ` +
            `with a Polybius key of ${ctf(polyKey)}.`;
    }
    const q = buildQuestionIntro(value, bonus, s, fallback);

    const latex =
        q + `\n\n \\Large{\n\\begin{Verbatim}[formatcom=\\ctfont]\n${out}\n\n\\end{Verbatim}\n}\n${gridBeside(CB_TABLE, out)}\n\\vfill\n\\uplevel{\\hrulefill}`;
    return {
        latex,
        answer: keyAnswerText(pt),
        answerBold: false,
        keyword: null,
        isBonus: bonus,
        points: value,
        questionText: s.question ?? '',
    };
}

function buildHomophonicLatex(s: IState): QuestionData {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const st = s as any;
    const pt = s.cipherString ?? '';
    const value = s.points ?? 100;
    const bonus = s.specialbonus ?? false;
    const keyword = (s.keyword ?? '').toUpperCase().replace(/[^A-Z]/g, '').replace(/J/g, 'I').slice(0, 4);
    const bs: number = st.blocksize ?? -1;
    const crib: string = (st.crib ?? '').toUpperCase().replace(/[^A-Z]/g, '').replace(/J/g, 'I');
    const hint: string = st.hint ?? '';
    const hintType: string = st.hintType ?? 'None';

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const handler = getPrintHandler(s) as any;
    const strings: Array<[string[], string[]]> = handler.buildReplacementHomophonic(pt, NOWRAP);
    // Index 0 holds the numeric cipher tokens; plainCt100 maps '100' → '00'
    // and 7 → '07' the same way the printed test displays it.
    const encoded: string[] = [];
    for (const strset of strings) {
        for (const tok of strset[0]) {
            if (/^\d+$/.test(tok)) encoded.push(handler.plainCt100(tok));
        }
    }
    const out = formatHomophonicOutput(encoded, bs, pt);
    const ptClean = pt.toUpperCase().replace(/[^A-Z]/g, '').replace(/J/g, 'I');

    let fallback: string;
    if (crib && ptClean.includes(crib)) {
        const idx = ptClean.indexOf(crib);
        const ctChunk = encoded.slice(idx, idx + crib.length).join(' ');
        if (ptClean.startsWith(crib)) {
            fallback = `Decode this phrase that was encoded using the \\textbf{Homophonic} cipher. ` +
                `You are told that the keyword used is 4 letters long and the plaintext begins with ${ctf(crib)}.`;
        } else if (ptClean.endsWith(crib)) {
            fallback = `Decode this phrase that was encoded using the \\textbf{Homophonic} cipher. ` +
                `You are told that the keyword used is 4 letters long and the plaintext ends with ${ctf(crib)}.`;
        } else {
            fallback = `Decode this phrase that was encoded using the \\textbf{Homophonic} cipher. ` +
                `You are told that the keyword used is 4 letters long and the ${ordinal(idx + 1)} through ${ordinal(idx + crib.length)} cipher units (${ctf(ctChunk)}) decode to be ${ctf(crib)}.`;
        }
    } else if (hintType !== 'None' && hint) {
        if (hintType === 'Subject') {
            fallback = `Decode this phrase that was encoded using the \\textbf{Homophonic} cipher ` +
                `with a keyword of ${ctf(keyword)} about ${hint}.`;
        } else {
            fallback = `Decode this phrase that was encoded using the \\textbf{Homophonic} cipher ` +
                `with a keyword of ${ctf(keyword)}. You are told that \\textbf{${hint}}.`;
        }
    } else {
        fallback = `Decode this phrase that was encoded using the \\textbf{Homophonic} cipher ` +
            `with a keyword of ${ctf(keyword)}.`;
    }
    const q = buildQuestionIntro(value, bonus, s, fallback);

    const latex =
        q + `\n\n \\Large{\n\\begin{Verbatim}[formatcom=\\ctfont]\n${out}\n\n\\end{Verbatim}\n}\n` +
        `${crib && ptClean.includes(crib) ? HOM_LETTER_TABLE : HOM_NUM_TABLE}\\vfill\n\\uplevel{\\hrulefill}`;
    return {
        latex,
        answer: keyAnswerText(pt),
        answerBold: false,
        keyword: null,
        isBonus: bonus,
        points: value,
        questionText: s.question ?? '',
    };
}

function buildColumnarLatex(s: IState): QuestionData {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const st = s as any;
    const pt = s.cipherString ?? '';
    const value = s.points ?? 100;
    const bonus = s.specialbonus ?? false;
    const crib: string = (st.crib ?? '').toUpperCase().replace(/[^A-Z]/g, '');

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const handler = getPrintHandler(s) as any;
    const ct: string = handler.getEncodedText();
    const formatted = blockWrapVerb(ct, 5);

    const colFallback =
        `Decode this phrase that was encoded using the \\textbf{Complete Columnar} cipher. ` +
        (crib ? `You are told that the plaintext contains ${ctf(crib)}.` : '');
    const q = buildQuestionIntro(value, bonus, s, colFallback);

    const latex = q + `\n\n ${centeredVerbatim(formatted)}\n\\vfill\n\\uplevel{\\hrulefill}`;
    return {
        latex,
        answer: keyAnswerText(pt),
        answerBold: false,
        keyword: null,
        isBonus: bonus,
        points: value,
        questionText: s.question ?? '',
    };
}

// ─── Cryptarithm ──────────────────────────────────────────────────────────────
function renderCryptarithmWork(parsed: cryptarithmParsed): string {
    const items = parsed.lineitems;
    let width = 0;
    let isRoot = false;
    for (const item of items) {
        width = Math.max(width, item.content.length);
        if (item.prefix === '2' || item.prefix === '3') {
            isRoot = true;
        }
    }
    // Roots put a 'v' gutter in front of the radicand; division embeds the
    // divisor in the dividend line ("IN)CLOCKS") so it needs no gutter
    const gutter = isRoot ? 2 : 0;
    const lines: string[] = [];
    let prev = '';
    for (const item of items) {
        const padded = ' '.repeat(width - item.content.length) + item.content;
        if (item.class === 'ovl') {
            if (isRoot) {
                lines.push(' '.repeat(gutter) + '-'.repeat(width));
            } else {
                // Dash the extent of the subtrahend on the previous line
                const start = prev.length - prev.trimStart().length;
                const len = prev.trimEnd().length - start;
                lines.push(' '.repeat(gutter + start) + '-'.repeat(Math.max(len, 1)));
            }
        } else {
            const paren = item.content.indexOf(')');
            if (paren >= 0) {
                // Division bar between the quotient and the dividend line
                lines.push(' '.repeat(gutter + paren + 1) + '-'.repeat(item.content.length - paren - 1));
            }
        }
        let line: string;
        if (item.prefix === '2' || item.prefix === '3') {
            line = 'v ' + padded;
        } else {
            line = ' '.repeat(gutter) + padded;
        }
        lines.push(line.replace(/\s+$/, ''));
        prev = padded;
    }
    return lines.join('\n');
}

/**
 * Render a multiplication cryptarithm as hand-written work:
 *   SLEEP*BED=RLPOVD+RBDBRR+OPLCS=COVERED  →
 *       SLEEP
 *   x     BED
 *   ---------
 *      RLPOVD
 *     RBDBRR
 *    OPLCS
 *   ---------
 *     COVERED
 * Partial-product lineitems come pre-padded on the right (one column per digit
 * of the multiplier already consumed), so right-alignment produces the stagger.
 */
function renderMultiplicationWork(parsed: cryptarithmParsed): string {
    const items = parsed.lineitems;
    let width = 0;
    for (const item of items) {
        width = Math.max(width, item.content.length);
    }
    // Leading column for the 'x' operator, matching the addition layout
    const totalWidth = width + 2;
    const lines: string[] = [];
    for (const item of items) {
        if (item.class === 'ovl') {
            lines.push('-'.repeat(totalWidth));
        }
        const op = item.prefix === '*' ? 'x' : ' ';
        const line = op + ' '.repeat(totalWidth - 1 - item.content.length) + item.content;
        lines.push(line.replace(/\s+$/, ''));
    }
    return lines.join('\n');
}

/**
 * Format a cryptarithm equation string into the multi-line verbatim display used in test.tex.
 *
 * For addition/subtraction:
 *   BLUE+BERRY=LINEAR  →
 *        BLUE
 *   +   BERRY
 *   ---------
 *      LINEAR
 *
 * Division (with or without the -product=remainder worked steps) and square/
 * cube roots are parsed with parseCryptarithm and rendered from its lineitems.
 */
function formatCryptarithmEquation(eq: string, mapping: Record<string, number>): string {
    // Normalize the legacy ACA square root wording so the parser sees it
    const raw = eq.replace(/gives\s*root/gi, ' gives root ');
    const upper = eq.toUpperCase().replace(/\s/g, '');

    // Detect primary operation
    const hasDiv = raw.includes('/') || raw.includes('\xf7');
    const hasRoot = /[√∛]|gives root/.test(raw);
    const hasMul = upper.includes('*');

    if (hasDiv || hasRoot) {
        const parsed = parseCryptarithm(raw, 10);
        if (parsed.lineitems.length > 1) {
            return renderCryptarithmWork(parsed);
        }
        return upper;
    }

    if (hasMul) {
        // Multiplication: parse so any worked partial products
        // (A*B=P1+P2+P3=C) come out staggered like hand-written work
        const parsed = parseCryptarithm(raw, 10);
        if (parsed.lineitems.length > 1) {
            return renderMultiplicationWork(parsed);
        }
        return upper;
    }

    // Addition / Subtraction: parse LHS and RHS of the '=' sign
    const eqIdx = upper.indexOf('=');
    if (eqIdx < 0) return upper;
    const lhs = upper.slice(0, eqIdx);
    const rhs = upper.slice(eqIdx + 1).split(';')[0]; // ignore any secondary equations

    // Split LHS by + or - keeping the operator attached to the following token
    const parts: Array<{ op: string; word: string }> = [];
    const tokens = lhs.split(/(?=[+\-])/);
    for (const token of tokens) {
        if (!token) continue;
        const op = token[0] === '+' || token[0] === '-' ? token[0] : '';
        const word = op ? token.slice(1) : token;
        if (word) parts.push({ op, word });
    }

    const allWords = [...parts.map((p) => p.word), rhs];
    const maxLen = Math.max(...allWords.map((w) => w.length));
    const totalWidth = maxLen + 3;

    const lines: string[] = [];
    for (const { op, word } of parts) {
        if (!op) {
            lines.push(' '.repeat(totalWidth - word.length) + word);
        } else {
            lines.push(op + ' '.repeat(totalWidth - 1 - word.length) + word);
        }
    }
    lines.push('-'.repeat(totalWidth));
    lines.push(' '.repeat(totalWidth - rhs.length) + rhs);
    return lines.join('\n');
}

/**
 * Letter-by-digit working grid for a cryptarithm: a header row of the digits
 * and one bold row label per letter, with empty cells to cross out in.
 */
function cryptarithmGrid(letters: string[], base: number): string {
    const header =
        '\\multicolumn{1}{c}{}' +
        Array.from({ length: base }, (_, d) => `&\\multicolumn{1}{c}{\\textbf{${d}}}`).join('') +
        '\\\\\n';
    const rows = letters
        .map((l) => `${l}${'&'.repeat(base)}\\\\\n\\cline{2-${base + 1}}\n`)
        .join('');
    return (
        '{\\normalsize\\setlength{\\tabcolsep}{0pt}\\renewcommand{\\arraystretch}{1}%\n' +
        `\\begin{tabular}[t]{>{\\bfseries\\rule[-0.2cm]{0pt}{0.6cm}}C{0.5cm}|*{${base}}{C{0.5cm}|}}\n` +
        header +
        `\\cline{2-${base + 1}}\n` +
        rows +
        '\\end{tabular}}'
    );
}

function buildCryptarithmLatex(s: IState): QuestionData {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const st = s as any;
    const value = s.points ?? 100;
    const bonus = s.specialbonus ?? false;

    // cipherString holds the equation (e.g. ANGER+ALONG=INTUIT)
    const problemText = (s.cipherString ?? '').toUpperCase().replace(/\s/g, '');

    // soltext holds the word(s) the student decodes (e.g. "ANGER ALONG")
    const soltext: string = (st.soltext ?? '').toUpperCase().trim();

    // mapping holds the solved letter→digit assignments (e.g. {A:2, N:5, ...})
    const mapping: Record<string, number> = st.mapping ?? {};

    // Compute the numeric solution string from soltext + mapping (mirrors getSolValues())
    let solValues = '';
    let lastChar = ' ';
    for (const c of soltext) {
        const v = mapping[c];
        if (v !== undefined) {
            solValues += String(v);
            lastChar = 'X';
        } else if (c === ' ' && lastChar !== ' ') {
            solValues += ' ';
            lastChar = ' ';
        }
    }
    solValues = solValues.trim();

    // Build the question prompt: each space-separated solution word wrapped in its own
    // $...$ block so LaTeX spaces render correctly between the words.
    const mathNums = solValues
        ? solValues.split(' ').filter(Boolean).map((w) => `$${w}$`).join(' ')
        : (soltext || problemText);

    // Determine operation label for the verbatim header
    const upper = problemText.toUpperCase();
    let opLabel = 'Addition';
    // ACA "gives root" syntax has no ∛; cube roots are marked by quote groups of three
    const radicand = upper.split('GIVESROOT')[0];
    if (upper.includes('∛') || (upper.includes('GIVESROOT') && /'[A-Z]{3}('|$)/.test(radicand))) opLabel = 'Cube Root'; //∛
    else if (upper.includes('√') || upper.includes('GIVESROOT')) opLabel = 'Square Root'; //√
    else if (upper.includes('/') || upper.includes('\xf7')) opLabel = 'Division'; //÷
    else if (upper.includes('*')) opLabel = 'Multiplication';

    // Format the multi-line equation display
    const equationLines = formatCryptarithmEquation(problemText, mapping);
    // Letters to solve for, alphabetized, one row each in the working grid
    // (the ACA "gives root" wording is not part of the puzzle).
    const letters = Array.from(new Set(upper.replace(/GIVESROOT/g, '').replace(/[^A-Z]/g, ''))).sort();

    const cryptFallback =
        `Solve this \\textbf{cryptarithm} for ${mathNums}. ` +
        `Write out your final answer and $\\boxed{\\text{box}}$ it.`;
    const q = buildQuestionIntro(value, bonus, s, cryptFallback);

    // Equation on the left; the base/answer header and the letter-by-digit
    // working grid on the right.  Narrow equations are nudged in from the
    // margin; wide ones (long multiplication/division work) use the full
    // left column.
    const eqWidth = Math.max(...equationLines.split('\n').map((l) => l.length));
    const eqIndent = eqWidth <= 20 ? '\\hspace*{1cm}' : '';
    // The right column holds about 28 \Large Courier characters; step the
    // header down a size or two for long answers so it stays in the column.
    const answerLine = `Answer: ${solValues || soltext || problemText}`;
    const headerWidth = Math.max(answerLine.length, `Base 10 ${opLabel}`.length);
    const headerSize = headerWidth <= 28 ? '\\Large' : headerWidth <= 34 ? '\\large' : '\\normalsize';
    const latex =
        `${q}\n\\parskip 1cm\n\n\\par\\vspace{\\baselineskip}\n` +
        `\\noindent\\begin{minipage}[t]{0.45\\linewidth}\n` +
        `${eqIndent}{\\Large\\begin{BVerbatim}[formatcom=\\ctfont,baseline=t]\n${equationLines}\n\\end{BVerbatim}\n}\n` +
        `\\end{minipage}\\hfill\n` +
        `\\begin{minipage}[t]{0.53\\linewidth}\n\\centering\n` +
        `{${headerSize}\\begin{BVerbatim}[formatcom=\\ctfont,baseline=t]\n` +
        `Base 10 ${opLabel}\n${answerLine}\n\\end{BVerbatim}\n}\n\n` +
        `\\vspace{1cm}\n${cryptarithmGrid(letters, 10)}\n` +
        `\\end{minipage}\n\\par\\vspace{\\baselineskip}\n\\vfill\n\\uplevel{\\hrulefill}`;

    // Answer key shows the decoded solution text in bold (via the keyword slot),
    // followed by the digit values it decodes from; if not solved, fall back to
    // the equation itself.
    const answer = solValues || problemText;

    return {
        latex,
        answer,
        answerBold: false,
        keyword: soltext || null,
        isBonus: bonus,
        points: value,
        questionText: s.question ?? '',
    };
}

// ─── Dispatch: state → QuestionData ───────────────────────────────────────────

async function stateToQuestionData(s: IState, qnum: number): Promise<QuestionData | null> {
    try {
        switch (s.cipherType) {
            case ICipherType.Aristocrat:
            case ICipherType.Patristocrat:
            case ICipherType.Xenocrypt:
                return buildAristocratLatex(s);
            case ICipherType.Atbash:
                return buildAtbashLatex(s);
            case ICipherType.Caesar:
                return buildCaesarLatex(s);
            case ICipherType.Baconian:
                return await buildBaconianLatex(s, qnum);
            case ICipherType.Hill:
                return buildHillLatex(s);
            case ICipherType.NihilistSubstitution:
                return buildNihilistLatex(s);
            case ICipherType.Porta:
                return buildPortaLatex(s);
            case ICipherType.Affine:
                return buildAffineLatex(s);
            case ICipherType.FractionatedMorse:
                return buildFracMorseLatex(s);
            case ICipherType.Checkerboard:
                return buildCheckerboardLatex(s);
            case ICipherType.Homophonic:
                return buildHomophonicLatex(s);
            case ICipherType.CompleteColumnar:
                return buildColumnarLatex(s);
            case ICipherType.Cryptarithm:
                return buildCryptarithmLatex(s);
            default:
                return null;
        }
    } catch (err) {
        const value = s.points ?? 100;
        return {
            latex:
                `\\normalsize \\question[${value}] [LaTeX generation error: ${latexEscape(String(err))}]\n\\vfill\n\\uplevel{\\hrulefill}\n`,
            answer: '???',
            answerBold: false,
            keyword: null,
            isBonus: s.specialbonus ?? false,
            points: value,
            questionText: '',
        };
    }
}

// ─── Answer key line ──────────────────────────────────────────────────────────

function makeAnswerLine(
    qNum: number,
    answer: string,
    bold: boolean,
    keyword: string | null,
    value: number,
    bonus: boolean,
): string {
    const pts = value ? `(${value} pts.) ` : '';
    const star = bonus ? '$\\bigstar$ ' : '';
    if (keyword) {
        return `\\question ${pts}${star}\\textbf{${latexEscape(keyword)}}: ${latexEscape(answer)}\n`;
    }
    if (bold) {
        return `\\question ${pts}${star}\\textbf{${latexEscape(answer)}}\n`;
    }
    return `\\question ${pts}${star}${latexEscape(answer)}\n`;
}

// ─── Document builder ─────────────────────────────────────────────────────────

function divisionLabel(testtype: ITestType | string): string {
    const map: Record<string, string> = {
        cregional: 'C', cstate: 'C',
        bregional: 'B', bstate: 'B',
        aregional: 'A', astate: 'A',
    };
    return map[testtype as string] ?? '';
}

function buildLatex(
    test: ITest,
    questions: QuestionData[],
    tqState: IState | null,
    isKey: boolean,
): string {
    // Timed question ciphertext + frequency table data
    let tqcipher = '';
    let tqFreqRow = '&'.repeat(25); // 26 empty cells
    let tqAnswer = '';
    // The question text the author wrote for the timed question; the
    // raise-your-hand instruction is appended to it below.
    let tqIntro = 'Solve this \\textbf{Aristocrat}.';
    if (tqState) {
        const tqCt = substitutionCipherText(getPrintHandler(tqState));
        tqcipher = wordWrapVerb(tqCt, 52);
        const tqLetters = tqCt.replace(/[^A-Z]/g, '');
        tqFreqRow = Array.from({ length: 26 }, (_, i) =>
            String(tqLetters.split('').filter((c) => c.charCodeAt(0) === 65 + i).length),
        ).join('&');
        tqAnswer = latexEscape(keyAnswerText(tqState.cipherString ?? ''));
        const bolded = tqState.question ? applyQuestionBolding(tqState.question, tqState) : '';
        if (bolded) {
            tqIntro = /[.!?]$/.test(bolded) ? bolded : `${bolded}.`;
        }
    }

    if (isKey) {
        // ── KEY — exact copy of key.tex structure ─────────────────────────────
        const answerLines = questions.map((q, i) =>
            makeAnswerLine(i + 1, q.answer, q.answerBold, q.keyword, q.points, q.isBonus),
        );

        return `\\usepackage{globalvals}
\\documentclass[addpoints]{exam}
\\usepackage[english]{babel}
\\usepackage[utf8]{inputenc}
\\usepackage{amsmath,amsfonts,amssymb}
\\usepackage{enumitem}
\\usepackage{media9,graphicx}
\\usepackage{microtype}
\\usepackage{pgfplots}
\\pgfplotsset{compat=1.8}
\\usepackage{tikz}
\\usepackage{graphics}
\\usepackage{amssymb}
\\usepackage{fancyhdr}
\\usepackage{pst-all}
\\usepackage[margin=.7in]{geometry}
\\usepackage{parskip}
\\usepackage{tabu}
\\usepackage{multicol}
\\usepackage{wrapfig}
\\usepackage{tikzsymbols}
\\usepackage{hyperref}
\\usepackage{titlesec}
\\usepackage{blindtext}
\\usepackage{enumerate}
\\usepackage{musicography}
\\usepackage{comment}
\\usepackage{wasysym}
\\usepackage{emoji}
\\usepackage[nodisplayskipstretch]{setspace}
\\include{EDIT_DEFINITIONS}
%%% UNCOMMENT BELOW IF YOU WANT TO SHOW SOLUTIONS %%%
%\\printanswers

\\numberwithin{figure}{section}
\\numberwithin{equation}{section}

\\titleformat{\\section}
  {\\normalfont\\sffamily\\Large\\bfseries}
  {\\thesection}{1em}{}
  
\\titleformat{\\subsection}
  {\\normalfont\\sffamily\\Large\\bfseries}
  {\\thesubsection}{1em}{}
  
\\renewcommand{\\questionshook}{%
    \\setlength{\\leftmargin}{20pt}%
}

\\renewcommand{\\choiceshook}{%
    \\setlength{\\leftmargin}{30pt}%
}

\\hypersetup{
    colorlinks=true,
    linkcolor=teal,
    filecolor=teal,      
    urlcolor=teal,
}

\\setlength{\\parindent}{0.0in}
\\setlength{\\parskip}{2mm}
\\setlength{\\columnsep}{1cm}

\\renewcommand{\\thesubsection}{\\thesection.\\alph{subsection}}
\\bonuspointpoints{bonus point}{bonus points}

%%% MACROS %%%
\\newcommand\\dx{\\, \\mathrm{d}x}
\\newcommand\\dt{\\, \\mathrm{d}t}
\\newcommand\\du{\\, \\mathrm{d}u}
\\newcommand\\RR{\\mathbb{R}}
\\newcommand\\RRp{\\mathbb{R}_{>0}}
\\newcommand\\NN{\\mathbb{N}}
\\newcommand\\ZZ{\\mathbb{Z}}
\\newcommand\\QQ{\\mathbb{Q}}
\\newcommand\\CC{\\mathbb{C}}
\\newcommand\\sequ{a_1,a_2,\\dots,a_n}
\\newcommand\\degr{^\\circ}
\\newcommand\\defeq{\\vcentcolon=}
\\newcommand{\\eps}{\\varepsilon}
\\newcommand\\tline[2]{$\\underset{\\text{#1}}{\\text{\\underline{\\hspace{#2}}}}$}

\\title{\\textbf{Codebusters \\division{} KEY}}
\\author{\\textbf{\\tournament}}
\\date{\\compdate}

\\begin{document}
\\sffamily
\\vspace*{2cm}
\\begin{center}
    {\\Huge \\textbf{Codebusters~\\division~KEY}} \\\\ \\vspace{0.4cm}
    {\\LARGE \\tournament} \\\\ \\vspace{0.4cm}
    {\\LARGE \\compdate}
\\end{center}
%%% Cover image: set \\covername in EDIT_DEFINITIONS.tex. Skipped until the file is uploaded. %%%
\\IfFileExists{\\covername}{%
\\begin{figure}[h]
    \\centering
    \\includegraphics[height=\\keycoversize]{\\covername}
\\end{figure}}{}

\\vspace{2cm}

\\begin{center}
\\begin{tabular}{c}
     \\textbf{Written By:} \\\\
     \\hline \\\\
     \\writers \\\\ % <---- EDIT ME
\\end{tabular}
\\end{center}

\\newpage

%%% EDIT THE STUFF IN BRACKETS BELOW %%%
\\pagestyle{fancy}
\\fancyfoot{}
\\fancyhead{}
\\fancyfoot[R]{Page \\thepage}
\\fancyhead[L]{\\sffamily\\textbf{Codebusters \\division}} % <---- EDIT ME
\\fancyhead[C]{\\sffamily\\textbf{KEY}} % <---- EDIT ME
\\fancyhead[R]{\\sffamily \\textbf{\\tournament}} % <---- EDIT ME

\\textbf{Timed Question:} ${tqAnswer}
%%% PASTE THE OUTPUT OF THE KEY FILE INSIDE
\\begin{questions}
${answerLines.join('')}
\\end{questions}


\\end{document}
`;
    }

    // ── TEST — exact copy of test.tex structure ───────────────────────────────
    return `\\documentclass[addpoints]{exam}
\\usepackage[english]{babel}
\\usepackage[utf8]{inputenc}
\\usepackage{amsmath,amsfonts,amssymb}
\\usepackage{enumitem}
\\usepackage{media9,graphicx}
\\usepackage{microtype}
\\usepackage{pgfplots}
\\pgfplotsset{compat=1.8}
\\usepackage{tikz}
\\usepackage{graphics}
\\usepackage{amssymb}
\\usepackage{fancyhdr}
\\usepackage{pst-all}
\\usepackage[margin=.7in]{geometry}
\\usepackage{parskip}
\\usepackage{tabu}
\\usepackage{multicol}
\\usepackage{wrapfig}
\\usepackage{tikzsymbols}
\\usepackage{hyperref}
\\usepackage{titlesec}
\\usepackage{blindtext}
\\usepackage{enumerate}
\\usepackage{musicography}
\\usepackage{comment}
\\usepackage{wasysym}
\\usepackage{fancyvrb}
% Bold Courier (TeX Gyre Cursor) for the ciphertext blocks, worksheet tables
% and inline cribs/keywords.
\\newcommand{\\ctfont}{\\fontencoding{T1}\\fontfamily{qcr}\\fontseries{b}\\selectfont}
\\usepackage[nodisplayskipstretch]{setspace}
\\usepackage{lastpage}
\\usepackage[table]{xcolor}
\\usepackage[T1]{fontenc}
\\usepackage{tgcursor}
\\DeclareFontShape{T1}{cmss}{b}{n}{<->ssub*cmss/bx/n}{}
\\DeclareFontShape{T1}{cmss}{b}{it}{<->ssub*cmss/bx/it}{}
\\usepackage{bm}
\\usepackage{adjustbox}
\\include{EDIT_DEFINITIONS}
%%% UNCOMMENT BELOW IF YOU WANT TO SHOW SOLUTIONS %%%
%\\printanswers

\\numberwithin{figure}{section}
\\numberwithin{equation}{section}

\\titleformat{\\section}
  {\\normalfont\\sffamily\\Large\\bfseries}
  {\\thesection}{1em}{}
  
\\titleformat{\\subsection}
  {\\normalfont\\sffamily\\Large\\bfseries}
  {\\thesubsection}{1em}{}
  
\\renewcommand{\\questionshook}{%
    \\setlength{\\leftmargin}{20pt}%
}

\\renewcommand{\\choiceshook}{%
    \\setlength{\\leftmargin}{30pt}%
}

\\hypersetup{
    colorlinks=true,
    linkcolor=teal,
    filecolor=teal,      
    urlcolor=teal,
}

\\setlength{\\parindent}{0.0in}
\\setlength{\\parskip}{2mm}
\\setlength{\\columnsep}{1cm}

\\renewcommand{\\thesubsection}{\\thesection.\\alph{subsection}}
\\bonuspointpoints{bonus point}{bonus points}

%%% MACROS %%%
\\newcommand\\dx{\\, \\mathrm{d}x}
\\newcommand\\dt{\\, \\mathrm{d}t}
\\newcommand\\du{\\, \\mathrm{d}u}
\\newcommand\\RR{\\mathbb{R}}
\\newcommand\\RRp{\\mathbb{R}_{>0}}
\\newcommand\\NN{\\mathbb{N}}
\\newcommand\\ZZ{\\mathbb{Z}}
\\newcommand\\QQ{\\mathbb{Q}}
\\newcommand\\CC{\\mathbb{C}}
\\newcommand\\sequ{a_1,a_2,\\dots,a_n}
\\newcommand\\degr{^\\circ}
\\newcommand\\defeq{\\vcentcolon=}
\\newcommand{\\eps}{\\varepsilon}
\\newcommand\\tline[2]{$\\underset{\\text{#1}}{\\text{\\underline{\\hspace{#2}}}}$}
\\newcolumntype{C}[1]{>{\\centering\\arraybackslash}p{#1}} % Define a new column type 'C' for centered fixed-width columns
\\newcommand{\\kbox}{{\\setlength{\\fboxsep}{0pt}\\framebox[0.5cm]{\\rule[-0.22cm]{0pt}{0.7cm}}}}
\\newlength{\\anslen}
% Each question is set in \\cbqbox and placed whole, so it never splits across
% pages.  \\cbqstart starts a new page once two questions are on it;
% \\cbqplace notices whether the page builder had to move the question to a
% fresh page (the page total shrank instead of growing by the box height).
% exam's \\uplevel ends in \\nobreak, so \\penalty0 is what lets the page break
% after a question's divider rule instead of before it.
\\makeatletter
\\newsavebox{\\cbqbox}
\\newcount\\cbq@count
\\newdimen\\cbq@before
\\newskip\\cbq@parskip
% A minipage zeroes \\parskip, which is what spaces the question text,
% ciphertext and tables apart, so \\cbqstart saves it and \\cbqkeepskip
% restores it inside the box.
\\newcommand{\\cbqkeepskip}{\\parskip=\\cbq@parskip}
\\newcommand{\\cbqstart}{\\par\\penalty0 \\global\\cbq@parskip=\\parskip \\ifnum\\cbq@count>1 \\newpage\\global\\cbq@count=0 \\fi}
\\newcommand{\\cbqplace}{%
  \\global\\cbq@before=\\pagetotal
  \\noindent\\usebox{\\cbqbox}\\par
  \\ifdim\\pagetotal<\\dimexpr\\cbq@before+\\ht\\cbqbox-1pt\\relax
    \\global\\cbq@count=1
  \\else
    \\global\\advance\\cbq@count by 1
  \\fi}
\\makeatother


\\title{\\textbf{Codebusters \\division}}
\\author{\\textbf{\\tournament}}
\\date{\\compdate}

\\begin{document}

\\sffamily
\\include{COVER}
\\newpage
\\setlength\\extrarowheight{2pt}
\\setlength{\\tabcolsep}{3pt}
%%%%%%%%% THE TEST %%%%%%%%%
% The timed question is framed: the content (which contains verbatim material,
% so it cannot sit in \\fbox's argument directly) is captured in an lrbox first.
\\newsavebox{\\tqsavebox}
\\setlength{\\fboxsep}{8pt}
\\begin{lrbox}{\\tqsavebox}
\\begin{minipage}{\\dimexpr\\textwidth-2\\fboxsep-2\\fboxrule\\relax}
\\textbf{Timed Question. }(\\tqvalue~Points) ${tqIntro} When you have finished, \\textbf{\\tqphrase} so your answer can be checked and time recorded.

\\par\\vspace{\\baselineskip}
{\\Large
\\begin{center}
\\begin{BVerbatim}[formatcom=\\ctfont]

${tqcipher}


\\end{BVerbatim}
\\end{center}}
\\par\\vspace{\\baselineskip}
{\\normalsize
${letterTableOpen('center', 26)}\\hline
&A&B&C&D&E&F&G&H&I&J&K&L&M&N&O&P&Q&R&S&T&U&V&W&X&Y&Z\\\\
\\hline
Frequency&${tqFreqRow}\\\\
\\hline
Replacement&&&&&&&&&&&&&&&&&&&&&&&&&&\\\\
\\hline
\\end{tabular}
\\end{center}}
\\end{minipage}
\\end{lrbox}
\\noindent\\fbox{\\usebox{\\tqsavebox}}

\\newpage




\\begin{questions}
% paste the output from the python script below this line
${questions.map((q) => keepQuestionTogether(q.latex)).join('\n')}
% paste the output from the python script above this line
\\end{questions}

\\end{document}
`;
}

/**
 * Wrap one question in a box that LaTeX will not split across pages, so a
 * question that does not fit in the space left on a page moves whole to the
 * next page, and as many questions as fit share a page.  The trailing \\vfill
 * and divider rule stay outside the box so the leftover space on each page
 * is still spread between the questions; \\nopagebreak keeps the rule on the
 * question's page rather than letting it lead the next one.  Bottom alignment plus the final
 * \\kern leave the box with no depth, so a table hanging below the last
 * baseline still counts toward the page height.  A question taller than a page
 * cannot be split either; it runs off the bottom and needs a manual fix.
 * \\cbqstart/\\cbqplace (see the preamble) cap a page at two questions.
 */
function keepQuestionTogether(latex: string): string {
    const tail = /\s*\\vfill\s*\\uplevel\{\\hrulefill\}\s*$/;
    const body = latex.replace(tail, '');
    return (
        `\\cbqstart\n\\begin{lrbox}{\\cbqbox}\\begin{minipage}[b]{\\linewidth}\\cbqkeepskip\n${body}\n` +
        `\\par\\kern0pt\n\\end{minipage}\\end{lrbox}\n\\cbqplace\n\\nopagebreak\\vfill\\nopagebreak\n\\uplevel{\\hrulefill}`
    );
}

/**
 * Build EDIT_DEFINITIONS.tex for the export zip, filling in what the test
 * already knows (division, timed question points, bonus question numbers) and leaving the template's placeholders for the rest.
 */
function buildDefinitionsTex(test: ITest, questions: QuestionData[], tqState: IState | null): string {
    const bonusNums = questions.map((q, i) => (q.isBonus ? String(i + 1) : '')).filter((n) => n !== '');
    let bonus = 'INSERT BONUS QUESTION NUMBERS';
    if (bonusNums.length === 1) {
        bonus = bonusNums[0];
    } else if (bonusNums.length === 2) {
        bonus = `${bonusNums[0]} and ${bonusNums[1]}`;
    } else if (bonusNums.length > 2) {
        bonus = `${bonusNums.slice(0, -1).join(', ')}, and ${bonusNums[bonusNums.length - 1]}`;
    }
    const divLetter = (test.testtype ?? '').charAt(0).toUpperCase();
    const division = ['A', 'B', 'C'].includes(divLetter) ? `Division ${divLetter}` : 'INSERT DIVISION';
    const tqValue = tqState?.points ?? 250;
    return [
        '\\def\\writers{INSERT WRITERS}',
        '\\def\\tournament{XXXX Invitational}',
        '\\def\\compdate{DD MONTH YEAR}',
        `\\def\\bonus{${bonus}}`,
        `\\def\\division{${division}}`,
        `\\def\\tqvalue{${tqValue}}`,
        '\\def\\covername{COVER IMAGE NAME}',
        '\\def\\testcoversize{200pt}',
        '\\def\\keycoversize{200pt}',
        '\\def\\tqphrase{PHRASE HERE}',
        '%% Upload a cover image into the file tree and put the name of the file in the COVER IMAGE NAME ' +
            'spot (with the appropriate file extension). The cover is left out until that file exists. ' +
            'Adjust its size with the two parameters above (first being the test document, second being the key document)',
        '',
    ].join('\n');
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Generate LaTeX source for a complete exam and its answer key.
 *
 * @param testData - The sourceTestData object returned by `generateTestData(test)`
 * @returns `{ testTex, keyTex, definitionsTex, images }`: the TEST.tex and
 *   KEY.tex documents, a pre-filled EDIT_DEFINITIONS.tex, and any image files
 *   (Baconian symbols) the test references
 */
export async function generateTestLatex(
    testData: sourceTestData
): Promise<{ testTex: string; keyTex: string; definitionsTex: string; images: LatexImage[] }> {
    const test = testData['TEST.0'] as ITest;

    const tqState: IState | null =
        test.timed !== -1 ? (testData[`CIPHER.${test.timed}`] as IState) ?? null : null;

    const questions: QuestionData[] = [];
    const images: LatexImage[] = [];
    for (const qIdx of test.questions) {
        const state = testData[`CIPHER.${qIdx}`] as IState | undefined;
        if (!state) continue;
        const qd = await stateToQuestionData(state, questions.length + 1);
        if (!qd) continue;
        questions.push(qd);
        images.push(...(qd.images ?? []));
    }

    const testTex = buildLatex(test, questions, tqState, false);
    const keyTex = buildLatex(test, questions, tqState, true);
    const definitionsTex = buildDefinitionsTex(test, questions, tqState);
    return { testTex, keyTex, definitionsTex, images };
}
