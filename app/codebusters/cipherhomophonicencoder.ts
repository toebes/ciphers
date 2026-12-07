import { BoolMap, cloneObject, NumberMap, repeatToLength, shuffle, StringArrayMap, StringMap } from '../common/ciphercommon';
import {
    IOperationType,
    IState,
    ITestType,
    toolMode,
    ITestQuestionFields,
    IScoreInformation,
} from '../common/cipherhandler';
import { ICipherType } from '../common/ciphertypes';
import { JTButtonItem } from '../common/jtbuttongroup';
import { JTFDialog } from '../common/jtfdialog';
import { JTFIncButton } from '../common/jtfIncButton';
import { JTFLabeledInput } from '../common/jtflabeledinput';
import { JTRadioButton, JTRadioButtonSet } from '../common/jtradiobutton';
import { JTRow, JTTable } from '../common/jttable';
import { CipherEncoder, IEncoderState, suggestedData } from './cipherencoder';

interface ISolverWord {
    pt: string[];
    ct: string[];
    position: number;
    length: number;
    missing: number;
    unique: number;
    keywordCount: number[];
    pattern: string;
    candidates: string[];
}

interface ISolverData {
    /** The possible replacements for each letter based on the current crib and keyword */
    replacements: Array<[string[], string[]]>;
    /** The type of test we are trying to solve for */
    testType: ITestType;
    /** Extra class to add to any output tables */
    extraclass: string;
    /** Indicates where we already have warned them about this being too hard to solve */
    warned: boolean;
    /** Array indicating which letters in the key are already solved */
    known: boolean[];
    /** Last key check was valid */
    valid: boolean;
    /** Known keyword letters */
    keyword: string[];
    /** Reverse homophonic table */
    reverseHomophonicTable: StringMap;
    /** Character set */
    charset: string;
    /** Limit how many entries we output for a slot */
    limitUpdates: number[];
}

interface IHomophonicState extends IEncoderState {
    /** The type of operation */
    operation: IOperationType;
    /** The size of the chunking blocks for output - 0 means respect the spaces */
    blocksize: number;
    /** The choice of which random slot to use for each letter */
    randomSlot: number[];
    /** The number of alphabets to reveal */
    alphabetsToReveal: number;
}

interface ICribInfo {
    /** The printable plaintext string formatted like the problem */
    plaintext: string;
    /** The printable ciphertext string formatted like the problem */
    ciphertext: string;
    /** The offset in ciphertext characters from the start of the ciphertext */
    position: number;
    /** The length of the crib */
    criblen: number;
    /** The overall length of the cipher */
    cipherlen: number;
}

type CribKeySet = {
    set: number[];
    keystr: string;
    equiv: string[];
};

type CribKeySets = CribKeySet[][];

//  2 letters:    AB AC AD BC BD CD   01 02 03 12 13 23 
//  3 letters:    ABC ABD BCD         012 013 123
//  4 letters:    ABCD                1234
const cribHintPositions = {
    2: [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3],],
    3: [[0, 1, 2], [0, 1, 3], [1, 2, 3],],
    4: [[0, 1, 2, 3]]
}

const HOMOPHONE_COUNT = 4;
const ALPHABET_SIZE = 25;
const MAX_CIPHERTEXT_VALUE = HOMOPHONE_COUNT * ALPHABET_SIZE;

/**
 *
 * Homophonic Encoder
 *
 */
export class CipherHomophonicEncoder extends CipherEncoder {
    public activeToolMode: toolMode = toolMode.codebusters;
    public guidanceURL = 'TestGuidance.html#Homophonic';
    public usesHomophonicTable = false;
    public cipherName = "Homophonic";

    public homophonicTable: StringArrayMap = {};
    public reverseHomophonicTable: StringMap = {};
    public ctIndex = 0;
    public ptIndex = 1;

    public validTests: ITestType[] = [
        ITestType.None,
        ITestType.bstate,
        ITestType.bregional,
        ITestType.cregional,
        ITestType.cstate,
    ];

    public maxencodeWidth = 25;
    public maxencodeWidthDivA = 15;

    public defaultstate: IHomophonicState = {
        /** The current cipher type we are working on */
        cipherType: ICipherType.Homophonic,
        /** Currently selected keyword */
        keyword: '',
        /** The current cipher we are working on */
        cipherString: '',
        /** The current string we are looking for */
        findString: '',
        operation: 'crypt',
        blocksize: 5,
        randomSlot: [],
        alphabetsToReveal: 2,
    };
    public state: IHomophonicState = cloneObject(this.defaultstate) as IHomophonicState;
    private randomizePreview: number[] | undefined;
    private randomizeRolls: { reveal: number; slot: number }[] = [];
    public extraCmdButtons: JTButtonItem[] = [
        this.randomizeButton,
    ];

    /**
     * Restore the state from either a saved file or a previous undo record
     * @param data Saved state to restore
     */
    public restore(data: IState, suppressOutput = false): void {
        this.state = cloneObject(this.defaultstate) as IHomophonicState;
        this.copyState(this.state, data);
        this.setSourceCharset('ABCDEFGHIKLMNOPQRSTUVWXYZ');
        // Applying the defaults can reassign slots to fix a crib that falls below the alphabet minimum.
        this.setUIDefaults();
        if (!suppressOutput) {
            this.updateOutput();
        }
    }
    /**
     * Make a copy of the current state
     */
    public save(): IState {
        // We need a deep copy of the save state
        const savestate = cloneObject(this.state) as IState;
        return savestate;
    }
    /**
     * Initializes the encoder/decoder.
     * Make sure we have the right tables for the cipher checks
     */
    public init(lang: string): void {
        super.init(lang);
    }
    /**
     * getInteractiveTemplate creates the answer template for synchronization of
     * the realtime answers when the test is being given.
     * @returns Template of question fields to be filled in at runtime.
     */
    public getInteractiveTemplate(): ITestQuestionFields {
        const encoded = this.chunk(this.state.cipherString, this.state.blocksize);

        const result: ITestQuestionFields = {
            version: 2,
            answer: this.repeatStr(' ', encoded.length),
            replacements: this.repeatStr(' ', encoded.length),
            notes: '',
        };
        return result;
    }
    /**
     * Determines if this generator is appropriate for a given test
     * type.  For Division A and B, only decode is allowed
     * @param testType Test type to compare against
     * @param anyOperation Don't restrict based on the type of operation
     * @returns String indicating error or blank for success
     */
    public CheckAppropriate(testType: ITestType, anyOperation: boolean): string {
        let result = super.CheckAppropriate(testType, anyOperation);
        if (result === '' && testType !== undefined) {
            if (!anyOperation && (testType === ITestType.cregional ||
                testType === ITestType.cstate ||
                testType === ITestType.bregional ||
                testType === ITestType.bstate) &&
                this.state.operation === 'encode'
            ) {
                result = 'Encode problems are not allowed on ' + this.getTestTypeName(testType);
            }
            if (
                testType !== ITestType.bstate &&
                testType !== ITestType.cstate &&
                testType !== ITestType.None &&
                this.state.operation === 'decode'
            ) {
                result =
                    'Decode problems are not allowed on ' + this.getTestTypeName(testType);
            }
        }
        return result;
    }
    public setQuestionText(question: string): void {
        super.setQuestionText(question);
        this.validateQuestion();
        this.attachHandlers();
    }
    public setKeyword(keyword: string): boolean {
        let changed = super.setKeyword(keyword);
        this.updateMapping();
        if (changed) {
            this.validateQuestion();
            this.attachHandlers();
        }
        return changed;
    }
    /**
     * This function updates the random slot assignments for each character in the cipher string.
     * It preserves the existing random slot assignments for any characters that are still in the cipher string after the update,
     * but assigns new random slots for any new characters that have been added to the cipher string.
     */
    public updateRandom(): void {
        const characterCount = this.cleanString(this.state.cipherString).length;

        this.state.randomSlot.length = characterCount;

        for (let i = 0; i < characterCount; i++) {
            if (this.state.randomSlot[i] === undefined) {
                this.state.randomSlot[i] = Math.floor(Math.random() * HOMOPHONE_COUNT);
            }
        }
    }
    /**
     * This function updates the homophonic mapping based on the current keyword and crib settings.
     * It generates the possible replacements for each letter based on the current keyword and crib settings.
     */
    public updateMapping(): void {
        let keywordOffsets = [0, 0, 0, 0];
        const charset = this.getSourceCharset();
        let keyword = this.minimizeString(this.state.keyword)
            .toUpperCase()
            .padEnd(HOMOPHONE_COUNT, 'A')
            .slice(0, HOMOPHONE_COUNT);
        for (let i = 0; i < HOMOPHONE_COUNT; i++) {
            let k = keyword[i];
            if (k === 'J') {
                k = 'I';
            }
            const offset = (charset.length - charset.indexOf(k)) % charset.length;
            keywordOffsets[i] = offset >= 0 ? offset : 0;
        }
        // Now build the homophonic table based on the keyword offsets
        // Each keyword character rotates one 25-value ciphertext range.
        // Range 0 is 1-25, range 1 is 26-50, and so on.
        this.homophonicTable = {};
        this.reverseHomophonicTable = {};
        for (const c of charset) {
            // For each character, we have 4 possible homophones based on the keyword offsets
            this.homophonicTable[c] = [];
            for (let i = 0; i < HOMOPHONE_COUNT; i++) {
                const offset = keywordOffsets[i];
                const encodedVal = 1 + ((i * charset.length) + (offset + charset.indexOf(c)) % charset.length);
                this.homophonicTable[c].push(String(encodedVal))
                this.reverseHomophonicTable[String(encodedVal)] = c;
            }
        }
    }
    /**
     * It encodes a character using the homophonic cipher.
     * If forceKeyChar is provided, it forces the use of that particular homophone for the character.
     * @param char 
     * @param forceKeyChar 
     * @returns 
     */
    public encodeHomophonic(char: string, forceKeyChar: number = -1): string {
        // Implementation for encoding a character using the homophonic cipher
        let c = (char || '').toUpperCase();
        if (c === 'J') {
            c = 'I';
        }
        const cmap = this.homophonicTable[c];
        if (cmap === undefined) {
            return char;
        }
        if (forceKeyChar >= 0 && forceKeyChar < cmap.length) {
            return cmap[forceKeyChar];
        }
        const randIndex = Math.floor(Math.random() * cmap.length);
        return cmap[randIndex];
    }
    /**
     * It decodes a character using the homophonic cipher.
     * @param ctval The ciphertext value to decode
     * @returns The decoded plaintext character, or the original value if it is not a valid homophonic ciphertext value
     */
    public decodeHomophonic(ctval: string): string {
        // Implementation for decoding a character using the homophonic cipher
        const plaintext = this.reverseHomophonicTable[ctval];
        return plaintext !== undefined ? plaintext : ctval;
    }
    /**
     * Determine if the question text references the right pieces of this cipher
     */
    public validateQuestion(): void {
        super.validateQuestion();
        let msg = '';

        const questionText = this.state.question.toUpperCase();
        if (this.state.operation === 'crypt') {
            const cribpos = this.placeCrib();
            if (!this.isDecodeOperation(questionText)) {
                msg += `The Question Text doesn't appear to mention that the cipher needs to be decrypted.`;
            }
            if (cribpos !== undefined) {
                // Look to see if the crib appears in the question text

                if (cribpos.plaintext !== '' && this.minimizeString(questionText).indexOf(cribpos.plaintext) < 0) {
                    msg += ` The Crib Text '${this.state.crib}' doesn't appear to be mentioned in the Question Text.`;
                }
            }
        } else {
            let keyword = this.minimizeString(this.state.keyword);
            let hint = this.minimizeString(this.state.hint);
            // All of the letters in the hint must be in the keyword
            this.checkHint()
            // For an encode, they need to mention the key
            const key = this.minimizeString(this.state.keyword);
            if (this.state.operation === 'encode') {
                if (key !== '' && questionText.indexOf(key) < 0) {
                    msg += `The Key '${this.state.keyword}' doesn't appear to be mentioned in the Question Text.`;
                }
            } // For a decode, they need to mention the hint text
            else {
                if (hint.split('').some((c) => this.state.question.indexOf(c.toUpperCase()) < 0)) {
                    msg += `The Hint Text '${this.state.hint}' doesn't appear to be mentioned in the Question Text.`;
                }
            }
            if (this.state.operation === 'encode') {
                if (questionText.indexOf('ENCOD') < 0 && questionText.indexOf('ENCRY') < 0) {
                    msg += `The Question Text doesn't appear to mention that the cipher needs to be encoded.`;
                } else if (this.isDecodeOperation(questionText)) {
                    msg += `The Question Text appears to mention that the cipher needs to be decoded, but this is an encode problem`;
                }
            } else if (!this.isDecodeOperation(questionText)) {
                msg += `The Question Text doesn't appear to mention that the cipher needs to be decrypted.`;
            }
        }
        const sampleLink = $('<a/>', { class: 'sampq' }).text(' Show suggested Question Text');

        this.setErrorMsg(msg, 'vq', sampleLink);
    }
    /**
     * This function attempts to place the crib in the plaintext and returns information about the placement.
     * It returns undefined if the crib can't be placed.
     * @returns Information about the crib placement, including the plaintext, ciphertext, position, and lengths of the crib and cipher.
     */
    public placeCrib(): ICribInfo | undefined {
        if (this.state.operation !== 'crypt') {
            return undefined;
        }
        const crib = this.minimizeString(this.state.crib);
        const strings = this.buildReplacementHomophonic(this.minimizeString(this.state.cipherString), 9999);
        if (strings.length !== 1) {
            return undefined;
        }
        if (crib.length < 1) {
            return undefined;
        }
        const pta = strings[0][this.ptIndex]
        const cta = strings[0][this.ctIndex]

        // The arrays include the block separator spaces, so filter down to just the
        // encoded characters, keeping the plaintext and ciphertext in parallel
        const charset = this.getSourceCharset();
        const plainChars: string[] = [];
        const cipherChars: string[] = [];
        for (let i = 0; i < pta.length; i++) {
            const plainChar = pta[i];
            const encodedChar = plainChar === 'J' ? 'I' : plainChar;
            if (charset.includes(encodedChar)) {
                plainChars.push(plainChar);
                cipherChars.push(cta[i]);
            }
        }
        const plaintext = plainChars.join('');
        const cribpos = plaintext.indexOf(crib);
        if (cribpos < 0) {
            return undefined;
        }
        return {
            plaintext: plaintext.substring(cribpos, cribpos + crib.length),
            ciphertext: cipherChars.slice(cribpos, cribpos + crib.length).join(' '),
            position: cribpos,
            criblen: crib.length,
            cipherlen: plaintext.length,
        };
    }
    /**
     * This handles the Homophonic Cipher specific question options.
     * @param qOptions the array of options
     * @param langtext the language string (blank for English)
     * @param hinttext any hint text provided
     * @param fixedName name of the cipher
     * @param operationtext existing question text
     * @param operationtext2 additional question text for the specific cipher
     * @param cipherAorAn literally 'a' or 'an' for referring to a cipher type.
     */
    public addQuestionOptions(qOptions: string[], langtext: string, hinttext: string, fixedName: string, operationtext: string, operationtext2: string, cipherAorAn: string, warnlevel: string): boolean {

        if (this.state.operation !== 'crypt') {
            let keyword = this.minimizeString(this.state.keyword);
            if (keyword !== '') {
                let hint = this.minimizeString(this.state.hint);
                if (warnlevel === "") {
                    if (hint === keyword || hint === '') {
                        operationtext2 = ` using a keyword of ${this.genMonoText(keyword)}`
                    } else {
                        let hinttext = ''
                        let hintsorted = hint.split("").sort((a, b) => keyword.indexOf(a) - keyword.indexOf(b));
                        if (hint.length === 1) {
                            hinttext = ` the ${this.getPositionText(keyword.indexOf(hint) + 1)} letter as ${this.genMonoText(hint)}`
                        } else if (hint.length === 2) {
                            hinttext = ` the ${this.getPositionText(keyword.indexOf(hintsorted[0]) + 1)} letter ${this.genMonoText(hintsorted[0])} and the ${this.getPositionText(keyword.indexOf(hintsorted[1]) + 1)} letter ${this.genMonoText(hintsorted[1])}`
                        } else {
                            hinttext = ` the `
                            for (let i = 0; i < hint.length - 1; i++) {
                                hinttext += `${this.getPositionText(keyword.indexOf(hintsorted[i]) + 1)} letter ${this.genMonoText(hintsorted[i])}, `
                            }
                            hinttext += `and the ${this.getPositionText(keyword.indexOf(hintsorted[hint.length - 1]) + 1)} letter ${this.genMonoText(hintsorted[hint.length - 1])}`
                        }
                        operationtext2 = ` using a keyword that has ${hinttext}`;
                    }
                }
                else {
                    if (hint === '') {
                        hint = keyword;
                    }
                    let hinttext = ''
                    let hintsorted = hint.split("").sort();
                    if (hint.length === 1) {
                        hinttext = ` the letter ${this.genMonoText(hint)}`
                    } else if (hint.length === 2) {
                        hinttext = ` the letters ${this.genMonoText(hintsorted[0])} and ${this.genMonoText(hintsorted[1])}`
                    } else {
                        hinttext = ` the letters `
                        for (let i = 0; i < hint.length - 1; i++) {
                            hinttext += `${this.genMonoText(hintsorted[i])}, `
                        }
                        hinttext += `and ${this.genMonoText(hintsorted[hint.length - 1])}`
                    }
                    operationtext2 = ` using a keyword that has ${hinttext} in it`;
                }
            }

        } else {
            const cribpos = this.placeCrib();
            hinttext = ` ${this.getCribPlacement(cribpos)}`;
        }
        return super.addQuestionOptions(qOptions, langtext, hinttext, fixedName, operationtext, operationtext2, cipherAorAn, warnlevel);
    }
    /**
     * Update the GUI with a list of suggestions for questions
     * @param qcount Number of questions to find
     * @param action Callback function when a question is found
     * @returns Total number of questions found
     */
    public searchForQuestions(qcount: number, action: (count: number, question: string, warnlevel: string) => boolean, _warnlevel: string): number {
        if (this.state.operation == 'decode') {
            const normalCount = Math.ceil(qcount / 2);
            const warningCount = Math.floor(qcount / 2);
            return super.searchForQuestions(normalCount, action, "") + super.searchForQuestions(warningCount, action, "warning");
        }
        else {
            return super.searchForQuestions(qcount, action, "");
        }
    }
    /**
     * This function identifies the crib placement for cryptanalysis and returns question text describing the placement.
     * @param cribpos structure containing crib placement info from selected crib letters
     * @param ptstring the plaintext string
     * @return string describing what the selected cipher characters map to in plaintext.
     * @private
     */
    private getCribPlacement(cribpos: ICribInfo | undefined): string {
        let msg = '';
        if (cribpos === undefined) {
            msg += 'But <strong>the crib can not be found in the Plain Text</strong>. ';
        } else if (cribpos.position === 0) {
            msg += `The deciphered text starts with ${this.genMonoText(cribpos.plaintext)}.`;
        } else if (cribpos.position === cribpos.cipherlen - cribpos.criblen) {
            msg += `The deciphered text ends with ${this.genMonoText(cribpos.plaintext)}.`;
        } else {
            const startpos = this.getPositionText(cribpos.position + 1);
            const endpos = this.getPositionText(cribpos.position + cribpos.criblen);
            const displayedCrib = cribpos.ciphertext.split(' ').map(ct => this.plainCt100(ct)).join(' ');
            msg += `The ${startpos} through ${endpos} cipher characters (${this.genMonoText(displayedCrib)}) decode
                to be ${this.genMonoText(cribpos.plaintext)}.`;
        }
        return msg;
    }

