import { CKInlineEditor } from '../common/ckeditor.js';
import { BoolMap, calloutTypes, cloneObject, makeCallout } from '../common/ciphercommon';
import {
    CipherHandler,
    IEncodeType,
    IState,
    ITestType,
    menuMode,
    toolMode,
    IScoreInformation,
} from '../common/cipherhandler';
import { ICipherType } from '../common/ciphertypes';
import { JTButtonGroup, JTButtonItem } from '../common/jtbuttongroup';
import { JTFLabeledInput } from '../common/jtflabeledinput';
import { JTRadioButtonSet } from '../common/jtradiobutton';
import { JTFDialog } from '../common/jtfdialog';
import { JTTable } from '../common/jttable';
import { pushForQuestion } from './cloudtestsync';
import { QuestionType, QuestionTypes } from './questiontypes';
import { DatabaseManager, QueryParms, QuoteUpdates, UsedIdMap } from './databasemanager';

export interface IEncoderState extends IState {
    /** K1/K2/K3/K4 Offset */
    offset?: number;
    /** Optional hint tracking string */
    hint?: string;
    /** Optional crib tracking string */
    crib?: string;
    /** Indication that the question text was auto generated and needs to be replaced */
    placeholder?: boolean;
    /** Track how many errors were generated (this should never be saved to a file) */
    errorcount?: number;
    /** Optional hint is expected */
    usehint?: boolean;
}

export interface suggestedData {
    /* The suggested score to use */
    suggested: number;
    /* The minimum of the range for the suggested score */
    min: number;
    /* The maximum of the range for the suggested score */
    max: number;
    /* Text for the dialog showing suggested points */
    text?: string;
}

export interface KeywordTrack {
    testid: number;
    qnum: number;
    entry: number;
    field: string;
    value: string;
}

/**
 * CipherEncoder - This class handles all of the actions associated with encoding
 * a cipher.
 */
export class CipherEncoder extends CipherHandler {
    public activeToolMode: toolMode = toolMode.codebusters;
    public guidanceURL = 'TestGuidance.html#Aristocrat';

    public questionChoices = QuestionTypes.QuestionTypesEntries;

    public defaultstate: IEncoderState = {
        cipherString: '',
        cipherType: ICipherType.Aristocrat,
        encodeType: 'random',
        offset: 1,
        keyword: '',
        curlang: 'en',
        replacement: {},
        operation: 'decode'
    };

    public validTests: ITestType[] = [
        ITestType.None,
        ITestType.cregional,
        ITestType.cstate,
        ITestType.bregional,
        ITestType.bstate,
        ITestType.aregional,
    ];

    public state: IEncoderState = cloneObject(this.defaultstate) as IState;
    /**
     * This is a cache of all active editors on the page.
     * It is indexed by the id of the HTML element
     */
    public editor: { [key: string]: CKInlineEditor } = {};
    public cipherName = 'Unknown';
    public uniquePattern = this.makeUniquePattern("ABCDEFGHIJKLMNOPQRSTUVWXYZ", 1);

    public isLoading = false;  // Indicates that we are in a long running process
    public stopGenerating = false; //  Flag to stop a long running process
    public searchCount = 0;

    public randomizeButton: JTButtonItem = {
        title: 'Randomize',
        id: 'randomize',
        color: 'primary',
    };

    public cmdButtons: JTButtonItem[] = [
        this.saveButton,
        this.undocmdButton,
        this.redocmdButton,
        // Insert any extra buttons that are specific to the cipher type here
        this.guidanceButton,
    ];
    public extraCmdButtons: JTButtonItem[] = [];


    // String to hold search text for suggested questions
    private questionSearchText = '';

    protected plainQuestionOptions: string[] = [];
    public setFileEntry(entry: number, state: IState): number {
        const result = super.setFileEntry(entry, state);
        pushForQuestion(this, result);
        return result;
    }
    /**
     * Generate the command buttons for the cipher encoder.
     * This is a combination of the standard buttons
     * and any extra buttons that are specific to the cipher type
     * @returns Generate buttons
     */
    public genCmdButtons(): JQuery<HTMLElement> {
        if (this.extraCmdButtons.length === 0) {
            return JTButtonGroup(this.cmdButtons);
        }

        const buttons = [...this.cmdButtons];
        buttons.splice(buttons.length - 1, 0, ...this.extraCmdButtons);

        return JTButtonGroup(buttons);
    }
    /**
     * Make a copy of the current state
     */
    public save(): IEncoderState {
        const result: IEncoderState = cloneObject(this.state) as IState;
        return result;
    }
    /**
     * Restore the state from either a saved file or a previous undo record
     * @param data Saved state to restore
     */
    public restore(data: IEncoderState, suppressOutput = false): void {
        this.state = cloneObject(this.defaultstate) as IState;
        this.copyState(this.state, data);
        if (!suppressOutput) {
            this.setUIDefaults();
            this.updateOutput();
        }
    }
    /**
     * Cleans up any settings, range checking and normalizing any values.
     * This doesn't actually update the UI directly but ensures that all the
     * values are legitimate for the cipher handler
     * Generally you will call updateOutput() after calling setUIDefaults()
     */
    public setUIDefaults(): void {
        super.setUIDefaults();
        this.setCharset(this.acalangcharset[this.state.curlang]);
        this.setSourceCharset(this.encodingcharset[this.state.curlang]);
        this.setCipherType(this.state.cipherType);
        this.setCipherString(this.state.cipherString);
        this.setEncType(this.state.encodeType);
        this.setOffset(this.state.offset);
        this.setOperation(this.state.operation);
    }
    /**
     * Update the output based on current state settings.  This propagates
     * All values to the UI
     */
    public updateOutput(): void {
        this.setMenuMode(menuMode.question);
        this.updateQuestionsOutput();
        this.updateTestUsage();
        JTRadioButtonSet('operation', this.state.operation);
        $('#toencode').val(this.state.cipherString);
        $('#keyword').val(this.state.keyword);
        $('#offset').val(this.state.offset);
        $("#qauthor").val(this.state.author)
        JTRadioButtonSet('enctype', this.state.encodeType);
        $('.lang').val(this.state.curlang);
        this.load();
    }
    /**
     * Update the question string (and validate if necessary)
     * @param question New question text string
     */
    public setQuestionText(question: string): void {
        this.state.question = question;
    }
    public setPoints(points: number): boolean {
        let changed = false
        if (this.state.points != points) {
            this.markUndo('points')
            this.state.points = points;
            this.updateQuestionsOutput();
            changed = true;
        }
        return changed;
    }
    public showLengthStatistics() {
        $('#statistics').text(`Plain text length=${this.minimizeString(this.state.cipherString).length}`);
    }
    /**
     * Determine if a question is asking for a decode operation
     * @param questionText Uppercase question text to validate
     * @returns boolean indicating that the question 
     */
    public isDecodeOperation(questionText: string): boolean {
        const patterns = [
            'DECRY',
            'DECOD',
            'DECIPHER',
            'SOLVE',
            'BEEN ENC',
            'ENCODED',
            'ENCRYPTED',
            'WHAT DOES IT SAY',
            'WAS ENC',
            'IT\'S ENC',
        ];

        return patterns.some(p => questionText.includes(p));
    }

    /**
     * Make sure that they are asking them to solve the cipher or fill in the keyword.
     * If they are using a K1/K2/K3/K4 alphabet, they should also mention it
     */
    public validateQuestion(): void {
        let msg = '';
        this.setErrorMsg(msg, 'vq');
        if (this.state.placeholder) {
            msg = "The Question Text needs to be updated from the generated placeholder.";
        } else if (this.isQuestionTextOnOtherTestQuestion()) {
            msg = `The question starting with "${this.removeHtml(this.state.question).substring(0, 24)}..." has already been used in this test.`;
        }
        this.setErrorMsg(msg, 'pq');
    }
    /**
     * Check whether another question on any test containing this question
     * has the same question text (ignoring HTML, punctuation, spacing and case).
     * Only the other questions are compared, so a question never matches itself.
     * @returns true if the question text is duplicated on one of its tests
     */
    public isQuestionTextOnOtherTestQuestion(): boolean {
        const key = this.makeQuestionKey(this.state.question ?? '', Infinity);
        if (key === '') {
            return false;
        }
        for (const qnum of this.getOtherTestQuestions()) {
            const other = this.getFileEntry(qnum);
            if (other !== undefined && other !== null && !(other as IEncoderState).placeholder &&
                this.makeQuestionKey(other.question ?? '', Infinity) === key) {
                return true;
            }
        }
        return false;
    }
    /**
     * 
     * @param specialbonus 
     */
    public setSpecialBonus(specialbonus: boolean): void {
        this.state.specialbonus = specialbonus;
    }
    /**
     * Set the value of a rich text element.  Note that some editors may not
     * be fully initialized, so we may have to stash it for when it does get
     * initialized
     */
    public setRichText(id: string, val: string): void {
        if (id in this.editor && this.editor[id] !== null) {
            this.editor[id].setData(val);
        } else {
            $('#' + id).val(val);
        }
    }
    /**
     * Update the questions fields (points and quesiton text)
     */
    public updateQuestionsOutput(): void {
        if (this.state.points === undefined) {
            this.state.points = 0;
        }
        $('#points').val(this.state.points);
        if (this.state.question === undefined) {
            this.state.question = '';
        }
        this.setRichText('qtext', this.state.question);
        $('#spbonus').prop('checked', this.state.specialbonus);
    }

