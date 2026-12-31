import { BoolMap, cloneObject } from '../common/ciphercommon';
import { IOperationType, IState, ITestQuestionFields, ITestType, toolMode } from '../common/cipherhandler';
import { ICipherType } from '../common/ciphertypes';
import { findHomonyms, replaceInfo } from '../common/homonyms';
import { JTButtonItem } from '../common/jtbuttongroup';
import { JTFIncButton } from '../common/jtfIncButton';
import { JTFDialog } from '../common/jtfdialog';
import { JTFLabeledInput } from '../common/jtflabeledinput';
import { JTRadioButton } from '../common/jtradiobutton';
import { JTTable } from '../common/jttable';
import { CipherEncoder, IEncoderState, suggestedData } from './cipherencoder';

export interface IAristocratState extends IEncoderState {
    /** K1/K2/K3/K4 Keyword */
    keyword2?: string;
    /** K1/K2/K3/K4 Offset */
    offset?: number;
    /** K4 Offset */
    offset2?: number;
    /** The source character map */
    alphabetSource?: string;
    /** The destination character map */
    alphabetDest?: string;
    /** Optional translation string for non-english ciphers */
    translation?: string;
    /** Optional hint tracking string */
    hint?: string;
    /** Optional crib tracking string */
    crib?: string;
}

interface ICribInfo {
    plaintext: string;
    ciphertext: string;
    position: number;
    criblen: number;
    cipherlen: number;
}

interface IPatristocratHintSuggestion {
    text: string;
    position: number;
    mappings: number;
    coverage: number;
    keywordMappings: number;
}

export class CipherAristocratEncoder extends CipherEncoder {
    public activeToolMode: toolMode = toolMode.codebusters;
    public guidanceURL = 'TestGuidance.html#Aristocrat';

    public defaultstate: IAristocratState = {
        cipherString: '',
        cipherType: ICipherType.Aristocrat,
        encodeType: 'random',
        offset: 1,
        offset2: 1,
        keyword: '',
        keyword2: '',
        alphabetSource: '',
        alphabetDest: '',
        curlang: 'en',
        replacement: {},
        operation: 'decode',
        misspelled: false
    };

    public validTests: ITestType[] = [
        ITestType.None,
        ITestType.cregional,
        ITestType.cstate,
        ITestType.bregional,
        ITestType.bstate,
        ITestType.aregional,
        ITestType.astate,
    ];

    public state: IAristocratState = cloneObject(this.defaultstate) as IState;

    public cipherName = 'Aristocrat';

    public misspellButton: JTButtonItem = {
        title: 'Misspell',
        id: 'misspell',
        color: 'primary',
        disabled: true,
    };

    public extraCmdButtons: JTButtonItem[] = [
        this.randomizeButton,
        this.misspellButton,
    ];
    /**
     * saveInteractive saves the test template html for a question
     * @param qnum Question number to generate test for
     * @param testType Type of test that the question is for
     * @param isTimed Save information for solving a timed question
     */
    public saveInteractive(qnum: number, testType: ITestType, isTimed: boolean): IEncoderState {
        const result: IState = {
            cipherType: this.state.cipherType,
            cipherString: '',
            curlang: this.state.curlang,
            points: this.state.points,
            question: this.state.question,
            encodeType: this.state.encodeType,
            sourceCharset: this.getSourceCharset(),
        };
        if (this.state.specialbonus) {
            result.specialbonus = true;
        }
        const interactiveContent = $('<div/>').append(this.genInteractive(qnum, testType));
        const testHTML = interactiveContent.html();
        result.testHTML = this.obverse(testHTML);
        // Do we need to save information for testing the solution?
        if (isTimed) {
            result.solMap = this.getRandomAlphabet();
            result.solCheck = this.encipherString(
                this.state.cipherString.toUpperCase(),
                result.solMap
            );
        }
        return result;
    }
    /**
     * getInteractiveTemplate creates the answer template for synchronization of
     * the realtime answers when the test is being given.
     */
    public getInteractiveTemplate(): ITestQuestionFields {
        const result = super.getInteractiveTemplate();
        let replen = this.getSourceCharset().length;
        let anslen = this.state.cipherString.length;
        // If we are doing a keyword, then we need to get right string length
        // for the answers.
        if (this.state.operation === 'keyword') {
            replen += anslen;
            anslen = this.state.keyword.length;
        }

        // We can put everything into a single string.
        result.version = 2;
        result.answer = this.repeatStr(' ', anslen);
        // For a patristocrat we need to have a place to store the separators
        if (this.state.cipherType == ICipherType.Patristocrat) {
            result.separators = this.repeatStr(' ', anslen);
        }
        result.replacements = this.repeatStr(' ', replen);
        return result;
    }
    /**
     * Cleans up any settings, range checking and normalizing any values.
     * This doesn't actually update the UI directly but ensures that all the
     * values are legitimate for the cipher handler
     * Generally you will call updateOutput() after calling setUIDefaults()
     */
    public setUIDefaults(): void {
        super.setUIDefaults();
        this.setOffset2(this.state.offset2);
    }
    public updateQuestionsOutput(): void {
        super.updateQuestionsOutput();
        this.checkRandomDifficulty();
    }
    /**
     * freeMistakes returns the number of mistakes that can be made
     * @returns Number of mistakes allowed before points are deducted from the answer
     */
    public freeMistakes(): number {
        // Keyword operations don't allow any mistakes
        if (this.state.operation === 'keyword') {
            return 0;
        }
        return super.freeMistakes();
    }