    /**
      * Generate the recommended score and score ranges for a cipher
      * If the Block Size is non-zero, add 40 points.
      * A cryptanalysis is adjusted by the length of the crib and a decode by
      * how many letters of the keyword are given.
      * @returns Computed score ranges for the cipher and text description
      */
    public genScoreRangeAndText(): suggestedData {
        const qdata = this.analyzeQuote(this.state.cipherString)
        let testUsage = this.getTestUsage();
        let hint = this.minimizeString(this.state.hint);
        const usedOnB = testUsage.includes(ITestType.bregional) || testUsage.includes(ITestType.bstate);
        let text = ''
        let rangetext = ''
        let extra = ''
        let suggested = 0
        let range = 5
        let scaleFactor = 1
        let straightModifier = 120;
        if (this.state.cipherType === ICipherType.Homophonic) {
            range = 10
            suggested = Math.round(qdata.len * 2.25 + straightModifier)
            if (this.state.blocksize > 0) {
                suggested += 40;
                extra += ` The block size is not equal to zero, making it about 40 points harder.`;
            }
            if (this.state.operation === 'decode') {
                // The fewer keyword letters given, the more work to recover the keyword
                const keyword = this.minimizeString(this.state.keyword);
                const hintLetters = hint === '' ? keyword.length : hint.length;
                let add = 40;
                if (hintLetters <= 1) {
                    add = 150;
                } else if (hintLetters === 2) {
                    add = 125;
                } else if (hintLetters === 3) {
                    add = 75;
                }
                suggested += add;
                extra += ` A decode with ${hintLetters} keyword letter${hintLetters === 1 ? '' : 's'} given makes it about ${add} points harder.`;
            } else {
                // The shorter the crib, the less of the mapping is given away
                const criblen = this.minimizeString(this.state.crib).length;
                let add = -25;
                if (criblen <= 1) {
                    add = 75;
                } else if (criblen === 2) {
                    add = 50;
                } else if (criblen === 3) {
                    add = 0;
                } else if (criblen === 4) {
                    add = -15;
                }
                suggested += add;
                if (add > 0) {
                    extra += ` A crib of only ${criblen} letter${criblen === 1 ? '' : 's'} makes it about ${add} points harder.`;
                } else if (add < 0) {
                    extra += ` A crib of ${criblen} letters makes it about ${-add} points easier.`;
                }
            }
        } else {
            range = 15
            if (usedOnB) {
                scaleFactor = 1.1
            }
            suggested = Math.round(scaleFactor * (qdata.unique * 2.5 + qdata.len))
            if (Math.abs(this.state.offset) <= 3) {
                suggested -= 20
            }
            if (qdata.minlength === 1) {
                suggested -= 15
            } else if (qdata.minlength === 2) {
                suggested -= 10
            }
        }

        const min = Math.max(suggested - range, 0)
        const max = suggested + range
        suggested += Math.round(range * Math.random() - range / 2);
        if (max > min) {
            rangetext = ` (From a range of ${min} to ${max})`
        }
        if (qdata.len < 30) {
            text = `<p><b>WARNING:</b> <em>There are only ${qdata.len} characters in the quote, we recommend at least 30 characters for a good quote</em></p>`
        }
        if (qdata.len > 2) {
            text += `<p>There are ${qdata.len} characters in the quote.${extra}
             We suggest you try a score of ${suggested}${rangetext}</p>`
        }
        return { suggested: suggested, min: min, max: max, text: text }
    }
    /**
     * Set the operation for the encoder type
     * @param operation New operation type
     */
    public setOperation(operation: IOperationType): boolean {
        const changed = super.setOperation(operation)
        if (this.state.operation === 'decode') {
            this.guidanceURL = 'TestGuidance.html#Homophonic_Decode';
        } else {
            this.guidanceURL = 'TestGuidance.html#Homophonic';
        }
        this.checkCribAlphabets();
        return changed
    }
    /**
     * Cleans up any settings, range checking and normalizing any values.
     * This doesn't actually update the UI directly but ensures that all the
     * values are legitimate for the cipher handler
     * Generally you will call updateOutput() after calling setUIDefaults()
     */
    public setUIDefaults(): void {
        this.setOperation(this.state.operation);
        this.setCipherType(this.state.cipherType);
        this.setBlocksize(this.state.blocksize);
        this.setKeyword(this.state.keyword);
        this.setHint(this.state.hint);
        this.setAlpabetsToReveal(this.state.alphabetsToReveal);
        this.setCrib(this.state.crib);
    }
    public checkHint(): void {
        let emsg = ''
        const testUsage = this.getTestUsage();
        const usedOnB = testUsage.includes(ITestType.bregional) || testUsage.includes(ITestType.bstate);
        if (this.state.operation === 'decode') {
            // Make sure all of the hint characters occur exactly once in the crib
            const hintText = this.minimizeString(this.state.hint)
            const keyText = this.minimizeString(this.state.keyword)
            const minHint = usedOnB ? 3 : 2
            if (hintText.length < minHint) {
                emsg = `There needs to be at least ${minHint} hint characters provided`
            } else if (hintText.length > keyText.length) {
                emsg = `The hint text can not be longer than the keyword`
            } else {
                // We have enough characters, let's make sure that each of them occur in the keyword
                let seen: BoolMap = {}
                for (let c of hintText) {
                    if (!keyText.includes(c)) {
                        emsg = `The hint letter ${c} does not exist in the keyword ${keyText}`
                        break;
                    }
                    if (seen[c]) {
                        emsg = `The hint letter ${c} was used more than once in the hint ${hintText}`
                        break;
                    }
                    seen[c] = true
                }
            }
        } else if (this.state.operation === 'crypt') {
            const cribText = this.minimizeString(this.state.crib)
            const minCrib = usedOnB ? 3 : 2
            if (cribText.length < minCrib) {
                emsg = `There needs to be at least ${minCrib} crib characters provided`
            }
        }
        this.setErrorMsg(emsg, 'hint');

    }
    /**
     * Set the minimum number of alphabets revealed by the crib. Lowering it preserves existing slot assignments.
     * @param alphabetsToReveal Minimum number of alphabets to reveal
     * @returns Boolean indicating if the value actually changed
     */
    public setAlpabetsToReveal(alphabetsToReveal: number): boolean {
        let changed = false;
        let testUsage = this.getTestUsage();
        const usedOnB = testUsage.includes(ITestType.bregional) || testUsage.includes(ITestType.bstate);
        let minAlphabets = usedOnB ? 3 : 2;
        if (alphabetsToReveal < minAlphabets) {
            alphabetsToReveal = minAlphabets;
        } else if (alphabetsToReveal > 4) {
            alphabetsToReveal = 4;
        }
        if (this.state.alphabetsToReveal !== alphabetsToReveal) {
            this.state.alphabetsToReveal = alphabetsToReveal;
            changed = true;
        }
        if (this.checkCribAlphabets()) {
            changed = true;
        }
        return changed;
    }
    /**
     * Sets the crib value (state.crib)
     * @param crib new hint string
     * @returns Boolean indicating if the value actually changed
     */
    public setCrib(crib: string): boolean {
        let changed = super.setCrib(crib);
        if (this.checkCribAlphabets()) {
            changed = true;
        }
        return changed;
    }
    /**
     * Validates that the crib has enough unique letters to satisfy the alphabetsToReveal requirement.
     * @returns Boolean indicating if an update was made to the alphabet
     */
    public checkCribAlphabets(): boolean {
        let changed = false;
        let emsg = ''
        if (this.state.operation !== 'crypt') {
            this.setErrorMsg(emsg, 'criba');
            return changed;
        }
        const crib = this.minimizeString(this.state.crib);
        if (crib === '') {
            emsg = 'Crib is empty.';
        }
        let cribpos = this.placeCrib();
        if (emsg === '' && cribpos === undefined) {
            emsg = 'Unable to place crib.';
        }
        if (emsg === '' && cribpos.criblen < this.state.alphabetsToReveal) {
            emsg = `Crib is too short for the selected number of alphabets (${this.state.alphabetsToReveal}).`;
        }
        this.setErrorMsg(emsg, 'criba');
        if (emsg !== '') {
            return changed;
        }
        // Now check to see if the crib has enough unique letters to satisfy the alphabetsToReveal
        this.updateRandom();
        // Lets count how many unique random slots are used in the crib.  If there are not enough, we need to assign more random slots to the crib letters
        const uniqueList: number[][] = [[], [], [], []];
        for (let offset = 0; offset < cribpos.criblen; offset++) {
            const index = cribpos.position + offset;
            uniqueList[this.state.randomSlot[index]].push(index);
        }
        let uniqueCount = uniqueList.filter(a => a.length > 0).length;
        while (uniqueCount < this.state.alphabetsToReveal) {
            changed = true;
            let slotToChange = -1;
            for (let i = 0; i < uniqueList.length; i++) {
                if (uniqueList[i].length > 1) {
                    // Pick a random index from the list of indices that have this slot and remove it from the list
                    const indexToChange = uniqueList[i][Math.floor(Math.random() * uniqueList[i].length)];
                    uniqueList[i] = uniqueList[i].filter((index) => index !== indexToChange);
                    // Now we need to find a new random slot that is not already used in the crib
                    let newSlot = -1;
                    while (newSlot === -1) {
                        const candidateSlot = Math.floor(Math.random() * HOMOPHONE_COUNT);
                        if (uniqueList[candidateSlot].length === 0) {
                            newSlot = candidateSlot;
                        }
                    }
                    // Reassign the index to the new slot
                    uniqueList[newSlot].push(indexToChange);
                    this.state.randomSlot[indexToChange] = newSlot;
                    uniqueCount = uniqueList.filter(a => a.length > 0).length;
                    break;
                }
            }
        }
        return changed;
    }
    /**
     * Update the output based on current state settings.  This propagates
     * All values to the UI
     */
    public updateOutput(): void {
        this.showLengthStatistics();
        if (this.state.operation !== 'crypt') {
            $('.crib').hide();
            $('.hint').show();
        } else {
            $('.crib').show();
            $('.hint').hide();
        }
        JTRadioButtonSet('ciphertype', this.state.cipherType);
        JTRadioButtonSet('operation', this.state.operation);
        $('#blocksize').val(this.state.blocksize);
        $('#crib').val(this.state.crib);
        $('#hint').val(this.state.hint);
        super.updateOutput();
        const selectedAlphabetId = 'crib-alphabet-' + this.state.alphabetsToReveal;
        $('.alphabets[id^="crib-alphabet-"]').each((_index, button) => {
            const selected = button.id === selectedAlphabetId;
            $(button).toggleClass('primary', selected).toggleClass('secondary', !selected);
        });
        this.checkHint();
        this.checkDuplicateKeys();
        this.attachHandlers();
    }
    /**
     * genPreCommands() Generates HTML for any UI elements that go above the command bar
     * @returns HTML DOM elements to display in the section
     */
    public genPreCommands(): JQuery<HTMLElement> {
        const result = $('<div/>');
        this.genTestUsage(result);
        result.append(this.createSuggestKeyDlg('Suggest Key'))
        result.append(this.createSuggestCribDlg('Suggest Crib'))
        result.append(this.createSuggestHintDlg('Suggest Hint'))
        result.append(this.createRandomizeDialog());

        const radiobuttons = [
            { id: 'wrow', value: 'encode', title: 'Encode' },
            { id: 'mrow', value: 'decode', title: 'Decode' },
            { id: 'crow', value: 'crypt', title: 'Cryptanalysis' },
        ];
        result.append(JTRadioButton(6, 'operation', radiobuttons, this.state.operation));
        this.genQuestionFields(result);
        this.genEncodeField(result);

        const suggestButton = $('<a/>', { type: "button", class: "button primary tight", id: "suggestkey" }).text("Suggest Key")

        result.append(
            JTFLabeledInput(
                'Key',
                'text',
                'keyword',
                this.state.keyword,
                'small-12 medium-12 large-12',
                suggestButton
            )
        );
        const testUsage = this.getTestUsage();
        const usedOnB = testUsage.includes(ITestType.bregional) || testUsage.includes(ITestType.bstate);
        const cribAlphabets = usedOnB ? [3, 4] : [2, 3, 4];
        const cribAlphabetButtons = $(cribAlphabets.map((alphabet) =>
            $('<a/>', {
                type: 'button',
                class: `button ${alphabet === this.state.alphabetsToReveal ? 'primary' : 'secondary'} tight rounded alphabets`,
                id: 'crib-alphabet-' + alphabet,
            }).text(alphabet)[0]
        ));
        const suggestCribButton = $('<a/>', { type: "button", class: "button primary tight", id: "suggestcrib" }).text("Suggest Crib")
        result.append(JTFLabeledInput(
            'Crib Text',
            'text',
            'crib',
            this.state.crib,
            'crib small-12 medium-12 large-12',
            suggestCribButton,
            cribAlphabetButtons
        )
        );

        const suggestHintButton = $('<a/>', { type: "button", class: "button primary tight", id: "suggesthint" }).text("Suggest Hint")
        result.append(
            JTFLabeledInput(
                'Provided Keyword Letters',
                'text',
                'hint',
                this.state.hint,
                'hint small-12 medium-12 large-12',
                suggestHintButton
            )
        );

        const inputbox = $('<div/>', { class: 'grid-x grid-margin-x blocksize' });
        inputbox.append(JTFIncButton('Block Size', 'blocksize', this.state.blocksize, ''));
        result.append(inputbox);

        return result;
    }
    /** 
     * Set the block size for the homophonic encoding.  This controls how many characters are in each chunk for encoding.
     * A block size of 0 means that the encoding will respect the spaces in the original message and not split them up.
     * @param blocksize The block size to use for encoding
     * @return boolean indicating whether the block size was changed from the previous value
     */
    public setBlocksize(blocksize: number): boolean {
        let changed = false;
        if (this.state.blocksize !== blocksize) {
            this.state.blocksize = blocksize;
            changed = true;
        }
        return changed;
    }
    /**
     * Updates the stored state cipher string
     * This will change the random slot assigned to many characters, but we want to preserve the random slot
     * assignments for the crib, but everything else can change.  Note that it is possible that they may change
     * the crib (by deleting a character that was in the crib or putting the crib text earlier in the message),
     * in which case we will lose the random slot assignment for those characters.
     * 
     * @param cipherString Cipher string to set
     */
    public setCipherString(cipherString: string): boolean {
        let changed = false;
        if (this.state.cipherString !== cipherString) {
            changed = true;
            let cribpos = this.placeCrib();
            let saveSlots: number[] = []
            // Save the current random slot choices for the crib (if any) so that we can keep them the same after resetting the alphabet
            if (cribpos !== undefined) {
                saveSlots = this.state.randomSlot.slice(cribpos.position, cribpos.position + cribpos.criblen);
            }
            super.setCipherString(cipherString);
            this.updateRandom();
            // Restore saved crib random-slot assignments
            if (cribpos !== undefined) {
                cribpos = this.placeCrib();
                if (cribpos !== undefined) {
                    this.state.randomSlot.splice(cribpos.position, cribpos.criblen, ...saveSlots);
                }
            }
            this.checkCribAlphabets();
        }
        return changed;
    }
    /**
     * Render a character with an annotation to indicate that it is important for the crib placement and key deduction steps in the solution.  This is used in the solution to show the important characters in the crib placement and key deduction steps.
     * @param val Character to annotate
     * @returns HTML annotated character for display in the solution to show the important characters in the crib placement and key deduction steps.
     */
    public fixedCt100(val: string): string {
        if (val === '100') {
            return '[' + this.fixedCt('1') + ']' + this.fixedCt('00');
        }
        return this.fixedCt(val);
    }
    /**
     * @param val Homophonic ciphertext value
     * @returns Visual representation of ciphertext value (100 is shown as 00)
     */
    public plainCt100(val: string): string {
        if (val === '100') {
            return '00'
        }
        return val;
    }
    /**
     * This function builds the homophonic replacements for a given message based on the current settings.
     * Passing in a value of 9999 for the max encode width will ensure that it doesn't split the message into multiple lines for encoding.
     * @param msg The message to encode
     * @param maxEncodeWidth The maximum width of each chunk for encoding
     * @return An array of pairs of arrays, where each pair corresponds to a chunk of the message. The first element of the pair is the array of ciphertext characters, and the second element is the array of plaintext characters.
     */
    public buildReplacementHomophonic(msg: string, maxEncodeWidth: number): Array<[string[], string[]]> {
        const encoded = this.chunk(msg, this.state.blocksize);
        const result: Array<[string[], string[]]> = [];
        const charset = this.getSourceCharset();
        let message: string[] = [];
        let cipher: string[] = [];
        const msgLength = encoded.length;
        let lastSplit = -1;
        let ptindex = 0;

        for (let i = 0; i < msgLength; i++) {
            const messageChar = encoded[i].toUpperCase();
            let pt = messageChar
            if (pt === 'J') {
                pt = 'I'
            }
            const m = charset.indexOf(pt);
            if (m >= 0) {
                message.push(messageChar);
                let randomSlot = this.state.randomSlot[ptindex]
                if (randomSlot === undefined) {
                    randomSlot = Math.floor(Math.random() * HOMOPHONE_COUNT);
                }
                const ct = this.encodeHomophonic(messageChar, randomSlot);
                cipher.push(ct);
                ptindex++;
            } else {
                message.push(messageChar);
                cipher.push(messageChar);
                lastSplit = cipher.length;
                continue;
            }
            if (message.length >= maxEncodeWidth) {
                if (lastSplit === -1) {
                    result.push([cipher, message]);
                    message = [];
                    cipher = [];
                    lastSplit = -1;
                } else {
                    const plainPart = message.slice(0, lastSplit);
                    const cipherPart = cipher.slice(0, lastSplit);

                    message = message.slice(lastSplit);
                    cipher = cipher.slice(lastSplit);

                    result.push([cipherPart, plainPart]);
                }
            }
        }
        if (message.length > 0) {
            result.push([cipher, message]);
        }
        return result;
    }

