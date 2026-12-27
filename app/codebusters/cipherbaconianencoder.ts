import {
    BoolMap,
    cloneObject,
    NumberMap,
    padToMatch,
    setDisabled,
    StringMap,
} from '../common/ciphercommon';
import {
    ITestType,
    toolMode,
    ITestQuestionFields,
    IScoreInformation,
} from '../common/cipherhandler';
import { ICipherType } from '../common/ciphertypes';
import { fiveletterwords } from '../common/fiveletterwords';
import { JTButtonItem } from '../common/jtbuttongroup';
import { JTFIncButton } from '../common/jtfIncButton';
import { JTFDialog } from '../common/jtfdialog';
import { JTFLabeledInput, JTFLabeledInputApply } from '../common/jtflabeledinput';
import { JTRadioButton, JTRadioButtonSet } from '../common/jtradiobutton';
import { JTTable } from '../common/jttable';
import { pickRandom } from '../common/pickrandom';
import { CipherEncoder, IEncoderState, suggestedData } from './cipherencoder';
import { decodeHTML } from 'entities';
import { alphaEquiv, alphaEquivType, fourWayEquiv, genDualEquivString, genEquivString, pairEquiv, pickRandomEquivSets, validEquivSet } from '../common/alphaequiv';
import { createDocumentElement, getCSSRule, getElementSizeInInches } from '../common/htmldom';

const baconMap: StringMap = {
    A: 'AAAAA',
    B: 'AAAAB',
    C: 'AAABA',
    D: 'AAABB',
    E: 'AABAA',
    F: 'AABAB',
    G: 'AABBA',
    H: 'AABBB',
    I: 'ABAAA',
    J: 'ABAAA',
    K: 'ABAAB',
    L: 'ABABA',
    M: 'ABABB',
    N: 'ABBAA',
    O: 'ABBAB',
    P: 'ABBBA',
    Q: 'ABBBB',
    R: 'BAAAA',
    S: 'BAAAB',
    T: 'BAABA',
    U: 'BAABB',
    V: 'BAABB',
    W: 'BABAA',
    X: 'BABAB',
    Y: 'BABBA',
    Z: 'BABBB',
};
const revBaconMap: StringMap = {
    AAAAA: 'A',
    AAAAB: 'B',
    AAABA: 'C',
    AAABB: 'D',
    AABAA: 'E',
    AABAB: 'F',
    AABBA: 'G',
    AABBB: 'H',
    ABAAA: 'I/J',
    ABAAB: 'K',
    ABABA: 'L',
    ABABB: 'M',
    ABBAA: 'N',
    ABBAB: 'O',
    ABBBA: 'P',
    ABBBB: 'Q',
    BAAAA: 'R',
    BAAAB: 'S',
    BAABA: 'T',
    BAABB: 'U/V',
    BABAA: 'W',
    BABAB: 'X',
    BABBA: 'Y',
    BABBB: 'Z',
};

interface abSuggestion {
    s1name: string
    s1: string
    s2name: string
    s2: string
}

const punctuationChars = '.,;-!';
/** Marker score when the Auto-Solver could not find/use the crib */
const AUTOSOLVER_NOCRIB = 500
/** Marker score when the Auto-Solver could not determine the A/B pattern */
const AUTOSOLVER_NOPATTERN = 400
/** How many candidate A/B patterns the Auto-Solver will show and test before
 * shortcutting on the assumption that the question narrows down the choice */
const MAXPATTERNTRIES = 5
interface IBaconianState extends IEncoderState {
    /** Characters to use to represent the A value */
    texta: string;
    /** Characters to use to represent the B value */
    textb: string;
    abMapping: string;
    /** The repeating A/B pattern that abMapping was built from (if known) */
    abPattern?: string;
    /** How far into the repeating pattern the mapping starts */
    abOffset?: number;
    /** How wide a line can be before wrapping */
    linewidth: number;
    /** Zoom factor (100=normal size) for Baconian characters */
    zoom?: number;
    /** Generate the Baconian charactrs as images instead of fonts */
    bitmap: boolean;
    /** List of words for the encoded string.
     * Note that any punctuation is included at the end of the string
     */
    words: string[];
    /** How well the Auto-Solver was able to solve the cipher */
    autoSolverScore?: number;
}
/**
 * A single encoded line.  The Arrays of strings should all be the same length
 * and represent the mapping between the plain text characters and the cipher text characters
 * Note for a word baconian, only one in five plain text characters will be non blank.
 */
interface encodedLine {
    /* The original plain text before encoding */
    plaintext: string[];
    /* The corresponding baconian letter */
    baconian: string[];
    /* The encoded cipher text */
    ciphertext: string[];

}
/**
 * A set of encode lines split based on the nominal line length
 */
interface encodedLines {
    /* These are the output lines split based on the line length */
    lines: encodedLine[];
    /* For convenience we also break it into words ignorning line length */
    plainword: string[];
    baconword: string[];
    cipherword: string[];
    plainanswer: string[];
}

/**
 * Tracking state for the words Baconian Auto-Solver
 */
interface BaconianWordsSolverData {
    /** Current A/B assignment for each letter of the alphabet ('?' = unknown) */
    abKnown: StringMap;
    /** Cipher words (uppercase, punctuation removed) */
    cipherWords: string[];
    /** The plain text letter each cipher word decodes to.  This is only used to
     * verify pattern candidates (the solver "cheats" by knowing the answer) */
    plainAnswer: string[];
}
export type SetWrapper = { tag: string; className: string | null; style: string };
export type SetPiece = { text: string; wrappers: SetWrapper[] };
type SetDecoration = { line: string; color: string };
type SetRun = {
    text: string; font: string; size: number; color: string;
    backgrounds: string[]; decorations: SetDecoration[];
    shift: number; width: number; ascent: number; descent: number;
};
type SetPreparedItem = {
    reference: HTMLSpanElement;
    entries: { node: Text; probe: HTMLSpanElement }[];
};
type SetFrame = {
    padding: number; scale: number; height: number;
    baseline: number; belowBaseline: number;
};

/**
 * CipherBaconianEncoder - This class handles all of the actions associated with encoding
 * a Baconian cipher.
 */
export class CipherBaconianEncoder extends CipherEncoder {
    public activeToolMode: toolMode = toolMode.codebusters;
    public guidanceURL = 'TestGuidance.html#Baconian';
    public cipherName = 'Baconian'

    public validTests: ITestType[] = [
        ITestType.None,
        ITestType.cregional,
        ITestType.cstate,
        ITestType.bregional,
        ITestType.bstate,
        ITestType.aregional,
        ITestType.astate,
    ];
    public defaultstate: IBaconianState = {
        cipherString: '',
        cipherType: ICipherType.Baconian,
        offset: 1,
        operation: 'let4let',
        texta: 'A',
        textb: 'B',
        abMapping: 'ABABABABABABABABABABABABAB',
        linewidth: 55,
        zoom: 100,
        bitmap: true,
        words: [],
        autoSolverScore: undefined,
    };
    public state: IBaconianState = cloneObject(this.defaultstate) as IBaconianState;
    public usesBaconianTable = true;

    public suggestABButton: JTButtonItem = {
        title: 'Suggest AB',
        id: 'suggestab',
        color: 'primary',
        disabled: true,
    };

    public extraCmdButtons: JTButtonItem[] = [
        this.suggestABButton,
        { title: 'Randomize Words', color: 'primary', class: 'randwords opfield words' },
    ];
    /** Work canvas for generating images */
    private workCanvas: HTMLCanvasElement;
    private canvasContext: CanvasRenderingContext2D;
    private useAltFont: boolean = false;
    /** Reuse print-resolution images across A/B sets and repeated builds. */
    private setBitmapCache = new Map<string, string>();
    private setBitmapCacheScaleKey = '';

    private clearSetBitmapCache(): void {
        this.setBitmapCache.clear();
        this.setBitmapCacheScaleKey = '';
    }

    private getCachedSetBitmap(runs: SetRun[], frame: SetFrame): string {
        // Check here as well as in setZoom: restored state may bypass its setter.
        const scaleKey = JSON.stringify([
            this.state.zoom, frame.scale, this.useAltFont,
        ]);
        if (this.setBitmapCacheScaleKey !== scaleKey) {
            this.clearSetBitmapCache();
            this.setBitmapCacheScaleKey = scaleKey;
        }

        // Include the frame: identical letters can have different shared baselines.
        const key = JSON.stringify([frame, runs]);
        const cached = this.setBitmapCache.get(key);
        if (cached !== undefined) return cached;

        const result = this.renderSetBitmap(runs, frame);
        this.setBitmapCache.set(key, result);
        return result;
    }

    /**
     * getInteractiveTemplate creates the answer template for synchronization of
     * the realtime answers when the test is being given.
     * @returns Question arrays to be used at runtime
     */
    public getInteractiveTemplate(): ITestQuestionFields {
        const result = super.getInteractiveTemplate();
        // Each cipher character corresponds to 5 baconian characters
        const anslen = this.getEncodingString().length * 5;
        // We need an answer, separators and replacement boxes for each baconian character worth
        // We can pack everything into a single string
        result.version = 2;
        result.answer = this.repeatStr(' ', anslen);
        result.separators = this.repeatStr(' ', anslen);
        result.replacements = this.repeatStr(' ', anslen);
        return result;
    }
    /** Where we are in the editing of the words */
    public wordpos = 0;
    public baconianWords: string[] = [];
    public baconianPlain: string[] = [];
    /** Mapping table of all baconian strings to known words */
    public wordlookup: { [index: string]: string[] };
    public setUIDefaults(): void {
        super.setUIDefaults();
        this.setTexta(this.state.texta);
        this.setTextb(this.state.textb);
        this.getFontClass();
        this.setOperation(this.state.operation);
    }
    /**
     * Determines if this generator is appropriate for a given test
     * type.  For Division B, only decode is allowed
     * Cryptanalysis is only allowed at the state level
     *   decode - cregional/cstate/bregional/bstate
     *   encode - cregional/cstate
     *   crypt - cstate/bstate
     * @param testType Test type to compare against
     * @param anyOperation Don't restrict based on the type of operation
     * @returns String indicating error or blank for success
     */
    public CheckAppropriate(testType: ITestType, anyOperation: boolean): string {
        let result = super.CheckAppropriate(testType, anyOperation);
        if (!result) {
            if (!anyOperation) {
                if ((testType === ITestType.aregional || testType === ITestType.astate) && this.state.operation !== 'let4let') {
                    return 'Not valid for ' + this.getTestTypeName(testType);
                }
            }
        }
        return result;
    }
    /**
     * Create a Canvas for setting up images
     */
    public setupCanvas(): void {
        if (this.workCanvas === undefined) {
            let canvas: HTMLCanvasElement = document.getElementById('canvas') as HTMLCanvasElement;
            if (!canvas) {
                // Get us a canvas where we can play around with
                canvas = createDocumentElement('canvas', { class: 'hidden', id: 'canvas' }) as HTMLCanvasElement
            }
            const context = canvas.getContext('2d')
            this.workCanvas = canvas
            this.canvasContext = context
        }
    }
    /**
     * Changes the mapping characters for the A output letters
     * @param texta New A text character(s)
     * @returns Boolean indicating that the value has changed
     */
    public setTexta(texta: string): boolean {
        let changed = false;
        if (this.state.texta !== texta) {
            this.state.texta = texta;
            changed = true;
            this.getFontClass()
        }
        return changed;
    }
    /**
     * Changes the mapping characters for the B output letters
     * @param texta New B text character(s)
     * @returns Boolean indicating that the value has changed
     */
    public setTextb(textb: string): boolean {
        let changed = false;
        if (this.state.textb !== textb) {
            this.state.textb = textb;
            changed = true;
            this.getFontClass()
        }
        return changed;
    }
    /**
     * Changes the width of the maximum line output
     * @param linewidth New line width
     */
    public setLineWidth(linewidth: number): boolean {
        let changed = false;
        if (linewidth < 1) {
            linewidth = 1;
            changed = true;
        }
        if (this.state.linewidth !== linewidth) {
            this.state.linewidth = linewidth;
            changed = true;
        }
        return changed;
    }
    /**
     * Changes the width of the maximum line output
     * @param zoom New line width
     */
    public setZoom(zoom: number): boolean {
        let changed = false;
        if (zoom < 1) {
            zoom = 1;
        }
        if (this.state.zoom !== zoom) {
            this.state.zoom = zoom;
            this.clearSetBitmapCache();
            changed = true;
        }
        return changed;
    }
    /**
     * Changes whether bitmap output is requested or not
     * @param checked flag to indicate we want a bitmap
     */
    public setBitmap(checked: boolean): boolean {
        let changed = false;
        if (this.state.bitmap !== checked) {
            this.state.bitmap = checked;
            changed = true;
        }
        return changed;
    }
    /**
     * Fill the A/B mapping by repeating a custom pattern across the alphabet
     * @param pattern String of A/B characters to repeat
     */
    public setCustomPattern(pattern: string): void {
        const cleaned = (pattern === undefined ? '' : pattern).toUpperCase().replace(/[^AB]/g, '');
        if (cleaned === '') {
            this.setErrorMsg('The custom pattern must contain at least one A or B character.', 'abpat');
            return;
        }
        this.state.abPattern = cleaned;
        this.state.abOffset = 0;
        this.applyABPattern();
        this.updateOutput();
    }
    /**
     * Rebuild the A/B mapping by sliding a window over the endless repetition
     * of the remembered pattern, starting at the current offset
     */
    public applyABPattern(): void {
        const pattern = this.state.abPattern;
        const patLen = pattern.length;
        const offset = ((this.state.abOffset % patLen) + patLen) % patLen;
        let newMap = '';
        for (let i = 0; i < this.state.abMapping.length; i++) {
            newMap += pattern.charAt((i + offset) % patLen);
        }
        this.state.abMapping = newMap;
    }
    /**
     * Shift the A/B mapping pattern one position to the left or right.  When we
     * know the pattern the mapping was built from, the shift slides along the
     * repeating pattern so the wrapped characters continue it correctly.
     * @param dir Direction to shift the pattern (negative = left, positive = right)
     */
    public shiftABPattern(dir: number): void {
        if (this.state.abPattern !== undefined && this.state.abPattern.length > 0) {
            const offset = this.state.abOffset === undefined ? 0 : this.state.abOffset;
            this.state.abOffset = offset + (dir < 0 ? 1 : -1);
            this.applyABPattern();
        } else {
            // No pattern was remembered (an older saved question), so just rotate
            const map = this.state.abMapping;
            if (map.length > 1) {
                if (dir < 0) {
                    this.state.abMapping = map.slice(1) + map.charAt(0);
                } else {
                    this.state.abMapping = map.charAt(map.length - 1) + map.slice(0, map.length - 1);
                }
            }
        }
        this.updateOutput();
    }
    /**
     * Update the pattern table to a sequence defined
     * @param s The id of the button pressed
     */
    public updateABTable(s: string): void {
        let f = s.slice(1)
        if (f === "t") {
            // Toggle them all
            let newMap = ""
            for (let i = 0; i < this.state.abMapping.length; i++) {
                if (this.state.abMapping.charAt(i) === 'A') {
                    newMap += 'B'
                } else {
                    newMap += 'A'
                }
            }
            this.state.abMapping = newMap;
            // Keep the remembered pattern in sync so shifting still continues it
            if (this.state.abPattern !== undefined) {
                let newPattern = ''
                for (const c of this.state.abPattern) {
                    newPattern += c === 'A' ? 'B' : 'A'
                }
                this.state.abPattern = newPattern
            }
        }
        else {
            // Figure out the pattern length
            let patLen = parseInt(f)
            if (isNaN(patLen) || patLen < 1) {
                patLen = 1;
            }
            this.state.abPattern = this.repeatStr("A", patLen) + this.repeatStr("B", patLen)
            this.state.abOffset = 0
            this.applyABPattern()
        }
        this.updateOutput()
    }
    /**
     * Based on the current AB UI mapping, generate a quick lookup table to make
     * it easier to encode the baconian letters
     */
    public getABMap(): StringMap {
        const ablookup: StringMap = {};
        // Make a mapping of the characters for convenience
        const charset = this.getCharset();
        for (let i = 0; i < charset.length; i++) {
            const c = charset.substring(i, i + 1);
            const ab = this.state.abMapping.substring(i, i + 1);
            ablookup[c] = ab;
        }
        return ablookup;
    }
    /**
     * Update the wordlookup table based on the current mapping of AB characters
     * to the character alphabet.
     */
    public buildWordMap(): void {
        this.wordlookup = {};
        if (this.state.operation === 'words') {
            const ablookup = this.getABMap();
            for (const word of fiveletterwords) {
                // Figure out what letter this word will map to
                let mapping = '';
                for (const c of word) {
                    if (ablookup[c] !== undefined) {
                        mapping += ablookup[c];
                    }
                }
                if (mapping.length === 5) {
                    if (this.wordlookup[mapping] === undefined) {
                        this.wordlookup[mapping] = [];
                    }
                    this.wordlookup[mapping].push(word);
                }
            }
        }
    }
    /**
     * Split the given string into baconian words by mapping against the
     * current AB mapping.
     * @param cipherString String to be split up
     */
    public buildBaconianWordList(cipherString: string): void {
        this.baconianWords = [];
        this.baconianPlain = [];
        // Iterate through each letter and look it up in the map
        for (const c of cipherString) {
            if (this.isValidChar(c)) {
                this.baconianWords.push(baconMap[c]);
                this.baconianPlain.push(c);
            }
        }
    }
    /**
     * Show the length of the plain text along with an assessment of whether
     * it is in the recommended range for a Baconian cipher
     */
    public showLengthStatistics(): void {
        const len = this.minimizeString(this.state.cipherString).length;
        let statusText = `Plain text length=${len}`;
        if (len < 27) {
            statusText += ' [Short]';
        } else if (len > 45) {
            statusText += ' [Long]';
        }
        $('#statistics').text(statusText);
    }
    /**
     * Update the output based on current state settings.  This propagates
     * All values to the UI
     */
    public updateOutput(): void {
        this.showLengthStatistics();
        $('.opfield').hide();
        $('.' + this.state.operation).show();
        this.setRichText('texta', this.state.texta);
        this.setRichText('textb', this.state.textb);
        $('#linewidth').val(this.state.linewidth);
        $('#crib').val(this.state.crib);
        $('#zoom').val(this.state.zoom);
        $('#bitmap').prop('checked', this.state.bitmap);
        const abmap = this.getABMap();
        for (const c in abmap) {
            $('#l' + c).text(abmap[c]);
        }
        JTRadioButtonSet('operation', this.state.operation);
        this.validateQuestion();
        this.checkDuplicateKeys();
        super.updateOutput();
        this.makeBaconianReplacement(this.getEncodingString(), this.getEncodeWidth());
        this.updateWordSelects();
        if (this.state.operation === 'sequence') {
            $("#suggestab").removeAttr('disabled').show()
        } else {
            $("#suggestab").attr('disabled', 'disabled').hide()

        }
        this.setOutputZoom();
        this.attachHandlers();
    }
    /**
     * Update the question string (and validate if necessary)
     * @param question New question text string
     */
    public setQuestionText(question: string): void {
        super.setQuestionText(question);
        this.validateQuestion();
        this.attachHandlers();
    }
    /**
     * Set the output zoom level
     */
    public setOutputZoom() {
        let zoom = Math.max(50, this.state.zoom) / 100;
        if (this.state.operation === 'words') {
            zoom = 1
        }
        const rule = getCSSRule('table.bacon td');
        if (rule) {
            (rule.style as any)['font-size'] = `${zoom * 16}px`;
        }
    }
    /**
     * Initializes the encoder.
     */
    public init(lang: string): void {
        this.setupCanvas()
        super.init(lang);
    }
    /**
     * Parse out an A/B set into an array of strings.
     * Note that we have to do this because some characters actually are comprised of
     * two UTF characters (high surrogates/low surrogates)
     *   see:  https://dmitripavlutin.com/what-every-javascript-developer-should-know-about-unicode/
     *   and: https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/String/codePointAt
     * We also need to include trailing spaces with the characters so that they display well.
     * @param text A/B text to split out
     * @returns Array of strings
     */
    public buildset(text: string): string[] {
        return this.buildsetbitmap(text, this.state.bitmap);
    }