    /**
     * Update the quote fields (points and quote text)
     */
    public updateQuoteOutput(): void {
        if (this.state.points === undefined) {
            this.state.points = 0;
        }
        $('#points').val(this.state.points);
        if (this.state.cipherString === undefined) {
            this.state.cipherString = '';
        }
        this.setRichText('qtext', this.state.cipherString);
    }
    /**
     * Sets the encoding type for the cipher
     * @param encodeType Type of encoding random/k1/k2/k3/k4
     */
    public setEncType(encodeType: IEncodeType): boolean {
        let changed = false;
        if (this.state.encodeType !== encodeType) {
            this.state.encodeType = encodeType;
            this.resetAlphabet();
            changed = true;
        }
        return changed;
    }
    /**
     * Sets the keyword (state.keyword)
     * @param keyword New keyword
     * @returns Boolean indicating if the value actually changed
     */
    public setKeyword(keyword: string): boolean {
        let changed = false;
        if (this.state.keyword !== keyword) {
            this.state.keyword = keyword;
            this.resetAlphabet();
            changed = true;
        }
        return changed;
    }
    /**
     * Sets the offset value (state.offset)
     * @param offset new offset value
     * @returns Boolean indicating if the value actually changed
     */
    public setOffset(offset: number): boolean {
        let changed = false;
        const charset = this.getCharset();
        offset = (offset + charset.length) % charset.length;
        if (this.state.offset !== offset) {
            this.state.offset = offset;
            this.resetAlphabet();
            changed = true;
        }
        return changed;
    }
    /**
     * Sets the hint value (state.hint)
     * @param hint new hint string
     * @returns Boolean indicating if the value actually changed
     */
    public setHint(hint: string): boolean {
        let changed = false;
        if (this.state.hint !== hint) {
            this.state.hint = hint;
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
        let changed = false;
        if (this.state.crib !== crib) {
            this.state.crib = crib;
            changed = true;
        }
        return changed;
    }

    // Updates search string from input field
    private setQuestionSearchText(qst: string): boolean {
        let changed = false;
        if (this.questionSearchText !== qst) {
            this.questionSearchText = qst.trim();
            changed = true;
        }
        return changed;
    }

    /**
     * Loads a language in response to a dropdown event
     * @param lang New language string
     */
    public loadLanguage(lang: string): void {
        let changed = false;
        this.pushUndo(null);
        if (this.state.curlang !== lang) {
            changed = true;
            this.state.curlang = lang;
        }
        this.setCharset(this.acalangcharset[lang]);
        this.setSourceCharset(this.encodingcharset[lang]);
        this.init(lang);
        // Call the super if we plan to match the text against a dictionary.
        // That is generally used for a solver, but we might want to do it in the
        // case that we want to analyze the complexity of the phrase
        // super.loadLanguage(lang)
        if (changed) {
            this.updateOutput();
        }
    }
    /**
     * Reset the alphabet mapping so that we generate a new one
     */
    public resetAlphabet(): void {
    }
    /**
     * Generate the maping from the source to the destination alphabet
     */
    public genAlphabet(): void {
    }
    /**
     * Compute the replacement set for the the characters on an encryption
     * Note that we actually have to reverse them because the ciphers class
     * is mostly built around decrypting
     */
    public setReplacement(cset: string, repl: string): void {
        let errors = '';
        let msg = '';
        // console.log("Set Replacement cset=" + cset + " repl=" + repl);
        // Figure out what letters map to the destination letters.  Note that
        // the input characterset alphabet may not be in the same order as the
        // actual alphabet.
        for (let i = 0, len = repl.length; i < len; i++) {
            const repc = repl.charAt(i);
            const orig = cset.charAt(i);
            // Remember that we are backwards because this an encoder
            this.setChar(orig, repc);
            // Just make sure that we don't happen to have the same character
            // at this position
            if (repc === orig) {
                errors += repc;
            }
        }
        if (errors !== '') {
            msg = 'Bad keyword/offset combo for letters: ' + errors;
            if (errors === 'Ñ' && this.state.keyword.indexOf('Ñ') >= 0) {
                msg = '';
            }
        }
        this.setErrorMsg(msg, 'setrepl');
    }
    /**
     * Map a keyword into an alphabet
     * keyword Keyword to map into the alphabet
     * offset Offset from the start of the alphabet to place the keyword
     */
    public genKstring(keyword: string, offset: number, alphabet: string): string {
        let unassigned = alphabet;
        let repl = '';

        // Go through each character in the source string one at a time
        // and see if it is a legal character.  if we have not already seen
        // it, then remove it from the list of legal characters and add it
        // to the output string
        for (let i = 0, len = keyword.length; i < len; i++) {
            const c = keyword.charAt(i).toUpperCase();
            // Is it one of the characters we haven't used?
            const pos = unassigned.indexOf(c);
            if (pos >= 0) {
                // we hadn't used it, so save it away and remove it from
                // the list of ones we haven't used
                repl += c;
                unassigned = unassigned.substr(0, pos) + unassigned.substr(pos + 1);
            }
        }
        // See if the replacement string happens to wrap around.
        if (repl.length + offset > alphabet.length) {
            const off = alphabet.length - offset;
            repl = repl.substr(off) + unassigned + repl.substr(0, off);
        } else {
            repl =
                unassigned.substr(unassigned.length - offset) +
                repl +
                unassigned.substr(0, unassigned.length - offset);
        }
        return repl;
    }
    /**
     * Gets a random replacement character from the remaining set of unassigned
     * characters
     */
    public getRepl(): string {
        const sel = Math.floor(Math.random() * this.unassigned.length);
        const res = this.unassigned[sel];
        this.unassigned = this.unassigned.slice(0, sel) + this.unassigned.slice(sel + 1);
        return res;
    }
    /**
     * Converts a number to corresponding to the positional text version of
     *  the number like 2nd, 55th, etc.
     * @param val Number to generate string for
     * @returns Positional text version of string
     */
    public getPositionText(val: number): string {
        let suffix = 'th';
        if (val < 4 || val > 20) {
            const ones = val % 10;
            if (ones === 1) {
                suffix = 'st';
            } else if (ones === 2) {
                suffix = 'nd';
            } else if (ones === 3) {
                suffix = 'rd';
            }
        }
        return String(val) + '<sup>' + suffix + '</sup>';
    }
    /**
     * Determines if this generator is appropriate for a given test
     * type.  This default implementation just checks against the
     * list of valid tests declared by the class.
     * @param testType Test type to compare against
     * @param anyOperation Don't restrict based on the type of operation
     * @returns String indicating error or blank for success
     */
    public CheckAppropriate(testType: ITestType, anyOperation: boolean): string {
        if (testType === ITestType.aregional) {
            if (this.state.curlang === 'es') {
                return 'Xenocrypts not appropriate for Division A tests';
            }
        }
        if (testType !== ITestType.None &&
            testType !== ITestType.cregional && testType !== ITestType.cstate &&
            testType !== ITestType.bregional && testType !== ITestType.bstate && this.state.specialbonus) {
            return 'Special Bonus only allowed on Division B/C tests';
        }

        if (testType === undefined || this.validTests.indexOf(testType) >= 0) {
            return '';
        }
        return 'Not valid for ' + this.getTestTypeName(testType);
    }

    /**
     * Generate the score of an answered cipher
     * @param answer - the array of characters from the interactive test.
     */
    public genScore(answer: string[]): IScoreInformation {
        const strings = this.genTestStrings(ITestType.None);

        let toanswer = 1;
        let solution: string[] = [];

        if (this.state.operation === 'keyword') {
            solution = this.state.keyword.toUpperCase().split('');
        } else {
            if (this.state.operation === 'encode') {
                toanswer = 0;
            }
            for (const strset of strings) {
                solution = solution.concat(strset[toanswer].split(''));
            }
        }

        return this.calculateScore(solution, answer, this.state.points);
    }

    /**
     * Generate the HTML to display the answer for a cipher
     */
    public genAnswer(testType: ITestType): JQuery<HTMLElement> {
        const result = $('<div/>');
        const strings = this.genTestStrings(testType);
        let extraclass = '';
        if (testType === ITestType.aregional) {
            extraclass = ' atest';
        }

        let tosolve = 0;
        let toanswer = 1;
        if (this.state.operation === 'encode') {
            tosolve = 1;
            toanswer = 0;
        }
        for (const strset of strings) {
            result.append(
                $('<div/>', {
                    class: 'TOSOLVE' + extraclass,
                }).text(strset[tosolve])
            );
            result.append(
                $('<div/>', {
                    class: 'TOANSWER' + extraclass,
                }).text(strset[toanswer])
            );
        }
        return result;
    }
    /**
     * Generate the HTML to display the question for a cipher
     * @param testType Type of test
     */
    public genQuestion(testType: ITestType): JQuery<HTMLElement> {
        const result = $('<div/>');
        const strings = this.genTestStrings(testType);
        let extraclass = '';
        if (testType === ITestType.aregional) {
            extraclass = ' atest';
        }

        const wrapper = $('<div/>');
        wrapper.attr('style', 'margin: 0 auto; width: max-content;');
        for (const strset of strings) {
            wrapper.append(
                $('<div/>', {
                    class: 'TOSOLVEQ' + extraclass,
                }).text(strset[0])
            );
        }
        result.append(wrapper);
        return result;
    }
    /**
     * Generate the HTML to display the interactive form of the cipher.
     * For the interactive cipher, there are three types of fields
     *   Answer Fields - indicated by ID Iq_n where q is the question number and n is the field number
     *   Replacement Fields - Indicated by ID Rq_n where q is the question number and n is the field number
     *           Replacement fields are typically use for the replacement table or the over field for vigenere/baconian ciphers
     *   Separator Fields - Indicated by ID Sq_n where q is the question number and n is the field number
     *   General cells - indated by a class of Sn where n is the field number
     *  Some notes about how they work
     *   When the separator is clicked (Sq_n) then all of the fields with the Sn class are toggled
     *   When the answer is the Keyword/Key Phrase, then the replacement fields for the frequency table are offset by the number of fields in the cipher
     *   
     * @param qnum Question number.  -1 indicates a timed question
     * @param testType Type of test
     */
    public genInteractive(qnum: number, testType: ITestType): JQuery<HTMLElement> {
        const strings = this.genTestStrings(testType);
        let extraclass = '';
        if (testType === ITestType.aregional) {
            extraclass = ' atest';
        }

        const qnumdisp = String(qnum + 1);
        let idclass = 'I' + qnumdisp + '_';
        const spcclass = 'S' + qnumdisp + '_';
        const result = $('<div/>', { id: 'Q' + qnumdisp });
        let inputoffset = 0;
        let cipherinputclass = 'awc';
        // If we are doing a keyword, then we have to have a separate answer set of fields
        if (this.state.operation === 'keyword') {
            const keyanswer = this.state.keyword.toUpperCase();
            let keytype = "Keyword";
            if (this.minimizeString(keyanswer).length !== keyanswer.length) {
                keytype = "Key Phrase"
            }
            result.append(
                $('<p/>').append($("<b/>").text("Enter the " + keytype + " here"))

            )
            const table = new JTTable({ class: 'SOLVER' + extraclass });
            const rowanswer = table.addBodyRow();

            for (let i = 0; i < keyanswer.length; i++) {
                const c = keyanswer.charAt(i);
                const spos = String(i);
                if (this.isValidChar(c)) {
                    rowanswer.add({
                        settings: { class: 'S' + spos },
                        content: $('<input/>', {
                            id: idclass + spos,
                            class: cipherinputclass,
                            type: 'text',
                        }),
                    });
                } else {
                    rowanswer.add({
                        settings: { class: 'TOSOLVEC' },
                        content: c,
                    });
                }
            }
            result.append(table.generate());
            cipherinputclass = 'awr'
            idclass = 'R' + qnumdisp + '_';
            inputoffset = this.getCharset().length;
            result.append($('<p/>').append($("<b/>").text("Cipher:")));
        }

        let pos = 0;
        // Since we already have the lines spit exactly as they would be on the printed test,
        // go through and generate a table with one cell per character.
        const table = new JTTable({ class: 'SOLVER' });
        for (const strset of strings) {
            const qrow = table.addBodyRow();
            const arow = table.addBodyRow();
            for (const c of strset[0]) {
                let extraclass = '';
                const spos = String(pos + inputoffset);

                // For a Patristocrat, we need to give them the ability to insert/remove word space indicators
                // We do this by putting a class on the cell which we will add/remove a spacing class at runtime
                // in response to them clicking on a separator indicator (a downward V)
                if (this.state.cipherType == ICipherType.Patristocrat && this.isValidChar(c)) {
                    extraclass = 'S' + spos;
                    const field = $('<div/>')
                        .append($('<div/>', { class: 'ir', id: spcclass + spos }).html('&#711;'))
                        .append(c);

                    qrow.add({ settings: { class: 'TOSOLVEC ' + extraclass }, content: field });
                } else {
                    qrow.add({ settings: { class: 'TOSOLVEC' }, content: c });
                }
                if (this.isValidChar(c)) {
                    arow.add({
                        settings: { class: extraclass },
                        content: $('<input/>', {
                            id: idclass + spos,
                            class: cipherinputclass,
                            type: 'text',
                        }),
                    });
                } else {
                    arow.add('');
                }
                pos++;
            }
        }
        result.append(table.generate());
        // Do we need the check solution for a timed question?
        if (qnum === -1) {
            result.append(
                $('<button/>', {
                    type: 'button',
                    class: 'button large rounded centered',
                    id: 'checktimed',
                }).text('Checked Timed Question')
            );
        }

        result.append(this.genInteractiveFreqTable(qnum, this.state.encodeType, extraclass));
        result.append($('<textarea/>', { id: 'in' + qnumdisp, class: 'intnote' }));
        return result;
    }
    /**
     * Return a cannonical form of a string in all alphabetical order
     * @param s String to handle
     * @returns String with all letters in alphabetical order
     */
    public canonicalForm(s: string): string {
        return [...s].sort().join('');
    }

    public genTestStrings(testType: ITestType): string[][] {
        this.genAlphabet();
        let width = this.maxEncodeWidth;
        if (testType === ITestType.aregional) {
            width -= 20;
        }

        const strings = this.makeReplacement(this.getEncodingString(), width);
        return strings;
    }

    /**
     * Using the currently selected replacement set, encodes a string
     * This breaks it up into lines of maxEncodeWidth characters or less so that
     * it can be easily pasted into the text.  This returns the result
     * as the HTML to be displayed
     */
    public build(): JQuery<HTMLElement> {
        const result = $('<div/>');

        // Provide correct guidance message as to which line is
        // plain text and which is cipher text.
        let topLine = ' Cipher Text is on ';
        let highlightedLine = ' Plain Text is ';
        if (this.state.operation === 'encode') {
            topLine = ' Plain Text is on ';
            highlightedLine = ' Cipher Text is ';
        }

        result.append(
            $('<div/>', {
                class: 'callout small success',
            })
                .text('Note:')
                .append(topLine)
                .append(
                    $('<span/>', {
                        class: 'TOSOLVE',
                    }).text('top line')
                )
                .append(',')
                .append(highlightedLine)
                .append(
                    $('<span/>', {
                        class: 'TOANSWER',
                    }).text('highlighted')
                )
        );
        result.append(this.genAnswer(ITestType.None));
        return result;
    }
    public getEncodingString(): string {
        let str = this.cleanString(this.state.cipherString.toUpperCase());
        /*
         * If it is characteristic of the cipher type (e.g. patristocrat),
         * rebuild the string to be encoded in to five character sized chunks.
         */
        if (this.state.cipherType === ICipherType.Patristocrat) {
            str = this.chunk(str, 5);
        }
        return str;
    }

    public clearErrors(): void {
        //     $(".err").empty();
    }
    /**
     * Updates/clears a specific message on the output. If
     * @param message Message to set (blank to clear the message)
     * @param id ID of the message to update/clear
     * @param extra Additional data for the messge if not blank
     */
    public setErrorMsg(message: string, id: string, extra?: JQuery<HTMLElement>): void {
        let espot = $('.err').find('[data-msg=' + id + ']');
        if (message === undefined || message === '' || message === null) {
            // We are removing the message
            if (espot.length !== 0) {
                // It did exist so make it go away
                espot.remove();
                const children = $('.err').children();
                // Did that empty out the error section?
                if (
                    children.length === 0 ||
                    (children.length === 1 && children.children().length === 0)
                ) {
                    // If so, then wipe it out completely.
                    $('.err').empty();
                }
            }
        } else {
            // We are setting the message
            if (espot.length === 0) {
                // See if we need to create the alert div
                if ($('.err').children().length === 0) {
                    $('.err').append(
                        $('<div/>', {
                            class: 'callout alert',
                        })
                    );
                }
                espot = $('.err')
                    .children()
                    .append(
                        $('<div/>', { 'data-msg': id })
                            .text(message)
                            .append(extra)
                    );
            } else {
                espot
                    .empty()
                    .text(message)
                    .append(extra);
            }
        }
    }
    /**
     * Loads up the values for the encoder
     */
    public load(): void {
        const quoteData = this.analyzeQuote(this.state.cipherString);
        this.clearErrors();
        this.genAlphabet();
        const res = this.build();
        $('#answer')
            .empty()
            .append(res);


        let statusText = '';
        if (!isNaN(quoteData.chi2)) {
            // Let them know the Chi-Square value and an indication of how hard it is
            statusText = `Chi-Square=${quoteData.chi2.toFixed(2)}`;
            if (quoteData.chi2 < 20) {
                statusText += ' [Easy]';
            } else if (quoteData.chi2 < 25) {
                statusText += ' [Medium]';
            } else if (quoteData.chi2 < 30) {
                statusText += ' [Hard]';
            } else if (quoteData.chi2 < 40) {
                statusText += ' [(Very) Hard]';
            } else if (quoteData.chi2 < 50) {
                statusText += ' [Hard (Very Difficult)]';
            } else {
                statusText += ' [(Extremely) Hard]';
            }
            // As well as an assessment of the length
            statusText += ' Length=' + quoteData.len;
            if (quoteData.len < 60) {
                statusText += ' [Too Short]';
            } else if (quoteData.len < 80) {
                statusText += ' [Short]';
            } else if (quoteData.len > 120) {
                statusText += ' [Too Long]';
            } else if (quoteData.len > 100) {
                statusText += ' [Long]';
            }
            // And the numer of unique characters
            statusText += ` Unique=${quoteData.unique}`
            if (quoteData.unique < 19) {
                statusText += ` [Recommend >18]`
            }
        }

        $('#chi').text(statusText);
        this.validateQuestion();
        // Remember this question so the suggestion dialog doesn't offer it again.
        // (The duplicate-on-test warning is handled in validateQuestion.)
        this.questionsUsed.add(this.makeQuestionKey(this.state.question));
        // Show the update frequency values
        this.displayFreq();
        // We need to attach handlers for any newly created input fields
        this.attachHandlers();
    }
    /**
     * Check to see if we need to restart the output operation all over
     * This works by giving a UI break sot that we can check for any input and decide to 
     * regenerate the output (because it might take a long time)
     * 
     * You need to call this whenever an operation has taken a long time to see
     * if something needs to be updated:
     *             if (await this.restartCheck()) { return }
     * @returns A flag indicating that something has changed and we need to abort generating output
     */
    public async restartCheck(): Promise<boolean> {
        await new Promise(resolve => setTimeout(resolve, 0));
        if (this.stopGenerating) {
            this.stopGenerating = false;
            setTimeout(() => { this.load() }, 10);
            this.isLoading = false;
            return true;
        }
        return false
    }
    public makeFreqEditField(c: string): JQuery<HTMLElement> {
        const einput = $('<span/>', {
            type: 'text',
            'data-char': c,
            id: 'm' + c,
        });
        return einput;
    }
    public genQuestionFields(result: JQuery<HTMLElement>): void {
        result.append(this.createIsModifiedDlg());

        const inputbox = $('<div/>', { class: 'grid-x grid-margin-x' });
        const suggestpButton = $('<a/>', { type: "button", class: "button primary tight sampp", id: "suggestp" }).text("Suggest Points")

        inputbox.append(
            JTFLabeledInput(
                'Points',
                'number',
                'points',
                this.state.points,
                'small-12 medium-5 large-4',
                suggestpButton
            )
        );

        // We don't allow any of the Aristocrat types to be a special bonus question
        if (this.state.cipherType !== ICipherType.Aristocrat &&
            this.state.cipherType !== ICipherType.Patristocrat &&
            this.state.cipherType !== ICipherType.Xenocrypt) {
            inputbox.append(
                JTFLabeledInput(
                    'Special Bonus',
                    'checkbox',
                    'spbonus',
                    this.state.specialbonus,
                    'small-12 medium-7 large-8'
                )
            );
        }
        result.append(inputbox);
        const suggestqButton = $('<a/>', { type: "button", class: "button primary tight sampq", id: "suggestq" }).text("Suggest Question")
        result.append(
            JTFLabeledInput(
                'Question Text',
                'richtext',
                'qtext',
                this.state.question,
                'small-12 medium-12 large-12',
                suggestqButton
            )
        );
        result.append(
            JTFLabeledInput(
                'Quote Author',
                'text',
                'qauthor',
                this.state.author,
                'small-12 medium-12 large-12'
            )
        );
        result.append(this.createQuestionTextDlg());
        result.append(this.createQuoteTextDlg());
        result.append(this.createPointsDlg());
    }

    public genEncodeField(result: JQuery<HTMLElement>): void {
        const suggestButton = $('<a/>', { type: "button", class: "button primary tight sampquote", id: "suggestquote" }).text("Suggest Quote")

        result.append(
            JTFLabeledInput(
                'Plain Text',
                'textarea',
                'toencode',
                this.state.cipherString,
                'small-12 medium-12 large-12 encbox',
                suggestButton
            )
        );
        result.append($('<div/>', { class: 'difficulty' }));
    }
    // /**
    //  * genPreCommands() Generates HTML for any UI elements that go above the command bar
    //  * @returns HTML DOM elements to display in the section
    //  */
    // public genPreCommands(): JQuery<HTMLElement> {
    //     const result = $('<div/>');
    //     this.genTestUsage(result);
    //     const radiobuttons = [
    //         { id: 'mrow', value: 'decode', title: 'Decode' },
    //         { id: 'crow', value: 'keyword', title: 'Keyword/Key Phrase' },
    //     ];
    //     result.append(JTRadioButton(6, 'operation', radiobuttons, this.state.operation));
    //     result.append(this.createMisspellDlg())
    //     result.append(this.createKeywordDlg('Suggest Keyword'))
    //     this.genQuestionFields(result);
    //     this.genLangDropdown(result);
    //     this.genEncodeField(result);
    //     result.append(
    //         JTFLabeledInput(
    //             'Translation',
    //             'textarea',
    //             'translated',
    //             this.state.translation,
    //             'small-12 medium-12 large-12'
    //         )
    //     );
    //     return result;
    // }
    public copyToClip(str: string): void {
        function listener(e): void {
            e.clipboardData.setData('text/html', str);
            e.clipboardData.setData('text/plain', str);
            e.preventDefault();
        }
        document.addEventListener('copy', listener);
        document.execCommand('copy');
        document.removeEventListener('copy', listener);
    }

    /**
     * Generates a dialog showing the sample question text
     */
    public createQuestionTextDlg(): JQuery<HTMLElement> {
        const dlgContents = $('<div/>');

        // Add search field
        const xDiv = $('<div/>', { class: 'grid-x' })
        xDiv.append(JTFLabeledInput('Search', 'text', 'questionsearch', '', 'auto'))
        dlgContents.append(xDiv)

        dlgContents.append($('<div/>', { id: 'sqtext', class: '' }));
        dlgContents.append($('<div/>', { class: 'callout primary', id: 'questionopts' }))
        dlgContents.append(
            $('<div/>', { class: 'expanded button-group' })
                .append($('<a/>', { class: 'qgen button', id: 'questiongenbtn' }).text('Regenerate'))
                .append(
                    $('<a/>', { class: 'secondary button', 'data-close': '' }).text(
                        'Cancel'
                    )
                )
        );
        const questionTextDlg = JTFDialog('SampleQText', 'Sample Question Text', dlgContents);
        return questionTextDlg;
    }

    /**
     * Generates a dialog showing the sample quote text
     */
    public createQuoteTextDlg(): JQuery<HTMLElement> {
        const dlgContents = $('<div/>');

        const xDiv = $('<div/>', { class: 'grid-x grid-margin-x' })
        xDiv.append(JTFLabeledInput('Search', 'text', 'quotesearch', '', 'small-5'))
        xDiv.append(JTFLabeledInput('Question Type', 'select', 'quotequestiontype', '', 'small-7'))
        dlgContents.append(xDiv)

        dlgContents.append($('<div/>', { class: 'callout primary', id: 'quoteopts' }))
        dlgContents.append(
            $('<div/>', { class: 'expanded button-group' })
                .append($('<a/>', { class: 'quotegen button', id: 'quotegenbtn' }).text('Regenerate'))
                .append(
                    $('<a/>', { class: 'secondary button', 'data-close': '' }).text(
                        'Cancel'
                    )
                )
        );
        const questionTextDlg = JTFDialog('SampleQuoteText', 'Sample Quote Text', dlgContents);
        return questionTextDlg;
    }
    /**
     * Generates a dialog showing the sample question points
     */
    public createPointsDlg(): JQuery<HTMLElement> {
        const dlgContents = $('<div/>');
        dlgContents.append($('<div/>', { id: 'sptext', class: '' }));
        dlgContents.append(
            $('<div/>', { class: 'expanded button-group' })
                .append($('<a/>', { class: 'sqtpnts button', id: 'spval' }).text('Set Points'))
                .append($('<a/>', { class: 'secondary button', 'data-close': '' }).text('Close'))
        );
        const pointsDlg = JTFDialog('SamplePoints', 'Suggested Points Value', dlgContents);
        return pointsDlg;
    }
    /**
     * Generates a dialog showing the sample question text
     */
    public createIsModifiedDlg(): JQuery<HTMLElement> {
        const dlgContents = $('<div/>');
        dlgContents.append(
            $('<input>').attr({
                type: 'hidden',
                id: 'targeturl',
                name: 'targeturl',
            })
        );
        // dlgContents.append($('<div/>', { id: 'sqtext', class: '' }));
        dlgContents.append(
            $('<div/>', { class: 'expanded button-group' })
                .append($('<a/>', { class: 'msave button' }).text('Save and Continue'))
                .append($('<a/>', { class: 'mlose button' }).text('Abandon Changes'))
                .append(
                    $('<a/>', { class: 'secondary button', 'data-close': '' }).text(
                        'Continue Editing'
                    )
                )
        );
        const questionTextDlg = JTFDialog('modifiedDLG', 'You have made changes!', dlgContents);
        return questionTextDlg;
    }
    /**
     * Generate a dialog showing the choices for potential keywords
     */
    public createSuggestKeyDlg(title: string): JQuery<HTMLElement> {
        const dlgContents = $('<div/>');

        const xDiv = $('<div/>', { class: 'grid-x' })
        dlgContents.append(xDiv);
        dlgContents.append($('<div/>', { class: 'callout primary', id: 'suggestKeyopts' }))
        dlgContents.append(
            $('<div/>', { class: 'expanded button-group' })
                .append($('<a/>', { class: 'button', id: 'genbtn' }).text('Generate'))
                .append(
                    $('<a/>', { class: 'secondary button', 'data-close': '' }).text(
                        'Cancel'
                    )
                )
        );
        const suggestKeyDlg = JTFDialog('suggestKeyDLG', title, dlgContents);
        return suggestKeyDlg;
    }
    /**
     * Generates a dialog showing the sample question text
     */
    public createKeywordDlg(title: string = 'Suggest Keyword'): JQuery<HTMLElement> {
        const dlgContents = $('<div/>');

        dlgContents.append($('<div/>', { class: 'callout primary', id: 'keywordss' }))
        dlgContents.append(
            $('<div/>', { class: 'expanded button-group' })
                .append($('<a/>', { class: 'button', id: 'keygenbtn' }).text('Regenerate'))
                .append(
                    $('<a/>', { class: 'secondary button', 'data-close': '' }).text(
                        'Cancel'
                    )
                )
        );
        const questionTextDlg = JTFDialog('keywordDLG', title, dlgContents);
        return questionTextDlg;
    }

    /**
     * Check to see if the current cipher has been modified and give them
     * an opportunity to save if it has.
     * @param targetURL URL to jump to if not modified
     * @returns boolean indicating whether or not it is modified.
     */
    public checkModified(targetURL: string): boolean {
        if (this.isModified) {
            $('#targeturl').val(targetURL);
            $('#modifiedDLG').foundation('open');
            return true;
        }
        return false;
    }
    /**
     * Generate hint information about where a crib is located or other
     * Attribute of a cipher.
     * @returns Any hint information 
     */
    public genSampleHint(): string {
        return undefined;
    }
    /**
     * Load any data necessary for computing the scoring.  Since this
     * may take some time to pull a file from the server, this gets done
     * before starting any scoring operations
     * @returns Promise indicating that the language has been loaded
     */
    public prepGenScoring(): Promise<boolean> {
        return new Promise<boolean>((resolve, reject) => { resolve(true) })
    }

    /**
     * Generate the recommended score and score ranges for a cipher
     * @returns Computed score ranges for the cipher and text description
     */
    public genScoreRangeAndText(): suggestedData {
        let text = `<p><b>Unable to make a recommended score at this time.</b></p>`
        return { suggested: 0, min: 0, max: 0, text: text }
    }
    /**
     * Get the reference to the author for a quote
     * @returns Reference to the author (if any) for the quote
     */
    public genAuthor(): string {
        if (this.state.author !== undefined && this.state.author !== '') {
            let regex = /unknown/i;
            if (regex.test(this.state.author.trim())) {
                return '';
            }
            return ` by ${this.state.author}`
        }
        return ''
    }
    public genRandomQuestion(cipherName: string, extraStrings?: string[]): string {
        let choices: string[] = [
            "The following quote${author} has been encoded using the ${cipherName} Cipher.",
            "The following quote${author} has been encoded using the ${cipherName} Cipher. What did they say?",
            "The following ${cipherName} Cipher encodes a quote${author}",
            `An observation$\{author} has been encoded using the $\{cipherName} Cipher.`,
        ]
        if (extraStrings !== undefined) {
            choices = choices.concat(extraStrings)
        }
        return ""
    }
    /**
     * Populate the Sample Question Text Dialog and show it
     */
    public showSampleQuestionText(): void {
        $('#sqtext')
            .empty()
        $('#SampleQText').foundation('open');
        this.genQuestionSuggestions();
    }
    /**
     * Populate the Sample Quote Text Dialog and show it
     */
    public showSampleQuoteText(): void {
        this.updateQuoteQuestionTypes();
        $('#SampleQuoteText').foundation('open');
        this.genQuoteSuggestions();
    }

    private getQuoteCipherType(): ICipherType {
        // Xenocrypt quote guidance is registered under Aristocrat with the corresponding language.
        return this.state.cipherType === ICipherType.Xenocrypt ? ICipherType.Aristocrat : this.state.cipherType;
    }

    private updateQuoteQuestionTypes(): void {
        const select = $('#quotequestiontype');
        const previous = select.val();
        const cipherType = this.getQuoteCipherType();
        const testUsage = this.getTestUsage();
        const testTypes = testUsage.length > 0 ? testUsage : [ITestType.None];
        const choices = this.questionChoices.filter((entry) =>
            entry.cipherType === cipherType && (entry.lang ?? 'en') === this.state.curlang &&
            testTypes.every((testType) => entry.testtype === undefined || entry.testtype.includes(testType))
        );
        select.empty().prop('disabled', choices.length === 0);
        for (const choice of choices) {
            select.append($('<option/>', { value: choice.title }).text(choice.title));
        }

        const guidance = /^«([^»]+)»/.exec(this.state.cipherString)?.[1];
        const matches = choices.filter((entry) => entry.guidance === guidance);
        const match = matches.find((entry) =>
            (entry.encodeType === undefined || entry.encodeType === this.state.encodeType) &&
            (entry.operation === undefined || entry.operation === this.state.operation)
        ) ?? matches[0];
        const selected = match ?? choices.find((entry) => entry.title === previous) ?? choices[0];
        if (selected) {
            select.val(selected.title);
        }
    }
    /**
     * Populate the Sample Points dialog and show it
     */
    public async showSamplePoints() {
        this.prepGenScoring().then(() => {
            let suggestedScore = this.genScoreRangeAndText();
            // Remember the default score for when they set it
            $('#spval').attr('data-points', suggestedScore.suggested);
            let title = `Suggested Points: ${suggestedScore.suggested}`
            $('#SamplePoints .dlgtitle').text(title);

            $('#sptext')
                .empty()
                .append(suggestedScore.text)
            $("#SamplePoints").foundation('open');
        }).catch((err) => {
            alert(`Unable to suggest score`);
        })
    }
    public genMonoText(str: string): string {
        return (
            '<span style="font-family:\'Courier New\', Courier, monospace;">' +
            '<strong>' +
            str +
            '</strong></span>'
        );
    }
    /**
     * Copy the sample question to the clipboard
     */
    public copySampleQuestionText(): void {
        this.copyToClip($('#sqtext').html());
        $('#SampleQText').foundation('close');
    }

    /**
     * Replace the question text with what was suggested
     */
    public replaceQuestionText(): void {
        this.markUndo(null)
        delete this.state.placeholder
        this.setQuestionText($('#sqtext').html());
        this.updateQuestionsOutput();
        $('#SampleQText').foundation('close');
    }

    /**
     * Update the score value with what was suggested in the dialog
     */
    public replaceScoreValue(): void {
        const points = Number($('#spval').attr('data-points'));
        this.setPoints(points)
        $('#SamplePoints').foundation('close')
    }
    /**
     * Set a keyword and offset from the recommended set
     * @param elem Keyword button to be used
     */
    public useKeyword(elem: HTMLElement): void {
        const jqelem = $(elem)
        const text = jqelem.attr('data-text')
        const offset = Number(jqelem.attr('data-offset'))
        // Give an undo state s
        this.markUndo(null)
        this.setKeyword(text)
        this.setOffset(offset)
        $('#keywordDLG').foundation('close')
        this.updateOutput()
    }
    /**
     * Show a highlighted note as to how we solved the cipher
     * @param result Place to output the note
     * @param content Note to output
     */
    public showSolvingNote(result: JQuery<HTMLElement>, content: string | JQuery<HTMLElement>, noteClass: calloutTypes = 'primary') {
        result.append($('<div/>', { class: `callout ${noteClass} small` }).append(content)
        );
    }

    /**
     * Show the current step as a callout
     * @param target Place to output the step
     * @param text Text of the step number
     */
    public showStep(
        target: JQuery<HTMLElement>,
        content: string | JQuery<JQuery.Node>,
    ): void {
        const callout = makeCallout('', 'secondary');

        callout.append(
            typeof content === 'string'
                ? ($.parseHTML(content) ?? [])
                : content
        );

        target.append(callout);
    }
    /**
     * Show the current step as a callout
     * @param target Place to output the note
     * @param text Text of the step number
     */
    public showStepText(target: JQuery<HTMLElement>, text: string): void {
        target.append($('<p/>').append(text))
    }
    /**
     * Start the process to suggest keywords and offsets to the user
     */
    public suggestKeyword(limitsingle: boolean = false): void {
        this.loadLanguageDictionary('en').then(() => {
            $('#keywordDLG').foundation('open');
            this.genKeywordSuggestions(limitsingle);
        })
    }
    /**
     * Start the dialog for suggesting the keyword
     */
    public startSuggestKey(): void {
        // We need to load up the language dictionary before starting everything
        this.loadLanguageDictionary('en').then((res) => {
            this.suggestKeyBase()
        });
    }

    /**
     * Scan all tests that include this entry, then scan all questions on those tests,
 * and detect duplicates among the fields:
 *   keyword, keyword2, polybiusKey, soltext
 *
 * Returns a map where each duplicated value lists all entries that contain it.
 */

    /**
     * 
     * @param limitTestId Test to limit search to (-1 for all tests)
     * @returns 
     */
    public findDuplicateKeys(limitTestId: number): Record<string, KeywordTrack[]> {
        const duplicates: Record<string, KeywordTrack[]> = {};
        const seen: Record<string, KeywordTrack[]> = {};

        if (limitTestId === undefined) {
            limitTestId = -1;
        }

        let firstTest = 0;
        let lastTest = this.getTestCount() - 1;

        if (limitTestId !== -1) {
            firstTest = limitTestId;
            lastTest = limitTestId;
        }

        const fileEntry = limitTestId === -1 ? this.savefileentry : undefined;

        for (let testid = firstTest; testid <= lastTest; testid++) {
            const test = this.getTestEntry(testid);

            // Skip tests that do not include this entry
            const useThisTest =
                limitTestId !== -1 ||
                test.timed === fileEntry ||
                test.questions.includes(fileEntry);

            if (!useThisTest) continue;

            // Collect all question indices on this test
            const allEntries = [test.timed, ...test.questions];

            // Now scan each entry on this test
            for (let qnum = 0; qnum < allEntries.length; qnum++) {
                const entry = allEntries[qnum];
                if (entry === -1) continue;

                let state: IState = this.state
                if (entry !== fileEntry) {
                    state = this.getFileEntry(entry);
                }
                if (!state) continue;

                const fieldsToCheck = [
                    "keyword",
                    "keyword2",
                    "polybiusKey",
                    "soltext",
                ] as const;

                // Aristocrat family ciphers keep their keywords in the saved state even
                // after switching to a random alphabet, so ignore any keyword the
                // selected encoding does not actually use.
                const isAristocratFamily =
                    state.cipherType === ICipherType.Aristocrat ||
                    state.cipherType === ICipherType.Patristocrat ||
                    state.cipherType === ICipherType.Xenocrypt;
                const encodeType = state.encodeType ?? 'random';

                for (const field of fieldsToCheck) {
                    if (isAristocratFamily) {
                        if (field === 'keyword' && encodeType === 'random') {
                            continue;
                        }
                        if (field === 'keyword2' && encodeType !== 'k4') {
                            continue;
                        }
                    }
                    const rawValue = this.minimizeString(state[field]);
                    if (!rawValue) continue;

                    // Normalize and split into components
                    const components = rawValue.split(/\s+/);

                    for (const component of components) {
                        const key = component.substring(0, 5);
                        if (!key) continue;

                        if (!seen[key]) {
                            seen[key] = [];
                        }

                        seen[key].push({
                            testid: testid,
                            qnum: qnum,
                            entry: entry,
                            field: field,
                            value: rawValue
                        });
                    }
                }
            }
        }
        // Filter only values that appear on more than one distinct question.
        // The same question can be on multiple tests, so it would otherwise match itself.
        for (const [key, entries] of Object.entries(seen)) {
            if (new Set(entries.map(e => e.entry)).size > 1) {
                // See if we need to keep it.  If they gave us a testid to limit to, then only keep it if it appears more than once on that test
                // Otherwise, keep it if any one of the entries has a entry that matches fileEntry (i.e. it is associated with the current entry we are editing)
                if (limitTestId !== -1 || entries.some(e => e.entry === fileEntry)) {
                    duplicates[key] = entries;
                }
            }
        }

        return duplicates;
    }
    /**
      * Check to see if there are any duplicate keys across the tests and if so, alert the user with a message about where they are. 
      * This is designed to help them avoid accidentally using the same keyword on multiple questions which can lead to confusion
      * for the solver and also make it easier for them to find all related questions if they do want to reuse a keyword.    
      */
    public checkDuplicateKeys(): void {
        const duplicates = this.findDuplicateKeys(-1);
        let duplicateKeysText = '';
        let duplicateKeysHTML = '';
        if (Object.keys(duplicates).length > 0) {
            duplicateKeysText = ' '
            for (const [key, entries] of Object.entries(duplicates)) {
                // FIrst figure out if the dupliate key is identical or similar across all entries.  If so, then we can give a more helpful message to the user about where else they used the same key.  If not, then we just want to alert them that they have a duplicate key but that it is different across the entries so they should check them all.
                const allSame = entries.every(e => e.value === entries[0].value);
                if (allSame) {
                    duplicateKeysHTML += `<div>Duplicate Key: '${entries[0].value}' is also used on:`;
                } else {
                    duplicateKeysHTML += `<div>Potential Duplicate Key: '${key}' is also used on:`;
                }
                let extra = ' ';
                // We want to sort the testids in ascending order and then the qnums in ascending order so that it is easier to read
                entries.sort((a, b) => a.testid - b.testid || a.qnum - b.qnum);
                let lastTestId = -1;
                for (const e of entries) {
                    // Skip the current entry we are editing since of course it is going to be a duplicate of itself
                    if (e.entry === this.savefileentry) {
                        continue;
                    }
                    if (e.testid !== lastTestId) {
                        const test = this.getTestEntry(e.testid);
                        duplicateKeysHTML += `${extra}<a class='chkmod' href='${this.withCloudEditParam('TestGenerator.html?test=' + String(e.testid))}'>${test.title}</a>`
                        extra = ' ';
                        lastTestId = e.testid;
                    }
                    if (!allSame) {
                        duplicateKeysHTML += `${extra}'${e.value}' in `;
                        extra = ' ';
                    }
                    if (e.qnum === 0) {
                        duplicateKeysHTML += `${extra}<a class='chkmod' href='${this.getEntryURL(e.entry)}'>Timed Question</a>`
                    } else {
                        duplicateKeysHTML += `${extra}<a class='chkmod' href='${this.getEntryURL(e.entry)}'>Q#${e.qnum}</a>`
                    }
                    extra = ', ';
                }
                duplicateKeysHTML += '</div>';
            }
        }
        this.setErrorMsg(duplicateKeysText, 'vDuplicateKeys', $(duplicateKeysHTML));
    }


    /**
      * Find words with all unique letters in a given range of length
      * @param kwcount Number of keywords to find (broken into groups by keyword length)
      * @param lower Lower limit on length of keywords
      * @param upper Upper limit on length of keywords
      * @param action Callback function when a keyword is found
      * @returns Total number of keywords found
      */
    public searchForUniqueKeywords(kwcount: number, lower: number = 3, upper: number = 7, action: (count: number, keyword: string) => boolean): number {
        const lang = 'en';
        const groupsize = kwcount / (upper - lower + 1)

        // For Division A and B we use even less of the words than for Division C
        // in order to get language appropriate choices
        let testUsage = this.getTestUsage();
        const usedOnA = testUsage.includes(ITestType.aregional) || testUsage.includes(ITestType.astate);
        const usedOnB = testUsage.includes(ITestType.bregional) || testUsage.includes(ITestType.bstate);
        let range = 1.0
        if (usedOnA) {
            range *= .25
        } else if (usedOnB) {
            range *= .5
        }

        // Keep track of how many entries we find to present so that we don't put more than requested on the dialog
        let found = 0

        // Set some upper limits for the words we pick because a lot of them aren't very common
        // These numbers are gotten by reading through the keywords in the English list
        const maxSlots = [0, 0, 0, 600, 1400, 2000, 2800, 2400, 2400, 0]
        // Find words of all the lengths that they ask for
        for (let len = lower; len <= upper; len++) {
            const pat = this.uniquePattern.substring(0, len)
            const patSet = this.Frequent[lang][pat]
            let limit = Math.min(maxSlots[len], patSet.length)
            const maxWord = Math.trunc(limit * range)
            const picked: BoolMap = {}
            const foundlimit = Math.round(kwcount * ((len + 1 - lower) / (upper + 1 - lower)))

            // We want to get at least 4 choices from each of the length ranges
            for (let pass = 0; pass < 20 && found < foundlimit; pass++) {
                const slot = Math.trunc(maxWord * Math.random())
                const choice = patSet[slot][0]
                // Make sure we didn't get this one before (i.e. same random number)
                // And that it has a frequency of more than 1 occurance to avoid obscure words
                if (patSet[slot][2] > 1 && picked[choice] !== true && patSet[slot][3] >= 0) {
                    picked[choice] = true
                    if (action(found, choice)) {
                        found++
                    }
                }
            }
        } return found
    }
    /*
     * Populate the dialog with a set of keyword suggestions. 
     * @param genbtnid Id of the gen button
     * @param resultid Id of the element to store the results
     * @param lower Shortest word to generate
     * @param upper Longest word to generate
     */
    public populateLenKeySuggestions(genbtnid: string = "genbtn", resultid: string = 'suggestKeyopts', kwcount: number, lower: number = 3, upper: number = 7, allownonunique: boolean = false): void {
        this.uniquePattern = this.makeUniquePattern("ABCDEFGHIJKLMNOPQRSTUVWXYZ", 1)

        $(`#${genbtnid}`).text('Regenerate')
        let result = $(`#${resultid}`)
        const lang = 'en'

        // For Division A and B we use even less of the words than for Division C
        // in order to get language appropriate choices
        let testUsage = this.getTestUsage();
        const usedOnA = testUsage.includes(ITestType.aregional) || testUsage.includes(ITestType.astate);
        const usedOnB = testUsage.includes(ITestType.bregional) || testUsage.includes(ITestType.bstate);
        let range = 1.0
        if (usedOnA) {
            range *= .25
        } else if (usedOnB) {
            range *= .5
        }
        const cellimit = allownonunique ? 3 : 2
        result.empty()
        const divAll = $("<div/>", { class: 'grid-x' })
        const cells: JQuery<HTMLElement>[] = []
        for (let cellCount = 0; cellCount < cellimit; cellCount++) {
            const cell = $('<div/>', { class: 'cell auto' })
            cells.push(cell)
            divAll.append(cell)
        }
        result.append(divAll)

        this.searchForUniqueKeywords(kwcount, lower, upper,
            (found: number, keyword: string): boolean => {
                const useDiv = this.genUseKey(keyword)
                cells[found % 2].append(useDiv)
                return true
            })

        if (allownonunique) {
            let found = 0
            for (let keylen = lower; keylen <= upper; keylen++) {
                const foundlimit = Math.round((kwcount / 2) * ((keylen + 1 - lower) / (upper + 1 - lower)))
                found += this.searchForNonUniqueKeywords(foundlimit - found,
                    (found: number, keyword: string): boolean => {
                        const useDiv = this.genUseKey(keyword, "keyset warning")
                        cells[2].append(useDiv)
                        return true
                    }, allownonunique, keylen, keylen)

            }

        }
        this.attachHandlers()
    }
    /**
     * Update the GUI with a list of suggestions of words with repeating letters
     * @param kwcount Number of keywords to find
     * @param action Callback function when a keyword is found
     * @returns Total number of keywords found
     */
    public searchForNonUniqueKeywords(kwcount: number, action: (count: number, keyword: string) => boolean, limitsingle: boolean = false, lower: number = 8, upper: number = 14): number {
        const lang = 'en';

        const picked: BoolMap = {}
        let testUsage = this.getTestUsage();
        const usedOnA = testUsage.includes(ITestType.aregional) || testUsage.includes(ITestType.astate);
        const usedOnB = testUsage.includes(ITestType.bregional) || testUsage.includes(ITestType.bstate);
        const pat14 = this.makeUniquePattern("ABCDEFGHIJKLMN", 1);

        // We use everything from 8 to 14 characters except for the unique string ones as our potential keyword choices
        // let entries = Object.keys(this.Frequent['en']).filter((key) => key.length >= lower && key.length <= upper)
        const entries = Object.keys(this.Frequent.en).filter((pat) => {
            const patlen = pat.length;

            if (patlen < lower || patlen > upper) {
                return false;
            }

            if (pat === pat14.substring(0, patlen)) {
                return false;
            }

            if (pat.includes("'")) {
                return false;
            }

            if (
                limitsingle &&
                pat[patlen - 1] !== pat14[patlen - 2] &&
                pat[patlen - 2] !== pat14[patlen - 2]
            ) {
                return false;
            }

            return true;
        });

        let entriesCount = entries.length

        // Filter down the words to nominally the grade level.
        // This isn't a perfect match, but at least it reduces the chance of a word
        // being out of grade level
        let rangeScale = 0.9
        if (usedOnA) {
            rangeScale = 0.3
        } else if (usedOnB) {
            rangeScale = 0.55
        }

        // Keep track of how many entries we find to present so that we don't put more than requested on the dialog
        let found = 0

        for (let tval = 0; found < kwcount && tval < 50; tval++) {
            // Pick a random number from the set of choices
            let patSlot = Math.trunc(Math.random() * entriesCount);
            let pat = entries[patSlot]

            // Now that we have that, pick a random entry from the range of the slot
            let slot = Math.trunc(Math.random() * this.Frequent[lang][pat].length * rangeScale)
            let keyword = this.Frequent[lang][pat][slot][0];

            // Make sure that the random number hadn't given us this sample before.
            // Also make sure it is an acceptable keyword to choose
            if (picked[keyword] !== true && this.Frequent[lang][pat][slot][3] >= 0) {
                picked[keyword] = true;
                // We have a keyword, so let them process it (if they can)
                if (action(found, keyword)) {
                    found++
                }
            }
        }
        this.attachHandlers()
        return found
    }
    /**
     * Update the GUI with a list of suggestions for keywords of 8, 9, 10 and 11 unique letters
     * @param kwcount Number of keywords to find
     * @param action Callback function when a keyword is found
     * @returns Total number of keywords found
     */
    public searchForKeywords(kwcount: number, action: (count: number, keyword: string) => boolean, lower = 8, upper = 11): number {
        const lang = 'en';

        lower = Math.max(1, lower);
        upper = Math.max(lower, upper);

        const picked: BoolMap = {};
        const testUsage = this.getTestUsage();

        const usedOnA =
            testUsage.includes(ITestType.aregional) ||
            testUsage.includes(ITestType.astate);

        const usedOnB =
            testUsage.includes(ITestType.bregional) ||
            testUsage.includes(ITestType.bstate);

        type Division = 'A' | 'B' | 'C';

        interface KeywordChoice {
            length: number;
            /**
             * Number of weighted slots assigned to this word length.
             */
            limits: Record<Division, number>;
            /**
             * Expands a weighted slot into a larger range of actual entries.
             * This makes that word length less likely to be selected while
             * still allowing access to more entries.
             */
            scales: Partial<Record<Division, number>>;
        }


        // Len     Unique    Non Unique
        //   6      6465 Unique    7272 Non-Unique
        //   7      6188 Unique   12713 Non-Unique
        //   8      4267 Unique   16793 Non-Unique
        //   9      2255 Unique   17879 Non-Unique
        //  10       941 Unique   15923 Non-Unique
        //  11       267 Unique   11108 Non-Unique

        const choices: KeywordChoice[] = [
            {
                length: 6,  // 6465 Unique 7272 Non-Unique
                limits: { A: 300, B: 1200 / 10, C: 2000 / 10 },
                scales: { A: 1, B: 10, C: 10 },
            },
            {
                length: 7,  // 6188 Unique 12713 Non-Unique
                limits: { A: 400, B: 1200 / 10, C: 2000 / 10 },
                scales: { A: 1, B: 10, C: 10 },
            },
            {
                length: 8, // 4267 Unique  16793 Non-Unique
                limits: { A: 300, B: 1000 / 10, C: 1400 / 10 },
                scales: { A: 1, B: 10, C: 10, },
            },
            {
                length: 9, // 2255 Unique   17879 Non-Unique
                limits: { A: 50, B: 275, C: 800, },
                scales: { A: 1, B: 1, C: 1 },
            },
            {
                length: 10, // 941 Unique   15923 Non-Unique
                limits: { A: 40, B: 225, C: 400, },
                scales: { A: 1, B: 1, C: 1 },
            },
            {
                length: 11, // 267 Unique   11108 Non-Unique
                limits: { A: 40, B: 90, C: 130, },
                scales: { A: 1, B: 1, C: 1 },
            },
        ];

        const division: Division = usedOnA ? 'A' : usedOnB ? 'B' : 'C';

        const enabledChoices = choices
            .filter(choice => choice.length >= lower && choice.length <= upper)
            .map(choice => ({
                ...choice,
                limit: choice.limits[division],
                scale: choice.scales[division],
                pattern: this.makeUniquePattern(
                    "ABCDEFGHIJKLMNOPQRSTUVWXYZ".substring(0, choice.length),
                    1,
                ),
            }))
            .filter(choice => choice.limit > 0);

        const totalSlots = enabledChoices.reduce(
            (total, choice) => total + choice.limit,
            0,
        );

        // Keep track of how many entries we find to present so that
        // we don't put more than kwcount on the dialog.
        let found = 0;

        for (let tval = 0; found < kwcount && tval < 50; tval++) {
            /*
             * Math.floor() gives a value from 0 through totalSlots - 1.
             * This avoids the endpoint bias and possible out-of-range value
             * produced by Math.round().
             */
            let slot = Math.floor(Math.random() * totalSlots);

            let selectedChoice = enabledChoices[0];

            for (const choice of enabledChoices) {
                if (slot < choice.limit) {
                    selectedChoice = choice;
                    break;
                }

                slot -= choice.limit;
            }

            /*
             * A scale greater than 1 maps the weighted slot to a randomly
             * selected entry within the corresponding larger block.
             */
            if (selectedChoice.scale > 1) {
                slot =
                    slot * selectedChoice.scale +
                    Math.floor(Math.random() * selectedChoice.scale);
            }

            const patternEntries =
                this.Frequent[lang][selectedChoice.pattern];

            if (patternEntries === undefined || slot >= patternEntries.length) {
                continue;
            }

            const keyword = patternEntries[slot][0];

            if (picked[keyword] === true || patternEntries[slot][3] < 0) {
                continue;
            }

            picked[keyword] = true;

            // We have a keyword, so let the caller process it.
            if (action(found, keyword)) {
                found++;
            }
        }

        this.attachHandlers();

        return found;
    }
    /**
     * Search for any other keyword patterns which match a given keyword
     * @param keyword Keyword/Key Phrase string to find alternate matches
     * @returns 
     */
    public async searchForAlternateWords(keyword: string): Promise<string[]> {
        const wordlist = this.cleanString(keyword.toUpperCase()).split(' ');
        const keyLens = wordlist.map(word => word.length);
        const minWord = this.undupeString(this.minimizeString(keyword));
        this.searchCount = 0;
        return this.searchForAlternateWordsCore(minWord, keyLens, 0, "");
    }
    /**
     * This is the core of the Alternate Keyword search
     * @param minWord Minimized pattern that need to be matched
     * @param keyLens Length of individual keywords
     * @param depth Current depth of searching
     * @param used Letters used in previous depths so far
     * @returns Array of keywords/Keyphrases which match
     */
    public async searchForAlternateWordsCore(minWord: string, keyLens: number[], depth: number, used: string): Promise<string[]> {
        const result: string[] = []
        const depthLimit = keyLens.length - 1;

        if (depthLimit >= 0) {
            // Let's find all the alternate words which may match this one.
            // We can determine the range of keyword lengths by comparing the length
            let keyLen = keyLens[depth]
            let entries = Object.keys(this.Frequent['en'])
                .filter(key => key.length === keyLen);
            top: for (const pat of entries) {
                this.searchCount++
                for (const entry of this.Frequent['en'][pat]) {
                    const thisWord = entry[0]
                    const check = this.undupeString(used + thisWord)
                    // We have to allow for "removed/bad" words which are in the list but have a negative frequency.
                    // We don't want to use them as a match, but we do want to allow them to be used in the search
                    // for alternate words since they may be part of a valid match.
                    if (minWord.startsWith(check) /*&& entry[3] >= 0*/) {
                        // We got a match.  See if this is actually a complete match
                        if (depth === depthLimit) {
                            if (minWord.length === check.length) {
                                result.push(thisWord)
                            }
                            if (result.length >= 20) {
                                break top;
                            }
                        } else {
                            const found = await this.searchForAlternateWordsCore(minWord, keyLens, depth + 1, check)
                            for (const res of found) {
                                result.push(thisWord + " " + res)
                                if (result.length >= 20) {
                                    break top;
                                }
                            }
                        }
                    }
                }
                if (this.searchCount % 7500 === 0) {
                    if (await this.restartCheck()) { return [] }
                }
            }
        }
        return (result)
    }

    public genHintText(hint: string): string {
        return hint !== undefined ? ` You are told that ${hint}` : '';
    }

    /**
     * Render a string with an annotation to indicate that it is a ciphertext component
     * @param val string to annotate
     * @returns HTML annotated character for display in the solution to show the important characters in the crib placement and key deduction steps.
     */
    public fixedCt(val: string): string {
        return `<span class="fct">${val}</span>`;
    }
    /**
     * Render a string with an annotation to indicate that it is a plaintext component
     * @param val string to annotate
     * @returns HTML annotated character for display in the solution to show the important characters in the crib placement and key deduction steps.
     */
    public fixedPt(val: string): string {
        return `<span class="fpt">${val}</span>`;
    }
    /**
     * Render a string with an annotation to indicate that it is a keyword component
     * @param val Character to annotate
     * @returns HTML annotated character for display in the solution to show the important characters in the crib placement and key deduction steps.
     */
    public fixedKt(val: string): string {
        return `<span class="fkt">${val}</span>`;
    }
    /**
     * Format a list of words, separathing them with ',' and ' and ' as appropriate using the formatter for each word
     * @param words List of words to format
     * @param formatter Formatter function
     * @returns Formatted list of words
     */
    public fixedAnyList(words: string[], formatter: (val: string) => string) {
        if (words.length === 0) {
            return ''
        }
        if (words.length === 1) {
            return formatter(words[0])
        }
        let result = formatter(words[0])
        for (let i = 1; i < words.length; i++) {
            if (words.length > 2) {
                result += ', '
            }
            if (i === words.length - 1) {
                result += ' and '
            }
            result += formatter(words[i])
        }
        return result
    }
    /**
     * Format a list of plaintext words, separathing them with ',' and ' and ' as appropriate using the formatter for each word
     * @param words List of words to format
     * @returns HTML formatted list of words
     */
    public fixedCtList(words: string[]): string {
        return (this.fixedAnyList(words, this.fixedCt))
    }
    /**
     * Format a list of plaintext words, separathing them with ',' and ' and ' as appropriate using the formatter for each word
     * @param words List of words to format
     * @returns HTML formatted list of words
     */
    public fixedPtList(words: string[]): string {
        return (this.fixedAnyList(words, this.fixedPt))
    }
    /**
     * Format a list of keywords, separathing them with ',' and ' and ' as appropriate using the formatter for each word
     * @param words List of words to format
     * @returns HTML formatted list of words
     */
    public fixedKtList(words: string[]): string {
        return (this.fixedAnyList(words, this.fixedKt))
    }
    /**
     * Fills in a question template with values in the Record map.
     * @param template the template file to be filled in
     * @param values map containing values for the tokens in the template.
     * @private
     */
    protected fillTemplate(template: string, values: Record<string, string>): string {
        return template.replace(/\$\{([^}]+)\}/g, (_, key) => {
            const trimmedKey = key.trim();
            if (values[trimmedKey] !== undefined) return values[trimmedKey];
            // fallback if key not found
            return '';
        });
    }