    public buildHomophonic(msg: string, key: string): JQuery<HTMLElement> {
        const result = $('<div/>');
        const { width, extraclass } = this.getEncodeWidth(ITestType.None);
        this.updateMapping();
        let emsg = '';
        let source = this.ptIndex;
        let dest = this.ctIndex;
        if (this.state.operation !== 'encode') {
            source = this.ctIndex;
            dest = this.ptIndex;
        }

        // The homophonic alphabet uses the same position for I and J.
        const normalizedKey = this.minimizeString(key).replace(/J/g, 'I');
        if (normalizedKey === '') {
            emsg = 'No Key provided.';
        } else if (normalizedKey.length !== HOMOPHONE_COUNT ||
            new Set(normalizedKey).size !== HOMOPHONE_COUNT) {
            emsg = 'The homophonic keyword must contain exactly four distinct letters. I and J count as the same letter.';
        }
        this.setErrorMsg(emsg, 'vkey');

        // If we are doing Cryptanalysis, we need tthe Crib text
        emsg = '';
        if (this.state.operation === 'crypt') {
            const crib = this.minimizeString(this.state.crib);
            if (crib === '') {
                emsg = 'No Crib Text provided for Cryptanalysis.';
            } else if (this.minimizeString(msg).indexOf(crib) < 0) {
                emsg = 'Crib Text ' + this.state.crib + ' not found in Plain Text';
            }
        }
        this.setErrorMsg(emsg, 'vcrib');

        const strings = this.buildReplacementHomophonic(msg, width);
        const table = new JTTable({ class: 'ansblock shrink cell unstriped' + extraclass });
        for (const stringset of strings) {
            const rowpt = table.addBodyRow();
            const rowct = table.addBodyRow();
            const rowblank = table.addBodyRow();
            for (let i = 0; i < stringset[0].length; i++) {
                const pt = stringset[dest][i];
                const ct = this.plainCt100(stringset[source][i]);
                rowpt.add(pt);

                rowct.add({
                    settings: { class: 'o v' },
                    content: ct,
                });
                rowblank.add(' ');
            }
        }
        result.append(table.generate());
        return result;
    }
    /**
     * Loads up the values for the current cipher and generates the output for the user to see
     */
    public async load(): Promise<void> {
        /* If they want different sizes, rebuild the string in the chunk size */
        const encoded = this.chunk(this.cleanString(this.state.cipherString), this.state.blocksize);

        const key = this.minimizeString(this.state.keyword);
        this.clearErrors();
        this.validateQuestion();
        let res = this.buildHomophonic(encoded, key);
        $('#answer')
            .empty()
            .append(res);
        res = this.genSolution(ITestType.None);
        $('#sol')
            .empty()
            .append('<hr/>')
            .append(res);

        this.attachHandlers();
    }