    private _fontReady = false;

    private async ensureAltFontReady(): Promise<void> {
        if (this._fontReady || !this.useAltFont) return;

        // Wait until the browser says all fonts are ready
        if (document.fonts?.ready) {
            await document.fonts.ready;
        }

        // Force-load the specific face (important for custom fonts)
        if (document.fonts?.load) {
            await document.fonts.load('24px juliamono', "X");
        }

        this._fontReady = true;
    }
    public splitGraphemes(str: string): string[] {
        const result: string[] = [];

        for (const c of str) {
            // Combining marks
            if (/[\u0300-\u036F]/u.test(c) && result.length > 0) {
                result[result.length - 1] += c;
            }
            // Variation selectors
            else if (/[\uFE00-\uFE0F]/u.test(c) && result.length > 0) {
                result[result.length - 1] += c;
            }
            // Skin tone modifiers
            else if (/[\u{1F3FB}-\u{1F3FF}]/u.test(c) && result.length > 0) {
                result[result.length - 1] += c;
            }
            // Zero-width joiner
            else if (c === '\u200D' && result.length > 0) {
                result[result.length - 1] += c;
            }
            else {
                result.push(c);
            }
        }

        return result;
    }
    /**
     * Parse out an A/B set into an array of strings.
     * Note that we have to do this because some characters actually are comprised of
     * two UTF characters (high surrogates/low surrogates)
     *   see:  https://dmitripavlutin.com/what-every-javascript-developer-should-know-about-unicode/
     *   and: https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/String/codePointAt
     * We also need to include trailing spaces with the characters so that they display well.
     * @param text A/B text to split out
     * @param doBitmap whether or not to convert to an image
     * @returns Array of strings
     */
    public buildsetbitmap(text: string, doBitmap: boolean): string[] {
        const items = this.parseSetItems(text);
        if (doBitmap) {
            if (items.length === 0) {
                return [];
            }
            return this.buildSetBitmaps(items);
        }
        return items.map(item => this.serializeSetItem(item));
    }
    private parseSetItems(text: string): SetPiece[][] {
        const parsed = new DOMParser().parseFromString(text, 'text/html');

        const formattingTags = new Set([
            'strong', 'b', 'em', 'i', 'u',
            'sub', 'sup', 's', 'strike', 'del', 'span',
        ]);

        const supportedProperties = [
            'font-family',
            'font-size',
            'font-weight',
            'font-style',
            'color',
            'background-color',
            'text-decoration',
            'text-decoration-line',
            'text-decoration-color',
            'vertical-align',
        ];

        let plainText = '';
        const formatting: SetWrapper[][] = [];

        const visit = (node: Node, inherited: SetWrapper[]): void => {
            if (node.nodeType === Node.TEXT_NODE) {
                for (const character of node.textContent ?? '') {
                    const value = /[\s\u00a0]/u.test(character)
                        ? ' '
                        : character;

                    if (value === ' ' && plainText.endsWith(' ')) {
                        continue;
                    }

                    plainText += value;

                    // Index formatting by UTF-16 offset.
                    for (let i = 0; i < value.length; i++) {
                        formatting.push(inherited);
                    }
                }
                return;
            }

            if (node.nodeType !== Node.ELEMENT_NODE) return;

            const element = node as HTMLElement;
            const tag = element.tagName.toLowerCase();

            if (['script', 'style', 'template'].includes(tag)) return;

            let wrappers = inherited;

            if (formattingTags.has(tag)) {
                const style = parsed.createElement('span').style;

                for (const property of supportedProperties) {
                    const value = element.style.getPropertyValue(property);

                    if (value) {
                        style.setProperty(
                            property,
                            value,
                            element.style.getPropertyPriority(property),
                        );
                    }
                }

                wrappers = [
                    ...inherited,
                    {
                        tag,
                        className: element.getAttribute('class'),
                        style: style.cssText,
                    },
                ];
            }

            for (const child of Array.from(element.childNodes)) {
                visit(child, wrappers);
            }
        };

        visit(parsed.body, []);

        const Segmenter = (Intl as any).Segmenter;
        const graphemes: string[] =
            typeof Segmenter === 'function'
                ? Array.from(
                    new Segmenter(undefined, {
                        granularity: 'grapheme',
                    }).segment(plainText),
                    (entry: any) => entry.segment,
                )
                : this.splitGraphemes(plainText);

        const items: SetPiece[][] = [];
        let offset = 0;

        for (const grapheme of graphemes) {
            // Append trailing spaces to the preceding grapheme.
            if (grapheme !== ' ' || items.length === 0) {
                items.push([]);
            }

            const item = items[items.length - 1];

            for (const character of grapheme) {
                const wrappers = formatting[offset];
                const previous = item[item.length - 1];

                if (previous && previous.wrappers === wrappers) {
                    previous.text += character;
                } else {
                    item.push({ text: character, wrappers });
                }

                offset += character.length;
            }
        }

        return items;
    }
    private serializeSetItem(item: SetPiece[]): string {
        const escapeText = (value: string): string =>
            value
                .replace(/\u00a0/g, ' ')
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;');

        // Choose an attribute delimiter that minimizes quote entities.
        const attribute = (name: string, value: string): string => {
            const escaped = escapeText(value);

            if (!value.includes('"')) {
                return ` ${name}="${escaped}"`;
            }

            if (!value.includes("'")) {
                return ` ${name}='${escaped}'`;
            }

            return ` ${name}="${escaped.replace(/"/g, '&quot;')}"`;
        };

        const serialize = (piece: SetPiece): string => {
            let html = escapeText(piece.text);

            for (let i = piece.wrappers.length - 1; i >= 0; i--) {
                const wrapper = piece.wrappers[i];
                let attributes = '';

                if (wrapper.className !== null) {
                    attributes += attribute('class', wrapper.className);
                }

                if (wrapper.style) {
                    attributes += attribute('style', wrapper.style);
                }

                html =
                    `<${wrapper.tag}${attributes}>` +
                    html +
                    `</${wrapper.tag}>`;
            }

            return html;
        };

        return item.map(serialize).join('');
    }
    private makeSetItem(pieces: SetPiece[]): HTMLSpanElement {
        const container = document.createElement('span');

        for (const piece of pieces) {
            let node: Node = document.createTextNode(piece.text);

            for (let i = piece.wrappers.length - 1; i >= 0; i--) {
                const wrapper = piece.wrappers[i];
                const element = document.createElement(wrapper.tag);

                if (wrapper.className !== null) {
                    element.setAttribute('class', wrapper.className);
                }

                if (wrapper.style) {
                    element.setAttribute('style', wrapper.style);
                }

                element.appendChild(node);
                node = element;
            }

            container.appendChild(node);
        }

        return container;
    }
    private makeSetProbeTemplate(): HTMLSpanElement {
        const probe = document.createElement('span');

        const properties: Record<string, string> = {
            display: 'inline-block',
            width: '0',
            height: '0',
            padding: '0',
            margin: '0',
            border: '0',
            'font-size': '0',
            'line-height': '0',
            'vertical-align': 'baseline',
            position: 'static',
            float: 'none',
            transform: 'none',
        };

        for (const [property, value] of Object.entries(properties)) {
            probe.style.setProperty(property, value, 'important');
        }

        return probe;
    }

    /** Build every item and probe before performing any layout reads. */
    private prepareSetItems(items: SetPiece[][], host: HTMLElement): SetPreparedItem[] {
        const template = this.makeSetProbeTemplate();
        const cloneProbe = (): HTMLSpanElement =>
            template.cloneNode(false) as HTMLSpanElement;
        const fragment = document.createDocumentFragment();

        const prepared = items.map(pieces => {
            const item = this.makeSetItem(pieces);
            const reference = cloneProbe();
            item.appendChild(reference);

            // Collect text nodes before inserting probes.
            const walker = document.createTreeWalker(item, NodeFilter.SHOW_TEXT);
            const nodes: Text[] = [];
            let node: Node | null;
            while ((node = walker.nextNode())) nodes.push(node as Text);

            const entries = nodes.map(node => {
                const probe = cloneProbe();
                node.parentNode!.insertBefore(probe, node.nextSibling);
                return { node, probe };
            });

            fragment.appendChild(item);
            return { reference, entries };
        });

        host.appendChild(fragment);
        return prepared;
    }

    /** Read styles and positions without changing the connected DOM. */
    private measureSetItems(
        prepared: SetPreparedItem[], host: HTMLElement, defaultSize: number,
    ): SetRun[][] {
        const ctx = this.canvasContext;
        ctx.textBaseline = 'alphabetic';
        ctx.textAlign = 'left';
        ctx.direction = 'ltr';
        const metricsCache = new Map<string, TextMetrics>();
        const styleCache = new WeakMap<Element, CSSStyleDeclaration>();
        const getStyle = (element: Element): CSSStyleDeclaration => {
            let style = styleCache.get(element);
            if (!style) {
                style = getComputedStyle(element);
                styleCache.set(element, style);
            }
            return style;
        };
        return prepared.map(({ reference, entries }) => {
            const referenceTop = reference.getBoundingClientRect().top;
            const runs: SetRun[] = [];
            for (const { node, probe } of entries) {
                const parent = node.parentElement!;
                const css = getStyle(parent);
                const size = parseFloat(css.fontSize) || defaultSize;
                const font =
                    `${css.fontStyle} ${css.fontWeight} ` +
                    `${size}px ${css.fontFamily}`;

                const backgrounds: string[] = [];
                const decorations: SetDecoration[] = [];
                const ancestors: HTMLElement[] = [];

                let ancestor: HTMLElement | null = parent;

                while (ancestor && ancestor !== host) {
                    ancestors.unshift(ancestor);
                    ancestor = ancestor.parentElement;
                }

                for (const element of ancestors) {
                    const style = getStyle(element);

                    if (
                        style.backgroundColor !== 'transparent' &&
                        style.backgroundColor !== 'rgba(0, 0, 0, 0)'
                    ) {
                        backgrounds.push(style.backgroundColor);
                    }

                    if (
                        style.textDecorationLine &&
                        style.textDecorationLine !== 'none'
                    ) {
                        decorations.push({
                            line: style.textDecorationLine,
                            color: style.textDecorationColor || style.color,
                        });
                    }

                }

                const shift = probe.getBoundingClientRect().top - referenceTop;
                const value = node.textContent ?? '';
                const metricsKey = JSON.stringify([font, value]);
                let metrics = metricsCache.get(metricsKey);
                if (!metrics) {
                    ctx.font = font;
                    metrics = ctx.measureText(value);
                    metricsCache.set(metricsKey, metrics);
                }

                runs.push({
                    text: value,
                    font,
                    size,
                    color: css.color,
                    backgrounds,
                    decorations,
                    shift,
                    width: metrics.width,
                    ascent: Math.max(
                        metrics.fontBoundingBoxAscent || 0,
                        metrics.actualBoundingBoxAscent || 0,
                        size * 0.8,
                    ),
                    descent: Math.max(
                        metrics.fontBoundingBoxDescent || 0,
                        metrics.actualBoundingBoxDescent || 0,
                        size * 0.2,
                    ),
                });

            }
            return runs;
        });
    }