    /**
     * Extract the string substitution placeholders.  These placeholders are variable
     * names which when enclosed in ${} are normally filled in when a string is back-ticked.
     * @param template the template string
     * @private
     */
    private extractPlaceholders(template: string): string[] {
        const placeholderRegex = /\$\{([^}]+)\}/g;
        const placeholders: string[] = [];
        let m: RegExpExecArray | null;
        while ((m = placeholderRegex.exec(template)) !== null) {
            placeholders.push(m[1].trim());
        }
        return placeholders;
    }

    /**
     * Escape all regex metacharacters so punctuation becomes literal in the pattern
     * (do not want to preserve '.' as "any char" — we want a literal dot -> '\.')
     * @param s the string to escape punctuation in
     * @private
     */
    private escapeRegex(s: string): string {
        return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    /**
     * Optional helper: build a RegExp with capturing groups for each placeholder in order.
     * Each placeholder becomes a non-greedy capture group (.*) — greedy is usually fine because
     * punctuation and literal text in the pattern will anchor it; if you need non-greedy use (.*?) instead.
     */
    private buildRegexWithGroups(template: string, flags = '') {
        const placeholders = this.extractPlaceholders(template);
        const TOKEN = '__WILD__';
        const withTokens = template.replace(/\$\{[^}]+\}/g, TOKEN);
        const escaped = this.escapeRegex(withTokens);

        // Replace tokens with capture groups — use (.*) so punctuation/literals in pattern control boundaries.
        const collapsed = escaped.replace(/(?:__WILD__(?:\s*__WILD__)*)/g, '(.*)');

        // When a question is chosen from the dialog, it gets a '<p>' tag, so include that in the pattern.
        const fullPattern = `^[<p>]*${collapsed}$`;
        return { regex: new RegExp(fullPattern, flags), placeholders };
    }

    /**
     * Tests if a question has already been used on a test.  If so, it will not be given
     * as an option to use on the 'Suggest question' dialog.
     * @param usedQuestions Array of questions already in use.
     * @param questionTemplate The template that will potentially be used if not already used.
     */
    public isQuestionUsed(usedQuestions: Array<string>, questionTemplate: string): boolean {
        const { regex, placeholders } = this.buildRegexWithGroups(questionTemplate);

        for (const usedQuestion of usedQuestions) {
            if (regex.exec(usedQuestion)) {
                //console.log('Found this used... ', usedQuestion);
                return true;
            }
        }
        return false;
    }

    /**
     * IMPORTANT NOTE:  Be sure you are happy with the punctuation and apostrophes of any
     * new question templates are added to the arrays below.  Once set, they should not
     * be changed, otherwise a used question may not be found to be used.
     *
     *
     * @param qOptions List of possible question options to display
     * @param langtext Text indicating what language the cipher is in
     * @param hinttext Hint text to display with question
     * @param fixedName Cipher name
     * @param operationtext Asks for keyword
     * @param operationtext2 Tells what type of alphabet was used to encode (K1, etc)
     * @param cipherAorAn Either A or An depending on if the cipher starts with vowel
     * @returns whether qOptions was modified
     */
    public addQuestionOptions(qOptions: string[], langtext: string, hinttext: string, fixedName: string, operationtext: string, operationtext2: string, cipherAorAn: string, warnlevel: string): boolean {

        // Collect all question text
        const usedQuestions = new Array<string>;
        const testQuestions = this.getOtherTestQuestions();
        for (let i = 0; i < testQuestions.length; i++) {
            const test = this.getFileEntry(testQuestions[i]);
            usedQuestions.push(test.question);
        }

        // Values that will be used to fill in the templates
        const values: Record<string, string> = {
            'this.genAuthor()': this.genAuthor(),
            'this.state.author': this.state.author,
            'langtext': langtext,
            'hinttext': hinttext,
            'fixedName': fixedName,
            'operationtext': operationtext,
            'operationtext2': operationtext2,
            'cipherAorAn': cipherAorAn
        };
        let questionTemplate: string = '';
        let questionTemplates: string[] = [];

        // Special handling if the 'author' is a proverb -- grammar gets sketchy otherwise.
        let regex = /proverb/i;
        if (regex.test(this.state.author)) {
            questionTemplates = [
                'Hidden inside the fortune cookie was ${this.state.author} encoded using ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
                'The morning announcement ended with ${this.state.author} encrypted in ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
                'Your phone lock-screen briefly flashed ${this.state.author} in ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
                'A sticky note on the mirror contained ${this.state.author} written in ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
                'The cafeteria receipt printed ${this.state.author} using the ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
                'Every dawn the digital sign displays ${this.state.author} encoded with ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
                'Someone used a laser to etch ${this.state.author} into the window in ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
                'The vending machine gave you a slip with ${this.state.author} hidden in ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
                'Your calculator briefly showed ${this.state.author} encrypted as ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
                'A paper airplane carried ${this.state.author} encoded using the ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
                'The hallway banner changes daily to ${this.state.author} in ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
                'At midnight the printer spits out ${this.state.author} encrypted with ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
                'The bottom of the trophy has ${this.state.author} engraved in ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
                'Your smartwatch notification contained ${this.state.author} in ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
                'The gym scoreboard flashed ${this.state.author} using ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
                'A mysterious QR code revealed ${this.state.author} encoded in the ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
                'The ceiling tile pattern spells ${this.state.author} when read in ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
                'Your locker door has ${this.state.author} scratched in ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
                'The morning text alert delivered ${this.state.author} encrypted with ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
                'A single domino on the table showed ${this.state.author} in ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
                'The bottom of the cafeteria tray reveals ${this.state.author} encoded using the ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
                'The periodic table poster hides ${this.state.author} in ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
                'Your school ID background contains ${this.state.author} encrypted as ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
                'The bus route sign briefly displayed ${this.state.author} in ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
                'Each day the digital clock flashes ${this.state.author} for exactly ten seconds using ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}'
            ];

            let proverb = '';
            if (/^[aeiou]/i.test(this.state.author.trim())) {
                proverb = ` an ${this.state.author}`;
            } else {
                proverb = ` a ${this.state.author}`;
            }
            values['this.state.author'] = proverb;
            for (questionTemplate of questionTemplates) {
                if (!this.isQuestionUsed(usedQuestions, questionTemplate)) {
                    qOptions.push(this.fillTemplate(questionTemplate, values));
                }
            }

            return false;
        }

        const plainTemplates = [
            'A quote${this.genAuthor()}${langtext} has been encoded using the ${fixedName} cipher${operationtext2} for you to decode.${hinttext}${operationtext}',
            'Solve this quote${this.genAuthor()}${langtext} that has been encoded using the ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
            'Decrypt the following ciphertext${langtext} that has been encoded using the ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
            'A phrase${this.genAuthor()}${langtext} has been encoded using the ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
            'A famous phrase${this.genAuthor()} has been encoded as ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
            'A message${langtext}${this.genAuthor()} encrypted${operationtext2} with the ${fixedName} cipher has been received.${hinttext}${operationtext}',
            'The following quote${this.genAuthor()}${langtext} needs to be decoded with the ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
        ];
        for (questionTemplate of plainTemplates) {
            if (!this.isQuestionUsed(usedQuestions, questionTemplate)) {
                const question = this.fillTemplate(questionTemplate, values);
                qOptions.push(question);
                this.plainQuestionOptions.push(question);
            }
        }

        questionTemplates = [
            'Someone passed you a piece of paper with this ${fixedName} encoded quote${this.genAuthor()}${langtext}${operationtext2}. ${hinttext}${operationtext}',
            'While scrolling through an old floppy disk labeled "TOP SECRET", you discovered this quote${this.genAuthor()}${langtext} hidden as ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
            "Your robot vacuum just projected this message onto the ceiling. It's a quote${this.genAuthor()}${langtext} encoded using the ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
            'A mysterious QR code on the back of a cereal box leads to this encrypted quote${this.genAuthor()}${langtext} using the ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
            'Etched into the surface of a melted vinyl record, you found this ${fixedName}-encrypted quote${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}',
            "Your smart fridge started flashing this cryptic message at 3 a.m. It's${this.genAuthor()}${langtext} encoded using the ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
            'Hidden in the source code of a retro video game, this ${fixedName} ciphertext puzzle${langtext} reveals a quote${this.genAuthor()}${operationtext2}.${hinttext}${operationtext}',
            "Your drone photographed some weird markings in a parking lot. Turns out it's a quote${this.genAuthor()}${langtext} in ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
            'Scratched onto the lens of an abandoned telescope, decode this ${fixedName} ciphertext quote${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}',
            'A time-capsule USB drive from 1983 just auto-opened with this ${fixedName}-encrypted message${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}',
            "Your chemistry lab's fume hood started beeping in Morse… but the real puzzle is this ${fixedName} ciphertext quote${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}",
            'Your 3D printer paused mid-print to extrude this mysterious ${fixedName} ciphertext string${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}',
            'Your graphing calculator won’t stop displaying this ${fixedName} puzzle${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}',
            'Found on a microchip inside a disassembled robotics kit: ${cipherAorAn} ${fixedName} cipher${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}',
            "Your school's intercom crackled to life with static… then spelled out this ${fixedName} ciphertext message${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}",
            'A vending machine just dispensed a candy wrapper with this ${fixedName} code${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}',
            "Your lab partner's retainer case clicked open to reveal this ${fixedName}-encrypted quote${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}",
            'Found taped under a desk in study hall: ${cipherAorAn} ${fixedName} ciphertext puzzle${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}',
            'A mysterious balloon release at the science fair carried this ${fixedName} banner${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}',
            "Your Bunsen burner's flame suddenly spelled this ${fixedName} ciphertext message${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}",
            "A glitch in the school's grading portal displayed this ${fixedName} string${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}",
            'Scrawled in dry-erase marker on the whiteboard after hours: this ${fixedName} encoded quote${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}',
            'Your microscope slide prep strangely revealed this ${fixedName} ciphertext message${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}',
            "Found inside a dissected frog's stomach (plastic, don’t worry): this ${fixedName} ciphertext note${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}",
            "A message in a bottle washed up in the school's decorative fountain—decode this ${fixedName} ciphertext${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}",
            'Your lava lamp started bubbling in ${fixedName} ciphertext code${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}',
            'A message flashes briefly on a malfunctioning computer screen. It turns out to be a quote${this.genAuthor()}${langtext} written in ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
            "Archaeologists unearth a stone tablet inscribed with a message. It's a quote${this.genAuthor()}${langtext} encoded as ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
            'You intercept a mysterious radio signal. Decoding it reveals a quote${this.genAuthor()}${langtext} encrypted as ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
            "A message was left on the whiteboard after science club. It's a quote${this.genAuthor()}${langtext} encoded using ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
            'While repairing an old telescope, you find a note hidden in the tube. The message is a quote${this.genAuthor()}${langtext} written in ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
            "Someone left this coded message in the school lab. You are told it's a quote${this.genAuthor()}${langtext} encoded with ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
            "A fragment of text is discovered in a time capsule from 1965. It's a quote${this.genAuthor()}${langtext} encrypted as ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
            'The message below was intercepted from an experimental satellite transmission. It contains a quote${this.genAuthor()}${langtext}, encoded as ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
            "You open a forgotten email draft saved in the school's computer system. It holds a quote${this.genAuthor()}${langtext} encoded in ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
            'A weathered note is found inside an old science textbook. The writing appears to be a quote${this.genAuthor()}${langtext} encoded as ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
            "A riddle is discovered taped under a chemistry lab bench. It's a quote${this.genAuthor()}${langtext}, encrypted as ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
            "You get an anonymous text message containing a coded passage. It's said to be a quote${this.genAuthor()}${langtext}, encrypted with ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
            "An explorer's journal mentions a “hidden truth” encoded below. It turns out to be a quote${this.genAuthor()}${langtext}, written in ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
            "While analyzing the background noise from a physics experiment, you detect this pattern. It's a quote${this.genAuthor()}${langtext}, encoded using ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
            "You stumble across this encoded text on an old floppy disk labeled “Project Discovery.” It's a quote${this.genAuthor()}${langtext} encoded as ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
            'A note falls out of a borrowed library book. The message is a quote${this.genAuthor()}${langtext}, written as ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
            "Someone left a paper with the message below on the copy machine in the office. It's a quote${this.genAuthor()}${langtext}, encoded as ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
            "Astronomers notice this repeating sequence in deep-space data. It's actually a quote${this.genAuthor()}${langtext}, encoded with ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
            "You find this encoded line written in invisible ink on a lab safety poster. It's a quote${this.genAuthor()}${langtext}, written in ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
            'A coded message is discovered inside a fortune cookie. It turns out to be a quote${this.genAuthor()}${langtext}, encoded using ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
            "While debugging a program, you find this hidden in the comments. It's a quote${this.genAuthor()}${langtext}, encrypted with ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
            "Your science fair project logs contain a mysterious string of letters. It's a quote${this.genAuthor()}${langtext}, encoded as ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
            "Someone has left a coded message on the classroom 3D printer's display. You’re told it's a quote${this.genAuthor()}${langtext}, written in ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
            "You uncover this encoded note tucked behind a microscope slide. It's a quote${this.genAuthor()}${langtext}, written in ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
            "This coded passage was discovered in the margin of a physics exam from years ago. It's a quote${this.genAuthor()}${langtext}, encrypted as ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
            'During a field trip, you notice these strange markings on a metal plaque. They represent a quote${this.genAuthor()}${langtext}, encoded using ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
            "You find an encoded message in the test tube rack, written on masking tape. It's a quote${this.genAuthor()}${langtext}, written in ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
            "This coded note is discovered inside a sealed envelope labeled “Confidential.” It's a quote${this.genAuthor()}${langtext}, encoded using ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
            'You receive this puzzling text during a live science broadcast. It contains a quote${this.genAuthor()}${langtext}, encrypted as ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
            "Someone left this encrypted quote scribbled on the chalkboard before class began. It's a quote${this.genAuthor()}${langtext}, written as ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
            'This string of symbols appears on the display of a malfunctioning calculator. It hides a quote${this.genAuthor()}${langtext}, encoded as ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
            'A mysterious postcard arrives from an unknown sender. It contains a coded quote${this.genAuthor()}${langtext}, written in ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
            "An old robot prototype suddenly prints this encoded text. It's a quote${this.genAuthor()}${langtext}, encrypted using ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
            'You find a coded sequence scratched into the surface of a lab stool. It turns out to be a quote${this.genAuthor()}${langtext}, written in ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
            "The janitor found this strange paper strip under a Bunsen burner. It's a quote${this.genAuthor()}${langtext}, encoded with ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
            "Your lab partner discovered this pattern on the back of a graphing calculator. It's a quote${this.genAuthor()}${langtext}, encoded as ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
            "You receive this cryptic message from the future through an online time capsule. It's a quote${this.genAuthor()}${langtext}, written in ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
            'The encoded message below was inserted into the DNA sequence of a synthetic organism. It translates to a quote${this.genAuthor()}${langtext}, encrypted using ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
            "A strange code appears in the footer of a document you print from the lab computer. It's a quote${this.genAuthor()}${langtext}, encoded in ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
            "Someone taped a piece of paper with this sequence onto the back of a trophy from last year's Science Olympiad. It's a quote${this.genAuthor()}${langtext}, written using ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
            'A coded message appears after you shine a UV light on a classroom poster. It turns out to be a quote${this.genAuthor()}${langtext}, encrypted using ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
            "This code is found written in chalk on the sidewalk outside the science building. It's a quote${this.genAuthor()}${langtext}, written in ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
        ]

        for (questionTemplate of questionTemplates) {
            if (!this.isQuestionUsed(usedQuestions, questionTemplate)) {
                qOptions.push(this.fillTemplate(questionTemplate, values));
            }
        }

        if (hinttext !== '') {
            if (this.state.operation === 'keyword') {
                questionTemplate = 'Solve this ${fixedName} cipher${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}';
                if (!this.isQuestionUsed(usedQuestions, questionTemplate)) {
                    qOptions.push(this.fillTemplate(questionTemplate, values));
                }
            }
            else {
                questionTemplate = 'Solve this ${fixedName} cipher ${this.genAuthor()}${langtext}${operationtext2}.${hinttext}';
                if (!this.isQuestionUsed(usedQuestions, questionTemplate)) {
                    qOptions.push(this.fillTemplate(questionTemplate, values));
                }
            }

        }
        if (this.state.author !== undefined && this.state.author !== '' && !/unknown/i.test(this.state.author.trim())) {
            questionTemplates = [
                'The world-renowned ${this.state.author} has been heard to say the following phrase that has been encoded using the ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
                'The world-famous ${this.state.author} was often heard to say the following phrase that has been encoded as ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
                'Internationally known ${this.state.author} offers us some advice that has been encoded as ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
                'Known around the world, ${this.state.author} offers an observation that has been encoded as ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
                "After a thorough search of a room, the following were found on scraps of paper. You are told it's a quote by ${this.state.author} encoded as ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}",
                "The wall of a cave has some interesting marks etched on it. You are told that it's a quote by ${this.state.author} encoded as ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}",
                "A hollow log has something carved into the bark. You are told that it's a quote by ${this.state.author} encoded as ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}",
                "You intercepted this transmission from a rogue weather balloon. Decode the ${fixedName} ciphertext version${langtext} of ${this.state.author}'s famous words${operationtext2}.${hinttext}${operationtext}",
                "A laser-etched message on the inside of a geode's crystal reads: solve this ${fixedName} version${langtext} of ${this.state.author}'s wisdom${operationtext2}.${hinttext}${operationtext}",
                "Found inside a hollowed-out periodic table book: ${cipherAorAn} ${fixedName} cipher${langtext} hides ${this.state.author}'s insight${operationtext2}.${hinttext}${operationtext}",
                "A glitchy hologram in the school planetarium displays this ${fixedName} version${langtext} of ${this.state.author}'s words${operationtext2}.${hinttext}${operationtext}",
                'Written in glow-in-the-dark ink on the ceiling of the bio lab, uncover this ${fixedName} ciphertext quote by ${this.state.author}${langtext}${operationtext2}.${hinttext}${operationtext}',
                'Frozen inside an ice core sample from Antarctica: ${cipherAorAn} ${fixedName} ciphertext message${langtext} by ${this.state.author}${operationtext2}.${hinttext}${operationtext}',
                "A mysterious app update added this ${fixedName} lock screen${langtext}—it's actually ${this.state.author}'s quote${operationtext2}.${hinttext}${operationtext}",
                'Projected by a broken laser pointer during physics class, solve this ${fixedName} ciphertext quote${langtext} from ${this.state.author}${operationtext2}.${hinttext}${operationtext}',
                "The school's ancient overhead projector flickered and burned this ${fixedName} ciphertext message${langtext} onto the screen—decode the words from ${this.state.author}${operationtext2}.${hinttext}${operationtext}",
                "Your solar-powered calculator started flashing this ${fixedName} ciphertext sequence${langtext}—it's ${this.state.author}'s words${operationtext2}.${hinttext}${operationtext}",
                "Etched into the bottom of the cafeteria's mystery-cookie tray: ${cipherAorAn} ${fixedName} ciphertext quote by ${this.state.author}${langtext}${operationtext2}.${hinttext}${operationtext}",
                'Hidden in the margin of a library book on black holes: decode this ${fixedName} ciphertext version${langtext} of ${this.state.author}${operationtext2}.${hinttext}${operationtext}',
                "The gym's scoreboard glitched during dodgeball to show this ${fixedName} cipher${langtext} by ${this.state.author}${operationtext2}.${hinttext}${operationtext}",
                "Your school-issued Chromebook's login screen hijacked itself with this ${fixedName} ciphertext quote${langtext} from ${this.state.author}${operationtext2}.${hinttext}${operationtext}",
                `The marching band's sheet music rearranged itself into a weird, ${fixedName} cipher-looking pattern$\{langtext}—it's a quote by $\{this.state.author} encoded$\{operationtext2}.$\{hinttext}$\{operationtext}`,
                'You discover a scrap of paper tucked inside an old lab notebook. It contains a quote by ${this.state.author} encoded as ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
                "You find this encoded quote written inside the cover of a chemistry reference book. It's attributed to ${this.state.author}, encoded as ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}",
            ]
            for (questionTemplate of questionTemplates) {
                if (!this.isQuestionUsed(usedQuestions, questionTemplate)) {
                    qOptions.push(this.fillTemplate(questionTemplate, values));
                }
            }
        }
        else {
            questionTemplates = [
                'Upon searching a room, the following were found on scraps of paper. You realize it\'s encoded as ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
                'You came across the following written on a wall in a cave. You notice that it\'s encoded as ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
                'You found the following carved into the bark of a hollow log. You recognize that it\'s encoded as ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
            ];
            for (questionTemplate of questionTemplates) {
                if (!this.isQuestionUsed(usedQuestions, questionTemplate)) {
                    qOptions.push(this.fillTemplate(questionTemplate, values));
                }
            }
        }

        // DEBUG: Dump questions to a downloaded file
        /*
        let content = '';
        for (let questionIndex = 0; questionIndex < qOptions.length; questionIndex++) {
            content += qOptions[questionIndex] + '\n';
        }
        const blob = new Blob([content], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'suggestedquestions.txt';
        a.click();
        URL.revokeObjectURL(url);
        */
        return false;
    }

    public async searchForQuotes(qcount: number, searchText: string, action: (count: number, quote: string, author: string, id: number) => boolean, questionType?: QuestionType): Promise<number> {
        let found = 0;
        questionType ??= QuestionTypes.GetQuestionTypeEntry(this.getQuoteCipherType(), this.state.cipherString, this.state.curlang);
        let lang = "english";
        if (questionType === undefined) {
            return found;
        }
        if (questionType.lang === "es" || this.state.curlang === 'es') {
            lang = "spanish";
        }
        let params: QueryParms = {};
        if (questionType.chi2 !== undefined) {
            params.chi2 = questionType.chi2
        }
        if (questionType.unique !== undefined) {
            params.unique = questionType.unique;
        }
        if (questionType.len !== undefined) {
            params.len = questionType.len
        }
        if (questionType.homonyms !== undefined) {
            params.homonyms = questionType.homonyms
        }
        const testUsage = this.getTestUsage();
        if (testUsage.includes(ITestType.aregional) || testUsage.includes(ITestType.astate)) {
            params.grade = [-Infinity, 5]
        } else if (testUsage.includes(ITestType.bregional) || testUsage.includes(ITestType.bstate)) {
            params.grade = [-Infinity, 8]
        } else if (testUsage.includes(ITestType.cregional) || testUsage.includes(ITestType.cstate)) {
            params.grade = [-Infinity, 12]
        }
        const triedQuotes: UsedIdMap = {};
        const addQuotes = async (query: QueryParms): Promise<void> => {
            const quotes = await DatabaseManager.getRandomEntriesWithRanges(lang, query, triedQuotes, qcount - found);
            for (const quote of quotes) {
                triedQuotes[quote.id] = true;
                if (action(found, quote.quote, quote.author, quote.id)) {
                    found++;
                }
            }
        };

        const normalizedSearch = searchText.trim().toLowerCase();
        if (normalizedSearch && found < qcount) {
            await addQuotes({ ...params, keywords: normalizedSearch.split(/\s+/) });
        }
        if (found < qcount) {
            await addQuotes(params);
        }
        return found;
    }

    /**
     * Update the GUI with a list of suggestions for questions
     * @param qcount Number of questions to find
     * @param action Callback function when a question is found
     * @returns Total number of questions found
     */
    // TODO: morbit and pollux doesn't have the q gen button
    public searchForQuestions(qcount: number, action: (count: number, question: string, warnlevel: string) => boolean, warnlevel: string): number {
        const lang = 'en';

        let qOptions: string[] = [];
        this.plainQuestionOptions = [];

        const hint = this.genSampleHint();

        let hinttext = this.genHintText(hint)

        let langtext = '';
        let fixedName = this.cipherName;
        if (this.state.curlang === 'es') { langtext = ' in Spanish'; }
        let enctype = ''
        if (this.state.encodeType !== undefined && this.state.encodeType !== 'random') {
            enctype += ' ' + this.state.encodeType.toUpperCase();
        }
        let operationtext = ' What does it say?';
        let operationtext2 = '';

        if (this.state.operation === 'keyword') {
            let keytype = 'Keyword';
            const keyanswer = this.state.keyword.toUpperCase();
            if (this.minimizeString(keyanswer).length !== keyanswer.length) {
                keytype = 'Key Phrase';
            }
            operationtext = ` What was the${enctype} ${keytype} used to encode it?`;
        }
        if (enctype !== 'random' && enctype !== '') {
            operationtext2 = ` using a${enctype} alphabet`;
        }
        let vowels = 'aeiouy';
        let cipherAorAn = 'a';
        if (vowels.indexOf(fixedName.substring(0, 1).toLowerCase()) >= 0) cipherAorAn = 'an';


        // Potential improvements TODO:
        // Add references if it's misspelled
        // 
        if (this.state.operation === 'encode') {
            qOptions.push(`Encode this quote${this.genAuthor()}${langtext} using the ${fixedName} Cipher.${hinttext}`);
            qOptions.push(`Encode this famous quote${this.genAuthor()}${langtext} using the ${fixedName} Cipher.${hinttext}`);
            qOptions.push(`Encrypt this common phrase${this.genAuthor()}${langtext} using the ${fixedName} Cipher.${hinttext}`);
            this.plainQuestionOptions.push(...qOptions);
        }
        else {
            // adds questions 
            this.addQuestionOptions(qOptions, langtext, hinttext, fixedName, operationtext, operationtext2, cipherAorAn, warnlevel);
        }

        // Keep track of how many entries we find to present so that we don't put more than 10 on the dialog
        let found = 0

        // An explicit search can bring back question text the author already used.
        if (this.questionSearchText !== undefined && this.questionSearchText.length > 0) {
            for (let i = 0; found < qcount && i < qOptions.length; i++) {
                const question = qOptions[i];
                if (
                    this.removeHtml(question)
                        .toLowerCase()
                        .includes(this.questionSearchText.toLowerCase())
                ) {
                    if (action(found, question, warnlevel)) {
                        found++
                    }
                }
                // else {
                //     console.log(`1.Already used ${this.removeHtml(question)}`)
                // }
            }
            this.attachHandlers();
            return found;
        }

        // Keep track of what is going in the current dialog to prevent duplicates
        const slotList: number[] = []

        // Lead off with a plain question so that the first suggestion never has a story around it
        if (found < qcount && this.plainQuestionOptions.length > 0) {
            let slot = Math.floor(Math.random() * this.plainQuestionOptions.length);
            const question = this.plainQuestionOptions[slot];
            const questionKey = this.makeQuestionKey(question);
            if (!this.questionsUsed.has(questionKey)) {
                if (action(found, question, warnlevel)) {
                    slotList.push(slot);
                    found++
                }
            }
            // else {
            //     console.log(`2.Already used ${this.removeHtml(question)}`)
            // }
        }

        for (let tval = 0; found < qcount && tval < 50; tval++) {
            // Pick a random number from the set of choices
            let slot = -1;
            do {
                slot = Math.floor(Math.random() * (qOptions.length));
                console.log(`Slotlist: ${slotList}  Slot ${slot}`);
            } while (slotList.includes(slot));
            // And figure out which slot it is in as well as the pattern that gets us to the slot
            const question = qOptions[slot];
            const questionKey = this.makeQuestionKey(question);

            if (!this.questionsUsed.has(questionKey)) {
                // We have a keyword, so let them process it (if they can)
                if (action(found, question, warnlevel)) {
                    slotList.push(slot);
                    found++
                }
            }
            // else {
            //     console.log(`3.Already used ${this.removeHtml(question)}`)
            // }
        }
        this.attachHandlers()
        return found
    }
    /**
     * Update the GUI with a list of suggestions
    */
    public genKeywordSuggestions(limitsingle: boolean = false) {
        let output = $("#keywordss");
        const divAll = $("<div/>", { class: 'grid-x' })
        const cellLeft = $('<div/>', { class: 'cell auto' })
        const cellRight = $('<div/>', { class: 'cell auto' })
        const cellMid = $('<div/>', { class: 'cell auto' })
        divAll.append(cellLeft).append(cellMid).append(cellRight)
        output.empty().append(divAll)

        const found = this.searchForKeywords(20, (found: number, keyword: string): boolean => {
            let div = $('<div/>', { class: "kwchoice" });

            let useButton = $("<a/>", {
                'data-key': keyword,
                type: "button",
                class: "button rounded kwset abbuttons",
            }).html('Use');
            div.append(useButton)
            div.append(keyword)
            if (found % 2 === 0) {
                cellLeft.append(div)
            } else {
                cellMid.append(div)
            }
            return true;
        })
        const found2 = this.searchForNonUniqueKeywords(10, (found: number, keyword: string): boolean => {
            let div = $('<div/>', { class: "kwchoice" });

            let useButton = $("<a/>", {
                'data-key': keyword,
                type: "button",
                class: "button rounded kwset abbuttons warning",
            }).html('Use');
            div.append(useButton)
            div.append(keyword)
            cellRight.append(div)
            return true;
        }, limitsingle)
        this.attachHandlers()
    }
    /**
     * Update the GUI with a list of suggestions
    */
    public genQuestionSuggestions() {
        let output = $("#questionopts");
        const divAll = $("<div/>")
        output.empty().append(divAll)

        const found = this.searchForQuestions(7, (found: number, question: string, warnlevel: string): boolean => {
            // let div = $('<div/>');
            let useButton = $("<button/>", {
                'data-text': question,
                type: "button",
                class: `rounded button useq ${warnlevel}`,
            }).html("Use");
            divAll.append($('<div/>')
                .append(useButton)
                .append($('<span/>').html(question))
            )
            // divAll.append(div);
            return true;
        }, "")
        if (found === 0 && this.questionSearchText !== '') {
            divAll.text('No question suggestions match your search.');
        }
        this.attachHandlers()
    }

    public genQuoteSuggestions(): Promise<void> {
        return this.renderQuoteSuggestions();
    }

    protected async renderQuoteSuggestions(details?: Promise<(quote: string) => string>): Promise<void> {
        let output = $("#quoteopts").attr("class", "callout primary");
        const divAll = $("<div/>")
        output.empty().append(divAll)
        divAll.append($('<h4/>').html('Searching for quotes...'));
        let firstEntry = true;

        const dbLang = (this.state.curlang === 'es') ? "spanish" : "english";
        const searchText = (($('#quotesearch').val() as string | undefined) ?? '').trim();
        const select = $('#quotequestiontype');
        const questionType = this.questionChoices.find((entry) => entry.title === select.val());
        if (select.length > 0 && questionType === undefined) {
            output.attr('class', 'callout alert');
            divAll.text('No quote question types are available for this question.');
            return;
        }
        const formatDetails = details ? await details : undefined;
        if (details && divAll.parent()[0] !== output[0]) {
            return;
        }

        await this.searchForQuotes(7, searchText, (found: number, quote: string, author: string, id: number): boolean => {
            // let div = $('<div/>');
            let useButton = $("<button/>", {
                'data-text': quote,
                'data-author': author,
                type: "button",
                class: `rounded button usequote`,
            }).html("Use");
            let banButton = $("<button/>", {
                'data-id': id,
                'data-lang': dbLang,
                type: "button",
                class: "rounded alert button ban",
            }).html("🛇");  // 🚫
            const row = $('<div/>')
                .append(useButton)
                .append(banButton)
                .append($('<span/>').html(quote));
            if (formatDetails) {
                row.append($('<span/>', { class: 'quesinfo' }).text(formatDetails(quote)));
            }
            if (firstEntry) {
                divAll.empty();
                firstEntry = false;
            }
            divAll.append(row);
            // divAll.append(div);
            return true;
        }, questionType).then((found) => {
            if (found === 0 && divAll.parent()[0] === output[0]) {
                output.attr("class", "callout alert");
                divAll
                    .text('Quote manager empty. ')
                    .append('<a href="QuoteManager.html">Import quotes here.</a>');
            }

            this.attachHandlers()
        })
    }
    /**
     * Select a generated question recommendation to replace the current question text
     * @param elem Element clicked on with string to use
     */
    public useQuestion(elem: HTMLElement): void {
        const jqelem = $(elem)
        const text = jqelem.attr('data-text')
        // Give an undo state s
        this.markUndo(null)
        // Mark it so that they know it has been updated.
        delete this.state.placeholder
        this.setQuestionText(text)
        // Remember this question was already used
        this.questionsUsed.add(this.makeQuestionKey(text))
        $('#SampleQText').foundation('close')
        this.updateOutput()
    }

    /**
     * Select a generated quote recommendation to replace the current quote text
     * @param elem Element clicked on with string to use
     */
    public useSQuote(elem: HTMLElement): void {
        const jqelem = $(elem)
        const text = jqelem.attr('data-text')
        const author = jqelem.attr('data-author')
        // Give an undo state s
        this.markUndo(null)
        // Mark it so that they know it has been updated.
        delete this.state.placeholder
        console.log("Close")
        this.setCipherString(text)
        this.setAuthor(author)
        this.setQuestionText("")

        $('#SampleQuoteText').foundation('close')
        this.updateOutput()
    }
    /**
     * Find out what letters are used in the cipher string
     * @param str String to find usage for
     * @returns BoolMap indicating which letters are used.
     */
    public findUsage(str: string): BoolMap {
        const charset = this.getCharset();
        const langreplace = this.langreplace[this.state.curlang];
        const result: BoolMap = {}

        // Now go through the string to encode and compute the character
        // to map and mark it as being used
        for (let t of str.toUpperCase()) {
            // See if the character needs to be mapped.
            if (typeof langreplace[t] !== 'undefined') {
                t = langreplace[t];
            }
            // Make sure that this is a valid character to map from
            const pos = charset.indexOf(t);
            if (pos >= 0) {
                result[t] = true
            }
        }
        return result;
    }
    /**
     * Check the replacement set for the the characters on an encryption
     * Note that we actually have to reverse them because the ciphers class
     * is mostly built around decrypting
     */
    public checkReplacement(cset: string, repl: string, keyword: string, usage: BoolMap): number {
        // Figure out what letters map to the destination letters.  Note that
        // the input chracterset alphabet will not be in the same order as the
        // actual alphabet.
        const revUsage: BoolMap = {}
        for (let i = 0, len = repl.length; i < len; i++) {
            const repc = repl.charAt(i);
            const orig = cset.charAt(i);
            // Just make sure that we don't happen to have the same character
            // at this position
            if (repc === orig) {
                return 0
            }
            // if (keyword !== undefined && keyword.includes(orig) && usage[repc] === false) {
            //     return false;
            // }
            if (usage[repc] === true) {
                revUsage[orig] = true
            }
        }
        if (keyword !== undefined) {
            let misscount = 0
            let misddistance = keyword.length
            for (let i = 0; i < keyword.length; i++) {
                const c = keyword.charAt(i)
                if (revUsage[c] !== true) {
                    misscount++
                    misddistance = Math.min(misddistance, i, keyword.length - i)
                }
            }
            if (misscount > 1 || misddistance < 3) {
                return 0;
            }
            if (misscount === 1) {
                return -1
            }
        }
        return 1
    }
    /**
     * Pick a random set of entries
     * @param set Set of numbers to choose from
     * @param picks The number of entries to pick
     * @returns Array with up to <picks> entries chosen at random from the set
     */
    public chooseRandom(set: number[], picks: number): number[] {
        const result: number[] = []
        const work = [...set]
        for (let i = 0; work.length > 0 && i < picks; i++) {
            const pick = Math.floor(Math.random() * work.length)
            result.push(work[pick])
            work.splice(pick, 1);
        }
        return result
    }
    /**
     * Banish a quote so that it doesn't get selected again. We do this by
     * marking it as a test of "BANNED" so that we can track them.
     * @param elem dom element of quote to ban
     */
    public async banQuote(elem: HTMLElement) {
        const jqelem = $(elem)
        const lang = jqelem.attr('data-lang')
        const dataId = jqelem.attr('data-id')
        const Updates: QuoteUpdates = {}

        Updates[dataId] = { id: dataId, testUsage: "BANNED" }
        // We need to mark them in the database as banned.
        await DatabaseManager.updateDBRecords(lang, Updates)
        $(elem).parent().hide()
    }

    /**
     * Populate the dialog with a set of keyword suggestions. 
     */
    public populateKeySuggestions(): void {
        $('#genbtn').text('Regenerate')
    }
    /**
     * Set the keyword from the suggested text
     * @param elem Element clicked on to set the keyword from
     */
    public setSuggestedKey(elem: HTMLElement): void {
        this.markUndo('')
        $('#suggestKeyDLG').foundation('close')
        this.updateOutput()
    }
    /**
     * Start the dialog for suggesting the keyword
     */
    public suggestKeyBase(): void {
        $('#genbtn').text('Generate')
        this.populateKeySuggestions()
        $('#suggestKeyDLG').foundation('open')
    }
    /**
     * Start the dialog for suggesting the keyword
     */
    public suggestKey(): void {
        this.suggestKeyBase()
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
        let useButton = $("<a/>", {
            'data-key': key,
            type: "button",
            class: `button rounded ${useclass} abbuttons`,
        }).html('Use');
        let div = $("<div/>", { class: "kwchoice" })
        div.append(useButton)
        div.append(key)
        return div
    }
    public resizeTextarea(textarea: HTMLTextAreaElement): void {
        textarea.style.height = "0px";
        textarea.style.height = textarea.scrollHeight + "px";
    }

    /**
     * Set up all the HTML DOM elements so that they invoke the right functions
     */
    public attachHandlers(): void {
        super.attachHandlers();
        $('[name="enctype"]')
            .off('click')
            .on('click', (e) => {
                $(e.target)
                    .siblings()
                    .removeClass('is-active');
                $(e.target).addClass('is-active');
                this.markUndo(null);
                if (this.setEncType($(e.target).val() as IEncodeType)) {
                    this.updateOutput();
                }
            });
        $('#offset')
            .off('input')
            .on('input', (e) => {
                const offset = Number($(e.target).val());
                if (offset !== this.state.offset) {
                    this.markUndo(null);
                    if (this.setOffset(offset)) {
                        this.updateOutput();
                    }
                }
            });
        $('#keyword')
            .off('input')
            .on('input', (e) => {
                const keyword = $(e.target).val() as string;
                if (keyword !== this.state.keyword) {
                    this.markUndo('keyword');
                    if (this.setKeyword(keyword)) {
                        this.updateOutput();
                    }
                }
            });
        $('#qauthor')
            .off('input')
            .on('input', (e) => {
                const author = $(e.target).val() as string;
                if (author !== this.state.author) {
                    this.markUndo('author');
                    if (this.setAuthor(author)) {
                        this.updateOutput();
                    }
                }
            });
        $('#toencode')
            .off('input')
            .on('input', (e) => {
                const cipherString = $(e.target).val() as string;
                if (cipherString !== this.state.cipherString) {
                    this.markUndo('cipherString');
                    if (this.setCipherString(cipherString)) {
                        this.updateOutput();
                    }
                }
            });
        $('#points')
            .off('input')
            .on('input', (e) => {
                const points = Number($(e.target).val());
                this.setPoints(points)
            })
            .off('wheel')
            .on('wheel', (e) => {
                $(e.target).trigger('blur');
            });
        $('#spbonus')
            .off('change')
            .on('change', (e) => {
                const checked = $(e.target).prop("checked");
                this.markUndo('spbonus');
                this.setSpecialBonus(checked);
            });
        $('.richtext').each((i: number, elem: HTMLElement) => {
            const id = $(elem).prop('id') as string;
            if (id !== '' && !(id in this.editor)) {
                this.editor[id] = null;
                CKInlineEditor.create(elem)
                    .then((editor) => {
                        const initialtext = $(elem).val();
                        this.editor[id] = editor;
                        if (initialtext !== '') {
                            editor.setData(initialtext);
                        }
                        editor.model.document.on('change:data', () => {
                            $(elem).trigger('richchange', editor.getData());
                        });
                    })
                    .catch((error) => {
                        console.error(error);
                        delete this.editor[id];
                    });
            }
        });
        $('#qtext')
            .off('richchange')
            .on('richchange', (e, newtext) => {
                const question = newtext;
                let oldquestion = this.state.question;
                if (oldquestion === undefined) {
                    oldquestion = '';
                }
                if (question !== oldquestion) {
                    let oldquestion2 = oldquestion;
                    if (oldquestion === '') {
                        oldquestion2 = '&nbsp;';
                    }
                    // Don't push an undo operation if all that happend was that the
                    // rich text editor put a paragraph around our text
                    if (
                        question !== '<p>' + oldquestion + '</p>' &&
                        question !== '<p>' + oldquestion2 + '</p>'
                    ) {
                        this.markUndo('question');
                        if (this.state.question !== question) {
                            delete this.state.placeholder;
                        }
                    }
                    this.setQuestionText(question);
                }
            });
        $('#crib')
            .off('input')
            .on('input', (e) => {
                const chars = $(e.target).val() as string;
                this.markUndo('crib');
                if (this.setCrib(chars)) {
                    this.updateOutput();
                }
            });
        $('.sampq')
            .off('click')
            .on('click', (e) => {
                this.showSampleQuestionText();
            });
        $('.sampquote')
            .off('click')
            .on('click', (e) => {
                this.showSampleQuoteText();
            });
        $('.sampp')
            .off('click')
            .on('click', (e) => {
                this.showSamplePoints();
            });
        $('.sqtcpy')
            .off('click')
            .on('click', (e) => {
                this.copySampleQuestionText();
            });
        $('.sqtins')
            .off('click')
            .on('click', (e) => {
                this.replaceQuestionText();
            });
        $('.sqtpnts')
            .off('click')
            .on('click', (e) => {
                this.replaceScoreValue();
            });
        $('#randomize')
            .off('click')
            .on('click', () => {
                this.markUndo(null);
                this.resetAlphabet();
                this.updateOutput();
            });
        $('#keygenbtn')
            .off('click')
            .on('click', () => {
                this.genKeywordSuggestions()
            });
        $('#questiongenbtn')
            .off('click')
            .on('click', () => {
                this.genQuestionSuggestions()
            });
        $('#quotegenbtn')
            .off('click')
            .on('click', () => {
                this.genQuoteSuggestions()
            });
        $('#questionsearch')
            .off('input')
            .on('input', (e) => {
                const searchtext = $(e.target).val() as string
                this.setQuestionSearchText(searchtext);
            });

        $('.kwset')
            .off('click')
            .on('click', (e) => {
                this.useKeyword(e.target)
            })
        $('.chkmod')
            .off('click')
            .on('click', (e) => {
                if (this.checkModified($(e.target).attr('href'))) {
                    e.preventDefault();
                }
            });

        $('.msave')
            .off('click')
            .on('click', (e) => {
                this.saveAndContinue($('#targeturl').val() as string);
            });
        $('.mlose')
            .off('click')
            .on('click', (e) => {
                this.abandonAndContinue($('#targeturl').val() as string);
            });
        $('#suggestkey')
            .off('click')
            .on('click', () => {
                this.suggestKey()
            })
        $('#genbtn')
            .off('click')
            .on('click', () => {
                this.populateKeySuggestions()
            })

        $('.keyset')
            .off('click')
            .on('click', (e) => {
                this.setSuggestedKey(e.target)
            })
        $('.useq')
            .off('click')
            .on('click', (e) => {
                this.useQuestion(e.target);
            })
        $('.usequote')
            .off('click')
            .on('click', (e) => {
                this.useSQuote(e.target);
            })
        $('.mgen')
            .off('click')
            .on('click', (e) => {
                this.showSampleQuestionText();
            });
        const self = this;
        $('.ban')
            .off('click')
            .on('click', (e) => {
                this.banQuote(e.target);
            })
        $("textarea.autogrow")
            .off("input.autogrow")
            .on("input.autogrow", function () {
                self.resizeTextarea(this as HTMLTextAreaElement);
            })
            .each(function () {
                self.resizeTextarea(this as HTMLTextAreaElement);
            });
    }
}