    /**
     * Generate the score of an answered cipher
     * @param answer - the array of characters from the interactive test.
     */
    public genScore(answer: string[]): IScoreInformation {
        const { width } = this.getEncodeWidth(ITestType.None);
        const strings = this.buildReplacementHomophonic(this.state.cipherString, width);

        const dest = this.state.operation === 'encode'
            ? this.ctIndex
            : this.ptIndex;


        const solution: string[] = [];

        for (const strset of strings) {
            solution.push(...strset[dest]);
        }

        return this.calculateScore(solution, answer, this.state.points);
    }
    /**
     * Get the encoding information for a test
     * @param testType Type of test to generate for
     * @returns Width and extraclass to use for the encode table based on the type of test.
     *          For Division A, we less letters and a larger font for each line.
     */
    public getEncodeWidth(testType: ITestType): { width: number; extraclass: string } {
        if (testType === ITestType.aregional || testType === ITestType.astate) {
            return { width: this.maxencodeWidthDivA, extraclass: ' atest' };
        }
        return { width: this.maxencodeWidth, extraclass: '' };

    }
    /**
     * Generate the HTML to display the answer for a cipher
     */
    public genAnswer(testType: ITestType): JQuery<HTMLElement> {
        const result = $('<div/>', { class: 'grid-x' });
        const { width, extraclass } = this.getEncodeWidth(testType);

        const strings = this.buildReplacementHomophonic(this.state.cipherString, width);
        let keyword = '';
        for (const c of this.state.keyword.toUpperCase()) {
            if (this.isValidChar(c)) {
                keyword += c;
            }
        }

        const table = new JTTable({ class: 'ansblock shrink cell unstriped' + extraclass });
        for (const strset of strings) {
            let source = this.ptIndex;
            let dest = this.ctIndex;
            if (this.state.operation === 'encode') {
                source = this.ctIndex;
                dest = this.ptIndex;
            }
            const rowct = table.addBodyRow();
            const rowpt = table.addBodyRow();
            const rowblank = table.addBodyRow();
            for (let i = 0; i < strset[dest].length; i++) {
                let ct = this.plainCt100(strset[dest][i]);
                const pt = strset[source][i];
                rowct.add({
                    settings: { class: 'q' },
                    content: ct,
                });


                if (this.isValidChar(pt)) {
                    rowpt.add({
                        settings: { class: 'a' },
                        content: pt,
                    });
                } else {
                    rowpt.add(' ');
                }
                rowblank.add(' ');
            }
        }
        result.append(table.generate());

        return result;
    }
    /**
     * Map a character to the row lookup.  For Homophonic this is a pair of characters
     * @param keychar Keyword character
     * @returns Printable row title
     */
    public getRowKey(keychar: string): string {
        if (this.state.cipherType === ICipherType.Homophonic) {
            const charset = this.getCharset();
            const keyindex = charset.indexOf(keychar.toUpperCase());
            let keyset = Math.floor(keyindex / 2) * 2;
            return charset[keyset] + ',' + charset[keyset + 1];
        }
        return keychar
    }
    /**
     * Show a single row of the Homophonic table for a given keyword character.  This is used in the solution to show how to look up the cipher character based on the key and message character.
     * @param keychar 
     * @returns HTML rendered table
     */
    public showShortTable(keychar: string): JQuery<HTMLElement> {
        const result = $('<div/>', { class: 'grid-x' });
        const table = new JTTable({ class: 'shrink cell unstriped instlook instvig' });

        const charset = this.getCharset();
        const keyindex = charset.indexOf(keychar.toUpperCase());
        let headRow = table.addHeaderRow()
        headRow.add({
            celltype: 'td',
            content: ' ',
        });
        let splitRow = undefined
        if (keyindex > 1) {
            splitRow = table.addBodyRow()
            splitRow.add({
                celltype: 'th',
                content: '⋮',
            });
        }
        let lookupRow = table.addBodyRow()
        let colcount = (this.state.cipherType === ICipherType.Homophonic) ? charset.length / 2 : charset.length
        let lookupKey = this.getRowKey(keychar.toUpperCase());

        lookupRow.add({
            celltype: 'th',
            content: lookupKey,
        });

        for (let i = 0; i < colcount; i++) {
            const messageChar = charset.substring(i, i + 1);
            const cipherChar = this.encodeHomophonic(messageChar);
            headRow.add(messageChar);
            if (splitRow !== undefined) {
                splitRow.add('⋮');
            }
            lookupRow.add(cipherChar);
        }
        result.append(table.generate());
        return result;
    }
    public mapPattern(word: string): string {
        if (this.state.cipherType !== ICipherType.Homophonic) {
            return word
        }
        let result = '';
        const charset = this.getCharset();
        for (const c of word) {
            const keyindex = charset.indexOf(c.toUpperCase());
            let keyset = Math.floor(keyindex / 2) * 2;
            result += charset[keyset]
        }
        return result;
    }
    public allEquivalent(words: string[]): boolean {
        if (words.length < 2) {
            return true;
        }
        const pattern = this.mapPattern(words[0]);
        for (const word of words) {
            if (this.mapPattern(word) !== pattern) {
                return false;
            }
        }
        return true;
    }
    /**
    * Find the most likely unfinished words to check.
    *
    * An unfinished word is a cipher word that contains at least one unresolved
    * keyword letter. The result is sorted so the easiest/most useful words are
    * checked first.
    *
    * @param solvingData Current solving state
    * @returns Array of unfinished words ordered by likelihood of helping solve the cipher
    */
    public findUnfinishedWords(solvingData: ISolverData): ISolverWord[] {
        const unfinishedWords: ISolverWord[] = [];
        const wordlengths: number[] = []

        // Build the list of cipher word lengths from the original ciphertext.
        // This lets us recover word boundaries even though the replacement arrays
        // only contain cipher/plaintext symbols.
        let wordlen = 0
        for (let c of this.state.cipherString.toUpperCase()) {
            if (this.isValidChar(c)) {
                wordlen++
            } else {
                if (wordlen) {
                    wordlengths.push(wordlen)
                    wordlen = 0;
                }
            }
        }

        let wordIndex = 0;
        wordlengths.push(wordlen)


        let curWord: ISolverWord | undefined = undefined;
        let cipherpos = 0;

        // Finish the current word. Only keep useful unfinished words:
        // - at least one missing keyword letter
        // - longer than 3 letters
        // - At least 3 visible letters
        const finishWord = (): void => {
            if (curWord !== undefined && curWord.missing > 0 && curWord.length > 3 && (curWord.length - curWord.missing) >= 3) {
                unfinishedWords.push(curWord);
            }
            curWord = undefined;
        };

        for (const sets of solvingData.replacements) {
            const ctData = sets[this.ctIndex];
            const ptData = sets[this.ptIndex];

            // Walk through the replacement data and group consecutive cipher letters into words.
            for (let i = 0; i < ctData.length; i++) {
                const ct = ctData[i];
                const pt = ptData[i];

                // Matching ct/pt means this entry is punctuation, spacing, or another non-cipher symbol.
                if (ct === pt) {
                    continue;
                }

                cipherpos++;

                // Start a new word when we encounter the first cipher letter after a word boundary
                if (curWord === undefined) {
                    curWord = {
                        pt: [],
                        ct: [],
                        position: cipherpos, // 1-based cipher-letter position
                        length: 0,
                        missing: 0,
                        unique: 0,
                        keywordCount: [0, 0, 0, 0],
                        pattern: "",
                        candidates: []
                    };
                }

                const keywordPos = this.getKeywordPos(ct);

                curWord.pt.push(pt);
                curWord.ct.push(ct);
                curWord.length++;

                // Count letters whose keyword slot has not been solved yet.
                if (keywordPos >= 0 && keywordPos < curWord.keywordCount.length) {
                    if (solvingData.keyword[keywordPos] === ' ') {
                        curWord.missing++;
                        curWord.keywordCount[keywordPos]++;
                        if (curWord.keywordCount[keywordPos] === 1) {
                            curWord.unique++;
                        }
                        curWord.pattern += '.'
                    } else {
                        curWord.pattern += pt
                    }
                }
                // End the word once we have consumed its known cipher-text length.
                if (wordIndex < wordlengths.length && curWord.length === wordlengths[wordIndex]) {
                    wordIndex++;
                    finishWord();
                }
            }
        }
        // Flush the final word if the data ended in the middle of one.
        finishWord();

        // Prefer:
        // 1. fewer missing letters
        // 2. longer words
        // 3. fewer unique missing keyword slots
        unfinishedWords.sort((a, b) => {
            if (a.missing !== b.missing) {
                return a.missing - b.missing;
            }

            if (a.length !== b.length) {
                return b.length - a.length;
            }

            return a.unique - b.unique;
        });

        return unfinishedWords;
    }

    public matchWords(entry: ISolverWord): string[] {
        const matchedWords: string[] = []

        let pat = ""
        let patPos = entry.pattern.indexOf('.')
        if (patPos < 0) {
            pat = this.makeUniquePattern(entry.pattern, 1)
        } else {
            pat = this.makeUniquePattern(entry.pattern.slice(0, patPos), 1) + this.repeatStr(".", entry.pattern.length - patPos)
        }
        const re = new RegExp(`^${pat.toUpperCase()}$`);
        const reWord = new RegExp(`^${entry.pattern.toUpperCase()}$`)


        const freq = this.Frequent[this.state.curlang];

        for (const [patKey, wordEntries] of Object.entries(freq)) {
            // First filter which pattern buckets are worth checking.
            if (!re.test(patKey.toUpperCase())) {
                continue;
            }

            for (const wordEntry of wordEntries as string[][]) {
                const word = wordEntry[0];

                // Then filter actual words inside the matching bucket.
                if (reWord.test(word.toUpperCase())) {
                    matchedWords.push(wordEntry[0]);

                    // Stop early if there are too many possible matches.
                    if (matchedWords.length > 9) {
                        break;
                    }
                }
            }

            if (matchedWords.length > 5) {
                break;
            }
        }
        return matchedWords
    }

    public findPossibleKeywords(result: JQuery<HTMLElement>, solvingData: ISolverData): string[] {
        // We need to build a regex from the keyword that we have found
        let pattern = '^'
        let tomatch = ''
        for (const c of solvingData.keyword) {
            if (c === ' ') {
                pattern += '.'
                tomatch += '?'
            } else if (c === 'I') {
                pattern += '[IJ]'
                tomatch += c
            } else {
                pattern += c
                tomatch += c
            }
        }
        const found = []
        pattern += '$'
        const re = new RegExp(pattern.toUpperCase());

        let pat = this.makeUniquePattern("ABCD", 1);
        if (typeof this.Frequent[this.state.curlang][pat] !== "undefined") {
            let matches = this.Frequent[this.state.curlang][pat];
            for (const entry of matches) {
                if (re.test(entry[0])) {
                    found.push(entry[0])
                    if (found.length >= 10) {
                        break;
                    }
                }
            }
        }
        if (found.length >= 10) {
            result.append($('<p/>').html(`Since there are so many common words which match ${this.fixedKt(tomatch)} we can't make any reasonable
                guesses at this time for the keyword, so we will have to use other strategies `))
            found.length = 0
        } else if (found.length === 1) {
            result.append($("<p/>").html(`There is exactly one word "${this.fixedKt(found[0])}" which matches the keyword letters "${this.fixedKt(tomatch)}" we found so far, so we will run with it.`))
        } else if (found.length === 0) {
            result.append($("<p/>").html(`We were unable to find any words which match the keyword letters "${this.fixedKt(tomatch)}" we found so far,
                 so either we have made a mistake or the keyword is not a common English word.`))
        } else if (found.length <= 3) {
            result.append($("<p/>").html(`There are ${found.length} words (${this.fixedKtList(found)}) which match the keyword letters "${this.fixedKt(tomatch)}" so we can quickly try them to see if it gives us the answer.`))
        } else {
            result.append($('<p/>').html(`Since there ${found.length} words which match ${this.fixedKt(tomatch)} we can't make any reasonable
                guesses at this time for the keyword, so we will have to use other strategies `))
            found.length = 0
        }
        return found;
    }