    private measureSetFrame(
        measuredItems: SetRun[][], defaultSize: number, fontFamily: string,
    ): SetFrame {
        const ctx = this.canvasContext;
        const padding = 2;

        // Include the normal font so even an entirely superscript or subscript
        // set retains its position relative to an ordinary text baseline.
        ctx.font = `${defaultSize}px "${fontFamily}"`;
        ctx.textBaseline = 'alphabetic';

        const normalMetrics = ctx.measureText('Mg');

        let sharedAscent = Math.max(
            normalMetrics.fontBoundingBoxAscent || 0,
            normalMetrics.actualBoundingBoxAscent || 0,
            defaultSize * 0.8,
        );

        let sharedDescent = Math.max(
            normalMetrics.fontBoundingBoxDescent || 0,
            normalMetrics.actualBoundingBoxDescent || 0,
            defaultSize * 0.2,
        );

        for (const runs of measuredItems) {
            for (const run of runs) {
                sharedAscent = Math.max(
                    sharedAscent,
                    run.ascent - run.shift,
                );

                sharedDescent = Math.max(
                    sharedDescent,
                    run.descent + run.shift,
                );
            }
        }

        const height = sharedAscent + sharedDescent + padding * 2;
        const sharedBaseline = padding + sharedAscent;

        // Distance from the image's bottom edge to its text baseline.
        const belowBaseline = padding + sharedDescent;

        return {
            padding, scale: 600 / 96, height,
            baseline: sharedBaseline, belowBaseline
        };
    }

    private renderSetBitmap(runs: SetRun[], frame: SetFrame): string {
        const ctx = this.canvasContext;
        const { padding, scale, height, belowBaseline } = frame;
        const width =
            runs.reduce((total, run) => total + run.width, 0) +
            padding * 2;

        this.workCanvas.width = Math.max(
            1, Math.ceil(width * scale),
        );
        this.workCanvas.height = Math.max(
            1, Math.ceil(height * scale),
        );

        ctx.setTransform(scale, 0, 0, scale, 0, 0);
        ctx.textBaseline = 'alphabetic';
        ctx.textAlign = 'left';
        ctx.direction = 'ltr';

        let x = padding;

        for (const run of runs) {
            const baseline = frame.baseline + run.shift;

            for (const background of run.backgrounds) {
                ctx.fillStyle = background;
                ctx.fillRect(
                    x,
                    baseline - run.ascent,
                    run.width,
                    run.ascent + run.descent,
                );
            }

            ctx.font = run.font;
            ctx.fillStyle = run.color;
            ctx.fillText(run.text, x, baseline);

            for (const decoration of run.decorations) {
                ctx.strokeStyle = decoration.color;
                ctx.lineWidth = Math.max(0.5, run.size / 16);

                const drawLine = (y: number): void => {
                    ctx.beginPath();
                    ctx.moveTo(x, y);
                    ctx.lineTo(x + run.width, y);
                    ctx.stroke();
                };

                if (decoration.line.includes('underline')) {
                    drawLine(baseline + run.size * 0.1);
                }

                if (decoration.line.includes('line-through')) {
                    drawLine(baseline - run.size * 0.3);
                }

                if (decoration.line.includes('overline')) {
                    drawLine(baseline - run.ascent);
                }
            }

            x += run.width;
        }

        const result =
            `<img src="${this.workCanvas.toDataURL()}" ` +
            `width="${width.toFixed(2)}" ` +
            `height="${height.toFixed(2)}" ` +
            `style="vertical-align: -${belowBaseline.toFixed(2)}px;">`;

        return result;
    }

    private buildSetBitmaps(items: SetPiece[][]): string[] {
        const defaultSize = 16 * this.state.zoom / 100;
        const fontFamily = this.useAltFont ? 'juliamono' : 'Courier New';
        const host = document.createElement('div');
        Object.assign(host.style, {
            position: 'fixed', left: '-100000px', top: '0',
            visibility: 'hidden', pointerEvents: 'none', whiteSpace: 'pre',
            fontFamily, fontSize: `${defaultSize}px`, color: '#000000',
        });

        try {
            const prepared = this.prepareSetItems(items, host);
            document.body.appendChild(host);
            const measured = this.measureSetItems(prepared, host, defaultSize);
            const frame = this.measureSetFrame(measured, defaultSize, fontFamily);
            // All geometry and styles have now been copied into plain values.
            host.remove();

            return measured.map(runs => this.getCachedSetBitmap(runs, frame));
        } finally {
            host.remove();
        }
    }
    /**
     * 
     * @param str 
     * @param maxEncodeWidth 
     * @returns 
     */
    public makeBaconianReplacement(str: string, maxEncodeWidth: number): encodedLines {
        const langreplace = this.langreplace[this.state.curlang];
        // Since the word baconian is so different, we break it out to a different routine
        if (this.state.operation === 'words') {
            return this.makeWordReplacement(str, maxEncodeWidth);
        }
        let sourceline = '';
        let baconline = '';
        let encodeline: string[] = [];
        const result: encodedLines = { lines: [], baconword: [], cipherword: [], plainword: [], plainanswer: [] };
        const letpos: NumberMap = { A: 0, B: 0 };
        let sharedpos = 0;
        // Build up a proper set for the a and b strings
        let aset = this.buildset(this.state.texta);

        if (aset.length === 0) {
            aset.push(" ")
        }
        let bset = this.buildset(this.state.textb);
        if (bset.length === 0) {
            bset.push(" ")
        }
        for (let t of str) {
            // See if the character needs to be mapped.
            if (typeof langreplace[t] !== 'undefined') {
                t = langreplace[t];
            }
            const bacontext = baconMap[t];
            // Make sure that this is a valid character to map from
            if (bacontext !== undefined) {
                result.plainanswer.push(t);
                sourceline += '  ' + t + '  ';
                baconline += bacontext;
                for (const ab of bacontext) {
                    if (this.state.operation === 'let4let') {
                        let abset = aset;
                        if (ab !== 'A') {
                            abset = bset;
                        }
                        let pos = letpos[ab];
                        if (pos >= abset.length) {
                            pos = 0;
                        }
                        encodeline.push(abset[pos]);
                        pos++;
                        letpos[ab] = pos;
                    } else if (this.state.operation === 'sequence') {
                        let abset = aset;
                        if (ab !== 'A') {
                            abset = bset;
                        }
                        if (sharedpos >= abset.length) {
                            sharedpos = 0;
                        }
                        encodeline.push(abset[sharedpos]);
                        sharedpos++;
                    } else {
                        // Words - this code never gets executed
                    }
                }
            }
            /**
             * See if we have to split out the line
             */
            while (encodeline.length >= maxEncodeWidth) {
                const sourcepart = sourceline.substring(0, maxEncodeWidth);
                const baconpart = baconline.substring(0, maxEncodeWidth);
                const encodepart = encodeline.slice(0, maxEncodeWidth);
                sourceline = sourceline.substring(maxEncodeWidth);
                baconline = baconline.substring(maxEncodeWidth);
                encodeline = encodeline.slice(maxEncodeWidth);
                result.lines.push({
                    plaintext: sourcepart.split(''),
                    baconian: baconpart.split(''),
                    ciphertext: encodepart
                });
            }
        }
        // and add any residual parts
        if (encodeline.length > 0) {
            result.lines.push(
                {
                    plaintext: sourceline.split(''),
                    baconian: baconline.split(''),
                    ciphertext: encodeline
                })
        }
        return result;
    }
    /**
     * Returns how wide the user expects to encode the string as
     */
    public getEncodeWidth(): number {
        let linewidth = this.maxEncodeWidth;
        if (this.state.operation !== 'words') {
            linewidth = Math.max(1, this.state.linewidth);
        }
        return linewidth;
    }
    /**
     * Build the HTML that corresponds to the UI when creating a question
     */
    public build(): JQuery<HTMLElement> {
        const result = $('<div/>');

        result.append(this.genAnswer(ITestType.None));
        return result;
    }
    /**
     * Loads up the values for the encoder
     */
    public async load(): Promise<void> {
        // The juliamono font may still be loading, make sure it is there before
        // we attempt to measure the bitmap characters
        await this.ensureAltFontReady()
        this.clearErrors();
        const res = this.build();
        $('#answer')
            .empty()
            .append(res);

        // Check the table to see if it is wider than we expect

        let msg = ''
        if (this.state.operation !== 'words') {
            let table = document.querySelector(`.bacon.ansblock`) as HTMLElement
            const size = getElementSizeInInches(table)
            if (size.width >= 8) {
                msg = `The Baconian Symbols are too wide to fit on the page (Currently ${size.width.toFixed(1)}").  Please either reduce the Line Width or the Scale % values.`
            }
        }
        this.setErrorMsg(msg, 'tsz')
        let aSet: string[] = [];
        let bSet: string[] = [];
        msg = ''
        let randomizeLink: JQuery<HTMLElement> = undefined;
        if (this.state.operation === 'words') {
            if (!this.ValidateAllWords()) {
                msg = "Not all of the words have been selected for the mapping."
                randomizeLink = $('<a/>', { class: 'randwords' }).text(' Randomize all words');
            }
        } else {
            aSet = this.buildsetbitmap(this.state.texta, false);
            bSet = this.buildsetbitmap(this.state.textb, false);

            const texta = this.removeHtml(this.state.texta)
            const textb = this.removeHtml(this.state.textb)
            if (texta === "A" || texta === "" || textb === "B" || textb === "") {
                msg = "Please change the A and B values to something meaningful."
            }
        }
        this.setErrorMsg(msg, 'ab', randomizeLink);

        // checks that A and B are same length, and each has a length of >=2
        msg = '';
        if (this.state.operation === 'sequence') {
            if (aSet.length != bSet.length) {
                msg = 'The A and B texts are different lengths';
            }
            if (aSet.length < 2 || bSet.length < 2) {
                msg = 'A and B should have more than one character corresponding to them';
            }

        }
        this.setErrorMsg(msg, 'ablen');

        // checks that A and B don't have the same character at the same location (like CAT and HAG have the same A, but BAT and AGE are ok)
        msg = '';
        if (this.state.operation === 'sequence') {
            let charMatchedIndex = -1;
            for (let i = 0; i < aSet.length; i++) {
                if (aSet[i] == bSet[i]) {
                    charMatchedIndex = i;
                    break;
                }
            }

            if (charMatchedIndex != -1) {
                msg = `Character ${charMatchedIndex + 1} of A and B texts are the same`;
            }
        }
        if (this.state.operation === 'let4let') {

            let dupeLetter = '';
            for (let i = 0; i < aSet.length && dupeLetter == ''; i++) {
                for (let j = 0; j < bSet.length && dupeLetter == ''; j++) {
                    if (aSet[i] == bSet[j]) {
                        dupeLetter = aSet[i];
                    }
                }
            }
            if (dupeLetter != '') {
                msg = `Both A and B contain the character \'${dupeLetter}\'`;
            }

        }
        this.setErrorMsg(msg, 'abdupe');

        // checks that if A has a space at the end, B does as well, and vice versa.
        msg = '';
        if (this.state.operation === 'sequence') {
            let cleanA = this.removeHtml(this.state.texta);
            let cleanB = this.removeHtml(this.state.textb);
            if (cleanA.charAt(cleanA.length - 1) == ' ' && cleanB.charAt(cleanB.length - 1) != ' ') {
                msg = 'The text for A has a space at the end, but the text for B doesn\'t'
            }
            if (cleanA.charAt(cleanA.length - 1) != ' ' && cleanB.charAt(cleanB.length - 1) == ' ') {
                msg = 'The text for B has a space at the end, but the text for A doesn\'t'
            }
        }
        this.setErrorMsg(msg, 'abspace');

        // checks that the line width is a multiple of the sequence length.
        msg = '';
        if (this.state.operation === 'sequence') {
            if (this.state.linewidth % aSet.length != 0) {
                msg = 'The line width is not a multiple of the sequence length.'
            }
        }
        this.setErrorMsg(msg, 'widthmult');

        // For the words Baconian, show the Auto-Solver walkthrough
        const target = $('#sol')
        target.empty()
        if (this.state.operation === 'words') {
            target.append('<hr/>').append($('<h3/>').text('How to solve'));
            if (this.minimizeString(this.getEncodingString()) !== '') {
                this.genBaconianWordsSolution(target)
            } else {
                target.append('Enter a valid question to see the solution process.')
            }
        }

        // We need to attach handlers for any newly created input fields
        this.attachHandlers();
    }