    /**
     * See if they are using a random alphabet for a difficult question
     */
    public checkRandomDifficulty() {
        let msg = ''
        if (this.state.encodeType === 'random') {
            if (this.state.curlang !== 'en') {
                msg = "For a Xenocrypt, you should use a non-random Alphabet Type to ensure that they can solve it."
            } else if (this.state.cipherType == ICipherType.Patristocrat) {
                msg = "For a Patristocrat, you should use a non-random Alphabet Type to ensure that they can solve it."
            } else if (this.state.misspelled) {
                msg = "When generating a misspelled cipher, you should use a non-random Alphabet Type to ensure that they can solve it."
            } else if (this.state.points > 300 && !this.isUsedOnDivisionA()) {
                msg = "With a question this difficult,  you should consider using a non-random Alphabet Type to ensure that they can solve it."
            }
        }
        this.setErrorMsg(msg, 'wrand');
    }
    /**
     * Check if they are missing a keyword for a selected alphabet
     */
    public checkKeywords() {
        let msg = ''
        if (this.state.encodeType !== 'random') {
            if (this.state.keyword === '') {
                msg = 'You need to select a Keyword when using a ' + this.state.encodeType.toUpperCase() + ' Alphabet'
            } else if (this.state.encodeType === 'k4' && this.state.keyword2 === '') {
                msg = 'You need to select a Keyword 2 when using a ' + this.state.encodeType.toUpperCase() + ' Alphabet'
            }
        }
        this.setErrorMsg(msg, 'wkey');
    }
    /**
     * Update the output based on current state settings.  This propagates
     * All values to the UI
     */
    public updateOutput(): void {
        // Hide the random option if this is a keyword operation since
        // they must have a K1/K2/K3 alphabet to be able to have a keyword
        $('#keyword2').val(this.state.keyword2);
        $('#offset2').val(this.state.offset2);
        $('#translated').val(this.state.translation);
        $("#hint").val(this.state.hint);

        // Patristocrats can NOT be keyword recovery problems by rule, so disable that option.
        if (this.state.cipherType === ICipherType.Patristocrat) {
            $('#crow').attr('disabled', 'disabled');
        }

        this.checkRandomDifficulty();
        this.checkKeywords();
        if (this.state.operation === 'keyword') {
            $('#encrand').attr('disabled', 'disabled').hide();
            $('#validatekey').removeAttr('disabled').show();
        } else {
            $('#encrand').removeAttr('disabled').show();
            $('#validatekey').attr('disabled', 'disabled').hide();
        }
        const testUsage = this.getTestUsage();
        const usedOnAnyABC = testUsage.some(v => v !== ITestType.None);
        // Show the misspell option if they are doing an English Aristocrat
        if ((this.state.cipherType === ICipherType.Aristocrat) && (this.state.curlang === 'en') && !usedOnAnyABC) {
            $('#misspell').removeAttr('disabled').show();
        } else {
            $('#misspell').attr('disabled', 'disabled').hide();
        }

        $('#usehint').prop('checked', !!this.state.usehint);

        if (this.state.usehint) {
            $("#hint").removeAttr('disabled')
        } else {
            $("#hint").attr('disabled', 'disabled')
        }

        if (this.state.curlang === 'en') {
            $('#translated')
                .parent()
                .hide();
        } else {
            $('#translated')
                .parent()
                .show();
        }
        this.setkvalinputs();
        this.checkDuplicateKeys();
        this.attachHandlers();
        super.updateOutput()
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
        if (this.isDivisionA(testType)) {
            if (this.state.cipherType === ICipherType.Patristocrat) {
                return 'Patristocrats not appropriate for Division A tests';
            }
            if (this.state.curlang === 'es') {
                return 'Xenocrypts not appropriate for Division A tests';
            }
        }
        if (this.state.specialbonus && (
            this.state.cipherType === ICipherType.Aristocrat ||
            this.state.cipherType === ICipherType.Patristocrat ||
            this.state.cipherType === ICipherType.Xenocrypt
        )) {
            return 'Special Bonus not allowed for Aristocrats/Patristocrats/Xenocrypts';
        }
        // Don't allow misspelled for anything other than a non division test
        if (this.state.misspelled && testType !== ITestType.None) {
            return `Misspelled Aristocrats are not appropriate for ${this.getTestTypeName(testType)}`;
        }
        // Don't allow K2 for Division B tests
        if ((testType === ITestType.bregional || testType === ITestType.bstate) &&
            (this.state.encodeType === 'k2' || this.state.encodeType === 'k3')) {
            return `${this.state.encodeType.toUpperCase()} Alphabets not allowed for ${this.getTestTypeName(testType)}`;
        }
        if (!anyOperation && testType !== ITestType.None) {
            // Patristocrats and Xenocrypts must use K1 or K2 for Division C tests or K1 for Division B tests
            if ((this.state.cipherType === ICipherType.Patristocrat ||
                this.state.cipherType === ICipherType.Xenocrypt) &&
                this.state.encodeType !== 'k1' &&
                this.state.encodeType !== 'k2') {
                if (testType === ITestType.bregional || testType === ITestType.bstate) {
                    return `${this.cipherName} ciphers must use a K1 Alphabet for ${this.getTestTypeName(testType)}`;
                }
                return `${this.cipherName} ciphers must use a K1 or K2 Alphabet for ${this.getTestTypeName(testType)}`;
            }
            // Make sure the operation type is legal.
            if (this.state.operation === 'keyword') {
                if (testType !== ITestType.cregional && testType !== ITestType.cstate) {
                    return 'Keyword/Key Phrase decoding not allowed for ' + this.getTestTypeName(testType);
                }
                if (this.state.encodeType !== 'k1' && this.state.encodeType !== 'k2' && this.state.encodeType !== 'k3') {
                    return 'Keyword/Key Phrase decoding not allowed with ' + this.state.encodeType.toUpperCase() + ' Alphabet for ' + this.getTestTypeName(testType);
                }
            } else if ((this.state.encodeType === 'k4') ||
                (this.state.encodeType === 'k3' && testType !== ITestType.cregional && testType !== ITestType.cstate)) {
                return this.state.encodeType.toUpperCase() + ' Alphabet not allowed for ' + this.getTestTypeName(testType);
            }
        }
        if (this.state.usehint && (this.state.hint === undefined || this.state.hint.trim() === '')) {
            return `Optional Hint is selected, but no hint has been entered. `
        }
        return super.CheckAppropriate(testType, anyOperation)
    }
    /**
     * Generate the HTML to display the answer for a cipher
     */
    public genAnswer(testType: ITestType): JQuery<HTMLElement> {
        const result = $('<div/>');
        const strings = this.genTestStrings(testType);
        let answerclass = 'TOANSWER'
        let extraclass = '';
        if (this.isDivisionA(testType)) {
            extraclass = ' atest';
        }

        if (this.state.operation === 'keyword') {
            answerclass = 'TOANSWERK'

            const keyanswer = this.state.keyword.toUpperCase();
            let keytype = "Keyword";
            if (this.minimizeString(keyanswer).length !== keyanswer.length) {
                keytype = "Key Phrase"
            }
            // Don't put the answer text on the tiny answerkey
            result.append(
                $('<h3/>', { class: "notiny" }).text(keytype + " Answer:")
            );
            result.append(
                $('<div/>', {
                    class: 'TOANSWER' + extraclass,
                }).text(keyanswer)
            );
            result.append($('<hr/>'));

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
                    class: answerclass + extraclass,
                }).text(strset[toanswer])
            );
        }
        if (this.state.cipherType === ICipherType.Patristocrat) {
            result.append(
                $('<div/>', {
                    class: 'origtext',
                }).text(this.state.cipherString)
            );
        }
        result.append(this.genFreqTable(true, this.state.encodeType, extraclass));

        // If this is a xenocrypt and they provided us a translation, display it
        if (
            this.state.curlang !== 'en' &&
            this.state.translation !== undefined &&
            this.state.translation !== ''
        ) {
            // Don't put the translation on the tiny answer key
            result.append(
                $('<div/>', { class: "notiny" })
                    .text('Translation: ')
                    .append($('<em/>').text(this.state.translation))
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
        if (this.isDivisionA(testType)) {
            extraclass = ' atest';
        }

        // When doing a keyword, they need to put the answer in the boxes
        if (this.state.operation === 'keyword') {
            const keyanswer = this.state.keyword.toUpperCase();
            let keytype = "Keyword";
            if (this.minimizeString(keyanswer).length !== keyanswer.length) {
                keytype = "Key Phrase"
            }
            const enterKey = $('<div/>', { class: "reduced cell shrink" }).append($("<b/>").text(`Enter the ${keytype} here: `))
            const table = new JTTable({ class: 'ansblock shrink auto cell unstriped' + extraclass });
            const rowanswer = table.addBodyRow();

            for (let i = 0; i < keyanswer.length; i++) {
                const c = keyanswer.charAt(i);
                if (this.isValidChar(c)) {
                    rowanswer.add({
                        settings: { class: 'e v' },
                        content: '&nbsp;',
                    });
                } else {
                    rowanswer.add(c);
                }
            }

            result.append($('<div/>', { class: "grid-x" })
                .append(enterKey)
                .append(table.generate()));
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
        result.append(this.genFreqTable(false, this.state.encodeType, extraclass));
        return result;
    }
    /**
     * Creates an HTML table to display the frequency of characters for printing
     * on the test and answer key
     * showanswers controls whether we display the answers or just the key
     * encodeType tells the type of encoding to print.  If it is 'random' then
     * we leave it blank.
     * @param showanswers Display the answers as part of the table
     * @param encodeType The type of encoding (random/k1/k2)
     * @param extraclass Extra class to add to the generated table
     */
    public genFreqTable(
        showanswers: boolean,
        encodeType: string,
        extraclass: string
    ): JQuery<HTMLElement> {
        const table = new JTTable({
            class: 'prfreq shrink cell unstriped' + extraclass,
        });
        const charset = this.getSourceCharset();
        let replalphabet = this.state.replacement;
        if (encodeType === 'random' || encodeType === undefined) {
            encodeType = '';
        } else if (encodeType === 'k2') {
            replalphabet = {};
            for (const c of charset.toUpperCase()) {
                replalphabet[this.state.replacement[c]] = c;
            }
        }
        // For a K2 cipher, the replacement row goes above the header row
        let replrow;
        if (encodeType === 'k2') {
            replrow = table.addHeaderRow();
        }
        const headrow = table.addHeaderRow();
        const freqrow = table.addBodyRow();
        // For all other cipher types, the replacement row is below the frequency
        if (encodeType !== 'k2') {
            replrow = table.addBodyRow();
        }

        headrow.add({
            settings: { class: 'topleft ' + encodeType },
            content: encodeType.toUpperCase(),
        });
        freqrow.add({ celltype: 'th', content: 'Frequency' });
        replrow.add({ celltype: 'th', content: 'Replacement' });

        for (const c of charset.toUpperCase()) {
            let repl = ''
            let replClass = ''
            if (showanswers) {
                repl = replalphabet[c];
                if (encodeType === 'k2' && this.freq[repl] !== undefined && this.freq[repl] > 0) {
                    replClass = 'm'
                }
            }
            headrow.add(c);
            let freq = String(this.freq[c]);
            if (freq === '0') {
                freq = '';
            }
            freqrow.add(freq);
            replrow.add({ celltype: 'td', settings: { class: replClass }, content: repl });
        }
        return table.generate();
    }
    /**
     * Update the question string (and validate if necessary)
     * @param question New question text string
     */
    public setQuestionText(question: string): void {
        super.setQuestionText(question)
        this.validateQuestion();
        this.attachHandlers();
    }
    public setUseHint(useHint: boolean): boolean {
        let changed = false;
        if (useHint !== this.state.usehint) {
            this.state.usehint = useHint;
            changed = true;
        }
        return changed;
    }

    public genHintText(hint: string): string {
        let hinttext = ''

        const cribpos = this.placeCrib();
        if (cribpos == undefined) return '';
        hinttext = "";

        if (cribpos.position === 0) {
            hinttext += ` The deciphered text starts with ${this.genMonoText(cribpos.plaintext)}. `;
        } else if (cribpos.position === cribpos.cipherlen - cribpos.criblen) {
            hinttext += ` The deciphered text ends with ${this.genMonoText(cribpos.plaintext)}. `;
        } else {
            const startpos = this.getPositionText(cribpos.position + 1);
            const endpos = this.getPositionText(cribpos.position + cribpos.criblen);
            hinttext += ` The ${startpos} through ${endpos} cipher units (${this.genMonoText(cribpos.ciphertext)})
                decode to be ${this.genMonoText(cribpos.plaintext)}. `
        }
        return hinttext;
    }

    /**
     * Rank contiguous Patristocrat hints that reveal four or five distinct mappings.
     * @param plaintext Plaintext normalized to the cipher's character set.
     * @param placement Optionally restrict suggestions to the start or end of the quote.
     * @returns Hint suggestions ordered from easiest to hardest.
     */
    public getPatristocratHintSuggestions(plaintext: string, placement?: 'start' | 'end'): IPatristocratHintSuggestion[] {
        const frequency = new Map<string, number>();
        for (const letter of plaintext) {
            frequency.set(letter, (frequency.get(letter) ?? 0) + 1);
        }
        const encoding = this.state.encodeType;
        const keyword = this.minimizeString(this.state.keyword);
        const plaintextKey = encoding === 'k1' || encoding === 'k3' || encoding === 'k4' ? keyword : '';
        const ciphertextKey = encoding === 'k4' ? this.minimizeString(this.state.keyword2)
            : encoding === 'k2' || encoding === 'k3' ? keyword : '';
        const replacements = this.getReverseReplacement();
        const suggestions: IPatristocratHintSuggestion[] = [];
        const seen = new Set<string>();

        const startLimit = placement === 'start' ? Math.min(1, plaintext.length) : plaintext.length;
        for (let start = 0; start < startLimit; start++) {
            const letters = new Set<string>();
            let coverage = 0;
            let keywordMappings = 0;
            for (let end = start; end < plaintext.length; end++) {
                const letter = plaintext[end];
                const replacement = replacements[letter];
                if (!replacement) {
                    break;
                }
                const newMapping = !letters.has(letter);
                if (newMapping) {
                    letters.add(letter);
                    coverage += frequency.get(letter);
                    if (plaintextKey.includes(letter) || ciphertextKey.includes(replacement)) {
                        keywordMappings++;
                    }
                }
                if (letters.size > 5) {
                    break;
                }
                if (letters.size >= 4 && (placement === 'end' ? end === plaintext.length - 1 : newMapping)) {
                    const text = plaintext.slice(start, end + 1);
                    // Selecting a hint uses its first occurrence in the quote.
                    if (!seen.has(text) && (placement !== 'end' || (start > 0 && plaintext.indexOf(text) === start))) {
                        seen.add(text);
                        suggestions.push({ text, position: start + 1, mappings: letters.size, coverage, keywordMappings });
                    }
                }
                if (letters.size === 5 && placement !== 'end') {
                    break;
                }
            }
        }
        suggestions.sort(this.comparePatristocratHints);
        if (placement === 'end') {
            return suggestions.filter((suggestion, index) =>
                suggestions.findIndex((entry) => entry.mappings === suggestion.mappings) === index
            );
        }
        return suggestions;
    }

    private comparePatristocratHints(a: IPatristocratHintSuggestion, b: IPatristocratHintSuggestion): number {
        return a.keywordMappings - b.keywordMappings || b.coverage - a.coverage || a.text.length - b.text.length;
    }

    /**
     * Populate and open the Suggest Hint dialog for the current Patristocrat.
     */
    public showPatristocratHints(): void {
        const plaintext = this.minimizeString(this.state.cipherString);
        const suggestions = this.getPatristocratHintSuggestions(plaintext);
        const output = $('#patristocrat-hint-options').empty();
        if (suggestions.length === 0) {
            output.text('No snippets reveal four distinct mappings in this question.');
        } else {
            const easierEnd = Math.ceil(suggestions.length / 3);
            const harderStart = suggestions.length - Math.floor((suggestions.length + 1) / 3);
            const rowsPerColumn = 5;
            const starts = this.getPatristocratHintSuggestions(plaintext, 'start');
            const ends = this.getPatristocratHintSuggestions(plaintext, 'end');
            const groups = [
                { difficulty: 'Easy', color: 'plain', entries: suggestions.slice(0, Math.min(rowsPerColumn, easierEnd)) },
                { difficulty: 'Medium', color: 'warning', entries: suggestions.slice(easierEnd, Math.min(easierEnd + rowsPerColumn, harderStart)) },
                { difficulty: 'Hardest', color: 'alert', entries: suggestions.slice(Math.max(harderStart, suggestions.length - rowsPerColumn)) },
            ];
            const makeButton = (suggestion: IPatristocratHintSuggestion, difficulty: string, color: string): JQuery<HTMLElement> => {
                const { text, position, mappings, coverage, keywordMappings } = suggestion;
                const description = `${difficulty}: ${mappings} mappings, ${coverage} letters revealed, ${keywordMappings} keyword mappings. Starts at position ${position}.`;
                return $('<button/>', {
                    type: 'button', class: `button small rounded patristocrat-hint-use ${color}`, value: text,
                    title: description,
                    'aria-label': `Use hint ${text}. ${description}`,
                }).css({ display: 'block', marginInline: 'auto', maxWidth: '100%', overflowWrap: 'anywhere' })
                    .text(`${text} (${mappings}/${coverage}/${keywordMappings})`);
            };
            const grid = $('<div/>', { class: 'grid-x grid-padding-x' }).appendTo(output);
            for (const { label, entries } of [{ label: 'Start of quote', entries: starts }, { label: 'End of quote', entries: ends }]) {
                if (entries.length === 0) {
                    continue;
                }
                const row = $('<div/>', { class: 'cell small-12' }).appendTo(grid);
                const cells = $('<div/>', { class: 'grid-x grid-padding-x align-middle' }).appendTo(row);
                cells.append($('<h4/>', { class: 'cell small-4 text-center' }).text(label));
                for (const suggestion of entries) {
                    const existingRank = suggestions.findIndex((entry) => entry.text === suggestion.text);
                    const rank = existingRank >= 0 ? existingRank
                        : suggestions.findIndex((entry) => this.comparePatristocratHints(suggestion, entry) <= 0);
                    const { difficulty, color } = groups[rank < 0 || rank >= harderStart ? 2 : rank >= easierEnd ? 1 : 0];
                    $('<div/>', { class: 'cell small-4' }).append(makeButton(suggestion, difficulty, color)).appendTo(cells);
                }
            }
            for (const { difficulty, color, entries } of groups) {
                const column = $('<div/>', { class: 'cell small-4 text-center' }).appendTo(grid);
                column.append($('<h4/>').text(difficulty));
                for (const suggestion of entries) {
                    column.append(makeButton(suggestion, difficulty, color));
                }
            }
        }
        $('#patristocrat-hint-dialog').foundation('open');
    }

    /**
     * Locate the crib in the current cipher text (if it exists)
     * @returns ICribInfo object describing the crib placement, or undefined if not found
     */
    public placeCrib(): ICribInfo {

        let errorMessage = '';
        const plaintext = this.minimizeString(this.state.cipherString);
        const hint = this.minimizeString(this.state.hint);
        if (plaintext.indexOf(hint) === -1) {
            errorMessage = `The hint ${this.state.hint} is not found in the plaintext`;
            this.setErrorMsg(errorMessage, 'cribmiss', null);
        } else {
            this.setErrorMsg('', 'cribmiss', null);
        }
        const cribpos = plaintext.indexOf(hint);
        if (cribpos < 0) {
            return undefined;
        }
        // console.log(this.encipherString("VJYV", this.state.alphabetDest));
        return {
            plaintext: plaintext.substring(cribpos, cribpos + hint.length),
            ciphertext: this.makeReplacement(plaintext, 9999)[0][0].substring(cribpos, cribpos + hint.length),
            position: cribpos,
            criblen: hint.length,
            cipherlen: plaintext.length,
        };
    }

    public addQuestionOptions(qOptions: string[], langtext: string, hinttext: string, fixedName: string, operationtext: string, operationtext2: string, cipherAorAn: string, warnlevel: string): boolean {
        if (this.state.usehint) {
            if (this.state.hint === undefined) {
                // Display error message-usehint is true but no hint specified...
                hinttext = '';
                $("#sqtext").addClass('usemsg').text('Optional Hint is selected, but no hint has been entered.');
            }
            else if (this.state.cipherType === ICipherType.Patristocrat) {
                hinttext = this.genHintText(this.state.hint);
            }
            else {
                const formattedHint = this.genMonoText(this.state.hint);
                const wordPattern = /[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}\p{N}]+)*/gu;
                const hintWords = this.state.hint.toUpperCase().match(wordPattern) ?? [];
                const plaintextWords = this.state.cipherString.toUpperCase().match(wordPattern) ?? [];
                const occurrences = hintWords.length === 0 ? 0 : plaintextWords.filter((_, start) =>
                    hintWords.every((word, offset) => plaintextWords[start + offset] === word)
                ).length;
                hinttext = ` You are told that the cipher contains ${formattedHint}.`;
                if (occurrences > 1) {
                    const kind = hintWords.length === 1 ? 'word' : 'phrase';
                    const frequency = occurrences === 2 ? 'twice' : `${occurrences} times`;
                    hinttext = ` You are told that the cipher contains the ${kind} ${formattedHint} ${frequency}.`;
                }
            }
        }
        else {
            hinttext = '';
        }
        return super.addQuestionOptions(qOptions, langtext, hinttext, fixedName, operationtext, operationtext2, cipherAorAn, warnlevel);
    }
    /**
     * Make sure that they are asking them to solve the cipher or fill in the keyword.
     * If they are using a K1/K2/K3/K4 alphabet, they should also mention it
     */
    public validateQuestion(): void {
        super.validateQuestion();
        let msg = '';
        const sampleLink = $('<a/>', { class: 'sampq' }).text(' Show suggested Question Text');
        const questionText = this.state.question.toUpperCase();

        if (this.state.operation === 'keyword') {
            if (
                questionText.indexOf('KEYWORD') < 0 &&
                questionText.indexOf('KEYPHRA') < 0 &&
                questionText.indexOf('KEY PHRA') < 0
            ) {
                msg +=
                    "The Question Text doesn't appear to mention that " +
                    'the key phrase needs to be decoded. ';
            }
        }
        if (this.state.encodeType !== 'random') {
            const enctype = this.state.encodeType.toUpperCase();
            if (questionText.indexOf(enctype) < 0) {
                msg += "The Question Text doesn't mention that the cipher uses a " + enctype + " alphabet encoding. ";
            }
        }
        if (this.state.usehint && (this.state.hint === undefined || this.state.hint.trim() === '')) {
            msg += "Optional Hint is selected, but no hint has been entered. "
        }

        this.setErrorMsg(msg, 'vq', sampleLink);
    }
    public validateSpecialKeyword(): void {
        if (this.state.operation === 'keyword') {
            if (this.state.keyword === undefined || this.state.keyword.trim() === '') {
                this.setErrorMsg('No keyword has been entered. ', 'dq');
                $('#validatekey').text('Invalid keyword').removeClass('primary success').addClass('alert');
                $('#validatekey').attr('disabled', 'disabled');
                return;
            }
            this.stopGenerating = false;
            this.isLoading = true
            this.loadLanguageDictionary(this.state.curlang).then(async () => {
                let msg2 = ''
                let msg2extra = $('')
                const found = await this.searchForAlternateWords(this.state.keyword)

                const keyword = this.minimizeLangString(this.state.keyword.toUpperCase());

                const filtered = found.filter(key =>
                    this.minimizeLangString(key.toUpperCase()) !== keyword
                );

                if (filtered.length > 0) {
                    const keyword = this.minimizeString(this.state.keyword.toUpperCase())
                    msg2 = `More than one possible answer matches the keyword '${this.state.keyword}' including `
                    if (filtered.length < 3) {
                        msg2 += filtered.join(' and ')
                    } else {
                        msg2extra = $('<ul/>')
                        for (const key of filtered) {
                            msg2extra.append($('<li/>').text(key))
                        }
                    }
                }
                this.setErrorMsg(msg2, 'dq', msg2extra);
                if (msg2 === '') {
                    $('#validatekey').text('Keyword is Valid').removeClass('primary alert').addClass('success');
                } else {
                    $('#validatekey').text('Invalid keyword').removeClass('primary success').addClass('alert');;
                }
                $('#validatekey').attr('disabled', 'disabled');
            })
        }
    }
    /**
     * Set the operation for the encoder type
     * @param operation New operation type
     */
    public setOperation(operation: IOperationType): boolean {
        let changed = super.setOperation(operation);
        if (this.state.operation === 'keyword' && this.state.encodeType === 'random') {
            this.setEncType('k1');
            changed = true;
        }
        if (this.state.cipherType === ICipherType.Aristocrat || this.state.cipherType === ICipherType.Patristocrat) {
            if (this.state.cipherType === ICipherType.Patristocrat) {
                this.cipherName = "Patristocrat";
            }
            else {
                this.cipherName = "Aristocrat";
            }
            if (this.state.curlang === 'es') {
                this.guidanceURL = 'TestGuidance.html#Xenocrypt';
                this.cipherName = "Xenocrypt";
            } else if (this.state.operation === 'keyword') {
                this.guidanceURL = 'TestGuidance.html#Aristocrat_Keyword';
            } else {
                this.guidanceURL = 'TestGuidance.html#Aristocrat';
            }
        }
        return changed;
    }
    /**
     * Enable / Disable the HTML elements based on the alphabet selection
     */
    public setkvalinputs(): void {
        const val = this.state.encodeType;
        // Show/hide the randomize button if they are doing a K1/K2/... alphabet
        if (val === 'random') {
            $('#randomize').removeAttr('disabled').show();
            $('.kval').hide();
        } else {
            $('#randomize').attr('disabled', 'disabled').hide();
            $('.kval').show();
        }

        if (val === 'k1' || val === 'k2' || val === 'k3') {
            $('#genkeyword').removeAttr('disabled').show();

        } else {
            $('#genkeyword').attr('disabled', 'disabled').hide();
        }

        if (val === 'k4') {
            $('.k4val').show();
        } else {
            $('.k4val').hide();
        }
    }
    /**
     * Updates the translation string for the cipher
     * @param translation Cipher string to set
     */
    public setTranslation(translation: string): boolean {
        let changed = false;
        if (this.state.translation !== translation) {
            changed = true;
            this.state.translation = translation;
        }
        return changed;
    }
    /**
     * Sets the keyword (state.keyword)
     * @param keyword New keyword
     * @returns Boolean indicating if the value actually changed
     */
    public setKeyword(keyword: string): boolean {
        let changed = super.setKeyword(keyword);
        if (changed) {
            $('#validatekey').removeAttr('disabled').text('Validate Keyword').removeClass('success alert').addClass('primary');
        }
        return changed;
    }
    /**
     * Sets the secondary keyword (state.keyword2)
     * @param keyword2 new Secondary keyword
     * @returns Boolean indicating if the value actually changed
     */
    public setKeyword2(keyword2: string): boolean {
        let changed = false;
        if (this.state.keyword2 !== keyword2) {
            this.state.keyword2 = keyword2;
            this.resetAlphabet();
            changed = true;
        }
        return changed;
    }
    /**
     * Sets the secondary offset value (state.offset2)
     * @param offset2 new offset value
     * @returns Boolean indicating if the value actually changed
     */
    public setOffset2(offset2: number): boolean {
        let changed = false;
        const charset = this.getCharset();
        offset2 = (offset2 + charset.length) % charset.length;
        if (this.state.offset2 !== offset2) {
            this.state.offset2 = offset2;
            this.resetAlphabet();
            changed = true;
        }
        return changed;
    }
    /**
     * Reset the alphabet mapping so that we generate a new one
     */
    public resetAlphabet(): void {
        super.resetAlphabet();
        this.state.alphabetSource = '';
        this.state.alphabetDest = '';
    }
    /**
     * Generate the maping from the source to the destination alphabet
     */
    public genAlphabet(): void {
        // If we already have a mapping, then we stay with it
        if (
            this.state.alphabetSource !== '' &&
            this.state.alphabetSource !== undefined &&
            this.state.alphabetDest !== '' &&
            this.state.alphabetDest !== undefined &&
            this.state.alphabetDest.length === this.state.alphabetSource.length
        ) {
            this.setReplacement(this.state.alphabetSource, this.state.alphabetDest);
            return;
        }
        if (this.state.encodeType === 'k1') {
            this.genAlphabetK1(this.state.keyword, this.state.offset);
        } else if (this.state.encodeType === 'k2') {
            this.genAlphabetK2(this.state.keyword, this.state.offset);
        } else if (this.state.encodeType === 'k3') {
            this.genAlphabetK3(this.state.keyword, this.state.offset);
        } else if (this.state.encodeType === 'k4') {
            this.genAlphabetK4(
                this.state.keyword,
                this.state.offset,
                this.state.keyword2,
                this.state.offset2
            );
        } else {
            this.genAlphabetRandom();
        }
    }
    /**
     * Compute the replacement set for the the characters on an encryption
     * Note that we actually have to reverse them because the ciphers class
     * is mostly built around decrypting
     */
    public setReplacement(cset: string, repl: string): void {
        this.state.alphabetSource = cset;
        this.state.alphabetDest = repl;
        super.setReplacement(cset, repl);
    }
    /**
     * Generate a K1 alphabet where the keyword is in the source alphabet
     * @param keyword Keyword/keyphrase to map
     * @param offset Offset from the start of the alphabet to place the keyword
     */
    public genAlphabetK1(keyword: string, offset: number): void {
        const repl = this.genKstring(keyword, offset, this.getCharset());
        this.setReplacement(this.getSourceCharset(), repl);
    }
    /**
     * Generate a K2 alphabet where the keyword is in the destination alphabet
     * @param keyword Keyword/Keyphrase to map
     * @param offset Offset from the start of the alphabet to place the keyword
     */
    public genAlphabetK2(keyword: string, offset: number): void {
        const repl = this.genKstring(keyword, offset, this.getSourceCharset());
        this.setReplacement(repl, this.getCharset());
    }
    /**
     * Generate a K3 alphabet where both alphabets are the same using a Keyword
     * like a K1 or K2 alphabet, but both are the same alphabet order.
     * It is important to note that for a K3 alphabet you must have the same
     * alphabet for source and destination.  This means languages like Swedish
     * and Norwegian can not use a K3
     * @param keyword Keyword/Keyphrase to map
     * @param offset Shift of the destination alphabet from the source alphabet
     */
    public genAlphabetK3(keyword: string, offset: number): void {
        if (this.getCharset() !== this.getSourceCharset()) {
            const error = 'Source and encoding character sets must be the same';
            this.setErrorMsg(error, 'genk3');
            return;
        }
        this.setErrorMsg('', 'genk3');
        const repl = this.genKstring(keyword, 0, this.getCharset());
        const cset = repl.substr(offset) + repl.substr(0, offset);
        this.setReplacement(cset, repl);
    }
    /**
     * Generate a K4 alphabet where the keywords are different in each alphabet
     * @param keyword Keyword for the source alphabet
     * @param offset Offset for keyword in the source alphabet
     * @param keyword2 Keyword for the destination alphabet
     * @param offset2 Offset for the keyword in the destination alphabet
     */
    public genAlphabetK4(keyword: string, offset: number, keyword2: string, offset2: number): void {
        if (this.getCharset().length !== this.getSourceCharset().length) {
            const error = 'Source and encoding character sets must be the same length';
            this.setErrorMsg(error, 'genk4');
            return;
        }
        this.setErrorMsg('', 'genk4');
        const cset = this.genKstring(keyword, offset, this.getCharset());
        const repl = this.genKstring(keyword2, offset2, this.getSourceCharset());
        this.setReplacement(cset, repl);
    }
    /**
     * Generates a random alphabet that doesn't respect the replacement rules for
     * matching characters.  This gets used for encoding the answer for testing
     * when they have solved the timed question.  It is deliberate to break the
     * rules in order to keep someone who hacks the code to see the test answer
     * and deciding that it might be an easier cipher to break than the one on the test.
     * @returns String of random replacement characters
     */
    public getRandomAlphabet(): string {
        let unassigned = this.getCharset();
        let result = '';
        while (unassigned.length > 1) {
            const sel = Math.floor(Math.random() * unassigned.length);
            result += unassigned.substr(sel, 1);
            unassigned = unassigned.substr(0, sel) + unassigned.substr(sel + 1);
        }
        return result;
    }
    /**
     *  Generates a random replacement set of characters
     */
    public genAlphabetRandom(): void {
        const charset = this.getCharset();
        this.unassigned = charset;
        let replacement = '';
        let pos = 0;

        while (this.unassigned.length > 1) {
            const orig = charset.substr(pos, 1);
            let repl = this.getRepl();
            // If the replacement character is the same as the original
            // then we just get another one and put the replacement back at the end
            // This is guaranteed to be unique
            if (orig === repl) {
                const newrepl = this.getRepl();
                this.unassigned += repl;
                repl = newrepl;
            }
            replacement += repl;
            pos++;
        }

        // Now we have to handle the special case of the last character
        if (charset.substr(pos, 1) === this.unassigned) {
            // Just pick a random spot in what we have already done and
            // swap it.  We are guaranteed that it won't be the last character
            // since it matches already
            const sel = Math.floor(Math.random() * replacement.length);
            replacement =
                replacement.substr(0, sel) +
                this.unassigned +
                replacement.substr(sel + 1) +
                replacement.substr(sel, 1);
        } else {
            replacement += this.unassigned;
        }
        this.setReplacement(this.getSourceCharset(), replacement);
    }


    /**
     * Generates the HTML code for allowing an encoder to select the alphabet type
     * along with specifying the parameters for that alphabet
     */
    public createAlphabetType(): JQuery<HTMLElement> {
        const result = $('<div/>', { class: 'grid-x' });

        const radiobuttons = [
            { id: 'encrand', value: 'random', title: 'Random' },
            { id: 'enck1', value: 'k1', title: 'K1' },
            { id: 'enck2', value: 'k2', title: 'K2' },
            { id: 'enck3', value: 'k3', title: 'K3' },
            { id: 'enck4', value: 'k4', title: 'K4' },
        ];
        result.append(
            $('<div/>', {
                class: 'cell',
            }).text('Alphabet Type')
        );


        let knButtons = JTRadioButton(-1, 'enctype', radiobuttons, this.state.encodeType);
        knButtons.addClass("grid-margin-x")
        result.append(knButtons);
        const span = $('<span/>')
        const validateKW = $('<a/>', { type: "button", class: "button primary tight valky", id: "validatekey" }).text("Validate Keyword")
        const kwButton = $('<a/>', { type: "button", class: "button primary tight", id: "genkeyword" }).text("Suggest Keyword")
        span.append(validateKW).append(kwButton);

        result.append(
            JTFLabeledInput('Keyword',
                'text',
                'keyword',
                this.state.keyword,
                'kval',
                span));
        result.append(
            JTFIncButton('Offset', 'offset', this.state.offset, 'kval small-12 medium-6 large-6')
        );

        result.append(
            JTFLabeledInput('Keyword 2', 'text', 'keyword2', this.state.keyword2, 'k4val')
        );
        result.append(
            JTFIncButton(
                'Offset 2',
                'offset2',
                this.state.offset2,
                'k4val small-12 medium-6 large-4'
            )
        );
        return result;
    }
    /**
     * genPreCommands() Generates HTML for any UI elements that go above the command bar
     * @returns HTML DOM elements to display in the section
     */
    public genPreCommands(): JQuery<HTMLElement> {
        const result = $('<div/>');
        this.genTestUsage(result);
        const radiobuttons = [
            { id: 'mrow', value: 'decode', title: 'Decode' },
            { id: 'crow', value: 'keyword', title: 'Keyword/Key Phrase' },
        ];
        result.append(JTRadioButton(6, 'operation', radiobuttons, this.state.operation));
        result.append(this.createMisspellDlg())
        result.append(this.createKeywordDlg('Suggest Keyword'))
        this.genQuestionFields(result);
        this.genLangDropdown(result);
        this.genEncodeField(result);
        result.append(
            JTFLabeledInput(
                'Translation',
                'textarea',
                'translated',
                this.state.translation,
                'small-12 medium-12 large-12'
            )
        );
        /// 
        const suggestHint = this.state.cipherType === ICipherType.Patristocrat
            ? $('<button/>', { type: 'button', class: 'button tight', id: 'patristocrat-suggest-hint' }).text('Suggest Hint')
            : undefined;
        if (suggestHint !== undefined) {
            result.append(this.createPatristocratHintDlg());
        }
        result.append(
            JTFLabeledInput(
                'Optional Hint',
                'text',
                'hint',
                this.state.hint,
                'small-12 medium-4 large-4',
                suggestHint,
                $('<input/>', { id: "usehint", class: "input-group-button checkbox precheck", type: "checkbox", value: "false" })
            )
        );
        result.append(this.createAlphabetType());
        return result;
    }
    /**
     * Build the Patristocrat Suggest Hint dialog.
     * @returns Dialog element ready to add to the editor.
     */
    public createPatristocratHintDlg(): JQuery<HTMLElement> {
        const dlgContents = $('<div/>', { id: 'patristocrat-hint-options' });
        return JTFDialog('patristocrat-hint-dialog', 'Suggest Hint', dlgContents);
    }

    /**
     * Generates a dialog showing the sample question text
     */
    public createMisspellDlg(): JQuery<HTMLElement> {
        const dlgContents = $('<div/>');

        dlgContents.append(JTFLabeledInput('Word Replacement', 'slider', 'wordrepl', 0, 'small-12 medium-12 large-12', "None", "All"));
        dlgContents.append(JTFLabeledInput('Typos', 'slider', 'typos', 0, 'small-12 medium-12 large-12', "None", "Extreme"));
        dlgContents.append($('<div/>', { class: 'callout primary', id: 'misspellopts' }))
        dlgContents.append(
            $('<div/>', { class: 'expanded button-group' })
                .append($('<a/>', { class: 'mgen button', id: 'mispgenbtn' }).text('Generate'))
                .append(
                    $('<a/>', { class: 'secondary button', 'data-close': '' }).text(
                        'Cancel'
                    )
                )
        );
        const questionTextDlg = JTFDialog('MisspellDLG', 'Create Misspelled Quote', dlgContents);
        return questionTextDlg;
    }
    /**
     * Load any data necessary for computing the scoring.  Since this
     * may take some time to pull a file from the server, this gets done
     * before starting any scoring operations
     * @returns Promise indicating that the language has been loaded
     */
    public prepGenScoring(): Promise<boolean> {
        return this.loadLanguageDictionary(this.state.curlang);
    }

    public genQuoteSuggestions(): Promise<void> {
        const lang = this.state.curlang;
        const details = this.prepGenScoring().catch(() => false).then(() => (quote: string): string => {
            const { chi2, minscore, maxscore } = this.computeStats(lang, quote);
            const chiSquare = Number.isFinite(chi2) ? chi2.toFixed(1) : 'N/A';
            const score = Number.isFinite(minscore) && Number.isFinite(maxscore) ? `${minscore}-${maxscore}` : 'N/A';
            return ` [χ²: ${chiSquare} Score: ${score}]`;
        });
        return this.renderQuoteSuggestions(details);
    }

    /**
     * Compute the score ranges for an Aristocrat/Patristocrat/Xenocrypt
     * @returns suggestedData containing score ranges
     */
    public genScoreRangeAndText(): suggestedData {
        return this.genScoreRangeAndTextForStr(this.state.cipherString)
    }
    /**
     * Compute the score ranges for an Aristocrat/Patristocrat/Xenocrypt
     * @returns suggestedData containing score ranges
     */
    public genScoreRangeAndTextForStr(str: string): suggestedData {
        const qrecord = this.computeStats(this.state.curlang, str);
        let result: suggestedData = { suggested: qrecord.recommendedScore, min: qrecord.minscore, max: qrecord.maxscore, text: '' }

        if (qrecord.len === 0) {
            result.text = '<b>You need to enter a quote in in the Plain Text order to get a recommendation for the score</b>';
        } else if (qrecord.len < 65) {
            result.text = "<b>The Plain Text quote is too short to get a recomendation</b>";
        } else {
            if (qrecord.unique < 16) {
                result.text += `<b>The Plain Text only has ${qrecord.unique} unique characters.
            It should have at least 19 unique character in order to get a good recommendation</b>`
            }
            result.text += `<p>Based on analysis of the cipher which includes examining the cipher text for 
 the Chi-Square (χ2) distribution of letters,
 grade level of the text,
 number of unknown words,
 commonality of words,
 and commonness of pattern words`
            //==========================
            // Make adjustments based on the current cipher
            let adjust = 0
            // Patristocrats automatically get 300 extra points
            if (this.state.cipherType === ICipherType.Patristocrat) {
                adjust += 400;
                result.text += ". Encoding as a Patristocrat adds 400 points";
            } else if (this.state.cipherType === ICipherType.Xenocrypt || this.state.curlang !== 'en') {
                adjust += 175;
                result.text += ". Because it is a Xenocrypt, it adds 175 points";
            }
            if (this.state.operation === 'keyword') {
                if (this.state.encodeType === 'k3') {
                    adjust += 150;
                    result.text += ". Asking for a K3 alphabet keyword or key phrase adds 150 points"
                } else {
                    adjust += 100;
                    result.text += ". Asking for a keyword or key phrase adds 100 points"
                }
            } else if (this.state.encodeType === 'k1') {
                adjust -= 100;
                result.text += ". A K1 alphabet takes away 100 points"
            } else if (this.state.encodeType === 'k2') {
                adjust -= 75;
                result.text += ". A K2 alphabet takes away 75 points"
            } else if (this.state.encodeType === 'k3') {
                adjust += 75;
                result.text += ". A K3 alphabet adds 75 points"
            }
            // If we have a single letter word and A maps to I or I maps to A, that give them an extra 25 points of hints
            this.genAlphabet();
            if (this.state.cipherType === ICipherType.Aristocrat && qrecord.minlength === 1 && (this.state.replacement['I'] === 'A' || this.state.replacement['A'] === 'I')) {
                adjust -= 25
                result.text += `. A single letter A/I which maps to A/I makes it 25 points easier`
            }
            // Make sure we get within the range of 150 to 700 for the final score
            if ((qrecord.minscore + adjust) < 150) {
                adjust = 150 - qrecord.minscore
            }
            if ((qrecord.maxscore + adjust) > 700) {
                adjust = 700 - qrecord.maxscore
            }
            result.suggested += adjust
            result.max += adjust
            result.min += adjust
            let rangeText = ''
            if (result.max > result.min) {
                rangeText = ` out of a <em>suggested range of ${result.min} to ${result.max}</em>`
            }
            result.text += `, try a score of ${result.suggested}${rangeText}.</p>
<p>
  <b>NOTE:</b><em>If you provide any hints in the question,
        you will want to adjust the score down by approximately 20 points per letter hinted</em></p>`

        }
        return result;
    }
    /**
     * Start the process of generating the misspelled words
     */
    public genMisspell(): void {
        this.checkRepl();
        // Start out the dialog with some hints and ready to populate.
        $('#misspellopts').empty().append($('<p/>').text(`First select the level of Word Replacements and typos and then click generate`))
        $('#mispgenbtn').text('Generate')
        this.prepGenScoring().then(() => {
            $('#MisspellDLG').foundation('open')
        })
    }
    /**
     * Generate a single misspelled/typo quote
     * @param replace Homonym replacement information
     * @param wordrepl Range of number of words to replace (0-100%)
     * @param typos Range of number of typos to introduce (0-100%)
     * @returns HTML String (<em></em> around changes) of a generate string
     */
    public makeOneMisspell(replace: replaceInfo, wordrepl: number, typos: number): string {
        // Limit how many words we will attack at the extreme range
        const typoMaxPct = 0.85

        let result: string[] = []
        let typoChoices: number[] = []
        // Figure out where we will allow typos.  Initially it is everywhere, but we will drop out any of the
        // word replacements (unless we are on the extreme typo range > 90%) and of course single letter words don't
        // get typos.  At the same time we need to build the default final output
        const doTypoReplacements = typos > 90
        for (let i = 0; i < replace.words.length; i++) {
            const ent = replace.words[i]
            result.push(ent.full)
            if (ent.base.length > 1) {
                typoChoices.push(i)
            }
        }

        // Do we have any word replacements we want to do?
        if ((replace.replaceables.length) > 0 && (wordrepl > 0)) {
            // The number we do is approximately the percentage of total potential replacements (with a little randomness tossed in)
            let toReplace = Math.min(Math.round((replace.replaceables.length * wordrepl / 100) + Math.random() - 0.5), replace.replaceables.length)
            // Make sure that we will at least attempt to replace something if they gave us a non-zero typos choice
            if (toReplace === 0 && typos === 0) {
                toReplace = 1;
            }
            // We know how many we are going to replace.  Let's build a list of candidates
            // This is a list of 0 to <n> of typo choices which is an index into the array of replacables
            // For as many replacements that we picked, we will be picking a random slot in this
            // array and then removing it.  Note that we don't bother to optimize the case where
            // we do them all since the algorithm will just end up picking them out in random order
            // but still go through them all
            const replChoices = Array.from({ length: replace.replaceables.length }, (_, index) => index);

            for (let i = 0; i < toReplace; i++) {
                // Pick a random slot 
                let randSlot = Math.trunc(Math.random() * replChoices.length)
                // Take the slot out of the running for the next round
                replChoices.splice(randSlot, 1);
                // Get the entry that we are going to replace
                const replChoice = replace.replaceables[randSlot]
                // Now we have to pick out of the entries
                let randSlotChoice = Math.trunc(Math.random() * replChoice.replacements.length)
                let newText = '<em>' + replChoice.replacements[randSlotChoice] + '</em>'
                // Carry over any punctuation from the string
                newText += replace.words[replChoice.word].punct
                // Also, if the first character of the original was uppercase, we want
                // to uppercase the first letter of the newText
                let firstc = replace.words[replChoice.word].full.charAt(0)
                if (firstc === firstc.toUpperCase()) {
                    newText = newText.charAt(0).toUpperCase() + newText.slice(1)
                }
                // We have what we want to generate, so put it in the output slot
                result[replChoice.word] = newText
                // And remove the slot from being a typo if we aren't going to the extreme on typos
                if (!doTypoReplacements) {
                    typoChoices[replChoice.word] = undefined
                }
                // Do the same for any double word replacements
                if (replChoice.slots === 2) {
                    result[replChoice.word + 1] = ''
                    if (!doTypoReplacements) {
                        typoChoices[replChoice.word + 1] = undefined
                    }
                }
            }
        }
        if (typos > 0) {
            // We need to figure out how many words we are replacing.
            // Even in the extreme case, we really don't want to touch more than 85% of the words in the phrase
            // We also need to eliminate all of the undefined entries which we already replaced
            typoChoices = typoChoices.filter((value): value is number => value !== undefined);

            let toTypo = Math.min(Math.round((typoChoices.length * typos * typoMaxPct / 100) + Math.random() - 0.5), Math.min(typoMaxPct * typoChoices.length))
            for (let i = 0; i < toTypo; i++) {
                // Pick a random slot 
                let randSlot = Math.trunc(Math.random() * typoChoices.length)
                // Take the slot out of the running for the next round
                typoChoices.splice(randSlot, 1);
                // Get the word that we are going to play with
                let word = replace.words[randSlot].base
                if (word.length < 2) {
                    continue;
                }
                // We have a choice of what to do with it.
                //  1) Swap the last two letters       i.e. the => teh, that => thta  70%
                let swapLastTwo = Math.random() > 0.70
                //  2) Remove duplicate letters        i.e. common => comon           50%
                const dupRegex = /([a-z])\1/
                let removeDup = dupRegex.test(word) && Math.random() > 0.50
                //  3) Duplicate L or M in the middle  i.e. melon => mellon           20%
                const lmRegex = /(..)([lm])(.)/
                let removeLM = lmRegex.test(word) && Math.random() > 0.20
                //  4) swap ie                         i.e. piece => peice            40%
                const ieRegex = /ie/
                let swapIE = ieRegex.test(word) && Math.random() > 0.40
                //  5) Swap the first two letters      i.e. the => hte                20%
                let swapFirstTwo = Math.random() > 0.20
                // TODO: Consider other options like
                //     join two words eliminating any spaces
                //     split a long word in half

                // If we have nothing then we want to at least do the first one
                if (!swapLastTwo && !removeDup && !removeLM && !swapIE && !swapFirstTwo) {
                    if (Math.random() > 0.80) {
                        swapLastTwo = true
                    } else {
                        swapFirstTwo = true
                    }
                }
                // Ok we have our options to choose from.  We need to pick at least one, but if we 
                // are at the extreme we may pick a second one 20% of the time
                let needed = (typos > 85) ? 2 : 1
                if (swapLastTwo) {
                    needed--
                    const last = word.length - 1;
                    // Swapped last two letters
                    word = word.substring(0, last - 1) + word.charAt(last) + word.charAt(last - 1);
                }
                if (needed && removeDup) {
                    needed--
                    word = word.replace(dupRegex, '$1')
                }
                if (needed && removeLM) {
                    needed--
                    word = word.replace(lmRegex, '$1$2$2$3')
                }
                if (needed && swapIE) {
                    needed--
                    word = word.replace(ieRegex, 'ei')
                }
                if (needed && swapFirstTwo) {
                    needed--
                    word = word.charAt(1) + word.charAt(0) + word.slice(2)
                }
                // Also, if the first character of the original was uppercase, we want
                // to uppercase the first letter of the newText
                let firstc = replace.words[randSlot].full.charAt(0)
                if (firstc === firstc.toUpperCase()) {
                    word = word.charAt(0).toUpperCase() + word.slice(1)
                }

                result[randSlot] = '<em>' + word + '</em>' + replace.words[randSlot].punct
            }
        }
        return result.join('');
    }
    /**
     * Generate all the potential misspellings and typos for a quote
     * @returns Nothing
     */
    public generateMisspell(): void {
        const wordrepl = parseInt($('#wordrepl').val() as string)
        const typos = parseInt($('#typos').val() as string)
        const used: BoolMap = {}
        let result = $('#misspellopts')

        if (wordrepl === 0 && typos === 0) {
            result.empty().append($('<p/>').text(`Both sliders are set to none, no alternate quotes can be generated`))
            return;

        }
        let hom = findHomonyms(this.state.cipherString)
        used[this.state.cipherString] = true;
        let toReplace = 0
        if (wordrepl > 0) {
            toReplace = Math.min(Math.round((hom.replaceables.length * wordrepl / 100) + Math.random() - 0.5), hom.replaceables.length)
        }
        result.empty()
        if (hom.replaceables.length === 0) {
            result.append($('<h4/>').text("Warning, no homonyms found in the quote text"))
        }
        let total = 0
        for (let i = 0; i < 25; i++) {
            const nextOut = this.makeOneMisspell(hom, wordrepl, typos);
            const cleanOut = nextOut.replace(/<\/?em>/g, "")

            let score = this.genScoreRangeAndTextForStr(cleanOut);
            if (used[nextOut] !== true) {
                used[nextOut] = true
                let useButton = $("<button/>", {
                    'data-text': cleanOut,
                    type: "button",
                    class: "rounded button use",
                }).html("Use");
                result.append($('<div/>')
                    .append(useButton)
                    .append($('<span/>', { class: "sscore" }).text(`Score: ${score.suggested} [${score.min}-${score.max}]`))
                    .append($('<span/>').html(nextOut))
                )
                total++
                if (total >= 10) {
                    break;
                }
            }
        }
        this.attachHandlers();
        // Since they already did it once, make the Generate button say Regenerate instead
        $('#mispgenbtn').text('Regenerate')
    }
    /**
     * See if they have the sliders off the zero spot so that we can actually generate something
     */
    public checkRepl(): void {
        const wordrepl = parseInt($('#wordrepl').val() as string)
        const typos = parseInt($('#typos').val() as string)
        if (wordrepl > 0 || typos > 0) {
            $(".mgen").removeAttr('disabled')
        } else {
            $(".mgen").attr('disabled', 'disabled')
        }
    }

    /**
     * Select a generated misspelled quote to replace the current quote
     * @param elem Element clicked on with string to use
     */
    public useQuote(elem: HTMLElement): void {
        const jqelem = $(elem)
        const text = jqelem.attr('data-text')
        // Give an undo state s
        this.markUndo(null)
        this.state.misspelled = true
        this.setCipherString(text)
        $('#MisspellDLG').foundation('close')
        this.updateOutput()
    }
    /**
     * Find useful offsets where a keyword could be placed for the current cipher
     * @param keyword Keyword to check.  It should be in uppercase
     * @returns An array of up to three offsets.  Note that a negative offset indicated one letter isn't mapped
     */
    public findKeywordOffsets(keyword: string): number[] {
        // k3 is simple.  We only want a short offset to keep it simple
        if (this.state.encodeType === 'k3') {
            return [1, 2, 3]
        }
        // K4 and Random aren't handled here since we really don't make a single keyword recommendation for them
        if (this.state.encodeType !== 'k1' && this.state.encodeType !== 'k2') {
            return undefined
        }
        const usage = this.findUsage(this.state.cipherString)
        const destAlphabet = this.getCharset()
        const sourceAlphabet = this.getSourceCharset()
        let wraps: number[] = []
        let nonwraps: number[] = []
        let perfectwraps: number[] = []
        let prefectnonwraps: number[] = []
        // For a K1 we just need to make sure that that all the letters in the keyword exist
        // in the plain text and that the mapping doesn't generate any letterr that map to themselves
        if (this.state.encodeType === 'k1') {
            // See if all the letters in the keyword are in the string
            for (let c of keyword) {
                if (usage[c] !== true) {
                    return undefined
                }
            }
            // Find a spot where this works.
            for (let i = 0; i < 26; i++) {
                let offset = (26 - keyword.length + i) % 26

                if (offset > 0) {
                    const repl = this.genKstring(keyword, offset, destAlphabet);
                    const check = this.checkReplacement(sourceAlphabet, repl, undefined, usage)
                    if (check !== 0) {
                        if (i < keyword.length) {
                            perfectwraps.push(offset)
                        } else {
                            prefectnonwraps.push(offset)
                        }
                    }
                }
            }
        } else { // if (this.state.encodeType === 'k2') 
            // K2 is the complicated case 
            for (let i = 0; i < 26; i++) {
                let offset = (26 - keyword.length + i) % 26

                if (offset > 0) {
                    const repl = this.genKstring(keyword, offset, sourceAlphabet);
                    const check = this.checkReplacement(repl, destAlphabet, keyword, usage)
                    if (check !== 0) {
                        if (i < keyword.length) {
                            if (check > 0) {
                                perfectwraps.push(offset)
                            } else {
                                wraps.push(-offset)
                            }
                        } else {
                            if (check > 0) {
                                prefectnonwraps.push(offset)
                            } else {
                                nonwraps.push(-offset)
                            }
                        }
                    }
                }
            }
        }
        // We have a set of options (possibly)
        if (perfectwraps.length + prefectnonwraps.length + wraps.length + nonwraps.length === 0) {
            return undefined
        }
        // We need to eliminate some of the entries
        // We prefer to have two of the wrap ones if possible.
        const result = this.chooseRandom(perfectwraps, 2)
        result.push(... this.chooseRandom(prefectnonwraps, 3 - result.length))
        if (result.length < 3) {
            result.push(... this.chooseRandom(wraps, 2))
            if (result.length < 3) {
                result.push(... this.chooseRandom(nonwraps, 3 - result.length))
            }
        }
        return result
    }
    /**
     * Update the GUI with a list of suggestions
     */
    public genKeywordSuggestions() {
        let output = $("#keywordss");
        output.empty();

        if (this.state.encodeType === 'k2') {
            output.append($(`<p/><b>NOTE:</b> For K2 alphabets, not all of the letters of the keyword will be mapped.
            Those with a single letter not mapped are shown as yellow buttons instead of blue.</p>`))
        }
        // Keep track of how many entries we find to present so that we don't put more than 10 on the dialog
        const found = this.searchForKeywords(10, (found: number, keyword: string): boolean => {

            // We have the keyword, let's see if this work
            let offsets = this.findKeywordOffsets(keyword)
            if (offsets === undefined) {
                return false;
            }
            let div = $('<div/>', { class: "kwchoice" });
            div.append($('<span/>').text(keyword));
            for (let offset of offsets) {
                let warnclass = ""
                if (offset < 0) {
                    offset = -offset
                    warnclass = " warning"
                }
                let useButton = $("<button/>", {
                    'data-text': keyword,
                    'data-offset': offset,
                    type: "button",
                    class: "rounded button kwset abbuttons" + warnclass,
                }).html(`Use Offset +${offset}`);
                div.append(useButton)

            }
            output.append(div);
            return true
        }, 6, 11);

        if (found === 0) {
            output.append($(`<p><b>WARNING:</b> Unable to find any keywords which work with the plain text of this cipher.</p>`))
            if (this.state.cipherString === "") {
                output.append($(`<p>Please enter something into the Plain Text to be able to generate keywords.</p>`))
            }
        }
        this.attachHandlers()
    }
    /**
     * Set up all the HTML DOM elements so that they invoke the right functions
     */
    public attachHandlers(): void {
        super.attachHandlers();
        $('#patristocrat-suggest-hint')
            .off('click')
            .on('click', () => {
                this.showPatristocratHints();
            });
        $('#patristocrat-hint-options')
            .off('click', '.patristocrat-hint-use')
            .on('click', '.patristocrat-hint-use', (event) => {
                this.markUndo(null);
                this.setHint((event.currentTarget as HTMLButtonElement).value);
                this.setUseHint(true);
                $('#patristocrat-hint-dialog').foundation('close');
                this.updateOutput();
            });
        $('#offset2')
            .off('input')
            .on('input', (e) => {
                const offset2 = Number($(e.target).val());
                if (offset2 !== this.state.offset2) {
                    this.markUndo(null);
                    if (this.setOffset2(offset2)) {
                        this.updateOutput();
                    }
                }
            });
        $('#keyword2')
            .off('input')
            .on('input', (e) => {
                const keyword2 = $(e.target).val() as string;
                if (keyword2 !== this.state.keyword2) {
                    this.markUndo('keyword2');
                    if (this.setKeyword2(keyword2)) {
                        this.updateOutput();
                    }
                }
            });
        $('#translated')
            .off('input')
            .on('input', (e) => {
                const translation = $(e.target).val() as string;
                if (translation !== this.state.translation) {
                    this.markUndo('translation');
                    if (this.setTranslation(translation)) {
                        this.updateOutput();
                    }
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
        $('#genkeyword')
            .off('click')
            .on('click', () => {
                this.suggestKeyword()
            });
        $('#misspell')
            .off('click')
            .on('click', (e) => {
                this.genMisspell()
            })
        $('#wordrepl_base,#typos_base')
            .off('changed.zf.slider moved.zf.slider')
            .on('changed.zf.slider moved.zf.slider', (e) => {
                this.checkRepl();
            });
        $('.mgen')
            .off('click')
            .on('click', (e) => {
                this.generateMisspell();
            });
        $('.use')
            .off('click')
            .on('click', (e) => {
                this.useQuote(e.target);
            })
        $('#usehint')
            .off('click')
            .on('click', (e) => {
                let isChecked = $(e.target).is(':checked');
                this.markUndo('usehint');
                this.setUseHint(isChecked);
                this.updateOutput();
            });
        $('#validatekey')
            .off('click')
            .on('click', (e) => {
                this.validateSpecialKeyword();
            });
    }
}