    /**
     * 
     * @param result Location to put any output
     * @param solvingData Data structure containing the current state of the solver including the keyword and solved letters. This is used for showing the partial solution in the table as you solve each letter of the key for the cipher.
     * @param bestCandidate 
     * @param word 
     * @returns Successful match
     */
    public tryCandidateWord(result: JQuery<HTMLElement>, solvingData: ISolverData, candidate: ISolverWord, word: string): ISolverData | undefined {
        const localData: ISolverData = cloneObject(solvingData) as ISolverData;
        let found = true
        for (let i = 0; i < candidate.ct.length; i++) {
            const ct = candidate.ct[i]
            const pt = word[i]
            if (pt !== candidate.pt[i]) {
                found = false;
            }
            const slot = this.getKeywordPos(ct)
            if (localData.keyword[slot] === ' ') {
                localData.limitUpdates[slot] = 5;
                const kwIndex = this.getKeywordIndex(ct, pt)
                const kwslotchar = localData.charset[kwIndex]
                localData.keyword[slot] = kwslotchar
                if (parseInt(ct) === (slot * ALPHABET_SIZE) + 1) {
                    result.append($('<p/>').html(`Using the word ${this.fixedPt(word)} to fill in the slot has ${this.fixedPt(pt)} mapping to the ciphertext ${this.fixedCt100(ct)} 
                we know that it is in the ${this.getPositionText(slot + 1)} position because it is in the range ${slot * ALPHABET_SIZE + 1}-${(slot + 1) * ALPHABET_SIZE}.
                Since it is the the start of the range ${slot * ALPHABET_SIZE + 1} we know that it is the keyword letter ${this.fixedCt(kwslotchar)}.
                This gives us a mapping for that letter as:`));
                } else {
                    result.append($('<p/>').html(`Using the word ${this.fixedPt(word)} to fill in the slot has ${this.fixedPt(pt)} mapping to the ciphertext ${this.fixedCt100(ct)} 
                we know that it is in the ${this.getPositionText(slot + 1)} position because it is in the range ${slot * ALPHABET_SIZE + 1}-${(slot + 1) * ALPHABET_SIZE}.
                Counting backward in the alphabet from ${this.fixedCt(ct)} to the start of the range ${slot * ALPHABET_SIZE + 1} we find that the keyword letter is ${this.fixedPt(kwslotchar)}.
                This gives us a mapping for that letter as:`));
                }
                this.updateSolvingMap(localData, slot, kwIndex);
                this.showSlotMapping(result, localData, slot);
            }
        }
        result.append($('<p/>').html('Using that updated table, we try to fill in a few characters to see if it makes sense.'))
        result.append(this.showHomophonicDecodeStatus(localData));
        localData.limitUpdates.fill(0);

        if (found) {
            return localData
        }
        return undefined;
    }
    /**
     * Generate HTML content showing the step by step solution based on the crib placement and key deduction steps, including the imHomophonicnt characters in the crib placement and key deduction steps and how to orient the found key characters based on the crib placement.
     * @param solvingData Structure containing the current state of the solution including known letters and keyword deductions based on the crib placement.  This is used to show the current state of the solution based on the crib placement and key deduction steps.
     * @returns HTML content
     */
    public async genCryptanalysisSolution(solvingData: ISolverData, result: JQuery<HTMLElement>) {
        const cribpos = this.placeCrib();

        if (cribpos === undefined) {
            result.append($('<h3/>').text('Unable to place the crib'));
            return result;
        }
        solvingData.known = new Array<boolean>(cribpos.cipherlen);
        solvingData.known.fill(false);
        solvingData.keyword = [' ', ' ', ' ', ' ']

        for (let pos = cribpos.position; pos < cribpos.position + cribpos.criblen; pos++) {
            solvingData.known[pos] = true;
        }

        if (await this.restartCheck()) { return }

        this.showStep(result, "Step 1: Place the crib and determine the known letters of the key");

        result.append($('<p/>').text(`Using the crib information, fill in the known plaintext letters.
            At the same time, we also can note which letter in the keyword corresponds to each ciphertext value (1-25 is the first letter, 26-50 is the second, etc.). 
            As we determine a plaintext letter, we can also determine the corresponding key letter and fill in all the matching entries.`));
        result.append(this.showHomophonicDecodeStatus(solvingData));

        // Figure out how many letters we know from the crib and fill in the corresponding key letters based on the homophonic table.
        if (this.analyzeCribChars(result, cribpos, solvingData)) {
            result.append($('<p/>').text(`With that new information, we can fill in all the corresponding entries for those keyword positions giving us:`));
            result.append(this.showHomophonicDecodeStatus(solvingData));
        }
        return await this.genAnalysisStep2(solvingData, result);
    }
    /**
     * 
     * @param solvingData Structure containing the current state of the solution including known letters and keyword deductions based on the crib placement.  This is used to show the current state of the solution based on the crib placement and key deduction steps.
     * @param result Location to put any output
     * @returns HTML content
     */
    public async genAnalysisStep2(solvingData: ISolverData, result: JQuery<HTMLElement>) {
        let maxMatches = 1
        let tryFindKeywords = true
        let tryUnfinishedWords = true
        let tried: number[] = []
        for (let loop = 0; loop < HOMOPHONE_COUNT && solvingData.keyword.includes(' '); loop++) {
            if (await this.restartCheck()) { return }

            // Now we loop our strategy until we have it solved.  There are multiple prongs of attack here
            // 1) See if we can figure out the keyword since we know the positions of the letters in the keyword.
            // 2) If we don't know the keyword, look for the longest word that we are only missing one or two characters and see if we can guess it. 
            // 3) If that doesn't produce a result and there are only a couple of possible keywords, just try them!
            if (tryFindKeywords) {
                this.showStep(result, "Step 2a: See if we have enough information to determine the keyword");

                const found = this.findPossibleKeywords(result, solvingData)
                if (found.length === 1) {
                    // We have the keyword, so fill it in and call it a day
                    solvingData.keyword = [...found[0]]
                        .map(char => char === 'J' ? 'I' : char);

                    this.updateMappedKeyletters(solvingData);
                    break;
                }
                tryFindKeywords = false
                tryUnfinishedWords = true
            }

            if (await this.restartCheck()) { return }

            const unfinishedCandidates = this.findUnfinishedWords(solvingData);

            if (await this.restartCheck()) { return }

            let bestCandidate: ISolverWord | undefined = undefined
            for (const entry of unfinishedCandidates) {
                // The first time we are here, we only go for those that have a single missing letter
                if (loop === 0 && entry.missing > 1) {
                    continue;
                }
                if (tried.indexOf(entry.position) !== -1) {
                    continue;
                }
                let choice = this.matchWords(entry)
                if (choice.length > 0 && choice.length <= maxMatches) {
                    if (bestCandidate === undefined || choice.length < bestCandidate.candidates.length) {
                        bestCandidate = entry;
                        entry.candidates = choice
                    }
                }
                // result.append($('<p/>').html(`DEBUG: Unfinished word: ${entry.pt} against ${entry.ct} at ${entry.position} Pattern: ${entry.pattern} Missing: ${entry.missing} with [${entry.keywordCount.join(',')}] matched ${choice.length} words: [${choice.join(", ")}]`))
            }
            if (bestCandidate !== undefined) {
                this.showStep(result, "Step 2b: See if we see any obvious missing letters we can fill in the plaintext");
                if (bestCandidate.candidates.length === 1) {
                    result.append($('<p/>').html(`We see a potential word with ${this.fixedPt(bestCandidate.pattern.replaceAll('.', '?'))} which matches one word: ${this.fixedPtList(bestCandidate.candidates)} which we will try to see if it works out`))
                } else {
                    result.append($('<p/>').html(`We see a potential word with ${this.fixedPt(bestCandidate.pattern.replaceAll('.', '?'))} which matches ${bestCandidate.candidates.length} words: [${this.fixedPtList(bestCandidate.candidates)}].
                 We will try them one at a time to see which works out the best`))
                }
                let successful = false
                tried.push(bestCandidate.position)
                for (const word of bestCandidate.candidates) {
                    const newData = this.tryCandidateWord(result, solvingData, bestCandidate, word)
                    if (newData !== undefined) {
                        solvingData = newData
                        tryFindKeywords = true;
                        result.append($('<p/>').html(`That looks promising, so we will continue with it.`))
                        successful = true
                        break;
                    }
                }
                if (!successful) {
                    result.append($('<p/>').html(`Unfortunately we couldn't find a match so we will have to look for something else.`))
                }
            } else if (tryUnfinishedWords) {
                this.showStep(result, "Step 2b: See if we see any obvious missing letters we can fill in the plaintext");
                result.append($('<p/>').html(`Unfortunately we don't see anything obvious right now so we will look a bit harder.`))

            }
            tryUnfinishedWords = false
            maxMatches += 2;
        }
        const inComplete = solvingData.keyword.some(s => s === ' ');

        if (inComplete) {
            this.showStep(result, $('<span>').html(`Incomplete: We haven't found all of the letters of the keyword, but have a partial idea that it is ${this.fixedKt(solvingData.keyword.join(''))}`));
            result.append($('<p/>').html(`We will have to find some other strategy to determine the remaining letters`))
        } else {
            this.showStep(result, $('<span>').html(`Success: We have found all of the letters of the keyword to see that it is ${this.fixedKt(solvingData.keyword.join(''))}`));
            result.append($('<p/>').html(`We can us this to decode any remaining letters`))
        }

        result.append(this.showHomophonicDecodeStatus(solvingData));
        return result;
    }
    public analyzeCribChars(result: JQuery<HTMLElement>, cribpos: ICribInfo, solvingData: ISolverData): boolean {
        let changed = false
        const ctvals = cribpos.ciphertext.split(' ');
        for (let pos = 0; pos < cribpos.criblen; pos++) {
            const ct = ctvals[pos];
            const pt = cribpos.plaintext[pos];
            // Figure out which spot this one is.
            const slot = this.getKeywordPos(ct);
            if (solvingData.keyword[slot] === ' ') {
                changed = true
                // We have a letter in a slot we haven't filled in yet, let's fill it in based on what we were told
                const kwIndex = this.getKeywordIndex(ct, pt);
                if (parseInt(ct) === (slot * ALPHABET_SIZE) + 1) {
                    result.append($('<p/>').html(`Based on the crib character ${this.fixedPt(pt)} mapping to the ciphertext ${this.fixedCt100(ct)} 
                we know that it is in the ${this.getPositionText(slot + 1)} position because it is in the range ${slot * ALPHABET_SIZE + 1}-${(slot + 1) * ALPHABET_SIZE}.
                Since ${this.fixedCt(ct)} is the start of the range ${slot * ALPHABET_SIZE + 1} it is the keyword letter ${this.fixedKt(solvingData.charset[kwIndex])}
                This gives us a mapping for that letter as:`));
                } else {
                    result.append($('<p/>').html(`Based on the crib character ${this.fixedPt(pt)} mapping to the ciphertext ${this.fixedCt100(ct)} 
                we know that it is in the ${this.getPositionText(slot + 1)} position because it is in the range ${slot * ALPHABET_SIZE + 1}-${(slot + 1) * ALPHABET_SIZE}.
                Counting backward in the alphabet from ${this.fixedCt(ct)} to the start of the range ${slot * ALPHABET_SIZE + 1} we find that the keyword letter is ${this.fixedKt(solvingData.charset[kwIndex])}
                This gives us a mapping for that letter as:`));
                }

                this.updateSolvingMap(solvingData, slot, kwIndex);
                this.showSlotMapping(result, solvingData, slot);
            }
        }
        return changed
    }

    public showSlotMapping(result: JQuery<HTMLElement>, solvingData: ISolverData, slot: number): void {
        const table = new JTTable({ class: `ansblock shrink cell unstriped` });
        const ctRow = table.addHeaderRow();
        const ptRow = table.addBodyRow();
        for (let i = slot * solvingData.charset.length; i < (slot + 1) * solvingData.charset.length; i++) {
            const ct = String(i + 1);
            ctRow.add(ct);
            ptRow.add(solvingData.reverseHomophonicTable[ct]);
        }
        result.append(table.generate());
    }

    public updateSolvingMap(solvingData: ISolverData, slot: number, kwIndex: number) {
        let charcount = solvingData.charset.length
        solvingData.keyword[slot] = solvingData.charset[kwIndex];
        for (let i = slot * charcount; i < (slot + 1) * charcount; i++) {
            solvingData.reverseHomophonicTable[String(i + 1)] = solvingData.charset[(kwIndex + i) % charcount]
        }

    }
    /**
     * Adds a set of answer rows to a table.
     * @param table Table to add the rows to
     * @param overline specifies answer characters (typically from a vigenere or running key)
     *                 that someone would use to compute the answer.  undefined indicates not to use it
     * @param cipherline the line that they are being asked to encode/decode
     * @param answerline the answer (if any).  undefined to leave it blank
     */
    public addAnnotatedCipherTableRows(
        table: JTTable,
        overline: string[],
        cipherline: string[],
        answerline: string[],
    ): void {
        let rowover;
        if (overline !== undefined) {
            rowover = table.addBodyRow();
        }
        const rowcipher = table.addBodyRow();
        const rowanswer = table.addBodyRow();
        // Blank rows aren't on the tiny answer key
        const rowblank = table.addBodyRow({ class: "notiny" });

        for (let i = 0; i < cipherline.length; i++) {
            const c = cipherline[i];
            let aclass = 'e';
            let a = ' ';
            if (answerline !== undefined) {
                a = answerline[i];
                if (a.length > 1) {
                    a = a.split('').join('<br/>');
                }
                aclass = 'a';
            }
            if (overline !== undefined) {
                if (this.isValidChar(a)) {
                    rowover.add({
                        settings: { class: 'o' },
                        content: overline[i],
                    });
                } else {
                    rowover.add(overline[i]);
                }
            }
            if (this.isValidChar(a)) {
                rowcipher.add({
                    settings: { class: 'q' },
                    content: c,
                });
                rowanswer.add({
                    settings: { class: aclass },
                    content: $($.parseHTML(a)),
                });
            } else {
                if (answerline === undefined) {
                    a = c;
                }
                rowcipher.add(c);
                rowanswer.add({
                    settings: { class: aclass },
                    content: $($.parseHTML(a)),
                });


            }
            rowblank.add('');
        }
        return;
    }