    public addQuestionOptions(qOptions: string[], langtext: string, hinttext: string, fixedName: string, operationtext: string, operationtext2: string, cipherAorAn: string, warnlevel: string): boolean {
        const plaintext = this.minimizeString(this.getEncodingString());
        const criblook = this.minimizeString(this.state.crib).toUpperCase();
        hinttext = '';

        if (criblook.length > 0) {
            hinttext += ' ';
            const cribpos = this.placeCrib();
            if (cribpos === 0) {
                hinttext += "You are told that the deciphered text starts with " +
                    this.genMonoText(this.state.crib);
            } else if (cribpos === (plaintext.length - criblook.length)) {
                hinttext += "You are told that the deciphered text ends with " +
                    this.genMonoText(this.state.crib);
            } else if (cribpos === 1) {
                hinttext += "You are told that the deciphered text starts with a single letter followed by " +
                    this.genMonoText(this.state.crib);
            } else {
                // Not at the begining or the end
                let ct = this.getCipherTextForCrib(cribpos, criblook.length)
                hinttext += `You are told that the cipher text ${this.genMonoText(ct)} decodes to be ${this.genMonoText(criblook)}`;
            }
            hinttext += '.';
        }


        if (this.state.operation !== 'words') {
            qOptions.push(`The following symbols encode a phrase${this.genAuthor()} using a Baconian alphabet${langtext}.${hinttext} What does it say?`);
            if (this.state.author !== undefined && this.state.author !== '') {
                qOptions.push(`The following odd symbols were found when a tomb was opened, but you recognized it as the handiwork of a prankster who scratched a quote by ${this.state.author} on the wall using a Baconian alphabet${langtext}.${hinttext} What does it say?`);
            }
            else {
                qOptions.push(`The following odd symbols were found when a tomb was opened, but you recognized it as the handiwork of a prankster who scratched it on the wall using a Baconian alphabet${langtext}.${hinttext} What does it say?`);
            }
        }
        else {
            qOptions.push(`The following strange headlines encode a phrase${this.genAuthor()} using a Baconian alphabet${langtext}.${hinttext} What does it say?`);
        }
        super.addQuestionOptions(qOptions, langtext, hinttext, fixedName, operationtext, operationtext2, cipherAorAn, warnlevel);
        return true;
    }
    /**
     * Find the encoded cipher text corresponding to the crib
     * @param pt Plain text 
     * @param pos Position of the plain text
     * @returns Cipher text encoded or '' for no matching cipher text
     */
    public getCipherTextForCrib(pos: number, len: number): string {
        let result = ''
        let extra = ''
        const lines = this.makeBaconianReplacement(this.getEncodingString(), 1)
        if (lines.cipherword.length >= (pos + len)) {
            for (let i = 0; i < len; i++) {
                result += extra + lines.cipherword[pos + i]
                extra = ' '
            }
        }
        return this.cleanString(result);
    }
    /**
     * Determine if the question text properly identifies the location of the crib
     * @param questionText Cleaned up question text
     * @param pt Plain text
     * @param pos Position that the plain text was found
     * @returns 
     */
    public findQuestionMatch(questionText, pt, pos): boolean {
        const rep = new RegExp('\\b' + pt + '\\b');
        // If the plain text is not mentioned in the question, then they have
        // a problem to fix.
        if (questionText.match(rep) === null) {
            const rep2 = new RegExp('\\b' + pt.split('').join('\\s*') + '\\b')
            // What about looking for the crib without any spaces
            if (questionText.match(rep2) === null) {
                return false;
            }
        }
        // If the crib is at the beginning, look for something in the
        // question that says something like "Starts with XX" or
        // XX can be found at the start
        if (
            pos === 0 &&
            (questionText.indexOf('START') >= 0 ||
                questionText.indexOf('BEGIN') >= 0 ||
                questionText.indexOf('FIRST') >= 0)
        ) {
            return true;
        }

        const ptstring = this.minimizeString(this.state.cipherString);

        // If the crib is at the end, look for something in the
        // question that says something like "Ends with XX" or
        // XX can be found at the end
        if (
            pos === (ptstring.length - pt.length) &&
            (questionText.indexOf('END') >= 0 ||
                questionText.indexOf('FINAL') >= 0 ||
                questionText.indexOf('LAST') >= 0)
        ) {
            return true;
        }

        // If the crib is one letter from the end, look for something in the
        // question that mentions being the second letter
        if (
            (pos === 1 ||
                (pos === (ptstring.length - (pt.length + 1)))) &&
            (questionText.indexOf('2') >= 0 ||
                questionText.indexOf('2ND') >= 0 ||
                questionText.indexOf('SECOND') >= 0)
        ) {
            return true;
        }
        // We haven't found something that identifes the location, so see if they
        // mentioned the corresponding cipher text for the crib
        const ct = this.getCipherTextForCrib(pos, pt.length)
        if (ct !== '') {
            const rec = new RegExp('\\b' + ct.replace(/[ \s+]/g, '[\\s\\.,;\\-!]+') + '\\b');
            if (questionText.match(rec) !== null) {
                return true;
            }

        }

        return false;
    }
    /**
     * Remove all HTML elements from a string
     * @param str HTML String
     * @returns String without any HTML elements
     */
    public removeHtml(str: string): string {
        return super.removeHtml(str).replace(/&nbsp;/ig, ' ').replace(/ /g, ' ')
    }
    /**
     * Check for any errors we can find in the question
     */
    public validateQuestion(): void {
        super.validateQuestion();
        let msg = '';
        let sampleLink: JQuery<HTMLElement> = undefined;
        if (this.state.operation === 'words') {
            const criblook = this.minimizeString(this.state.crib).toUpperCase();

            if (criblook !== '') {
                const cribpos = this.placeCrib();
                // We don't have to tell them if we can't place the crib because that is already done by checkHintCrib
                if (cribpos !== undefined) {
                    const questionText = this.removeHtml(this.state.question.toUpperCase());
                    if (!this.findQuestionMatch(questionText, criblook, cribpos)) {
                        msg = `The Question Text does not specify where the Crib Text '${this.state.crib}' is placed`;
                    }
                }
            }
        }
        if (msg !== '') {
            sampleLink = $('<a/>', { class: 'sampq' }).text(' Show suggested Question Text');
        }
        this.setErrorMsg(msg, 'vq', sampleLink);
    }
    /**
     * Check to see if all the words in the current word cipher have a valid mapping
     * @returns True/false all words have been mapped
     */
    public ValidateAllWords(): boolean {
        if (this.state.words.length < this.baconianWords.length) {
            return false;
        }
        for (let slot in this.baconianWords) {

            const baconian = this.baconianWords[slot];
            const [word, punctuation] = this.getSlotWord(Number(slot));
            if (word === undefined ||
                this.wordlookup[baconian] === undefined ||
                !this.wordlookup[baconian].includes(word)) {
                return false
            }
        }
        return true;
    }
    /**
     * Figure out how hard the A/B letter mapping of a Words Baconian is to spot.
     * This works from the mapping itself so that older saved questions which
     * don't remember the pattern they were built from are still scored.
     * @returns Points to add for the pattern and a description of it
     */
    public classifyABPattern(): { points: number, text: string } {
        const map = this.state.abMapping
        // See if this is one of the standard blocks of As followed by Bs (the 1-9 and 13 buttons),
        // possibly toggled or shifted.  These are checked directly because the larger blocks
        // repeat every 14 to 26 letters, which is too long to find with the repeat check below.
        for (let half = 1; half <= 13; half++) {
            const block = this.repeatStr('A', half) + this.repeatStr('B', half)
            let full = ''
            while (full.length < map.length + block.length) {
                full += block
            }
            const shift = full.indexOf(map)
            if (shift < 0) {
                continue
            }
            if (half === 1) {
                return { points: 0, text: 'The A/B pattern simply alternates, which is the easiest pattern to spot.' }
            }
            // A shift of 0 is the plain block and a shift of half is the same block toggled B/A
            if (shift === 0 || shift === half) {
                return { points: 10, text: `The A/B pattern is a standard block of ${half}, which makes it about 10 points harder.` }
            }
            return { points: 20, text: `The A/B pattern is a standard block of ${half} shifted by an offset, which makes it about 20 points harder.` }
        }
        // Find the shortest length (up to half the alphabet) that the mapping repeats at
        let period = 0
        for (let p = 1; p <= map.length / 2 && period === 0; p++) {
            let repeats = true
            for (let i = 0; i + p < map.length; i++) {
                if (map.charAt(i) !== map.charAt(i + p)) {
                    repeats = false
                    break
                }
            }
            if (repeats) {
                period = p
            }
        }
        if (period === 0) {
            return { points: 40, text: 'The A/B pattern does not repeat, which makes it about 40 points harder.' }
        }
        // Anything else is a custom pattern
        const pattern = this.state.abPattern
        if (pattern !== undefined && pattern.length > 0 && this.state.abOffset !== undefined) {
            const offset = ((this.state.abOffset % pattern.length) + pattern.length) % pattern.length
            if (offset !== 0) {
                return { points: 40, text: `The A/B pattern is a custom pattern repeating every ${period} letters and shifted by an offset, which makes it about 40 points harder.` }
            }
        }
        return { points: 30, text: `The A/B pattern is a custom pattern repeating every ${period} letters, which makes it about 30 points harder.` }
    }
    /**
     * Figure out how hard the A Text/B Text of a Sequence Baconian are to tell apart
     * by comparing each position of the A Text with the same position of the B Text.
     * @returns Points to add for the pattern and a description of it
     */
    public classifySequencePattern(): { points: number, text: string } {
        // Get the plain text of each symbol along with any formatting applied to it
        const getSymbols = (text: string): { base: string, marks: string }[] => {
            return this.parseSetItems(text).map(item => {
                const str = item.map(piece => piece.text).join('').trim().normalize('NFKD')
                const format = item.map(piece => piece.wrappers.map(w => `${w.tag}${w.style}`).join('')).join('')
                let base = ''
                let marks = []
                for (const c of str) {
                    const code = c.charCodeAt(0)
                    // Combining diacritical marks (including the extended and supplement blocks)
                    if ((code >= 0x0300 && code <= 0x036f) || (code >= 0x1ab0 && code <= 0x1aff) ||
                        (code >= 0x1dc0 && code <= 0x1dff) || (code >= 0x20d0 && code <= 0x20ff) ||
                        (code >= 0xfe20 && code <= 0xfe2f)) {
                        marks.push(c)
                    } else {
                        base += c
                    }
                }
                return { base: base.toLowerCase(), marks: marks.sort().join('') + format }
            })
        }
        const aSyms = getSymbols(this.state.texta)
        const bSyms = getSymbols(this.state.textb)
        const len = Math.min(aSyms.length, bSyms.length)
        for (let i = 0; i < len; i++) {
            if (aSyms[i].base !== bSyms[i].base) {
                return { points: 70, text: 'The A Text and B Text use different symbols in the same position, which makes it about 70 points harder.' }
            }
        }
        const aMarks = new Set(aSyms.map(s => s.marks))
        const bMarks = new Set(bSyms.map(s => s.marks))
        if (aMarks.size <= 1 && bMarks.size <= 1) {
            return { points: 0, text: 'Every symbol in the A Text is marked the same way, as is every symbol in the B Text, which is the easiest kind of pattern to spot.' }
        }
        return { points: 35, text: 'The marks change from symbol to symbol within the A Text or B Text, which makes it about 35 points harder.' }
    }
    /**
      * Generate the recommended score and score ranges for a cipher
      * @returns Computed score ranges for the cipher and text description
      */
    public genScoreRangeAndText(): suggestedData {
        const qdata = this.analyzeQuote(this.state.cipherString)
        let suggested = 0
        let max = 0
        let min = 0
        let range = 0
        let text = ''
        let extra = ''
        let autoSolverText = ''
        if (this.state.operation === 'words') {
            // The work in a Words Baconian is mostly spotting the A/B pattern and
            // then looking up each word, so the length counts for less than the
            // pattern, the crib and how hard the Auto-Solver had to work.
            suggested = 250 + Math.round(qdata.len * 2)
            range = 20
            const pattern = this.classifyABPattern();
            suggested += pattern.points
            extra += ` ${pattern.text}`
            // A shorter crib reveals fewer letters, which makes the pattern harder to find
            const hints = this.countCribHints();
            const cribAdd = Math.max(0, (8 - hints) * 3)
            if (cribAdd > 0) {
                suggested += cribAdd
                extra += ` The crib only reveals ${hints} distinct letters, which makes it about ${cribAdd} points harder.`
            }
            if (this.state.autoSolverScore === undefined) {
                autoSolverText = `The Auto-Solver has not run on this question yet, so the score may need to be adjusted.`
            } else if (this.state.autoSolverScore === AUTOSOLVER_NOCRIB) {
                autoSolverText = `The Auto-Solver was not able to run without a Crib, so we add 60 points.`
                suggested += 60
            } else if (this.state.autoSolverScore === AUTOSOLVER_NOPATTERN) {
                autoSolverText = `The Auto-Solver was not able to determine the A/B pattern, so we add 50 points.`
                suggested += 50
            } else if (this.state.autoSolverScore > 1.25) {
                const add = Math.min(50, Math.round((this.state.autoSolverScore - 1.25) * 40))
                autoSolverText = `The Auto-Solver had to work harder than usual to determine the A/B pattern, so we add ${add} points [autosolverScore=${this.state.autoSolverScore.toFixed(2)}].`
                suggested += add
            }
        } else {
            let aSet = this.buildset(this.state.texta)
            let bSet = this.buildset(this.state.textb)
            range = 20
            if (this.state.operation === 'sequence') {
                suggested = 85 + Math.round(qdata.len * 3.5)
                const pattern = this.classifySequencePattern();
                suggested += pattern.points
                extra += ` ${pattern.text}`
                if (aSet.length > 4) {
                    const add = (aSet.length - 4) * 5
                    suggested += add
                    extra += ` The A Text has ${aSet.length} symbols to keep track of, which makes it about ${add} points harder.`
                }
            } else {
                suggested = 60 + Math.round(qdata.len * 4.5) + (aSet.length + bSet.length) * 4
                extra += ` There are ${aSet.length} A symbols and ${bSet.length} B symbols, which adds ${(aSet.length + bSet.length) * 4} points.`
            }
            if (aSet.length !== bSet.length) {
                suggested += 25
                range += 20
                extra += ` The A and B Texts have a different number of symbols, which makes it about 25 points harder.`
            }
            if (this.state.linewidth % 5 !== 0) {
                suggested += 25;
                range += 10;
                extra += ` The line width is not a multiple of 5, which makes it about 25 points harder.`
            }
        }
        min = Math.max(suggested - range, 125)
        max = suggested + range
        suggested += Math.round(range * Math.random() - (range / 2))

        let rangetext = ''
        if (max > min) {
            rangetext = ` (From a range of ${min} to ${max})`
        }
        if (qdata.len > 2) {
            text += `<p>There are ${qdata.len} characters in the quote.${extra}
             We suggest you try a score of ${suggested}${rangetext}</p>`
        }
        if (autoSolverText !== '') {
            text += `<p><b>NOTE:</b><em> ${autoSolverText}</em></p>`
        }
        if (this.state.operation === 'let4let') {
            text += `<p><b>NOTE:</b><em> The suggested score can not judge how hard the A Text/B Text symbols are to tell apart.
            If one simple visual rule separates them (such as hollow vs. filled, upper vs. lower case, or circled vs. plain),
            consider lowering the score by about 30 points.  If there is no visual rule and the symbols have to be
            memorized (such as a theme or unrelated symbols), consider raising it by about 40 points.</em></p>`
        } else if (this.state.operation === 'sequence') {
            text += `<p><b>NOTE:</b><em> If the A Text/B Text Pattern is really obvious or really obscure,
            you may want to adjust the score lower or higher as appropriate.</em></p>`
        }

        return { suggested: suggested, min: min, max: max, text: text }
    }
    /**
     * Locate the crib in the cipher and return the corresponding cipher text
     * characters
     * @param encoding Encoded cipher set
     * @param crib string to look for
     * @returns String containing Cipher text characters correspond to the crib
     */
    public placeCrib(crib: string = this.state.crib): number {
        // If they haven't given us a crib, then we don't have to worry about placing it
        if (crib === undefined || crib === '') {
            return 0;
        }
        const plaintext = this.minimizeString(this.getEncodingString());
        const criblook = this.minimizeString(crib);
        // See if the crib occurs anywhere in the cipher string
        let pos = plaintext.search(criblook);
        // If not found then we are done
        if (pos < 0) {
            return undefined;
        }
        // if we find the crib, just make sure there isn't a second copy at the end
        if (pos > 0 && pos < (plaintext.length - criblook.length)) {
            if (!plaintext.substring(plaintext.length - criblook.length).localeCompare(criblook)) {
                pos = plaintext.length - criblook.length;
            }
        }
        return pos;
    }
    /**
     * Determine how many crib letters are hinted
     * @param encoded The encoded content to check
     */
    public countCribHints(): number {
        // The crib is only used for the words baconian
        if (this.state.operation !== 'words') {
            return 0;
        }

        if (this.state.crib === undefined) {
            return 0
        }

        let hintcount = 0
        // Make sure we can find the crib
        const cribpos = this.placeCrib();
        if (cribpos === undefined) {
            return 0;
        }
        // Go through and figure out what letters we have mapped with the hint.
        // Only the letters covered by the crib count, not the whole quote.
        const criblen = this.minimizeString(this.state.crib).length;
        const plaintext = this.minimizeString(this.getEncodingString());
        const found: BoolMap = {}
        for (let i = cribpos; i < cribpos + criblen; i++) {
            const c = plaintext.charAt(i);
            if (c !== '' && !found[c]) {
                hintcount++;
                found[c] = true
            }
        }
        return hintcount
    }
    /**
     * Check to see that the Crib can be laced in the cipher
     * @param result The place to put any error messages
     * @param encoded The encoded content to check
     */
    public checkHintCrib(result: JQuery<HTMLElement>, encoded: encodedLines): void {
        let msg = '';

        // The crib is only used for the words baconian
        if (this.state.operation === 'words') {
            // Make sure we can find the crib
            const cribpos = this.placeCrib();
            if (cribpos === undefined) {
                msg = `Unable to find a place for the Crib Text '${this.state.crib}' in the Plain Text`;
            }
            // Go through and figure out what letters we have mapped with the hint
            $(".hinted").removeClass("hinted");
            const criblen = this.minimizeString(this.state.crib).length;
            for (let i = cribpos; i < cribpos + criblen; i++) {
                //lB
                let ciphertext = this.minimizeString(encoded.cipherword[i].toUpperCase());
                for (let j = 0; j < ciphertext.length; j++) {
                    let c = ciphertext.charAt(j);
                    $("#l" + c).addClass("hinted");
                }
            }
        }
        this.setErrorMsg(msg, 'mchc');
    }
    /**
     * genPreCommands() Generates HTML for any UI elements that go above the command bar
     * @returns HTML DOM elements to display in the section
     */
    public genPreCommands(): JQuery<HTMLElement> {
        const result = $('<div/>');
        // Show them what tests the question is used on
        this.genTestUsage(result);

        const radiobuttons = [
            { id: 'wrow', value: 'let4let', title: 'Letter for letter' },
            { id: 'mrow', value: 'sequence', title: 'Sequence' },
            { id: 'words', value: 'words', title: 'Words' },
        ];
        result.append(JTRadioButton(6, 'operation', radiobuttons, this.state.operation));
        result.append(this.createSuggestABDlg())

        this.genQuestionFields(result);
        this.genEncodeField(result);
        result.append(
            JTFLabeledInput(
                'Crib Text',
                'text',
                'crib',
                this.state.crib,
                'crib small-12 medium-12 large-12 opfield words',
                $('<a/>', { type: 'button', class: 'button primary tight', id: 'suggestcrib' }).text('Suggest Crib')
            )
        );
        result.append(this.createSuggestCribDlg());

        result.append(
            $('<p/>', { class: 'opfield words' }).text(
                'Click one of the options below to use a set of default options or manually enter a custom pattern.'
            )
        );
        // Group the pattern options and the mapping table so the table can be
        // centered relative to the options above it
        const abBlock = $('<div/>', { class: 'abblock opfield words' })
        result.append(abBlock)
        // Give them buttons to set the pattern easily along with a custom pattern option
        const patternDiv = $("<div/>", { class: "grid-x opfield words" })
        abBlock.append(patternDiv)
        const buttonDiv = $('<div/>', { class: "cell shrink abbuttons" })
        patternDiv.append(buttonDiv)
        buttonDiv.append(
            $('<button/>', {
                id: 'bt',
                type: 'button',
                class: 'button primary tiny rounded abset',
            }).text("Toggle B/A"))
        for (let i = 1; i < 10; i++) {
            buttonDiv.append(
                $('<button/>', {
                    id: 'b' + i,
                    type: 'button',
                    class: 'button primary tiny rounded abset',
                }).text(String(i)))
        }
        buttonDiv.append(
            $('<button/>', {
                id: 'b13',
                type: 'button',
                class: 'button primary tiny rounded abset',
            }).text("13"))
        patternDiv.append($('<div/>', { class: 'cell shrink abbuttons' }).text('or'))
        const customInput = JTFLabeledInputApply(
            'Custom A/B pattern',
            'text',
            'abpattern',
            '',
            'shrink abbuttons abcustom',
            'abgenerate',
            'Generate'
        );
        customInput.find('#abpattern').attr('placeholder', 'AABBAB');
        patternDiv.append(customInput)
        // Build a table to show the current A/B mapping of the letters
        const ABDiv = $("<div/>", { class: "grid-x align-center abmaprow opfield words" })
        abBlock.append(ABDiv)
        const tableDiv = $("<div/>", { class: "cell shrink" })
        ABDiv.append(tableDiv)
        const table = new JTTable({
            class: 'cell shrink tfreq',
        });
        const hrow = table.addHeaderRow();
        const brow = table.addBodyRow();
        for (const c of this.getCharset()) {
            hrow.add({
                settings: { id: 'a' + c },
                content: c,
            });
            brow.add({
                settings: { id: 'l' + c },
                content: 'A',
            });
        }
        tableDiv.append(table.generate());
        // Arrows to shift the pattern left or right, centered under the table
        const offsetDiv = $('<div/>', { class: 'aboffrow' })
        tableDiv.append(offsetDiv)
        offsetDiv.append(
            $('<button/>', {
                id: 'aboffl',
                type: 'button',
                class: 'aboff button primary tiny rounded',
            }).html('&#8592;'))
        offsetDiv.append($('<div/>').text('Optional Pattern Offset'))
        offsetDiv.append(
            $('<button/>', {
                id: 'aboffr',
                type: 'button',
                class: 'aboff button primary tiny rounded',
            }).html('&#8594;'))
        const div = $('<div/>', { class: 'grid-x opfield words' });
        div.append(this.genShiftButtonGroup('left'));
        for (let slot = 0; slot < 5; slot++) {
            div.append(this.genWordSelect(slot));
        }
        div.append(this.genShiftButtonGroup('right'));
        result.append(div);
        result.append(
            JTFLabeledInput(
                'A Text',
                'richtext',
                'texta',
                this.state.texta,
                'small-12 medium-6 large-6 opfield let4let sequence'
            )
        );
        result.append(
            JTFLabeledInput(
                'B Text',
                'richtext',
                'textb',
                this.state.textb,
                'small-12 medium-6 large-6 opfield let4let sequence'
            )
        );
        const ldiv = $('<div/>', { class: "grid-x grid-margin-x" })
        ldiv.append(
            JTFIncButton(
                'Line Width',
                'linewidth',
                this.state.linewidth,
                'cell shrink opfield let4let sequence'
            )
        );
        ldiv.append(JTFLabeledInput('Bitmap', 'checkbox', 'bitmap', false, 'cell shrink opfield let4let sequence'))
        ldiv.append(
            JTFIncButton(
                'Scale %',
                'zoom',
                100,
                'cell shrink opfield let4let sequence'
            )
        );
        result.append(ldiv)

        return result;
    }
    /**
     * Generates a stacked set of buttons for shifting the offset of the
     * word editing group
     * @param dir direction "left" or "right" for the button group
     */
    public genShiftButtonGroup(dir: 'left' | 'right'): JQuery<HTMLElement> {
        const result = $('<div/>', {
            class: 'cell small-1 medium-1 flex-container flex-dir-column',
        });
        const buttonConfigs = {
            left: [
                { id: '', title: '<' },
                { id: '3', title: '<<<' },
                { id: 'e', title: '|<' },
            ],
            right: [
                { id: '', title: '>' },
                { id: '3', title: '>>>' },
                { id: 'e', title: '>|' },
            ],
        };
        for (const config of buttonConfigs[dir]) {
            result.append(
                $('<button/>', {
                    id: 'w' + dir + config.id,
                    type: 'button',
                    class: 'wshift flex-child-auto button small-1 medium-1 w' + dir,
                }).text(config.title)
            );
        }
        return result;
    }

    /**
     * Creates a dropdown for selecting which word to assign to a Baconian element
     * @param slot Which position to create the word select for
     */
    public genWordSelect(slot: number): JQuery<HTMLElement> {
        const result = $('<div/>', {
            class: 'cell flex-dir-column small-2 medium-2 large-1',
        });
        result.append(
            $('<div/>', {
                class: 'flex-child-shrink',
            })
                .append(
                    $('<button/>', {
                        id: 'p' + String(slot),
                        'data-slot': slot,
                        class: 'psel button secondary float-right',
                    }).text(punctuationChars)
                )
                .append(
                    $('<div/>', {
                        id: 'v' + String(slot),
                        class: 'wtitle',
                    }).text('X')
                )
        );

        result.append(
            $('<select/>', {
                id: 'sel' + String(slot),
                'data-slot': slot,
                size: 15,
                class: 'wsel flex-child-grow',
            })
        );
        return result;
    }
    public updateWordSelects(): void {
        if (this.state.operation !== 'words') {
            return;
        }
        const maxwords = this.baconianWords.length;
        if (this.wordpos < 0 || maxwords <= 5) {
            this.wordpos = 0;
        } else if (this.wordpos > maxwords - 5) {
            this.wordpos = maxwords - 5;
        }
        // If we can't go any further left, disable the left button entries
        setDisabled('.wleft', this.wordpos === 0);
        setDisabled('.wright', this.wordpos >= maxwords - 5);
        // Now we need to go through all of the entries
        for (let slot = 0; slot < 5; slot++) {
            const slotpos = this.wordpos + slot;
            if (slotpos < maxwords) {
                setDisabled('#v' + slot, false);
                setDisabled('#p' + slot, false);
                setDisabled('#sel' + slot, false);
                // Now go through and repopulate all of the elements
                const sel = $('#sel' + slot).empty();
                const punctbutton = $('#p' + slot);
                const baconian = this.baconianWords[slotpos];
                const [slotword, punctuation] = this.getSlotWord(slotpos);
                $('#v' + slot).text(baconian);
                if (this.wordlookup[baconian] === undefined) {
                    setDisabled('#v' + slot, true);
                    setDisabled('#p' + slot, true);
                    setDisabled('#sel' + slot, true);
                } else {
                    if (punctuation !== '') {
                        punctbutton
                            .removeClass('secondary')
                            .addClass('primary')
                            .text(punctuation);
                    } else {
                        punctbutton
                            .removeClass('primary')
                            .addClass('secondary')
                            .text(punctuationChars);
                    }
                    for (const word of this.wordlookup[baconian]) {
                        let option;

                        if (word === slotword) {
                            option = $('<option/>', {
                                val: word,
                                selected: 'selected',
                            }).text(word);
                        } else {
                            option = $('<option/>', {
                                val: word,
                            }).text(word);
                        }
                        sel.append(option);
                    }
                }
            } else {
                setDisabled('#v' + slot, true);
                setDisabled('#p' + slot, true);
                setDisabled('#sel' + slot, true);
                $('#v').text('');
                $('#sel' + slot).empty();
            }
        }
    }
    /**
     * Pick a random word for every character, keeping any punctuation already chosen
     */
    public randomizeWords(): void {
        this.state.words = this.baconianWords.map((baconian, slot) => {
            const [slotword, punctuation] = this.getSlotWord(slot);
            const [word] = pickRandom(this.wordlookup[baconian] ?? [slotword]);
            return word + punctuation;
        });
    }
    private getSlotWord(slotpos: number): string[] {
        let slotword = this.state.words[slotpos];
        if (slotword === undefined || slotword === null) {
            slotword = '';
        }

        let punctuation = slotword.substring(slotword.length - 1);
        if (this.isValidChar(punctuation.toUpperCase())) {
            punctuation = '';
        } else {
            slotword = slotword.substring(0, slotword.length - 1);
        }
        return [slotword, punctuation];
    }
    /**
     * Determine if we have to change the font for a combining character
     * @returns Class modifier to select a font that supports combined characters
     */
    public getFontClass(): string {
        let result = ''
        if ((this.state.texta + this.state.textb).match(/[\u0300-\u036F]/) !== null) {
            result += ' combchar'
            this.useAltFont = true;
        } else {
            this.useAltFont = false;
        }
        return result
    }
    /**
     * Generate the HTML to display the answer for a cipher
     * @param testType Type of test (A/B/C, etc)
     * @returns HTML Elements for the answer
     */
    public genAnswer(testType: ITestType): JQuery<HTMLElement> {
        const result = $('<div/>');
        const cipherString = this.getEncodingString();
        const encoded = this.makeBaconianReplacement(cipherString, this.getEncodeWidth());
        let msg = ''
        // See if we have a CRIB to compare against.
        if (this.state.crib !== "" && this.state.crib !== undefined) {
            this.checkHintCrib(result, encoded)
        } else if (this.state.operation === 'words') {
            msg = `You need to provide a crib when doing a Word Baconian Cipher`;
        }
        this.setErrorMsg(msg, 'gawc')
        // This table only appears on the full answer key
        const table = new JTTable({ class: 'bacon ansblock notiny shrink cell unstriped' + this.getFontClass() });

        for (const line of encoded.lines) {
            const rowcipher = table.addBodyRow();
            const rowbaconian = table.addBodyRow();
            const rowanswer = table.addBodyRow();
            const rowblank = table.addBodyRow();

            for (let i in line.ciphertext) {
                // Spaces need to become nonbreaking space
                if (this.state.bitmap && this.state.operation !== 'words') {
                    let elem = $(line.ciphertext[i])
                    rowcipher.add({
                        settings: { class: "b" },
                        content: elem
                    })
                } else {
                    // let ct = line.ciphertext[i].replace(/ /g, '\xa0');
                    let ct = line.ciphertext[i].replace(
                        /<[^>]*>| /g,
                        match => match === ' ' ? '\xa0' : match,
                    );
                    rowcipher.add({
                        settings: { class: "b" },
                        content: ct
                    });
                }
                rowbaconian.add(line.baconian[i]);
                rowanswer.add({
                    settings: { class: 'a' },
                    content: line.plaintext[i]
                });
            }
            rowblank.add('\xa0');
        }
        result.append(table.generate());
        result.append(
            $('<div/>', {
                class: 'TOANSWER',
            }).text(this.state.cipherString)
        );
        return result;
    }
    /**
     * Generate the list of replacement encodings for a given baconian word cipher
     * @param str String to encode
     * @param maxEncodeWidth Maximum line length
     */
    public makeWordReplacement(str: string, maxEncodeWidth: number): encodedLines {
        const result: encodedLines = { lines: [], baconword: [], cipherword: [], plainword: [], plainanswer: [] };
        this.buildWordMap();
        this.buildBaconianWordList(str);
        let wordline = '';
        let baconline = '';
        let plaintextline = '';
        let prefix = '';
        let msg = '';
        // Iterate through each letter and look it up in the map
        for (let i = 0; i < this.baconianWords.length; i++) {
            let baconian = this.baconianWords[i];
            const [selword, punctuation] = this.getSlotWord(i);
            let resword = selword;
            // Make sure that the alphabet actually gives us a match
            if (this.wordlookup[baconian] === undefined) {
                // There were no words matching this
                msg = `Unable to find any words for ${baconian}, please consider a different pattern.`;
                resword = '[' + baconian + ']';
            } else {
                // If the word that they selected is still valid, use it
                if (this.wordlookup[baconian].indexOf(selword) >= 0) {
                    resword = selword;
                } else {
                    // Otherwise we just use the first one in the list
                    resword = this.wordlookup[baconian][0];
                }
            }
            // We now have:
            // resword - the chosen baconian encode word
            // baconian - the baconian characters for the word
            let plaintext = this.baconianPlain[i];//revBaconMap[baconian];
            result.plainword.push(plaintext);
            result.baconword.push(baconian);
            result.cipherword.push(resword);
            result.plainanswer.push(this.baconianPlain[i]);
            baconian = padToMatch(baconian, resword);
            if (plaintext.length === 1) {
                plaintext = padToMatch('  ' + plaintext, resword);
            } else {
                plaintext = padToMatch(' ' + plaintext, resword);
            }
            if (
                prefix === '.' ||
                wordline.length + resword.length + prefix.length > maxEncodeWidth
            ) {
                result.lines.push({
                    plaintext: (plaintextline + padToMatch('', prefix)).split(''),
                    baconian: (baconline + prefix).split(''),
                    ciphertext: (wordline + prefix).split(''),
                });
                wordline = resword;
                baconline = baconian;
                plaintextline = plaintext;
            } else {
                plaintextline += padToMatch('', prefix) + plaintext;
                baconline += prefix + baconian;
                wordline += prefix + resword;
            }
            if (punctuation === '.' || punctuation === '-') {
                prefix = punctuation;
            } else {
                prefix = punctuation + ' ';
            }
        }
        if (wordline !== '') {
            result.lines.push({
                plaintext: plaintextline.split(''),
                baconian: (baconline + prefix.trimEnd()).split(''),
                ciphertext: (wordline + prefix.trimEnd()).split('')
            });
        }
        this.setErrorMsg(msg, 'mwrpl');
        return result;
    }

    /**
     * Creates an HTML table to display the replacement of characters for printing
     * on the test
     * @param extraclass Extra class to add to the generated table
     */
    public genReplacementTable(
        extraclass: string
    ): JQuery<HTMLElement> {
        const table = new JTTable({
            class: 'prfreq shrink cell unstriped' + extraclass,
        });
        const headrow = table.addHeaderRow();
        const replrow = table.addBodyRow();

        headrow.add({
            settings: { class: 'topleft' },
        });
        replrow.add({ celltype: 'th', content: 'Replacement' });

        for (const key of Object.keys(baconMap)) {
            const repl = '', replClass = '';
            headrow.add(key);
            replrow.add({ celltype: 'td', settings: { class: replClass }, content: repl });
        }
        return table.generate();
    }