    /**
     * This function generates a table showing the current decode status of the cipher with the solved letters filled in and the unsolved letters blanked out. 
     * This is used for showing the partial solution as you solve each letter of the key for the cipher.
     * @param solvingData Data structure containing the current state of the solver including the keyword and solved letters. This is used for showing the partial solution in the table as you solve each letter of the key for the cipher.
     * @returns Formatted table showing the current decode status of the cipher with the solved letters filled in and the unsolved letters blanked out.
     */
    public showHomophonicDecodeStatus(solvingData: ISolverData): JQuery<HTMLElement> {
        solvingData.valid = true;
        const extra = solvingData.extraclass ? ` ${solvingData.extraclass.trim()}` : '';
        const table = new JTTable({ class: `ansblock shrink cell unstriped${extra}` });
        const source = this.state.operation === 'encode' ? this.ptIndex : this.ctIndex;

        let cipherpos = 0;
        let sufficient = false
        // Make sure we have something in the keyword to avoid errors, we'll just show blanks in the table if we don't have a key
        for (const strset of solvingData.replacements) {
            const src = strset[source] ?? [];
            let keyline = []
            let solution = [];
            let ctline = [];
            for (let cpos = 0; cpos < src.length; cpos++) {
                const c = src[cpos];
                const pt = strset[this.ptIndex][cpos] ?? '';
                const ct = strset[this.ctIndex][cpos] ?? '';

                ctline.push(this.plainCt100(c));

                if (this.isValidChar(pt)) {
                    const keyc = this.getKeywordPos(ct);
                    const isKnown = (solvingData.known[cipherpos] || (solvingData.reverseHomophonicTable[ct] !== undefined)) ?? false;

                    cipherpos++
                    keyline.push(keyc + 1);
                    // We can't actually use the computed solution because we may be testing a bad key
                    if (isKnown) {
                        let sol = solvingData.reverseHomophonicTable[c] ?? '';
                        if (isKnown && sol === '') {
                            sol = this.decodeHomophonic(c);
                        }

                        solution.push(sol ?? ' ');
                    } else {
                        solution.push(' ');
                    }
                    if (solvingData.limitUpdates[keyc] > 0) {
                        solvingData.limitUpdates[keyc]--;
                        if (solvingData.limitUpdates[keyc] === 0) {
                            sufficient = true;
                            break;
                        }
                    }
                } else {
                    keyline.push(' ');
                    solution.push(' ');
                }
            }
            this.addAnnotatedCipherTableRows(table, keyline, ctline, solution);
            if (sufficient) {
                break;
            }
        }
        return table.generate();
    }
    /**
     * For the homophonic cipher, the keyword position is determined by the ciphertext character.
     * Each letter in the ciphertext corresponds to a letter in the key based on its position in the alphabet (1-25 for the first letter, 26-50 for the second, etc.).
     * This function maps a ciphertext character to the corresponding letter(s) in the key based on this mapping.
     */
    public getKeywordPos(ct: string): number {
        return Math.floor((parseInt(ct) - 1) / ALPHABET_SIZE);
    }

    public getKeywordIndex(ct: string, pt: string): number {
        const keypos = parseInt(ct) % ALPHABET_SIZE;
        const charset = this.getSourceCharset();
        const ptindex = charset.indexOf(pt.toUpperCase());
        const keyindex = (charset.length + 1 + ptindex - keypos) % charset.length;
        return keyindex;
    }
    /**
     * Generate a keyword for mapping the solved letters to show the current decode status of the cipher with the solved letters filled in and the unsolved letters replaced with a question mark.
     * @param solvingData Data structure containing the current state of the solver including the keyword and solved letters. This is used for showing the partial solution in the table as you solve each letter of the key for the cipher.
     * @param keyword Known keyword
     * @param solved Solved letters
     */
    public updateMappedKeyletters(solvingData: ISolverData): void {

        const keywordOffsets: number[][] = Array.from({ length: HOMOPHONE_COUNT }, () => [],);
        const charset = this.getSourceCharset();
        for (let i = 0; i < HOMOPHONE_COUNT; i++) {
            let keyword = solvingData.keyword[i].toUpperCase();
            for (let k of keyword) {
                if (k === 'J') {
                    k = 'I';
                }
                const offset = (charset.length - charset.indexOf(k)) % charset.length;
                keywordOffsets[i].push(offset >= 0 ? offset : 0);
            }
        }
        // Now build the homophonic table based on the keyword offsets
        solvingData.reverseHomophonicTable = {};

        for (const plainChar of charset) {
            //            this.homophonicTable[plainChar] = [];
            for (let slot = 0; slot < HOMOPHONE_COUNT; slot++) {
                for (const offset of keywordOffsets[slot]) {
                    const encodedValue =
                        1 +
                        slot * charset.length +
                        (offset + charset.indexOf(plainChar)) % charset.length;

                    const encodedText = String(encodedValue);

                    solvingData.reverseHomophonicTable[encodedText] = (solvingData.reverseHomophonicTable[encodedText] ?? '') + plainChar;
                }
            }
        }
    }

    public checkPossibleKeywordPosition(solvingData: ISolverData, position: number, offset: number): number {
        const source = this.state.operation === 'encode' ? this.ptIndex : this.ctIndex;

        let strFound = ''
        // let weight = 0;
        // let count = 0;
        for (const strset of solvingData.replacements) {
            const src = strset[source] ?? [];
            for (let cpos = 0; cpos < src.length; cpos++) {
                const c = src[cpos];
                const pt = strset[this.ptIndex][cpos] ?? '';
                const ct = strset[this.ctIndex][cpos] ?? '';

                if (this.isValidChar(pt)) {
                    const keyc = this.getKeywordPos(ct);
                    if (keyc === position) {
                        let sol = solvingData.reverseHomophonicTable[c] ?? '';
                        if (offset < sol.length) {
                            let ptchar = sol[offset];
                            strFound += ptchar;
                            // count++;
                            // const thisweight = this.langfreq[this.state.curlang][ptchar] ?? 0;
                            // weight += thisweight * thisweight;
                        }
                    }
                }
            }
        }
        //        return 100 * weight / count;
        return this.CalculateChiSquare(strFound)
    }

    /**
     * 
     * @param solvingData Data structure containing the current state of the solver including the keyword and solved letters. This is used for showing the partial solution in the table as you solve each letter of the key for the cipher.
     * @param result Location to put any output
     * @returns 
     */
    public async genDecodeSolution(solvingData: ISolverData, result: JQuery<HTMLElement>) {
        let kwsets = ['(1-25)', '(26-50)', '(51-75)', '(76-00)']
        let hint = this.minimizeString(this.state.hint)
        if (this.state.keyword === '') {
            result.append($('<h3/>').text('You must select a keyword.'));
            return result;
        }
        if (this.state.hint.length < 2) {
            result.append($('<h3/>').text('You must select a hint with at least 2 characters.'));
            return result;
        }

        if (this.state.hint.includes('?')) {
            // We have a hint with the position of the letters known.
            result.append($('<h4/>').text(`We have a hint for the keyword: ${hint} which tells us the position of the letters in the keyword.`));
            // We can't handle that right now, so just return.
            return result;
        } else {
            this.showStep(result, "Step 1: Figure out which letters go in which position of the keyword");
            this.showSolvingNote(result, `Based on the hint provided, we know that the keyword contains the letters ${this.fixedKtList(hint.split(''))}.`);
            result.append($('<p/>').text(`Since we don't know what position they are, we fill the letters under our table and follow by the remainder of the alphabet.
                Our goal is to figure out which position each letter in the hint corresponds to in the keyword.
                We can do this by trying all of them in each position and note which ones produce the best results (or are clearly incorrect).
                We start out by picking a position (such as the first letter of the keyword which maps to 1-25) and then filling out the letter choices for
                all of the ciphertext characters that are in the range for that keyword letter mapping.
                We then look at the resulting plaintext and see if it makes sense.
                If it does, we will assume it's correct and assign it to that position and continue on with the remaining letters.
                If it doesn't, we can assume that keyword letter goes in a different position (which we will discover when we try the other positions).
                Note that it doesn't matter which position we start with, if you see that there are a lot entries in the 76-100 range, then you might want to start with the last letter of the keyword instead of the first.
                However for this autosolver, we will always start with the first one and proceed to the last one.`));
        }
        result.append(this.genHelpTable(hint));
        solvingData.keyword = ['', '', '', '']

        let kwslot = 0;
        while (hint.length > 0 && kwslot < HOMOPHONE_COUNT) {
            solvingData.keyword[kwslot] = hint;
            this.updateMappedKeyletters(solvingData)
            let letters = hint.length > 1 ? `${hint.length} letters ${this.fixedKtList(hint.split(''))}` : `the letter ${this.fixedKt(hint)}`;
            this.showStep(result, `Step 1${"abcd"[kwslot]}: Try the ${this.getPositionText(kwslot + 1)} position for the keyword ${kwsets[kwslot]} of the keyword and try to fill in the ${letters} for the ciphertext and see if it makes sense.`)
            result.append($('<p/>').text(`We just have to go through the ciphertext and fill in the corresponding plaintext letters for any of the ${kwsets[kwslot]} ciphertext values.`));
            result.append(this.showHomophonicDecodeStatus(solvingData));
            let thiskeychar = '';
            let nexthint = '';
            for (let pos = 0; pos < hint.length; pos++) {
                let chi2 = this.checkPossibleKeywordPosition(solvingData, kwslot, pos);
                if (hint[pos] === this.state.keyword[kwslot]) {
                    result.append($('<p/>').html(`${chi2}: We see that the letter ${this.fixedKt(hint[pos])} seems to fit in the ${this.getPositionText(kwslot + 1)} position of the keyword ${kwsets[kwslot]} since it produces a lot of reasonable letters.`));
                    thiskeychar = hint[pos];
                } else {
                    nexthint += hint[pos];
                    if (chi2 > 50.0) {
                        result.append($('<p/>').html(`${chi2}: Our attempt with the letter ${this.fixedKt(hint[pos])} in the ${this.getPositionText(kwslot + 1)} position ${kwsets[kwslot]} seems to produce a lot of nonsense letters so we can skip it.`));
                    } else {
                        result.append($('<p/>').html(`${chi2}: Looking at the letter ${this.fixedKt(hint[pos])} in the ${this.getPositionText(kwslot + 1)} position of the keyword ${kwsets[kwslot]} produces some logical letters but not enough for us to use it there.`));
                    }
                }
            }

            if (await this.restartCheck()) { return }
            hint = nexthint;
            solvingData.keyword[kwslot] = thiskeychar;
            kwslot++;
        }

        for (let i = 0; i < solvingData.keyword.length; i++) {
            if (solvingData.keyword[i] === '') {
                solvingData.keyword[i] = ' ';
            }
        }
        return await this.genAnalysisStep2(solvingData, result);
    }
    /**
     * Generate the HTML to display the solution for the cipher.
     * @param testType Type of test
     */
    public genSolution(testType: ITestType): JQuery<HTMLElement> {
        // If we are already in the process of loading then we need to request that
        // the loading process stop instead of starting it again.
        // Note that when the stop is processed it will trigger starting the load
        // once again to update the UI
        if (this.isLoading) {
            this.stopGenerating = true;
            return;
        }
        this.stopGenerating = false;
        this.isLoading = true

        const result = $('<div/>');
        const { width, extraclass } = this.getEncodeWidth(testType);

        result.append($('<h3/>').text('How to solve'));

        const solvingData: ISolverData = {
            replacements: [],
            testType: testType,
            extraclass: '',
            warned: false,
            known: [],
            valid: false,
            keyword: [],
            reverseHomophonicTable: {},
            charset: this.getSourceCharset(),
            limitUpdates: new Array<number>(HOMOPHONE_COUNT).fill(0)
        }

        solvingData.replacements = this.buildReplacementHomophonic(this.state.cipherString, width);

        this.loadLanguageDictionary(this.state.curlang).then(() => {
            if (this.state.operation === 'crypt') {
                this.genCryptanalysisSolution(solvingData, result);
            } else {
                this.genDecodeSolution(solvingData, result);
            }
            this.isLoading = false;
        }).catch(() => {
            this.isLoading = false;
        })

        return result;
    }
    /**
     * Generate the HTML to display the question for a cipher
     * @param testType Type of test
     */
    public genQuestion(testType: ITestType): JQuery<HTMLElement> {
        const result = $('<div/>', { class: 'grid-x' });
        const { width, extraclass } = this.getEncodeWidth(testType);
        const strings = this.buildReplacementHomophonic(this.state.cipherString, width);
        const table = new JTTable({ class: 'ansblock shrink cell unstriped' + extraclass });
        const source = (this.state.operation === 'encode') ? this.ptIndex : this.ctIndex;

        for (const strset of strings) {
            let row = table.addBodyRow();
            let blankrow = table.addBodyRow();
            for (let ent of strset[source]) {
                if (this.state.operation !== 'encode') {
                    ent = this.plainCt100(ent);
                }
                row.add(ent);
                blankrow.add("\u00A0");
            }
        }
        result.append(table.generate());

        // Generate the help table
        result.append(this.genHelpTable());
        return result;
    }
    public genHelpTable(keyword: string = ''): JQuery<HTMLElement> {
        const table = new JTTable({ class: 'ansblock shrink cell unstriped' });
        if (this.state.operation !== 'crypt') {
            let row: JTRow | undefined = undefined;
            for (let i = 1; i <= MAX_CIPHERTEXT_VALUE; i++) {
                if ((i - 1) % ALPHABET_SIZE === 0) {
                    row = table.addHeaderRow();
                }
                const ct = this.plainCt100(String(i));
                row.add({ settings: { class: "v t" }, content: ct });
            }
        } else {
            const row = table.addHeaderRow();
            for (const c of this.getSourceCharset()) {
                if (c === 'I') {
                    row.add('I/J');
                } else {
                    row.add(c);
                }
            }
        }
        const charset = this.getSourceCharset()
        for (let rownum = 0; rownum < HOMOPHONE_COUNT; rownum++) {
            let kwchar = keyword[rownum] ?? '?';
            if (kwchar === 'J') {
                kwchar = 'I';
            }
            let kwindex = charset.indexOf(kwchar);
            if (keyword !== '' && rownum >= keyword.length) {
                break
            }
            if (kwchar === '' || kwindex === -1) {
                const row = table.addBodyRow();
                for (let colnum = 0; colnum < ALPHABET_SIZE; colnum++) {
                    row.add({ settings: { class: "v t" }, content: '' });
                }
            }
            else {
                const row = table.addBodyRow();
                for (let colnum = 0; colnum < ALPHABET_SIZE; colnum++) {
                    let keyc = charset[(colnum + kwindex) % charset.length];
                    if (keyc === 'I') {
                        keyc = 'I/J';
                    }
                    if (colnum === 0) {
                        row.add({ settings: { class: "v k" }, content: keyc });
                    }
                    else {
                        row.add({ settings: { class: "v t" }, content: keyc });
                    }
                }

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
        const { width, extraclass } = this.getEncodeWidth(testType);
        const strings = this.buildReplacementHomophonic(this.state.cipherString, width);
        const sourceIndex = this.state.operation === 'encode' ? this.ptIndex : this.ctIndex;
        // result.append(
        //     this.genInteractiveCipherTable(strings, source, qnum, 'cipherint' + extraclass, true)
        // );

        result.append($('<textarea/>', { id: 'in' + qnumdisp, class: 'intnote' }));
        return result;
    }
    /**
     * Start the dialog for suggesting the keyword
     */
    public suggestKey(): void {
        this.loadLanguageDictionary(this.state.curlang).then(() => {
            this.startSuggestKey();
        })
    }
    /**
     * Populate the dialog with a set of keyword suggestions. 
     */
    public populateKeySuggestions(): void {
        this.populateLenKeySuggestions('genbtn', 'suggestKeyopts', 20, HOMOPHONE_COUNT, HOMOPHONE_COUNT)
    }
    /**
     * Find all anagrams for a given string
     * @param val String to find anagrams for
     * @param len Length of string to search for
     * @param maxResults Maximun number of results to return
     * @returns Array of all anagrams which match a string
     */
    public findUniqueAnagrams(val: string, len: number, maxResults = 12,): string[] {
        const charMap: NumberMap = {}
        const found: string[] = [];
        for (const c of this.minimizeString(val).toUpperCase()) {
            charMap[c] = 1;
        }

        const pat = this.makeUniquePattern('ABCDEFGHIJKLMNOPQRSTUVWXYZ'.substring(0, len), 1)
        for (const entry of this.Frequent[this.state.curlang][pat]) {
            let score = 0
            for (const c of entry[0]) {
                if (charMap[c]) {
                    ++score;
                }

            }
            if (score === val.length) {
                found.push(entry[0])
                if (found.length >= maxResults) {
                    return found;
                }
            }
        }
        return found;
    }
    /**
     * Find all of the strings of a given length which match a wild card template
     * @param val String to search for
     * @param maxResults Maximum number of strings to look for
     * @returns 
     */
    public findEquivalentStrings(val: string, maxResults = 12,): string[] {
        const found: string[] = [];
        const re = new RegExp(`^${val}$`)
        const pat = this.makeUniquePattern('ABCDEFGHIJKLMNOPQRSTUVWXYZ'.substring(0, val.length), 1)
        for (const entry of this.Frequent[this.state.curlang][pat]) {
            if (re.test(entry[0])) {
                found.push(entry[0]);

                if (found.length >= maxResults) {
                    break;
                }
            }
        }
        return found;
    }
    /**
     * Calculate the difficulty of the row/column keyword.
     * @param key 
     * @returns 
     */
    public getKeywordDifficulty(key: string): [number, boolean, number, string[]] {
        let result = 0;
        let hasDuplicates = false;
        let anagrams = this.findUniqueAnagrams(key, key.length);
        result = result + 0.5 * (anagrams.length - 1);
        let duplicateCheck = new Array<string>();
        let duplicates = 0;
        for (var i = 0; i < key.length; i++) {
            if (duplicateCheck.includes(key[i])) {
                duplicates = duplicates + 1;
                hasDuplicates = true;
            }
            duplicateCheck.push(key[i]);
        }
        result = result + duplicates;

        return [result, hasDuplicates, anagrams.length - 1, anagrams];
    }
    /**
     * Generate the UI for choosing a keyword
     * @param key Keyword to add
     * @returns HTML containing a button to select the keyword and the keyword
     */
    public genUseKey(key: string, useclass = "keyset"): JQuery<HTMLElement> {
        if (key === undefined) {
            return $("<span/>")
        }
        let difficultyObj = this.getKeywordDifficulty(key);
        let warnlevel = "";
        if (difficultyObj[2] > 2) {
            warnlevel = "warning";
        }
        if (difficultyObj[1] || difficultyObj[2] > 4) {
            warnlevel = "alert";
        }
        let useButton = $("<a/>", {
            'data-key': key,
            type: "button",
            class: `button rounded ${useclass} abbuttons ${warnlevel}`,
            title: difficultyObj[3].join('\n')
        }).html(`Use (${difficultyObj[2]})`);
        let div = $("<div/>", { class: "kwchoice" })
        div.append(useButton)
        div.append(key)
        return div
    }

    /**
     * Set the keyword from the suggested text
     * @param elem Element clicked on to set the keyword from
     */
    public setSuggestedKey(elem: HTMLElement): void {
        const jqelem = $(elem)
        const key = jqelem.attr('data-key')
        $('#suggestKeyDLG').foundation('close')
        this.markUndo('')
        this.setKeyword(key)
        this.updateOutput()
    }
    /**
     * Generate a dialog showing the choices for potential Cribs
     */
    public createSuggestCribDlg(title: string): JQuery<HTMLElement> {
        const dlgContents = $('<div/>');

        const xDiv = $('<div/>', { class: 'grid-x' })
        dlgContents.append(xDiv);
        dlgContents.append($('<div/>', { class: 'callout primary', id: 'suggestCribOpts' }))
        dlgContents.append(
            $('<div/>', { class: 'expanded button-group' })
                .append($('<a/>', { class: 'button cribRegenerate', id: 'genbtn' }).text('Regenerate'))
                .append(
                    $('<a/>', { class: 'secondary button', 'data-close': '' }).text(
                        'Cancel'
                    )
                )
        );
        const suggestCribDlg = JTFDialog('suggestCribDLG', title, dlgContents);
        return suggestCribDlg;
    }
    /**
     * Generate a dialog showing the choices for potential Cribs
     */
    public createSuggestHintDlg(title: string): JQuery<HTMLElement> {
        const dlgContents = $('<div/>');

        const xDiv = $('<div/>', { class: 'grid-x' })
        dlgContents.append(xDiv);
        dlgContents.append($('<div/>', { class: 'callout primary', id: 'suggestHintOpts' }))
        dlgContents.append(
            $('<div/>', { class: 'expanded button-group' })
                .append($('<a/>', { class: 'button hintRegenerate', id: 'hintbtn' }).text('Regenerate'))
                .append(
                    $('<a/>', { class: 'secondary button', 'data-close': '' }).text(
                        'Cancel'
                    )
                )
        );
        const suggestHintDlg = JTFDialog('suggestHintDLG', title, dlgContents);
        return suggestHintDlg;
    }
    /**
     * Generate a random set of unique numbers withing a given range
     * @param range Range of random numbers
     * @returns Array of unique numbers
     */
    public randomIndices(wordcount: number, count = 5): number[] {
        count = Math.min(count, wordcount);

        const indices = Array.from({ length: wordcount }, (_, i) => i);

        for (let i = 0; i < count; i++) {
            const j = i + Math.floor(Math.random() * (wordcount - i));
            [indices[i], indices[j]] = [indices[j], indices[i]];
        }

        return indices.slice(0, count);
    }
    /**
     * Find possible cribs from a cipher string.
     * This picks 5 full word cribs and 5 which are split across words
     * @param keystring Cipherstring to pick cribs from
     */
    public pickCribs(keystring: string): string[] {
        const words = keystring.split(' ')
        const longwords = words.filter(word => word.length >= HOMOPHONE_COUNT);
        const wordChoices = this.randomIndices(longwords.length, 5);
        const cribs: string[] = []
        for (const slot of wordChoices) {
            let longword = longwords[slot]
            if (longword.length > 6) {
                longword = longword.substring(0, 6)
            }
            cribs.push(longword)
        }
        const splitChoices = this.randomIndices(words.length - 2, 5);
        for (const slot of splitChoices) {
            let pos = slot
            let word = words[pos++]
            if (word.length > 2) {
                word = word.substring(word.length - 2)
            }
            while (word.length < HOMOPHONE_COUNT && pos < words.length) {
                word += words[pos++]
                if (word.length > HOMOPHONE_COUNT) {
                    word = word.substring(0, HOMOPHONE_COUNT)
                }
            }
            cribs.push(word)
        }
        return cribs
    }
    /**
     * Eliminate all characters which are not in the charset or space
     */
    public reduceString(str: string): string {
        let res = '';
        let lastc = '';
        if (str !== undefined) {
            for (const c of str.toUpperCase()) {
                if (this.isValidChar(c)) {
                    res += c;
                    lastc = c;
                } else if (lastc !== ' ') {
                    res += ' '
                    lastc = ' '
                }
            }
        }
        return res;
    }
    /**
     * 
     * @param word 2-4 letter word to scramble
     * @returns The 2-4 letters in a random order
     */
    public randomScramble(word: string): string {
        if (word.length < 2 || word.length > 4) {
            throw new Error("Word must be 2-4 characters.");
        }

        // A different arrangement is impossible.
        if (word.length === 4 && new Set(word).size === 1) {
            return word;
        }

        let result: string;

        do {
            const chars = [...word];
            shuffle(chars);
            result = chars.join('');
        } while (word.length === 4 && result === word);

        return result;
    }
    /**
     * Generate a use button (colored based on difficulty)
     * @param cribdata Data for the entry
     * @param crib Crib 
     * @returns Button
     */
    public genCribUseButton(cribdata: CribKeySet, crib: string): JQuery<HTMLElement> {
        let extraclass = ''
        if (cribdata.equiv.length > 10) {
            extraclass = ' alert'
        } else if (cribdata.equiv.length > 3) {
            extraclass = ' warning'
        }

        let title = cribdata.equiv.join('\n')
        let lentxt = String(cribdata.equiv.length)
        if (cribdata.equiv.length >= 20) {
            lentxt = '20+'
            title += '\n…'
        }
        const useButton = $("<a/>", {
            'data-crib': crib,
            'data-key': cribdata.keystr,
            type: "button",
            class: `button rounded cribset abbuttons${extraclass}`,
            title: title
        }).html(`Use ${cribdata.keystr} (${lentxt})`);
        return useButton
    }
    /**
     * Generate crib suggestions based on the current keyword and polybius key
     * @returns nothing
     */
    public genCribSuggestions(): void {
        // We have two categories of cribs to offer
        //   1) Not split across a word
        //   2) Split across a word
        // For these two categories we also have some optionality
        //   1) 2, 3 or 4 letters revealed (Division B doesn't get 2 letters)
        //   2) Which letters are revealed based on anagrams.  We can determine this early on.
        let output = $("#suggestCribOpts");
        const testUsage = this.getTestUsage();
        const usedOnB = testUsage.includes(ITestType.bregional) || testUsage.includes(ITestType.bstate);
        const keystring = this.minimizeString(this.state.keyword)


        let msgDiv = $('<div/>', { id: 'cribmsg' })
        const table = new JTTable({
            class: 'suggestcrib',
        });

        const headRow = table.addHeaderRow()

        headRow.add('Crib')
        headRow.add('All Letters')
        headRow.add('3 Letters')
        if (!usedOnB) {
            headRow.add('2 Letters')
        }
        output.empty().append(msgDiv)

        const minLen = usedOnB ? 3 : 2
        const maxLen = HOMOPHONE_COUNT
        const cipherString = this.reduceString(this.state.cipherString)

        if (keystring.length !== HOMOPHONE_COUNT) {
            msgDiv.append($('<div/>').text('You need a four letter keyword to look for a crib.'))
            return
        }

        // Find words to use for the crib.  We will have 5 non-split words and 5 split words
        let cribs = this.pickCribs(cipherString);

        const cribKeySets: CribKeySets = Array.from({ length: HOMOPHONE_COUNT + 1 }, () => [],);

        // Figure out the number of anagrams for each of the possible patterns
        for (let keyLen = minLen; keyLen <= maxLen; keyLen++) {
            //
            let keystr = ''
            for (const keyset of cribHintPositions[keyLen]) {
                const keychars = ['.', '.', '.', '.'];

                for (const seti of keyset) {
                    keychars[seti] = keystring[seti];
                }

                keystr = keychars.join('');
                let equiv = this.findEquivalentStrings(keystr, 20)
                cribKeySets[keyLen].push({ set: keyset, keystr: keystr.replaceAll('\.', '_'), equiv: equiv })
            }
        }

        if (cribs.length === 0) {
            msgDiv.append($('<div/>').text('No cribs found with the current keyword. Try a longer keyword or different Polybius key.'))
            return
        }
        $('#gencrib').removeAttr('disabled').text('Regenerate')
        $('#gencrib').off('click').on('click', () => { this.genCribSuggestions(); });

        let pos3 = 0
        let pos2 = 0
        for (const crib of cribs) {
            const row = table.addBodyRow()
            row.add({ celltype: 'th', content: crib });

            // These are the 4 letter Cribs which reveal the entire keyword
            let useButton = $("<a/>", {
                'data-crib': crib,
                'data-key': keystring,
                type: "button",
                class: "button rounded cribset abbuttons",
            }).html(`Use ${keystring}`);
            row.add(useButton)

            // Show the 3 letter Crib 
            if (pos3 >= cribKeySets[3].length) {
                pos3 = 0;
            }
            const cribdata = cribKeySets[3][pos3++]
            row.add(this.genCribUseButton(cribdata, crib))

            if (!usedOnB) {
                // Show the 2 letter Crib if this is not on Division B

                if (pos2 >= cribKeySets[2].length) {
                    pos2 = 0;
                }
                const cribdata = cribKeySets[2][pos2++]
                row.add(this.genCribUseButton(cribdata, crib))
            }

        }
        output.append(table.generate())
        this.attachHandlers()
    }
    public genHintSuggestions(): void {
        let output = $("#suggestHintOpts");
        const testUsage = this.getTestUsage();
        const usedOnB = testUsage.includes(ITestType.bregional) || testUsage.includes(ITestType.bstate);
        const keystring = this.minimizeString(this.state.keyword)

        let msgDiv = $('<div/>', { id: 'hintmsg' })
        let useDiv = $('<div/>')

        output.empty().append(msgDiv).append(useDiv)

        const minLen = usedOnB ? 3 : 2
        const maxLen = HOMOPHONE_COUNT

        if (keystring.length !== HOMOPHONE_COUNT) {
            msgDiv.append($('<div/>').text('You need a four letter keyword to look for a hint.'))
            return
        }

        const cribKeySets: CribKeySets = Array.from({ length: HOMOPHONE_COUNT + 1 }, () => []);

        // Figure out the number of anagrams for each of the possible patterns
        for (let keyLen = minLen; keyLen <= maxLen; keyLen++) {
            //
            let keystr = ''
            for (const keyset of cribHintPositions[keyLen]) {
                const keychars = ['_', '_', '_', '_'];
                let keyLetters = ''

                for (const seti of keyset) {
                    keychars[seti] = keystring[seti];
                    keyLetters += keystring[seti]
                }

                keystr = keychars.join('');
                const anagrams = this.findUniqueAnagrams(keyLetters, HOMOPHONE_COUNT, 30)

                let extraclass = ''
                if (anagrams.length > 4) {
                    extraclass = ' alert'
                } else if (anagrams.length > 3) {
                    extraclass = ' warning'
                }

                let title = anagrams.join('\n')
                let lentxt = String(anagrams.length)
                if (anagrams.length >= 30) {
                    lentxt = '30+'
                    title += '\n…'
                }
                let div = $('<div/>', { class: "kwchoice" });

                keyLetters = this.randomScramble(keyLetters)
                const useButton = $("<a/>", {
                    'data-hint': keyLetters,
                    type: "button",
                    class: `button rounded hintset abbuttons${extraclass}`,
                    title: title
                }).html(`Use ${keyLetters} (${lentxt})`);

                div.append(useButton)
                useDiv.append(div)
            }
        }
        this.attachHandlers()
    }
    /**
     * Set a keyword and offset from the recommended set
     * @param elem Keyword button to be used
     */
    public useCrib(elem: HTMLElement): void {
        const jqelem = $(elem);
        const crib = jqelem.attr('data-crib');
        const keyPattern = jqelem.attr('data-key');

        if (crib === undefined || keyPattern === undefined) {
            return;
        }

        this.markUndo(null)
        this.setCrib(crib)

        const cribInfo = this.placeCrib();
        if (cribInfo === undefined) {
            $('#cribmsg').html('<h4>Something went wrong. Unable to place crib</h4>');
            return;
        }

        const availableSlots: number[] = [];

        for (let i = 0; i < keyPattern.length; i++) {
            if (keyPattern[i] !== '_') {
                availableSlots.push(i);
            }
        }
        this.state.alphabetsToReveal = availableSlots.length;
        // Give every plaintext character a persistent random slot.
        this.state.randomSlot = [];
        this.updateRandom();

        const cribSlots = repeatToLength(availableSlots, cribInfo.criblen);
        shuffle(cribSlots)

        for (let offset = 0; offset < cribInfo.criblen; offset++) {
            this.state.randomSlot[cribInfo.position + offset] = cribSlots[offset];
        }

        // And for good measure, make sure that we have the right number of alphabets revealed based on the crib we just placed.
        this.checkCribAlphabets();
        $('#suggestCribDLG').foundation('close')
        this.updateOutput()
    }
    /**
     * Set a keyword and offset from the recommended set
     * @param elem Keyword button to be used
     */
    public useHint(elem: HTMLElement): void {
        const jqelem = $(elem)
        const hint = jqelem.attr('data-hint')
        this.markUndo(null)
        this.setHint(hint)
        $('#suggestHintDLG').foundation('close')
        this.updateOutput()
    }
    /**
    * Start the process to suggest cribs
    */
    public suggestCrib(): void {
        this.loadLanguageDictionary(this.state.curlang).then(() => {
            $('#suggestCribDLG').foundation('open');
            this.genCribSuggestions();
        })
    }
    /**
    * Start the process to suggest Hints
    */
    public suggestHint(): void {
        this.loadLanguageDictionary(this.state.curlang).then(() => {
            $('#suggestHintDLG').foundation('open');
            this.genHintSuggestions();
        })
    }
    /**
     * Reset the alphabet mapping so that we generate a new one
     */
    public resetAlphabet(): void {
        this.markUndo('alphabet');
        this.state.randomSlot = this.generateRandomSlots(this.placeCrib());
        this.updateOutput();
    }

    private generateRandomSlots(
        cribpos: ICribInfo | undefined,
        pickSlot: (index: number) => number = () => Math.floor(Math.random() * HOMOPHONE_COUNT)
    ): number[] {
        const slots = Array.from(
            { length: this.cleanString(this.state.cipherString).length },
            (_, index) => pickSlot(index)
        );
        if (cribpos !== undefined) {
            const end = cribpos.position + cribpos.criblen;
            for (let index = cribpos.position; index < end; index++) {
                slots[index] = this.state.randomSlot[index] ?? slots[index];
            }
        }
        return slots;
    }

    private createRandomizeDialog(): JQuery<HTMLElement> {
        const sliderId = 'homophonic-randomize-difficulty';
        const difficulty = $('<div/>', { class: 'input-group align-middle' })
            .append($('<label/>', { class: 'input-group-label', for: sliderId }).text('Difficulty'))
            .append($('<em/>').text('Easy'))
            .append($('<input/>', {
                id: sliderId, type: 'range', class: 'input-group-field', min: 0, max: 100, value: 50,
            }))
            .append($('<em/>').text('Impossible'));
        const buttons = $('<div/>', { class: 'expanded button-group' })
            .append($('<button/>', { id: 'homophonic-randomize-apply', class: 'button', type: 'button' }).text('Randomize'))
            .append($('<button/>', { class: 'secondary button', type: 'button', 'data-close': '' }).text('Cancel'));
        const content = $('<div/>')
            .append($('<div/>', { id: 'homophonic-randomize-preview', class: 'callout primary table-scroll' }))
            .append(difficulty)
            .append(buttons);
        return JTFDialog('homophonic-randomize-dialog', 'Randomize', content);
    }

    private updateRandomizePreview(regenerate: boolean): void {
        const cribpos = this.placeCrib();
        const preview = $('#homophonic-randomize-preview').empty();
        const apply = $('#homophonic-randomize-apply');
        if (cribpos === undefined) {
            this.randomizePreview = undefined;
            this.randomizeRolls = [];
            apply.prop('disabled', true);
            preview.text('Enter a crib that appears in the plaintext to preview a mapping.');
            return;
        }
        const cribSlots = cribpos.ciphertext.split(' ').map((ciphertext, index) =>
            this.state.randomSlot[cribpos.position + index] ?? this.getKeywordPos(ciphertext)
        );
        const revealedSlots = new Set(cribSlots);
        const hiddenSlots = Array.from({ length: HOMOPHONE_COUNT }, (_, slot) => slot)
            .filter(slot => !revealedSlots.has(slot));
        const visibleSlots = [...revealedSlots];
        if (regenerate || this.randomizeRolls.length === 0) {
            this.randomizeRolls = Array.from({ length: this.cleanString(this.state.cipherString).length },
                () => ({ reveal: Math.random(), slot: Math.random() }));
        }
        const revealChance = 1 - Number($('#homophonic-randomize-difficulty').val()) / 100;
        const slots = this.generateRandomSlots(cribpos, index => {
            const roll = this.randomizeRolls[index];
            const eligible = hiddenSlots.length === 0 || roll.reveal < revealChance ? visibleSlots : hiddenSlots;
            return eligible[Math.floor(roll.slot * eligible.length)];
        });
        slots.splice(cribpos.position, cribpos.criblen, ...cribSlots);
        this.randomizePreview = slots;

        const table = new JTTable({ class: 'ansblock unstriped' });
        const plaintext = Array.from(this.chunk(this.cleanString(this.state.cipherString), this.state.blocksize).toUpperCase());
        let index = 0;
        const charset = this.getSourceCharset();
        const columns = 24;
        for (let start = 0; start < plaintext.length; start += columns) {
            const alphabetRow = table.addBodyRow();
            const revealedRow = table.addBodyRow();
            for (const char of plaintext.slice(start, start + columns)) {
                const slot = charset.includes(char === 'J' ? 'I' : char) ? slots[index++] : undefined;
                alphabetRow.add(slot === undefined ? '' : String(slot + 1));
                revealedRow.add({
                    settings: { class: 'a' },
                    content: revealedSlots.has(slot) ? char : '&nbsp;',
                });
            }
            table.addBodyRow().add({ settings: { colspan: columns }, content: '&nbsp;' });
        }
        preview.append(table.generate());
        apply.prop('disabled', false);
    }
    /**
     * Set up all the HTML DOM elements so that they invoke the right functions
     */
    public attachHandlers(): void {
        super.attachHandlers();
        $('#randomize').off('click').on('click', () => {
            if (this.state.operation === 'crypt' && this.placeCrib() !== undefined) {
                this.updateRandomizePreview(true);
                $('#homophonic-randomize-dialog').foundation('open');
            } else {
                this.markUndo(null);
                this.resetAlphabet();
            }
        });
        $('#homophonic-randomize-difficulty').off('input').on('input', () => {
            this.updateRandomizePreview(false);
        });
        $('#homophonic-randomize-apply').off('click').on('click', () => {
            if (this.randomizePreview !== undefined) {
                this.markUndo(null);
                this.state.randomSlot = this.randomizePreview;
                this.randomizePreview = undefined;
                $('#homophonic-randomize-dialog').foundation('close');
                this.updateOutput();
            }
        });
        $('#blocksize')
            .off('input')
            .on('input', (e) => {
                const blocksize = Number($(e.target).val());
                if (blocksize !== this.state.blocksize) {
                    this.markUndo(null);
                    if (this.setBlocksize(blocksize)) {
                        this.updateOutput();
                    }
                }
            });
        $('#keyword')
            .off('input')
            .on('input', (e) => {
                const newkeyword = $(e.target).val() as string;
                if (newkeyword !== this.state.keyword) {
                    this.markUndo('keyword');
                    if (this.setKeyword(newkeyword)) {
                        this.updateOutput();
                    }
                }
            });
        $('#suggesthint')
            .off('click')
            .on('click', () => {
                this.suggestHint()
            })
        $('#suggestcrib')
            .off('click')
            .on('click', () => {
                this.suggestCrib()
            })
        $('.cribRegenerate')
            .off('click')
            .on('click', () => {
                this.genCribSuggestions()
            })
        $('.hintRegenerate')
            .off('click')
            .on('click', () => {
                this.genHintSuggestions()
            })
        $('.cribset')
            .off('click')
            .on('click', (e) => {
                this.useCrib(e.target)
            })
        $('.hintset')
            .off('click')
            .on('click', (e) => {
                this.useHint(e.target)
            })
        $('.alphabets[id^="crib-alphabet-"]')
            .off('click')
            .on('click', (e) => {
                const alphabet = Number(e.currentTarget.id.slice('crib-alphabet-'.length));
                if (alphabet !== this.state.alphabetsToReveal) {
                    this.markUndo('alphabet');
                    this.setAlpabetsToReveal(alphabet);
                    this.updateOutput();
                }
            });
        $('#hint')
            .off('input')
            .on('input', (e) => {
                const hint = $(e.target).val() as string;
                if (hint !== this.state.hint) {
                    this.markUndo('hint');
                    if (this.setHint(hint)) {
                        this.updateOutput();
                    }
                }
            });
    }

}