    /**
     * Generate the HTML to display the question for a cipher
     */
    public genQuestion(testType: ITestType): JQuery<HTMLElement> {
        const result = $('<div/>');
        const encoded = this.makeBaconianReplacement(this.getEncodingString(), this.getEncodeWidth());
        if (this.state.operation === 'words') {
            const wrapper = $('<div/>');
            wrapper.attr('style', 'margin: 0 auto; width: max-content;');
            for (const line of encoded.lines) {
                wrapper.append(
                    $('<div/>', {
                        class: 'BACON TOSOLVEQ' + this.getFontClass(),
                    }).text(line.ciphertext.join(''))
                );
            }
            result.append(wrapper);
            result.append(this.genReplacementTable(''));
        } else {
            const table = new JTTable({ class: 'bacon ansblock notiny shrink cell unstriped' + this.getFontClass() });
            const wrapper = $('<div/>');
            wrapper.attr('style', 'margin: 0 auto; width: max-content;');
            for (const line of encoded.lines) {
                const rowcipher = table.addBodyRow();
                const rowblank = table.addBodyRow();
                for (let i in line.ciphertext) {
                    // Spaces need to become nonbreaking space
                    if (this.state.bitmap) {
                        let elem = $(line.ciphertext[i])
                        rowcipher.add({
                            settings: { class: "b" },
                            content: elem
                        })
                    } else {
                        let ct = line.ciphertext[i].replace(/ /g, '\xa0');
                        rowcipher.add({
                            settings: { class: "b" },
                            content: ct
                        });
                    }
                }
                rowblank.add({ settings: { class: "w" }, content: '\xa0' });
            }
            wrapper.append(table.generate());
            result.append(wrapper);
        }
        this.setOutputZoom();
        return result;
    }
    /**
     * Generates the interactive editing for a cipher table of text
     * @param encoded Array of string arrays to output
     * @param qnum Question number that the table is for
     */
    public genInteractiveBaconianTable(encoded: encodedLines, qnum: number): JQuery<HTMLElement> {
        const qnumdisp = String(qnum + 1);
        const table = new JTTable({ class: 'ansblock cipherint baconian SOLVER' + this.getFontClass() });
        let pos = 0;
        const inputidbase = 'I' + qnumdisp + '_';
        const spcidbase = 'S' + qnumdisp + '_';
        const workidbase = 'R' + qnumdisp + '_';

        for (const splitLines of encoded.lines) {
            const cipherline = splitLines.ciphertext;
            // We need to generate a row of lines for each split up cipher text
            // The first row is the cipher text
            const rowcipher = table.addBodyRow();
            // followed by the replacement characters that they can use for trackign the baconian letters
            const rowunder = table.addBodyRow();
            // With boxes for the answers.  Note that we give them 5 boxes so they can put the answer in
            // any of them (or somewhere close to it)
            const rowanswer = table.addBodyRow();
            // With a blank row at the bottom
            const rowblank = table.addBodyRow();

            for (const c of cipherline) {
                let ct = c.replace(/ /g, '\xa0');
                // The word baconian only needs blocks under the valid characters but the
                // others get blocks under every character (since there is no restriction on
                // what the cipher characters can be)
                if (this.state.operation !== 'words' || this.isValidChar(c)) {
                    // We need to identify the cells which get the separator added/removed as a set
                    const spos = String(pos);
                    const sepclass = ' S' + spos;
                    // We have a clickable field for the separator character.  It is basically an
                    // upside down caret that is a part of the cipher text field
                    const field = $('<div/>')
                        .append($('<div/>', { class: 'ir', id: spcidbase + spos }).html('&#711;'))
                        .append(ct);
                    rowcipher.add({ settings: { class: 'q v ' + sepclass }, content: field });
                    // We have a box for them to put whetever baconian substitution in that they want
                    rowanswer.add({
                        celltype: 'td',
                        content: $('<input/>', {
                            id: inputidbase + spos,
                            class: 'awc',
                            type: 'text',
                        }),
                        settings: { class: 'e v' + sepclass },
                    });
                    // And lastly we have a spot for the answer.  Note that we actually have
                    // five spots per baconian character, but they really should only be filling in one.
                    rowunder.add({
                        celltype: 'td',
                        content: $('<input/>', {
                            id: workidbase + spos,
                            class: 'awr',
                            type: 'text',
                        }),
                        settings: { class: sepclass },
                    });
                    pos++;
                } else {
                    // Not a character to edit, so just leave a blank column for it.
                    rowcipher.add(ct);
                    rowanswer.add(ct);
                    rowunder.add(' ');
                }
                // And of course we need a blank line between rows
                rowblank.add({ settings: { class: 's' }, content: ' ' });
            }
        }
        return table.generate();
    }
    /**
     * Generate the HTML to display the interactive form of the cipher.
     * @param qnum Question number.  -1 indicates a timed question
     * @param testType Type of test
     */
    public genInteractive(qnum: number, testType: ITestType): JQuery<HTMLElement> {
        const qnumdisp = String(qnum + 1);
        const result = $('<div/>', { id: 'Q' + qnumdisp });
        const encoded = this.makeBaconianReplacement(this.getEncodingString(), this.getEncodeWidth());

        result.append(this.genInteractiveBaconianTable(encoded, qnum));

        result.append($('<textarea/>', { id: 'in' + String(qnum + 1), class: 'intnote' }));
        return result;
    }
    /**
     * Generate the score of an answered cipher
     * @param answerlong - the array of characters from the interactive test.
     */
    public genScore(answerlong: string[]): IScoreInformation {
        // Get what the question layout was so we can extract the answer
        const encoded = this.makeBaconianReplacement(this.getEncodingString(), this.getEncodeWidth());

        let solution: string[] = [];
        const answer: string[] = [];

        // Figure out what the expected answer should be
        if (this.state.operation === 'words') {
            solution = encoded.plainanswer;
        } else {
            for (const splitLines of encoded.lines) {
                for (const c of splitLines.plaintext) {
                    if (this.isValidChar(c)) {
                        solution.push(c);
                    }
                }
            }
        }
        // We need to pull out what they actually answered.  Essentially
        // If they answered anything, we will include it.  But if we manage
        // to go more than 5 blank characters past where we were expecting an
        // answer then we will force in a blank for them.  It basically lets
        // them put in characters for answer together but also allows them to put the
        // answer character anywhere in the 5 blocks under the cipher character
        for (const i in answerlong) {
            if (answerlong[i] !== ' ' && answerlong[i] !== '') {
                // Figure out how many spaces we happened to have missed in the meantime
                while (answer.length < Math.trunc((Number(i) - 1) / 5)) {
                    answer.push(' ');
                }
                answer.push(answerlong[i]);
            }
        }
        // Pad the answer to match the solution length
        while (answer.length < solution.length) {
            answer.push(' ');
        }
        // And let calculateScore do all the heavy lifting
        return this.calculateScore(solution, answer, this.state.points);
    }
    /**
     * Generate the HTML to display the solution for the cipher.
     * @param testType Type of test
     */
    public genSolution(testType: ITestType): JQuery<HTMLElement> {
        const result = $('<div/>');
        if (this.state.operation === 'words') {
            result.append($('<h3/>').text('The letters are mapped as:'));
            const table = new JTTable({ class: 'cell shrink ansblock' + this.getFontClass() });
            let row = table.addHeaderRow();

            for (const c of this.getCharset()) {
                row.add({ settings: { class: 'v' }, content: c });
            }
            row = table.addBodyRow();
            for (const c of this.state.abMapping) {
                row.add({ settings: { class: 'v' }, content: c });
            }
            result.append(table.generate());
            result.append($('<h3/>').text('How to solve'));
            this.isLoading = false;
            this.genBaconianWordsSolution(result);
        } else {
            result.append(
                $('<p/>').text(
                    "The A letters are represented by '" +
                    this.state.texta +
                    "' and the B letters by '" +
                    this.state.textb +
                    "'"
                )
            );
        }
        return result;
    }
    /**
     * Show the current state of the Auto-Solver A/B mapping table
     * @param target Place to output the table
     * @param solverData Current solver state
     */
    public showABKnownTable(target: JQuery<HTMLElement>, solverData: BaconianWordsSolverData): void {
        const table = new JTTable({ class: 'cell shrink ansblock' });
        let row = table.addHeaderRow();
        for (const c of this.getCharset()) {
            row.add({ settings: { class: 'v' }, content: c });
        }
        row = table.addBodyRow();
        for (const c of this.getCharset()) {
            row.add({ settings: { class: 'v' }, content: solverData.abKnown[c] });
        }
        target.append($('<div/>').append(table.generate()));
    }
    /**
     * Build a letter to A/B lookup from a full 26 character mapping string
     * @param mapping 26 character string of A/B values in charset order
     */
    public mappingToABMap(mapping: string): StringMap {
        const abmap: StringMap = {};
        const charset = this.getCharset();
        for (let i = 0; i < charset.length; i++) {
            abmap[charset.charAt(i)] = mapping.charAt(i);
        }
        return abmap;
    }
    /**
     * Decode a single cipher word using an A/B mapping
     * @param word Cipher word to decode
     * @param abmap Mapping of each letter to A/B ('?' for unknown)
     * @returns The decoded plain text letter(s) or '?' if it can't be decoded
     */
    public decodeWordWithMapping(word: string, abmap: StringMap): string {
        let bits = '';
        for (const c of word) {
            const ab = abmap[c];
            if (ab !== 'A' && ab !== 'B') {
                return '?';
            }
            bits += ab;
        }
        const letter = revBaconMap[bits];
        return letter === undefined ? '?' : letter;
    }
    /**
     * Determine the shortest repeating unit that a full mapping is built from
     * @param mapping 26 character string of A/B values in charset order
     * @returns The shortest prefix which tiles out to the full mapping
     */
    public getRepeatingUnit(mapping: string): string {
        for (let patlen = 1; patlen < mapping.length; patlen++) {
            let ok = true;
            for (let i = patlen; i < mapping.length; i++) {
                if (mapping.charAt(i) !== mapping.charAt(i % patlen)) {
                    ok = false;
                    break;
                }
            }
            if (ok) {
                return mapping.substring(0, patlen);
            }
        }
        return mapping;
    }
    /**
     * Check whether a candidate mapping decodes every cipher word to the answer
     * (this is where the Auto-Solver cheats by knowing the answer)
     * @param mapping 26 character string of A/B values in charset order
     * @param solverData Current solver state
     */
    public patternDecodesCorrectly(mapping: string, solverData: BaconianWordsSolverData): boolean {
        const abmap = this.mappingToABMap(mapping);
        for (let i = 0; i < solverData.cipherWords.length; i++) {
            const letter = this.decodeWordWithMapping(solverData.cipherWords[i], abmap);
            if (letter.indexOf(solverData.plainAnswer[i]) < 0) {
                return false;
            }
        }
        return true;
    }
    /**
     * Show a list of the candidate repeating patterns much like the potential
     * keyword table of the Nihilist solver
     * @param target Place to output the table
     * @param candidates Full mappings to display
     */
    public showPatternCandidates(target: JQuery<HTMLElement>, candidates: string[]): void {
        const table = new JTTable({ class: 'cell shrink ansblock' });
        table.addHeaderRow(['Repeating Pattern', 'Full Mapping']);
        for (const mapping of candidates) {
            table.addBodyRow([this.getRepeatingUnit(mapping), mapping]);
        }
        target.append($('<div/>').append(table.generate()));
    }
    /**
     * Find all repeating A/B patterns which are consistent with the letters we
     * have already determined and don't cause any cipher word to start with BB.
     * @param solverData Current solver state
     * @param rejected (output) pattern lengths that conflicted with the known letters
     * @param limit Stop looking once this many candidates have been found
     * @returns List of full 26 letter mappings worth testing
     */
    public findABPatternCandidates(solverData: BaconianWordsSolverData, rejected: number[], limit = 50): string[] {
        const charset = this.getCharset();
        const candidates: string[] = [];
        const seen: BoolMap = {};
        for (let patlen = 2; patlen <= 13; patlen++) {
            // See what the repeating unit of this length would have to look like
            const unit: string[] = new Array(patlen).fill('?');
            let ok = true;
            for (let i = 0; i < charset.length; i++) {
                const known = solverData.abKnown[charset.charAt(i)];
                if (known === '?') {
                    continue;
                }
                if (unit[i % patlen] === '?') {
                    unit[i % patlen] = known;
                } else if (unit[i % patlen] !== known) {
                    ok = false;
                    break;
                }
            }
            if (!ok) {
                rejected.push(patlen);
                continue;
            }
            // A pattern with too many undetermined slots isn't constrained enough
            // to be worth enumerating all of the fill-in choices
            const openSlots: number[] = [];
            for (let i = 0; i < patlen; i++) {
                if (unit[i] === '?') {
                    openSlots.push(i);
                }
            }
            if (openSlots.length > 6) {
                continue;
            }
            for (let fill = 0; fill < 1 << openSlots.length; fill++) {
                const trial = unit.slice();
                for (let b = 0; b < openSlots.length; b++) {
                    trial[openSlots[b]] = fill & (1 << b) ? 'B' : 'A';
                }
                let mapping = '';
                for (let i = 0; i < charset.length; i++) {
                    mapping += trial[i % patlen];
                }
                // A longer pattern can tile out to the same mapping as a shorter
                // one, so only keep the first copy we see
                if (seen[mapping]) {
                    continue;
                }
                seen[mapping] = true;
                // Throw out any mapping which would make a cipher word start with BB
                const abmap = this.mappingToABMap(mapping);
                let legal = true;
                for (const word of solverData.cipherWords) {
                    if (abmap[word.charAt(0)] === 'B' && abmap[word.charAt(1)] === 'B') {
                        legal = false;
                        break;
                    }
                }
                if (legal) {
                    candidates.push(mapping);
                    if (candidates.length >= limit) {
                        return candidates;
                    }
                }
            }
        }
        // The UI also offers block patterns (e.g. 13 A's followed by 13 B's)
        // whose repeat is longer than the lengths searched above, so try those
        // at every offset as well
        for (let blocklen = 7; blocklen <= 13; blocklen++) {
            const pattern = this.repeatStr('A', blocklen) + this.repeatStr('B', blocklen);
            for (let offset = 0; offset < pattern.length; offset++) {
                let mapping = '';
                let ok = true;
                for (let i = 0; i < charset.length; i++) {
                    const ab = pattern.charAt((i + offset) % pattern.length);
                    const known = solverData.abKnown[charset.charAt(i)];
                    if (known !== '?' && known !== ab) {
                        ok = false;
                        break;
                    }
                    mapping += ab;
                }
                if (!ok || seen[mapping]) {
                    continue;
                }
                seen[mapping] = true;
                const abmap = this.mappingToABMap(mapping);
                let legal = true;
                for (const word of solverData.cipherWords) {
                    if (abmap[word.charAt(0)] === 'B' && abmap[word.charAt(1)] === 'B') {
                        legal = false;
                        break;
                    }
                }
                if (legal) {
                    candidates.push(mapping);
                    if (candidates.length >= limit) {
                        return candidates;
                    }
                }
            }
        }
        return candidates;
    }
    /**
     * Step 1: Use the crib to fill in the initial A/B mapping entries.
     * @param target DOM element to output the steps into
     * @param solverData Current solver state
     * @param encoded The encoded cipher words
     * @param cribpos Position of the crib in the plain text
     * @param criblook Cleaned up crib string
     * @returns Boolean indicating the crib mapped without conflicts
     */
    public solveCribLetters(target: JQuery<HTMLElement>, solverData: BaconianWordsSolverData, encoded: encodedLines, cribpos: number, criblook: string): boolean {
        this.showStep(target, 'Step 1: Use the Crib to start the A/B mapping table');
        this.showStepText(target, `Each word of the cipher text encodes exactly one letter of the answer, with each of its five letters mapping to an A or a B. ` +
            `Since we know that the crib <b>${criblook}</b> starts at word ${cribpos + 1}, we can line up the Baconian pattern of each crib letter ` +
            `with its cipher word to learn the A/B values of the letters in that word.`);
        const table = new JTTable({ class: 'cell shrink ansblock' });
        table.addHeaderRow(['Crib Letter', 'Baconian', 'Cipher Word', 'New Mappings']);
        for (let i = 0; i < criblook.length; i++) {
            const word = solverData.cipherWords[cribpos + i];
            const pattern = encoded.baconword[cribpos + i];
            if (word === undefined || pattern === undefined) {
                break;
            }
            const learned: string[] = [];
            for (let j = 0; j < Math.min(word.length, pattern.length); j++) {
                const c = word.charAt(j);
                const ab = pattern.charAt(j);
                const cur = solverData.abKnown[c];
                if (cur === '?') {
                    solverData.abKnown[c] = ab;
                    learned.push(`${c}=${ab}`);
                } else if (cur !== ab) {
                    this.setErrorMsg(`Auto-Solver found a conflict: the letter ${c} would need to map to both ${cur} and ${ab}.  Check the Crib placement.`, 'si');
                    return false;
                }
            }
            table.addBodyRow([criblook.charAt(i), pattern, word, learned.length > 0 ? learned.join(', ') : '(nothing new)']);
        }
        target.append($('<div/>').append(table.generate()));
        let knowncount = 0;
        for (const c of this.getCharset()) {
            if (solverData.abKnown[c] !== '?') {
                knowncount++;
            }
        }
        this.showStepText(target, `That gives us ${knowncount} of the ${this.getCharset().length} letters:`);
        this.showABKnownTable(target, solverData);
        return true;
    }
    /**
     * Step 2: Since no Baconian letter pattern starts with BB, the first two
     * letters of a cipher word can never both map to B.
     * @param target DOM element to output the steps into
     * @param solverData Current solver state
     * @returns Number of additional letters deduced
     */
    public applyBBStartRule(target: JQuery<HTMLElement>, solverData: BaconianWordsSolverData): number {
        this.showStep(target, 'Step 2: No Baconian letter starts with BB');
        this.showStepText(target, `Looking at the Baconian alphabet, every letter pattern starts with AA, AB, or BA. None of them start with BB. ` +
            `That means the first two letters of a cipher word can never both map to B, which lets us pick up more letters.`);
        let deduced = 0;
        let found = true;
        while (found) {
            found = false;
            for (const word of solverData.cipherWords) {
                const c1 = word.charAt(0);
                const c2 = word.charAt(1);
                const k1 = solverData.abKnown[c1];
                const k2 = solverData.abKnown[c2];
                if (c1 === c2 && k1 === '?') {
                    solverData.abKnown[c1] = 'A';
                    this.showStepText(target, `The word <b>${word}</b> starts with the double letter <b>${c1}${c2}</b>.  They can't both be B, so <b>${c1}</b> must be A.`);
                } else if (k1 === 'B' && k2 === '?') {
                    solverData.abKnown[c2] = 'A';
                    this.showStepText(target, `The word <b>${word}</b> starts with <b>${c1}${c2}</b> and we already know that <b>${c1}</b> is B, so <b>${c2}</b> must be A.`);
                } else if (k2 === 'B' && k1 === '?') {
                    solverData.abKnown[c1] = 'A';
                    this.showStepText(target, `The word <b>${word}</b> starts with <b>${c1}${c2}</b> and we already know that <b>${c2}</b> is B, so <b>${c1}</b> must be A.`);
                } else {
                    continue;
                }
                deduced++;
                found = true;
            }
        }
        if (deduced === 0) {
            this.showStepText(target, `Unfortunately, looking at the start of every cipher word doesn't turn up any new letters this time.`);
        } else {
            this.showStepText(target, `That gets us ${deduced} more letter${deduced === 1 ? '' : 's'}:`);
            this.showABKnownTable(target, solverData);
        }
        return deduced;
    }
    /**
     * Generate a step by step walkthrough of how to solve a words Baconian
     * using the crib.  When it comes to picking between the possible A/B
     * patterns, the solver cheats slightly by checking each candidate against
     * the known answer, but presents it as testing which candidate decodes to
     * readable text.
     * @param target DOM element to put the output into
     */
    public async genBaconianWordsSolution(target: JQuery<HTMLElement>) {
        // If we are already in the process of loading then we need to request that
        // the loading process stop instead of starting it again.
        if (this.isLoading) {
            this.stopGenerating = true;
            return;
        }
        this.state.autoSolverScore = undefined;
        this.setErrorMsg('', 'si');
        const charset = this.getCharset();
        const encoded = this.makeBaconianReplacement(this.getEncodingString(), this.getEncodeWidth());
        if (encoded.cipherword.length === 0) {
            return;
        }
        this.stopGenerating = false;
        this.isLoading = true;

        const result = $('<div/>', { id: 'solution' });
        target.append(result);

        const solverData: BaconianWordsSolverData = { abKnown: {}, cipherWords: [], plainAnswer: [] };
        for (const c of charset) {
            solverData.abKnown[c] = '?';
        }
        for (let i = 0; i < encoded.cipherword.length; i++) {
            solverData.cipherWords.push(this.minimizeString(encoded.cipherword[i].toUpperCase()));
            solverData.plainAnswer.push(encoded.plainword[i]);
        }

        // Without a crib we have nothing to anchor the mapping table with
        const criblook = this.minimizeString(this.state.crib).toUpperCase();
        const cribpos = this.placeCrib();
        if (criblook === '' || cribpos === undefined) {
            this.state.autoSolverScore = AUTOSOLVER_NOCRIB;
            this.showSolvingNote(result, 'The Auto-Solver needs a Crib which can be found in the plain text in order to generate a solution.', 'alert');
            this.setErrorMsg('Auto-Solver is unable to run without a Crib.  Consider adding one.', 'si');
            this.isLoading = false;
            return;
        }

        if (!this.solveCribLetters(result, solverData, encoded, cribpos, criblook)) {
            this.isLoading = false;
            return;
        }
        if (await this.restartCheck()) { return }

        this.applyBBStartRule(result, solverData);
        if (await this.restartCheck()) { return }

        // Count how many of the letters actually used in the cipher are still
        // unknown.  This feeds into the difficulty score.
        const used: BoolMap = {};
        for (const word of solverData.cipherWords) {
            for (const c of word) {
                used[c] = true;
            }
        }
        let unknownUsed = 0;
        for (const c of charset) {
            if (used[c] && solverData.abKnown[c] === '?') {
                unknownUsed++;
            }
        }

        this.showStep(result, 'Step 3: Figure out the repeating A/B pattern');
        this.showStepText(result, `The mapping table is normally built by repeating a short A/B pattern across the alphabet. ` +
            `We can try each pattern length in turn, keeping only the ones that agree with the letters we already know ` +
            `and don't force any cipher word to start with BB.`);
        const rejected: number[] = [];
        const candidates = this.findABPatternCandidates(solverData, rejected);
        if (rejected.length > 0) {
            this.showStepText(result, `Pattern lengths ${rejected.join(', ')} conflict with the letters we have already mapped, so they can be eliminated immediately.`);
        }
        if (await this.restartCheck()) { return }

        let winner: string = undefined;
        let tested = 0;
        let shortcut = false;
        if (candidates.length > 0) {
            // Show them the candidate patterns much like the Nihilist solver
            // shows the potential keywords
            if (candidates.length === 1) {
                this.showStepText(result, `Only one pattern fits all of the constraints:`);
                this.showPatternCandidates(result, candidates);
            } else if (candidates.length <= MAXPATTERNTRIES) {
                this.showStepText(result, `That leaves ${candidates.length} patterns which are consistent with everything we know so far:`);
                this.showPatternCandidates(result, candidates);
            } else {
                this.showStepText(result, `That leaves ${candidates.length} patterns which are consistent with everything we know so far.  Here are the first ${MAXPATTERNTRIES} of them:`);
                this.showPatternCandidates(result, candidates.slice(0, MAXPATTERNTRIES));
            }
            if (candidates.length === 1) {
                this.showStepText(result, `We can check it by decoding the start of the cipher text.`);
            } else {
                this.showStepText(result, `We can decode the first few words with each one in turn, stopping as soon as one produces readable text.`);
            }
            const sampleLen = Math.min(8, solverData.cipherWords.length);
            const table = new JTTable({ class: 'cell shrink ansblock' });
            table.addHeaderRow(['Candidate Mapping', 'Start of Decode', 'Verdict']);
            for (const mapping of candidates) {
                if (tested >= MAXPATTERNTRIES) {
                    break;
                }
                tested++;
                const abmap = this.mappingToABMap(mapping);
                let decoded = '';
                let correct = true;
                for (let i = 0; i < solverData.cipherWords.length; i++) {
                    const letter = this.decodeWordWithMapping(solverData.cipherWords[i], abmap);
                    if (letter.indexOf(solverData.plainAnswer[i]) < 0) {
                        correct = false;
                    }
                    if (i < sampleLen) {
                        decoded += letter.charAt(0);
                    }
                }
                table.addBodyRow([mapping, decoded + '…', correct ? 'Readable text!' : "Doesn't look like real words"]);
                if (correct) {
                    winner = mapping;
                    break;
                }
            }
            result.append($('<div/>').append(table.generate()));
            if (winner !== undefined && tested < candidates.length) {
                const remaining = candidates.length - tested;
                this.showStepText(result, `Since we found readable text we don't need to try the remaining ${remaining} pattern${remaining === 1 ? '' : 's'}.`);
            }
            if (winner === undefined && candidates.length > tested) {
                // We ran out of tries before reaching the right pattern, so
                // take a shortcut.  Look through the remaining candidates for
                // the one which decodes correctly (and just in case the
                // enumeration capped out before reaching it, fall back to the
                // actual mapping)
                winner = candidates.slice(tested).find((mapping) => this.patternDecodesCorrectly(mapping, solverData));
                if (winner === undefined && this.patternDecodesCorrectly(this.state.abMapping, solverData)) {
                    winner = this.state.abMapping;
                }
                if (winner !== undefined) {
                    shortcut = true;
                    this.showSolvingNote(result, `None of the first ${tested} patterns produce readable text and there are still ${candidates.length - tested} more to go, ` +
                        `which is too many to sensibly try one by one.  Hopefully the problem is structured in a way (a longer crib or a hint in the question text) ` +
                        `that narrows down the choices.  Jumping ahead, the pattern that decodes the cipher text to readable words is <b>${this.getRepeatingUnit(winner)}</b> ` +
                        `giving the mapping <b>${winner}</b>.`, 'alert');
                    this.setErrorMsg('Auto-Solver found too many possible A/B patterns to try.  Consider a longer Crib.', 'si');
                }
            }
        }
        if (winner === undefined) {
            this.state.autoSolverScore = AUTOSOLVER_NOPATTERN;
            this.showSolvingNote(result, `None of the repeating patterns produce readable text, so the mapping table doesn't appear to be built from a repeating pattern.  The Auto-Solver can't finish from here.`, 'alert');
            this.setErrorMsg('Auto-Solver is unable to determine the A/B pattern.  Consider using a repeating pattern for the mapping table or a different Crib.', 'si');
            this.isLoading = false;
            return;
        }
        if (await this.restartCheck()) { return }

        this.showStep(result, 'Step 4: Decode the message');
        const winnerMap = this.mappingToABMap(winner);
        for (const c of charset) {
            solverData.abKnown[c] = winnerMap[c];
        }
        this.showStepText(result, `Filling out the whole mapping table with the winning pattern:`);
        this.showABKnownTable(result, solverData);
        let hasMulti = false;
        for (const word of solverData.cipherWords) {
            if (this.decodeWordWithMapping(word, winnerMap).length > 1) {
                hasMulti = true;
                break;
            }
        }
        if (hasMulti) {
            this.showStepText(result, `Where a word decodes to I/J or U/V we have to pick whichever letter makes sense in the answer.`);
        }
        const answerSpan = $('<span/>', { class: 'fpt' }).text(this.cleanString(this.state.cipherString.toUpperCase()));
        result.append(`Converting every cipher word through the table gives us the answer: `).append(answerSpan);

        // Score how hard this was: more patterns to test before finding the
        // right one and more unknown letters going into the pattern guess both
        // make it harder.  Having to shortcut past the tries means the solver
        // couldn't legitimately finish, so it scores above any normal solve.
        if (shortcut) {
            this.state.autoSolverScore = MAXPATTERNTRIES * 0.25 + unknownUsed * 0.1;
        } else {
            this.state.autoSolverScore = tested * 0.25 + unknownUsed * 0.1;
        }

        this.isLoading = false;
    }
    /**
     * Generates a dialog showing the choices for Cribs
     */
    public createSuggestCribDlg(): JQuery<HTMLElement> {
        const dlgContents = $('<div/>');
        dlgContents.append($('<div/>', { class: 'callout primary', id: 'suggestCribOpts' }));
        dlgContents.append(
            $('<div/>', { class: 'expanded button-group' })
                .append($('<a/>', { class: 'button cribRegenerate' }).text('Regenerate'))
                .append($('<a/>', { class: 'secondary button', 'data-close': '' }).text('Cancel'))
        );
        return JTFDialog('suggestCribDLG', 'Suggest Crib', dlgContents);
    }
    /**
     * Fill the Suggest Crib dialog with 10 random 4 and 5 letter cribs from the plain text.
     * The cribs are ranked by how many of the letters in the A/B mapping table they reveal,
     * with the regular ones picked from the top half and the harder ones from the bottom half.
     * The number of possible patterns is what the Auto-Solver would have to pick from.
     */
    public genCribSuggestions(): void {
        const output = $('#suggestCribOpts').empty();
        const charset = this.getCharset();
        const plaintext = this.minimizeString(this.getEncodingString());
        const encoded = this.makeBaconianReplacement(this.getEncodingString(), this.getEncodeWidth());
        // The solver steps write out their explanation, so give them a scratch place to put it
        const scratch = $('<div/>');
        const cribs: { crib: string; revealed: number; patterns: number }[] = [];
        const seen: BoolMap = {};
        for (let len = 4; len <= 5; len++) {
            for (let i = 0; i + len <= plaintext.length; i++) {
                const crib = plaintext.substring(i, i + len);
                if (seen[crib]) {
                    continue;
                }
                seen[crib] = true;
                const pos = this.placeCrib(crib);
                const solverData: BaconianWordsSolverData = { abKnown: {}, cipherWords: [], plainAnswer: [] };
                for (const c of charset) {
                    solverData.abKnown[c] = '?';
                }
                for (let j = 0; j < encoded.cipherword.length; j++) {
                    solverData.cipherWords.push(this.minimizeString(encoded.cipherword[j].toUpperCase()));
                    solverData.plainAnswer.push(encoded.plainword[j]);
                }
                if (!this.solveCribLetters(scratch, solverData, encoded, pos, crib.toUpperCase())) {
                    continue;
                }
                let revealed = 0;
                for (const c of charset) {
                    if (solverData.abKnown[c] !== '?') {
                        revealed++;
                    }
                }
                // Count the patterns the same way the Auto-Solver does
                this.applyBBStartRule(scratch, solverData);
                const patterns = this.findABPatternCandidates(solverData, [], Infinity)
                    .filter((mapping) => this.isReasonablePattern(mapping)).length;
                cribs.push({ crib: crib, revealed: revealed, patterns: patterns });
            }
        }
        if (cribs.length === 0) {
            output.text('The plain text is too short to suggest a crib.');
            return;
        }
        // Most letters revealed first, and fewer patterns to try breaks a tie
        const byRank = (a: { revealed: number; patterns: number }, b: { revealed: number; patterns: number }): number =>
            b.revealed - a.revealed || a.patterns - b.patterns;
        cribs.sort(byRank);
        const half = Math.ceil(cribs.length / 2);
        const regular = pickRandom(cribs.slice(0, half), 7).sort(byRank);
        const harder = pickRandom(cribs.slice(half), 3).sort(byRank);
        const table = new JTTable({ class: 'cell shrink suggestcrib' });
        table.addHeaderRow(['', 'Crib', `Letters Revealed (of ${charset.length})`, 'Possible Patterns']);
        for (const c of regular.concat(harder)) {
            const extraclass = harder.includes(c) ? ' warning' : '';
            const useButton = $('<a/>', { type: 'button', class: `button rounded cribset abbuttons${extraclass}`, 'data-crib': c.crib })
                .text('Use')
                .on('click', (e) => this.useCrib(e.target));
            table.addBodyRow([useButton, c.crib, String(c.revealed), String(c.patterns)]);
        }
        output.append(table.generate());
    }
    /**
     * Determine if a mapping comes from a pattern someone would reasonably use:
     * a short repeating pattern (4 or fewer long like AB or AAB), a block of A's
     * followed by a block of B's (like AAABB or the pattern buttons make), or two
     * of those blocks with every run at least 2 long (like AABBAAABBB)
     * @param mapping 26 character string of A/B values in charset order
     */
    public isReasonablePattern(mapping: string): boolean {
        const unit = this.getRepeatingUnit(mapping);
        if (unit.length <= 4) {
            return true;
        }
        // Rotate the repeat so that it starts at the beginning of a run
        let start = 0;
        while (unit.charAt(start) === unit.charAt((start + unit.length - 1) % unit.length)) {
            start++;
        }
        const runs = (unit.substring(start) + unit.substring(0, start)).match(/A+|B+/g);
        return runs.length === 2 || (runs.length === 4 && runs.every((run) => run.length >= 2));
    }
    /**
     * Put up the dialog to suggest a crib
     */
    public suggestCrib(): void {
        this.genCribSuggestions();
        $('#suggestCribDLG').foundation('open');
    }
    /**
     * Use the crib from a suggestion button
     * @param elem Use button that was clicked
     */
    public useCrib(elem: HTMLElement): void {
        this.markUndo(null);
        this.setCrib($(elem).attr('data-crib'));
        $('#suggestCribDLG').foundation('close');
        this.updateOutput();
    }
    /**
     * Generates a dialog showing the choices for AB patterns
     */
    public createSuggestABDlg(): JQuery<HTMLElement> {
        const dlgContents = $('<div/>');

        const xDiv = $('<div/>', { class: 'grid-x' })
        xDiv.append(JTFLabeledInput('ABText', "text", 'absample', "Learn", 'auto'))
        xDiv.append(JTFLabeledInput('Hard', 'checkbox', 'abhard', false, 'shrink'))
        dlgContents.append(xDiv);
        dlgContents.append($('<div/>', { class: 'callout primary', id: 'suggestabopts' }))
        dlgContents.append(
            $('<div/>', { class: 'expanded button-group' })
                .append($('<a/>', { class: 'button', id: 'genbtn' }).text('Generate'))
                .append(
                    $('<a/>', { class: 'secondary button', 'data-close': '' }).text(
                        'Cancel'
                    )
                )
        );
        const suggestABDlg = JTFDialog('SuggestABDLG', 'Suggest A/B Options', dlgContents);
        return suggestABDlg;
    }
    /**
     * Generate a hard AB suggestion pattern (double characters which can be grouped either way)
     * @param str String to create pattern with
     * @param total Total number of patterns found so far
     * @returns abSuggestion structure with name of pattern and patterned word
     */
    public pickHardABSuggestion(str: string, total: number): abSuggestion {
        const equiv4 = fourWayEquiv.length  // 4 possibilites in a set  [0,1] [2,3] [0,2] [1,3]    // [0,1]/[2,3]  [0,2]/[1,3]
        const equiv2 = pairEquiv.length   // 2 possibilities in a set
        const choices4 = [[0, 1, 2, 3], [0, 2, 1, 3]]
        const choices2of4 = [[0, 1], [2, 3], [0, 2], [1, 3]]
        let a1 = 'PLAIN'
        let b1 = 'PLAIN'
        let a2 = 'PLAIN'
        let b2 = 'PLAIN'

        let oddtext = ''
        let eventext = ''

        // Split the characters out into sets so we know what the sets are limited by
        for (let i = 0; i < str.length; i++) {
            if (i % 2 === 0) {
                oddtext += str.charAt(i)
            } else {
                eventext += str.charAt(i)
            }
        }
        // TODO: Figure out how to get a Line Pattern
        // 1 line pattern
        //  ┌┬┐└┴┘├┼┤╓╥╖╙╨╜╟╫╢─
        //  ╒╤╕╘╧╛╞╪╡╔╦╗╚╩╝╠╬╣═
        //  ┌┬┬┬┐  └┴┴┴┘  ├┼┼┼┤      ├┼┤╓╥╖╙╨╜╟╫╢─
        if ((total % 2) === 0) {
            // For a 4 way pattern, we have the pick of double paired letters.
            // For example À A̖ Á A̗  (Acute, Grave above and below)
            // We will create a string with the pattern as
            //    a1 a2 a1 a2 a1 
            //    b1 b2 b1 b2 b1
            const fourWaySlot = Math.floor(Math.random() * equiv4)
            const slotPick = Math.floor(Math.random() * choices4.length)
            const picks = choices4[slotPick]
            a1 = fourWayEquiv[fourWaySlot][picks[0]]
            a2 = fourWayEquiv[fourWaySlot][picks[1]]
            b1 = fourWayEquiv[fourWaySlot][picks[2]]
            b2 = fourWayEquiv[fourWaySlot][picks[3]]
        } else {
            // For a two way (half) pattern we will create strings alternating with unadorned charcters
            //   a  a1 a  a1
            //   b2 b  b2 b
            let twoWaySlot = Math.floor(Math.random() * (equiv2 + (equiv4 * choices2of4.length)))
            if (twoWaySlot < equiv2) {
                a1 = pairEquiv[twoWaySlot][0]
                b2 = pairEquiv[twoWaySlot][0]
            } else {
                const slotBasis = (twoWaySlot - equiv2) / choices2of4.length
                twoWaySlot = Math.floor(slotBasis)
                let slotPick = Math.floor((slotBasis - twoWaySlot) * choices2of4.length)
                a1 = fourWayEquiv[twoWaySlot][choices2of4[slotPick][0]]
                b2 = fourWayEquiv[twoWaySlot][choices2of4[slotPick][1]]
            }

        }
        // Make sure that the strings are renderable with the choice
        if (!validEquivSet(oddtext, alphaEquiv[a1]) || !validEquivSet(eventext, alphaEquiv[a2]) ||
            !validEquivSet(oddtext, alphaEquiv[b1]) || !validEquivSet(eventext, alphaEquiv[b2])) { return undefined; }
        // Package up the result
        const result = {
            s1: genDualEquivString(str, alphaEquiv[a1], alphaEquiv[a2]),
            s2: genDualEquivString(str, alphaEquiv[b1], alphaEquiv[b2]),
            s1name: a1 + '+' + a2,
            s2name: b1 + '+' + b2
        }
        return result
    }
    /**
     * Generate an easier AB suggestion pattern (single annotation which is all or nothing)
     * @param str String to create pattern with
     * @param total Total number of patterns found so far
     * @returns abSuggestion structure with name of pattern and patterned word
     */
    public pickBasicABSuggestion(str: string, total: number): abSuggestion {
        // The first that we generate will be of a known variety
        const predefinedSets: alphaEquivType[][] = [
            ['plain', 'above'],
            ['plain', 'below'],
            ['above', 'below'],
        ]
        // Determine the type we are 
        let [type1, type2] = [undefined, undefined]
        if (total < predefinedSets.length) {
            [type1, type2] = predefinedSets[total]
        }
        // Pick one of the types we ask for
        let pickedSets = pickRandomEquivSets(str, type1, type2)
        // If we couldn't find anything then let them know
        if (pickedSets.length < 2) {
            if (total < predefinedSets.length) {
                return this.pickBasicABSuggestion(str, predefinedSets.length + 1)
            }
            return undefined
        }
        // Package up the result
        const result = {
            s1: genEquivString(str, pickedSets[0]),
            s1name: pickedSets[0].name,
            s2: genEquivString(str, pickedSets[1]),
            s2name: pickedSets[1].name,
        }
        return result
    }
    /**
     * Populate the dialog with a set of AB suggestions. 
     * If the Hard bit is set we will generate the harder ones
     */
    public populateABSuggestions(): void {
        // we want to pick up to 10 choices
        let str = $('#absample').val() as string
        let isHard = $('#abhard').prop('checked')
        let chosen: BoolMap = {}
        let total = 0
        let result = $('#suggestabopts')
        result.empty()

        if (str.includes('j')) {
            result.append($('<div/>')
                .append($('<b/>').text('NOTE:'))
                .append('The text includes the letter j which doesn\'t render properly with some glyphs, the choices will be limited')
                .append($('<hr/>')))
        }

        // Try up to 25 times to get 10 unique suggestions.  If for some reason
        // we can't generate 10 unique suggestions, we will skip out
        for (let i = 0; i < 25 && total < 10; i++) {
            // Get a suggestion
            let pick: abSuggestion = undefined
            if (isHard) {
                pick = this.pickHardABSuggestion(str, total)
            } else {
                pick = this.pickBasicABSuggestion(str, total)
            }
            // Make sure we got a pick
            if (pick !== undefined) {
                // See if we saw this combination before (i.e. we generated the same random numbers)
                let nameCheck = pick.s1name + '-' + pick.s2name
                if (chosen[nameCheck] !== true) {
                    // This is a new combo, so let's run with it
                    chosen[nameCheck] = true

                    let div = $('<div/>', { class: "abchoice grid-x" });
                    // Show them the choices
                    div.append($('<div/>', { class: 'cell auto achoice BACON combchar', 'data-set': pick.s1name }).text(pick.s1));
                    div.append($('<div/>', { class: 'cell auto bchoice BACON combchar', 'data-set': pick.s2name }).text(pick.s2));
                    // Get two buttons for picking them 
                    let useButtonab = $("<a/>", {
                        'data-a': pick.s1,
                        'data-b': pick.s2,
                        type: "button",
                        class: "button keyset abbuttons",
                    }).html('Use A/B');
                    let useButtonba = $("<a/>", {
                        'data-a': pick.s2,
                        'data-b': pick.s1,
                        type: "button",
                        class: "button keyset abbuttons",
                    }).html('Use B/A');
                    const buttonGroup = $("<div/>", { class: "cell shrink button-group rounded shrink cmds" })
                    buttonGroup.append(useButtonab)
                    buttonGroup.append(useButtonba)
                    div.append(buttonGroup)
                    result.append(div)
                    total++
                }
            }
        }
        this.attachHandlers();
    }
    /**
     * Set the A/B Values from the suggested text
     * @param elem Element clicked on to set the AB values from
     */
    public setSuggestedAB(elem: HTMLElement): void {
        const jqelem = $(elem)
        const aSet = jqelem.attr('data-a')
        const bSet = jqelem.attr('data-b')
        $('#SuggestABDLG').foundation('close')
        this.markUndo('')
        this.setTexta(aSet)
        this.setTextb(bSet)
        this.updateOutput()
    }
    /**
     * Start the dialog for suggesting the A/B values
     */
    public suggestAB(): void {
        $('#genbtn').text('Generate')
        $('#suggestabopts').empty().append($('<p/>').text(`Type a word to use as a basis and then click generate`))
        $('#SuggestABDLG').foundation('open')
    }
    /**
     * Set up all the HTML DOM elements so that they invoke the right functions
     */
    public attachHandlers(): void {
        super.attachHandlers();
        $('#suggestcrib')
            .off('click')
            .on('click', () => {
                this.suggestCrib();
            });
        $('.cribRegenerate')
            .off('click')
            .on('click', () => {
                this.genCribSuggestions();
            });

        $('#texta')
            .off('richchange')
            .on('richchange', (e, newtext) => {
                const texta = newtext;
                let oldtexta = this.state.texta;
                if (oldtexta === undefined) {
                    oldtexta = '';
                }
                if (texta !== oldtexta) {
                    let oldtexta2 = oldtexta;
                    if (oldtexta === '') {
                        oldtexta2 = '&nbsp;';
                    }
                    // Don't push an undo operation if all that happened was that the
                    // rich text editor put a paragraph around our text
                    if (
                        texta !== '<p>' + oldtexta + '</p>' &&
                        texta !== '<p>' + oldtexta2 + '</p>'
                    ) {
                        this.markUndo('texta');
                    }
                    if (this.setTexta(texta)) {
                        // Don't call UpdateOutput() because it will recreate the RichText Input and move the cursor
                        // Instead this.load() does all the work we need
                        this.load();
                    }
                }
            });
        $('#textb')
            .off('richchange')
            .on('richchange', (e, newtext) => {
                const textb = newtext;
                let oldtextb = this.state.textb;
                if (oldtextb === undefined) {
                    oldtextb = '';
                }
                if (textb !== oldtextb) {
                    let oldtextb2 = oldtextb;
                    if (oldtextb === '') {
                        oldtextb2 = '&nbsp;';
                    }
                    // Don't push an undo operation if all that happened was that the
                    // rich text editor put a paragraph around our text
                    if (
                        textb !== '<p>' + oldtextb + '</p>' &&
                        textb !== '<p>' + oldtextb2 + '</p>'
                    ) {
                        this.markUndo('textb');
                    }
                    if (this.setTextb(textb)) {
                        // Don't call UpdateOutput() because it will recreate the RichText Input and move the cursor
                        // Instead this.load() does all the work we need
                        this.load();
                    }
                }
            });
        $('#abgenerate')
            .off('click')
            .on('click', () => {
                this.markUndo(null);
                this.setCustomPattern($('#abpattern').val() as string);
            });
        $('.aboff')
            .off('click')
            .on('click', (e) => {
                const id = $(e.target).attr('id') as string;
                this.markUndo(null);
                this.shiftABPattern(id === 'aboffl' ? -1 : 1);
            });
        $('#linewidth')
            .off('input')
            .on('input', (e) => {
                const linewidth = $(e.target).val() as number;
                this.markUndo(null);
                if (this.setLineWidth(linewidth)) {
                    this.updateOutput();
                }
            });
        $('#bitmap')
            .off('change')
            .on('change', (e) => {
                const checked = $(e.target).prop("checked");
                this.markUndo('bitmap');
                if (this.setBitmap(checked)) {
                    this.updateOutput()
                }
            });
        $('#zoom')
            .off('input')
            .on('input', (e) => {
                const zoom = $(e.target).val() as number;
                this.markUndo(null);
                if (this.setZoom(zoom)) {
                    this.updateOutput();
                }
            });
        $('.wshift')
            .off('click')
            .on('click', (e) => {
                const id = $(e.target).attr('id') as string;
                const type = id.substring(id.length - 1);
                let shift = 1;
                if (type === '3') {
                    shift = 3;
                } else if (type === 'e') {
                    shift = 999999;
                }
                if (id.charAt(1) === 'l') {
                    shift = -shift;
                }
                this.wordpos += shift;
                this.updateWordSelects();
            });
        $('.wsel')
            .off('change')
            .on('change', (e) => {
                const newword = $(e.target).val() as string;
                const slot = $(e.target).attr('data-slot');
                if (slot !== '') {
                    const wordslot = this.wordpos + Number(slot);
                    if (wordslot >= 0 && wordslot <= this.baconianWords.length) {
                        this.state.words[wordslot] = newword;
                        this.updateOutput();
                    }
                }
            });
        $('.randwords')
            .off('click')
            .on('click', () => {
                this.markUndo(null);
                this.randomizeWords();
                this.updateOutput();
            });
        $('.psel')
            .off('click')
            .on('click', (e) => {
                const slot = $(e.target).attr('data-slot');
                if (slot !== '') {
                    const wordslot = this.wordpos + Number(slot);
                    // eslint-disable-next-line prefer-const
                    let [slotword, punctuation] = this.getSlotWord(wordslot);
                    let punctpos = punctuationChars.indexOf(punctuation) + 1;
                    if (punctuation === '') {
                        punctpos = 0;
                    }
                    punctuation = punctuationChars.charAt(punctpos);
                    this.state.words[wordslot] = slotword + punctuation;
                    this.updateOutput();
                }
            });
        $('.abset')
            .off('click')
            .on('click', (e) => {
                const act = $(e.target).attr('id') as string;
                this.updateABTable(act)
            })
        $('#suggestab')
            .off('click')
            .on('click', () => {
                this.suggestAB()
            })
        $('#genbtn')
            .off('click')
            .on('click', () => {
                this.populateABSuggestions()
            })
        $('.keyset')
            .off('click')
            .on('click', (e) => {
                this.setSuggestedAB(e.target)
            })
    }
}
