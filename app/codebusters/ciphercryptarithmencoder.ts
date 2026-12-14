import { BoolMap, cloneObject, makeCallout, makeFilledArray, NumberMap, StringMap, setCharAt } from '../common/ciphercommon';
import {
    IState,
    ITestType,
    toolMode,
    ITestQuestionFields,
    IScoreInformation,
} from '../common/cipherhandler';
import { ICipherType } from '../common/ciphertypes';
import {
    buildCubeRootProblemString,
    buildDivisionProblemString,
    buildFormulaSet,
    buildLegal,
    buildMultiplicationProblemString,
    buildSquareRootProblemString,
    cryptarithmForumlaItem,
    cryptarithmParsed,
    cryptarithmResult,
    cryptarithmSearchTracker,
    cryptarithmSumandSearch,
    difficulty_conv,
    filterLegal,
    legalMap,
    parseCryptarithm,
    solveCryptarithm,
    tryFormulaLevel,
} from '../common/cryptarithm';
import { JTButtonItem, JTButtonGroup } from '../common/jtbuttongroup';
import { JTFDialog } from '../common/jtfdialog';
import { JTFLabeledInput } from '../common/jtflabeledinput';
import { JTRadioButton, JTRadioButtonSet } from '../common/jtradiobutton';
import { JTTable } from '../common/jttable';
import { CipherEncoder, IEncoderState, suggestedData } from './cipherencoder';

interface ICryptarithmState extends IEncoderState {
    /** Problem */
    problem: string;
    /** Mapping of letters to values */
    mapping: NumberMap;
    /** The mapping is valid for the formula */
    validmapping: boolean;
    /** The solution text */
    soltext: string;
    /** Difficulty */
    difficulty: number;
}

type ITemplateType = 'add' | 'mul' | 'div' | 'root';
/** The numeric layout problem kinds (multiplication/division/roots) */
type numericKindId = 'mul' | 'div' | 'sqrt' | 'cbrt';

interface ITemplate {
    type: ITemplateType,
    template: string,
}
/**
 * This tracks where we are in the iread.it style operand word search so we
 * can take breaks and let the UI update.  The search runs an odometer over
 * every digit assignment of the operand letters, tallying the word list
 * words which match the result of each assignment.
 */
interface numericSearchState {
    startTime: number           // Time that we started for tracking performance
    op: numericKindId           // Operator being searched
    w1: string                  // First operand word
    w2: string                  // Second operand word ('' for the root searches)
    letters: string[]           // Distinct letters of the operand words
    choice: number[]            // Digit currently assigned to each letter (-1 for none)
    depth: number               // Letter currently being advanced
    used: boolean[]             // Digits currently taken
    digitOf: NumberMap          // Current letter to digit assignment
    nonzero: BoolMap            // Letters which can't be zero (leading letters)
    leaves: number              // Number of complete assignments processed
    tally: { [index: string]: { count: number, mapping: NumberMap } }  // Result word solution counts
    remainder: boolean          // Searching for problems with a nonzero remainder (÷, √ and ∛)
    candidates: { z: string, mapping: NumberMap }[]  // Random sample of remainder problem candidates
    candidateCount: number      // Number of remainder candidates seen (for the random sample)
}
/**
 * This template identifies what a parsed string would execute as
 */
interface parsedTemplate {
    type: ITemplateType;
    symbols: number;
    uses: number[][];
    replaces: string;
}
/**
 * These are execution templates.  They are the reverse of the parsedTemplate
 * to allow us to take advantage of only checking once for the formulas
 * A+B=C and C=A-B
 */
interface execTemplate {
    type: ITemplateType;
    symbols: number;
    uses: number[];
    replaces: string;
    formulas: string[];
}
/**
 * This tracks where we are searching so that we can take breaks and
 * allow the UI to update
 */
interface searchState {
    startTime: number           // Time that we started for tracking performance
    depth: number               // Current search depth
    maxdepth: number            // Maximum depth to search to
    found: number               // Number of cryptarithms found
    basemask: number[]          // Combined array of unique letters for the depth
    index: number[]             // Current index for the depth
    start: number[]             // Starting index for the depth
    limit: number[]             // Limit index for the depth
    templates: execTemplate[]   // Templates to process
}

/**
 * CipherCryptarithmEncoder implements the Cryptarithm methods
 */
export class CipherCryptarithmEncoder extends CipherEncoder {
    public activeToolMode: toolMode = toolMode.codebusters;
    public guidanceURL = 'TestGuidance.html#Cryptarithm';
    public cipherName = 'Cryptarithm'

    public lettermask: { [index: string]: number } = {
        'A': 1 << 0,
        'B': 1 << 1,
        'C': 1 << 2,
        'D': 1 << 3,
        'E': 1 << 4,
        'F': 1 << 5,
        'G': 1 << 6,
        'H': 1 << 7,
        'I': 1 << 8,
        'J': 1 << 9,
        'K': 1 << 10,
        'L': 1 << 11,
        'M': 1 << 12,
        'N': 1 << 13,
        'O': 1 << 14,
        'P': 1 << 15,
        'Q': 1 << 16,
        'R': 1 << 17,
        'S': 1 << 18,
        'T': 1 << 19,
        'U': 1 << 20,
        'V': 1 << 21,
        'W': 1 << 22,
        'X': 1 << 23,
        'Y': 1 << 24,
        'Z': 1 << 25,
    }

    public templates: ITemplate[] = [
        { type: 'add', template: "A+B=C" },
        { type: 'add', template: "A+B+C=D" },
        { type: 'add', template: "A+B+B=C" },
        { type: 'add', template: "A+A=B" },
        { type: 'add', template: "C-B=A" },
        { type: 'add', template: "D-A-B=C" },
        { type: 'add', template: "C-A-A=B" },
        // // { type: 'add', template: "A+B=C; D+E=F" },  // TODO: Need to support multiple operations
        // { type: 'add', template: "A+B=C; D-E=F" },  // TODO: Need to support multiple operations
    ]
    // For now we pre-define the parsed templates.  Eventually we need to write code
    // that takes the string and parses it into the correponding template
    public parsedTemplates: { [index: string]: parsedTemplate } = {
        "A+B=C": { type: 'add', symbols: 3, uses: [[0, 1]], replaces: "ABC" },
        "A+B+C=D": { type: 'add', symbols: 4, uses: [[0, 1, 2]], replaces: "ABCD" },
        "A+B+B=C": { type: 'add', symbols: 3, uses: [[0, 1, 1], [1, 0, 0]], replaces: "ABBC" },
        "A+A=B": { type: 'add', symbols: 2, uses: [[0, 0]], replaces: "AAB" },
        "C-B=A": { type: 'add', symbols: 3, uses: [[0, 1]], replaces: "BAC" },
        "D-A-B=C": { type: 'add', symbols: 4, uses: [[0, 1, 2]], replaces: "ABCD" },
        "C-A-A=B": { type: 'add', symbols: 3, uses: [[1, 1, 0], [0, 0, 1]], replaces: "AABC" },
    }

    public validTests: ITestType[] = [
        ITestType.None,
        ITestType.cregional,
        ITestType.cstate,
        ITestType.bregional,
        ITestType.bstate,
    ];

    public defaultstate: ICryptarithmState = {
        /** The type of operation */
        operation: 'decode' /** a value */,
        problem: '',
        cipherString: '' /** The type of cipher we are doing */,
        soltext: '', /**  */
        cipherType: ICipherType.Cryptarithm /** The first clicked number in the solution */,
        replacement: {},
        mapping: {},
        validmapping: false,
        difficulty: undefined,
    };

    /** Keywords for generating the problem */
    public wordlist: string[] = [];
    public wordlistmask: number[] = []

    public base = 10;
    public generatemode = false;
    public doingSearch = false;
    /** Limit of problems to output for a numeric search so we don't flood the list */
    public readonly numericFoundCap = 40;
    /** Operand words entered for the numeric (multiplication/division/root) search */
    public numword1 = '';
    public numword2 = '';
    /** Operator selected for the numeric search */
    public numop: numericKindId = 'mul';
    public numremainder = false;
    public readonly numericCandidateCap = 3000;
    public readonly numericRemainderSamples = 100;
    /** Which generator is shown: false for +/-, true for the * / √ one */
    public numericGenMode = false;
    private searchTimer: NodeJS.Timeout = undefined;
    /** Tracker for the general solution search (backtrack count and solution mapping) */
    private searchTracker: cryptarithmSearchTracker = undefined;
    public state: ICryptarithmState = cloneObject(this.defaultstate) as ICryptarithmState;

    public stopSearchButton: JTButtonItem = {
        title: 'Stop Searching',
        id: 'stopsearch',
        color: 'alert',
        disabled: true
    };

    public doCipherButton: JTButtonItem = {
        title: 'Back to Current Cipher',
        id: 'docipher',
        color: 'primary',
    };
    public relatedWordsButton: JTButtonItem = {
        title: 'Related Words',
        id: 'related',
        color: 'primary',
        target: 'related',
        href: 'https://relatedwords.org/'
    };

    public problemButtons: JTButtonItem[] = [
        this.stopSearchButton,
        this.relatedWordsButton,
        this.doCipherButton,
        // this.guidanceButton,
    ];

    /* We have identified a complete solution */
    public completeSolution = false;
    /**
     * Make a copy of the current state
     */
    public save(): IState {
        // We need a deep copy of the save state
        const savestate = cloneObject(this.state) as IState;
        return savestate;
    }
    /**
     * getInteractiveTemplate creates the answer template for synchronization of
     * the realtime answers when the test is being given.
     * @returns Template of question fields to be filled in at runtime.
     */
    public getInteractiveTemplate(): ITestQuestionFields {
        const result: ITestQuestionFields = {
            // Cryptarithm must keep the array approach because we allow multiple
            // characters in each cell
            answer: makeFilledArray(this.state.cipherString.length, ''),
            notes: '',
        };
        return result;
    }
    /**
     * Restore the state from either a saved file or a previous undo record
     * @param data Saved state to restore
     */
    public restore(data: ICryptarithmState, suppressOutput = false): void {
        this.state = cloneObject(this.defaultstate) as ICryptarithmState;
        this.copyState(this.state, data);
        this.state.operation = "decode";
        if (!suppressOutput) {
            this.setUIDefaults();
            this.updateOutput();
        }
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
        return result;
    }
    /**
     * freeMistakes returns the number of mistakes that can be made
     * @returns Number of mistakes allowed before points are deducted from the answer
     */
    public freeMistakes(): number {
        return 0;
    }
    /**
      * Generate the recommended score and score ranges for a cipher
      * @returns Computed score ranges for the cipher and text description
      */
    public genScoreRangeAndText(): suggestedData {
        let text = ''
        let suggested = 250;

        const soldata = this.analyzeQuote(this.state.soltext)

        if (this.state.difficulty !== undefined) {
            suggested = 100 + (this.state.difficulty * 50)
        }
        const min = Math.max(suggested - 50, 0)
        const max = suggested + 50
        suggested += Math.round(50 * Math.random()) - 25;

        if (soldata.len < 6) {
            text = `<p><b>WARNING:</b> <em>There are only ${soldata.len} characters in the solution, we recommend at least 6 characters</em></p>`
        }
        if (soldata.unique < 4) {
            text = `<p><b>WARNING:</b> <em>There are only ${soldata.unique} unique characters in the solution, we recommend at least 4 unique characters</em></p>`
        }
        text += `<p>There are ${soldata.len} characters in the solution, ${soldata.unique} of which are unique.
             We suggest you try a score of ${suggested} (From a range of ${min} to ${max})</p>`

        return { suggested: suggested, min: min, max: max, text: text }
    }
    /**
     * Updates the stored state cipher string
     * @param cipherString Cipher string to set
     */
    public setCipherString(cipherString: string): boolean {
        let changed = super.setCipherString(cipherString);
        if (changed) {
            this.state.validmapping = false;
            this.state.difficulty = undefined;
        }
        return changed;
    }
    public genMask(word: string): number {
        let result = 0
        for (let c of word.toUpperCase()) {
            const val = this.lettermask[c]
            if (val !== undefined) {
                result |= val
            }
        }
        return result
    }
    /**
     * Update the list of words to search for
     * @param wordlist List of words to set
     * @returns true if the wordlist has changed
     */
    public setWordlist(wordlist: string[]): boolean {
        let changed = false;
        if (wordlist.join(' ') !== this.wordlist.join(' ')) {
            this.wordlist = [];
            this.wordlistmask = [];
            // We also need to go through and set the unique values
            for (let word of wordlist) {
                let cleaned = this.minimizeString(word)
                if (!this.wordlist.includes(cleaned)) {
                    this.wordlist.push(cleaned)
                    this.wordlistmask.push(this.genMask(cleaned))
                }
            }
            changed = true;
        }
        return changed;
    }
    /**
     * Update the list of words to search for
     * @param wordlist List of words to set
     * @returns true if the wordlist has changed
     */
    public setSoltext(soltext: string): boolean {
        let changed = false;
        if (soltext !== this.state.soltext) {
            this.state.soltext = soltext;
            changed = true;
        }
        return changed;
    }
    /**
     * Update the output based on current state settings.  This propagates
     * All values to the UI
     */
    public updateOutput(): void {
        super.updateOutput();
        $('#wordlist').val(this.wordlist.join('\n'))
        $('#soltext').val(this.state.soltext);
        $('#numword1').val(this.numword1);
        $('#numword2').val(this.numword2);
        $('#numop').val(this.numop);
        $('#numrem').prop('checked', this.numremainder);
        this.showNumericOpFields();

        this.showMapping(false);

        this.validateQuestion();
        if (this.generatemode) {
            $('.probwork').show()
            $('.cipherwork').hide()
            // Show only the generator (+/- or */√) selected on the top bar
            if (this.numericGenMode) {
                $('.addsubwork').hide()
                $('.numericwork').show()
            } else {
                $('.addsubwork').show()
                $('.numericwork').hide()
            }
            JTRadioButtonSet('genoptype', this.numericGenMode ? 'numeric' : 'addsub')
        } else {
            $('.probwork').hide()
            $('.cipherwork').show()

        }
        this.checkDuplicateKeys();
        this.attachHandlers();
    }
    public setQuestionText(question: string): void {
        super.setQuestionText(question);
        this.validateQuestion();
        this.attachHandlers();
    }
    public findQuestionMatch(questionText, pt, ct, pos): boolean {
        const rep = new RegExp('\\b' + pt + '\\b');
        // If the plain text is not mentioned in the question, then they have
        // a problem to fix.
        if (questionText.match(rep) === null) {
            return false;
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
            pos === ptstring.length - 2 &&
            (questionText.indexOf('END') >= 0 ||
                questionText.indexOf('FINAL') >= 0 ||
                questionText.indexOf('LAST') >= 0)
        ) {
            return true;
        }

        // If the crib is at the end, look for something in the
        // question that says something like "Ends with XX" or
        // XX can be found at the end
        if (
            pos === ptstring.length - 2 &&
            (questionText.indexOf('2') >= 0 ||
                questionText.indexOf('2ND') >= 0 ||
                questionText.indexOf('SECOND') >= 0)
        ) {
            return true;
        }

        const rec = new RegExp('\\b' + ct + '\\b');
        if (questionText.match(rec) !== null) {
            return true;
        }
        return false;
    }
    /**
     * Get the values which are mapped to by the solution text
     * @returns string Numbers for solution values
     */
    public getSolValues(): string {
        let result = ""
        let lastc = ' '
        if (this.state.validmapping && this.state.soltext !== '') {
            for (let c of this.state.soltext.toUpperCase()) {
                let v = this.state.mapping[c]
                if (v !== undefined) {
                    result += v
                    lastc = 'X'
                } else {
                    if (c === ' ' && lastc !== ' ') {
                        result += c
                    }
                    lastc = c
                }
            }
        }
        return result.trim();
    }
    /**
     * Check for any errors we can find in the question
     */
    public validateQuestion(): void {
        super.validateQuestion();
        let msg = '';
        let sampleLink: JQuery<HTMLElement> = undefined;
        const questionText = this.state.question.toUpperCase();
        const solValues = this.getSolValues()
        if (!questionText.match(solValues)) {
            msg += "The Question Text doesn't mention the values to be solved for.";

        }
        if (msg !== '') {
            sampleLink = $('<a/>', { class: 'sampq' }).text(' Show suggested Question Text');
        }

        this.setErrorMsg(msg, 'vq', sampleLink);
    }
    /**
     * Suggest question text for a cryptarithm.  A cryptarithm is a math problem
     * with letters standing in for digits rather than an encoded quote, so this
     * does not use the general quote templates.
     *
     * IMPORTANT NOTE:  Once these templates are in use, do not change their wording
     * or punctuation, otherwise a question already used on a test won't be recognized.
     * @returns whether qOptions was modified
     */
    public addQuestionOptions(qOptions: string[], langtext: string, hinttext: string, fixedName: string, operationtext: string, operationtext2: string, cipherAorAn: string, warnlevel: string): boolean {
        const solValues = this.getSolValues()
        operationtext = ` What do the values ${this.genMonoText(solValues)} decode to?`;

        // Collect the question text already used on other questions
        const usedQuestions: string[] = [];
        for (const entry of this.getOtherTestQuestions()) {
            usedQuestions.push(this.getFileEntry(entry).question);
        }
        const values: Record<string, string> = {
            'fixedName': fixedName,
            'operationtext': operationtext,
            'solvalues': this.genMonoText(solValues),
        };

        const plainTemplates = [
            'Solve this ${fixedName}.${operationtext}',
            'Solve this ${fixedName} for the values ${solvalues}.',
            'Solve the ${fixedName} below.${operationtext}',
            'Solve the following ${fixedName} to decode the values ${solvalues}.',
        ];
        for (const questionTemplate of plainTemplates) {
            if (!this.isQuestionUsed(usedQuestions, questionTemplate)) {
                const question = this.fillTemplate(questionTemplate, values);
                qOptions.push(question);
                this.plainQuestionOptions.push(question);
            }
        }

        const questionTemplates = [
            'A math worksheet was found with this ${fixedName} on it.${operationtext}',
            'Someone left this ${fixedName} on the whiteboard.${operationtext}',
            'Your calculator display glitched and showed this ${fixedName}.${operationtext}',
            'The math club hid the answer to their latest challenge in this ${fixedName}.${operationtext}',
            'A substitute teacher left this ${fixedName} on the board for the class to solve.${operationtext}',
            'Scribbled on the back of a receipt, you find this ${fixedName}.${operationtext}',
            'While cleaning out a lab drawer, you find a scrap of paper with this ${fixedName} on it.${operationtext}',
            'The puzzle corner of the school newspaper features this ${fixedName}.${operationtext}',
            'A robot math tutor locked its answer key behind this ${fixedName}.${operationtext}',
            'Your lab partner sent you this ${fixedName} as a challenge.${operationtext}',
            'The combination to the science club safe is hidden in this ${fixedName}.${operationtext}',
        ];
        for (const questionTemplate of questionTemplates) {
            if (!this.isQuestionUsed(usedQuestions, questionTemplate)) {
                qOptions.push(this.fillTemplate(questionTemplate, values));
            }
        }
        return true;
    }
    /**
     * Initializes the encoder.
     * We don't want to show the reverse replacement since we are doing an encode
     */
    public init(lang: string): void {
        super.init(lang);
        this.ShowRevReplace = false;
    }
    public buildReplacement(msg: string, maxEncodeWidth: number): string[][] {
        const result: string[][] = [];
        let message = '';
        let cipher = '';
        const msgLength = msg.length;
        let lastSplit = -1;
        const msgstr = msg.toUpperCase();

        for (let i = 0; i < msgLength; i++) {
            const messageChar = msgstr.substring(i, i + 1);
            let cipherChar = '';
            if (this.isValidChar(messageChar)) {
                message += messageChar;
                cipherChar = messageChar;
                cipher += cipherChar;
            } else {
                message += messageChar;
                cipher += messageChar;
                lastSplit = cipher.length;
                continue;
            }
            if (message.length >= maxEncodeWidth) {
                if (lastSplit === -1) {
                    result.push([cipher, message]);
                    message = '';
                    cipher = '';
                    lastSplit = -1;
                } else {
                    const messagePart = message.substr(0, lastSplit);
                    const cipherPart = cipher.substr(0, lastSplit);
                    message = message.substr(lastSplit);
                    cipher = cipher.substr(lastSplit);
                    result.push([cipherPart, messagePart]);
                }
            }
        }
        if (message.length > 0) {
            result.push([cipher, message]);
        }
        return result;
    }
    public genCmdButtons(): JQuery<HTMLElement> {
        return $('<div/>', { class: 'cipherwork' }).append(super.genCmdButtons())
    }

    /**
     * Using the currently selected replacement set, encodes a string
     * This breaks it up into lines of maxEncodeWidth characters or less so that
     * it can be easily pasted into the text.  This returns the result
     * as the HTML to be displayed
     */
    public build(): JQuery<HTMLElement> {
        let parsed = parseCryptarithm(this.state.cipherString, this.base);
        return this.buildSolver(parsed, true)
    }


    /**
     * Generate the score of an answered cipher
     * @param answer - the array of characters from the interactive test.
     */
    public genScore(answer: string[]): IScoreInformation {
        let cipherindex = 1;
        const strings = this.buildReplacement(this.state.cipherString, 9999);
        let solution: string[] = [];
        for (const strset of strings) {
            solution = solution.concat(strset[cipherindex].split(''));
        }
        //TODO: should we need to do this or should it be done on data entry?
        const upperAnswer: string[] = [];
        for (let i = 0; i < answer.length; i++) {
            upperAnswer[i] = answer[i].toUpperCase();
        }

        return this.calculateScore(solution, upperAnswer, this.state.points);
    }

    /**
     * Generate the HTML to display the answer for a cipher
     */
    public genAnswer(testType: ITestType): JQuery<HTMLElement> {
        let parsed = parseCryptarithm(this.state.cipherString, this.base);
        return this.buildSolver(parsed, true)
    }
    /**
     * Generate the HTML to display the interactive form of the cipher.
     * @param qnum Question number.  -1 indicates a timed question
     * @param testType Type of test
     */
    public genInteractive(qnum: number, testType: ITestType): JQuery<HTMLElement> {
        const qnumdisp = String(qnum + 1);
        const result = $('<div/>', { id: 'Q' + qnumdisp });
        let plainindex = 0;
        const strings = this.buildReplacement(this.state.cipherString, 40);
        result.append(
            this.genInteractiveCipherTable(strings, plainindex, qnum, 'Cryptarithmint', false)
        );

        result.append($('<textarea/>', { id: 'in' + qnumdisp, class: 'intnote' }));
        return result;
    }
    /**
     * Generate the HTML to display the question for a cipher
     */
    public genQuestion(testType: ITestType): JQuery<HTMLElement> {
        let parsed = parseCryptarithm(this.state.cipherString, this.base);
        return this.buildSolver(parsed, false)
    }
    /**
     * Generate HTML showing the current decoding progress
     */
    public genDecodeProgress(msg: string, letters: string): JQuery<HTMLElement> {
        let i;
        let message = '';
        const msgLength = msg.length;

        const table = $('<table/>').addClass('tfreq');
        const tableBody = $('<tbody/>');
        const messageRow = $('<tr/>');
        const cipherRow = $('<tr/>');

        // Assume that these letters complete the solution
        this.completeSolution = true;

        for (i = 0; i < msgLength; i++) {
            const messageChar = msg.substring(i, i + 1).toUpperCase();
            let cipherChar = '';
            if (this.isValidChar(messageChar)) {
                message += messageChar;
                cipherChar = this.state.replacement[messageChar];
            } else {
                message += messageChar;
                continue;
            }

            if (letters.indexOf(messageChar) !== -1) {
                messageRow.append(
                    $('<td/>')
                        .addClass('TOANSWER')
                        .text(messageChar)
                );
            } else {
                // Alas one of the letters is unresolved, to the solution is not complete
                messageRow.append(
                    $('<td/>')
                        .addClass('TOANSWER')
                        .text(' ')
                );
                this.completeSolution = false;
            }
            cipherRow.append(
                $('<td/>')
                    .addClass('TOSOLVE')
                    .text(cipherChar)
            );
        }
        if (message.length > 0) {
            tableBody.append(cipherRow);
            tableBody.append(messageRow);
        }
        table.append(tableBody);

        return table;
    }
    /**
     * Display the steps on how to solve the cipher.
     */
    public genSolution(testType: ITestType): JQuery<HTMLElement> {
        return this.genDecodeSolution();
    }

    public genDecodeSolution(): JQuery<HTMLElement> {
        const result = $('<div/>', { id: 'solution' });
        /* notes:
        this.state.mapping['T'] = 2, etc - index is letter, output is corresponding correct #
        .soltext - the one/two words that you are trying to find by decoding numbers
        .cipherString - the equation with letters you are given - ANGER+ALONG=INTUIT
        problem types:
        A+B=C
        A+B+C=D
        A+B+B=C
        A+A=B
        C-B=A
        D-A-B=C
        C-A-A=B
        */
        // PLANNED METHOD FOR SOLVING DIFF TYPES:
        // make all problem types into addition: D-A-B=C can become C+A+B=D

        const knownNumbers: NumberMap = {};
        const alphab = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
        const operators = '+-=';
        const problem = this.state.cipherString.toUpperCase();
        let letterList = '';
        let possibilityArr = [10][10];
        // possibilityArr[0][3] checks whether letterList index 0 (ex: A) can be the number 3
        // will give either -1, 0, or 1, where 0 is unknown, -1 is impossible, 1 is confirmed
        let brokenFormula = {};
        let currWord = 0;
        brokenFormula[0] = '';
        for (let i = 0; i < problem.length; i++) {
            // fills out letter list and fills out knownNumbers with -1's - we don't know what any of the letters correspond to so we can't give 0-9
            if (problem.substring(i, i + 1) == undefined && alphab.includes(problem.substring(i, i + 1))) {
                knownNumbers[problem.substring(i, i + 1)] = -1;
                letterList += problem.substring(i, i + 1)
            }
            if (alphab.includes(problem.substring(i, i + 1))) {
                brokenFormula[currWord] += problem.substring(i, i + 1);
            }
            if (operators.includes(problem.substring(i, i + 1))) {
                currWord++;
                brokenFormula[currWord] = problem.substring(i, i + 1);
                currWord++;
                brokenFormula[currWord] = '';
            }
        }
        // console.log(brokenFormula);
        return result;

    }
    // /**
    //      * Display the steps on how to solve the cipher.
    //      */
    // public genSolution(testType: ITestType): JQuery<HTMLElement> {
    //     const result = $('<div/>');
    //     let msg = '';
    //     if (this.state.cipherString === '') {
    //         this.setErrorMsg(msg, 'polgs');
    //         return result;
    //     }
    //     const strings = this.makeReplacement(this.state.cipherString, this.maxEncodeWidth);
    //     const knownmap: StringMap = {};

    //     // Make a copy and remove the slash word separator
    //     const hintStrings = strings.map(array => array.slice());
    //     for (let hintString of hintStrings) {
    //         hintString[ptindex] = hintString[ptindex].replace(new RegExp('/', 'g'), ' ');
    //     }

    //     const hint = this.checkHintCrib(testType, result, hintStrings);
    //     if (hint === undefined) {
    //         return result;
    //     }

    //     // Assume we don't know what anything is
    //     for (const c of this.encodecharset) {
    //         knownmap[c] = 'XXX';
    //         this.trialLetters[c] = undefined;
    //     }
    //     this.mentionedLetters.clear();

    //     for (const c of hint) {
    //         let i = this.keywordMap.indexOf(c);
    //         if (i > -1) {
    //             knownmap[c] = this.morseReplaces[i];
    //         }
    //     }

    //     let known = 0;
    //     for (let s in this.mappingSolution) {
    //         if (s !== '') {
    //             known += 1;
    //         }
    //     }

    //     known = 0;
    //     for (const m of this.encodecharset) {
    //         if (knownmap[m] !== 'XXX') {
    //             known += 1;
    //         }
    //     }
    //     let mappedLetters = this.updatePossibilitiesMapFromKnown(knownmap);
    //     let roughKeywordLength = this.scanAndFillContinuous(result, mappedLetters[1], knownmap);

    //     this.reconcilePossibilitiesMap(knownmap);

    //     // This is just for displaying what we know...
    //     // this.genKnownTable(result, knownmap); --> generateFractionatedTable() is superior to genKnownTable()
    //     let workingTable = this.generateFractionatedTable(true, knownmap, 'ansblock');
    //     result.append(workingTable);

    //     let possibilitiesTable = this.generatePossibilitiesTable(true, this.possibilitiesMap, 'ansblock');
    //     // recalculates based on what is 'known' (in the knownmap).
    //     let working = this.genKnownMapping(strings, knownmap);

    //     result.append('We can approximate the keyword length to be around ' + roughKeywordLength + '.\n');
    //     result.append('Based on what is known from the replacement table, the remaining possible mappings are:');
    //     result.append(possibilitiesTable);
    //     this.reconcileKnownMap(knownmap);

    //     result.append('Based on that information we can map the cipher text to:');
    //     // recalculates based on what is 'known' (in the knownmap).
    //     working = this.genKnownMapping(strings, knownmap);
    //     // displays the (partial) solution we know so far.
    //     this.genMapping(result, working);

    //     if (!this.hasUnknowns(result, knownmap, working)) {
    //         result.append(
    //             'Which means that the hint has provide all of the' +
    //             ' cipher digit mapping and there is no work to solve it'
    //         );
    //     } else {
    //         let limit = this.SOLUTION_ITERATIONS;
    //         // Reset the guesses map with tracks how much you have to guess.
    //         this.guessLetters.clear();
    //         while (limit > 0) {

    //             /*if (this.cleanAndCheckSpans(result, knownmap, working)) {
    //                 console.log('Checked spans...');
    //             } else*/ if (this.findIsolatedMorseBlankBefore3(result, knownmap, working)) {
    //                 //console.log('Found: findIsolatedMorseBlankBefore3');
    //             } else if (this.findIsolatedMorseBlankBefore2(result, knownmap, working)) {
    //                 //console.log('Found: exploreStandaloneLetter');
    //             } else if (this.findIsolatedMorseBlankAfter3(result, knownmap, working)) {
    //                 //console.log('Found: findIsolatedMorseBlankBefore2');
    //             } else if (this.findIsolatedMorseBlankAfter2(result, knownmap, working)) {
    //                 //console.log('Found: findIsolatedMorseBlankAfter2');
    //             } else if (this.singleLetterTrialAndError(result, knownmap, working)) {
    //                 //     console.log('Found: exploreStandaloneLetter');
    //                 // } else if (this.eliminateInvalidSequences(result, knownmap, working)) {
    //                 //     console.log('Found: findIsolatedMorseBlankAfter');
    //             } else if (this.takeAGuess(result, knownmap, working)) {
    //                 //
    //                 // console.log('Found: findIsolatedMorseBlankAfter2');
    //             } else if (this.deducedLettersInSlots(result, knownmap, working)) {
    //                 //
    //                 // console.log('Found: deducedLettersInSlots');
    //             } else {
    //                 // Nothing more that we can do..
    //                 result.append(
    //                     $('<h4.>').text(
    //                         `There are no more automated solving techniques, 
    //                          it is recommended to modify the crib text to provide additional 
    //                          information to the automated solver and also the students solving the problem. 
    //                          Please feel free to submit an issue with the example so we can improve the solver.`
    //                     )
    //                 );
    //                 limit = 0;
    //                 msg = 'Automated solver is unable to find an automatic solution.';
    //                 // Used for debug...
    //                 // this.dumpPossibilitiesMap();
    //                 break;
    //             }
    //             // need string of all unknowns letters
    //             let ul = "";
    //             for (let p = 0; p < this.possibilitiesMap.length; p++) {
    //                 if (this.possibilitiesMap[p].length > 1) {
    //                     ul += this.encodecharset[p];
    //                 }
    //             }
    //             mappedLetters = this.updatePossibilitiesMapFromKnown(knownmap);
    //             this.scanAndFillContinuous(result, mappedLetters[1], knownmap);
    //             this.reconcileKnownMap(knownmap);

    //             working = this.genKnownMapping(strings, knownmap);
    //             // helps with debug
    //             //workingTable = this.generateFractionatedTable(true, knownmap, '');
    //             //result.append(workingTable);
    //             result.append('The updated table containing possible mappings is:');
    //             result.append(this.generatePossibilitiesTable(true, this.possibilitiesMap, 'ansblock'))
    //             result.append('Based on that information we can map the cipher text as:');
    //             this.genMapping(result, working);

    //             if (this.hasUnknowns(result, knownmap, working)) {
    //                 limit--;
    //                 this.solutionLoops = this.SOLUTION_ITERATIONS - limit;
    //                 this.solutionUnknowns = this.getUnkownsCount(knownmap, working);
    //             } else {
    //                 let answer = '';
    //                 for (const strset of working) {
    //                     answer += strset[ptindex].replace(/ /g, '').replace(/\//g, ' ');
    //                 }
    //                 result.append(
    //                     $('<h4/>').text(
    //                         'Now that we have mapped all the ciphertext characters, the decoded morse code is the answer:'
    //                     )
    //                 );
    //                 result.append(
    //                     $('<div/>', {
    //                         class: 'TOANSWER',
    //                     }).text(answer)
    //                 );
    //                 if (mappedLetters[0].length > 0) {
    //                     result.append($('<p/>').text(`There ${mappedLetters[0].length > 1 ? `are ${mappedLetters[0].length} letters that are ` :
    //                         `is 1 letter that is `} not mapped because they are not used in the ciphertext, so a definitive mapping can not be determined.`)
    //                     );
    //                 }
    //                 this.solutionUnknowns = 0;
    //                 limit = 0;
    //             }
    //         }
    //     }
    //     this.setErrorMsg(msg, 'polgs');
    //     return result;
    // }


    /**
     * Generate the potential list of problem styles
     */
    public genProblemStyleList(): JQuery<HTMLElement> {
        let result = $('<div/>', { class: 'cell small-6 medium-9 large-9' })
        result.append($('<div/>', { class: 'toptitle' }).text('Problem Style'))
        result.append(
            $('<div/>', { class: 'expanded button-group rounded shrink' })
                .append($('<a/>', { class: 'tall button' }).text('All'))
                .append($('<a/>', { class: 'tnone button' }).text('None'))
                .append($('<a/>', { class: 'taddsub button' }).text('+/-'))
        )
        for (const i in this.templates) {
            const inputgroup = $('<div/>', { class: 'input-group' });
            // For a checkbox, the value is a boolean indicated that it should be checked
            const checkbox =
                $('<input/>', {
                    id: "A" + String(i),
                    class: 'input-group-button checkbox targany targ' + this.templates[i].type,
                    checked: 'checked',
                    'data-template': this.templates[i].template,
                    type: 'checkbox'
                })
            inputgroup.append(checkbox);
            const label = $('<span/>', { class: 'input-group-label' }).text(this.templates[i].template)
            inputgroup.append(label);
            result.append($('<div/>', { class: 'cell' }).append(inputgroup));
        }
        return result;
    }
    /**
     * genPreCommands() Generates HTML for any UI elements that go above the command bar
     * @returns HTML DOM elements to display in the section
     */
    public genPreCommands(): JQuery<HTMLElement> {
        const result = $('<div/>');
        const cipherwork = $('<div/>', { class: 'cipherwork' });
        result.append(cipherwork);
        this.genTestUsage(cipherwork);
        this.genQuestionFields(cipherwork);
        const generateButton = $('<a/>', { type: "button", class: "button primary tight", id: "generate" }).text("Generate Problems")
        cipherwork.append($('<div/>', { class: 'grid-x' })
            .append(JTFLabeledInput("Problem", "text", "toencode", this.state.cipherString, 'auto', generateButton))
        )
        // A bar to switch between the addition/subtraction generator and the
        // completely separate multiplication/division/root generator
        const genradiobuttons = [
            { id: 'gaddsub', value: 'addsub', title: '+ -' },
            { id: 'gnumeric', value: 'numeric', title: '* / √' },
        ];
        result.append($('<div/>', { class: 'probwork' })
            .append(JTRadioButton(6, 'genoptype', genradiobuttons, this.numericGenMode ? 'numeric' : 'addsub')))
        result.append($('<div/>', { class: 'callout secondary probwork addsubwork' })
            .append($('<div/>', { class: 'grid-x grid-margin-x' })
                .append($('<div/>', { class: 'cell small-6 medium-3 large-3' })
                    .append($('<div/>', { class: 'toptitle' }).text('Words to Try'))
                    .append(
                        $('<textarea/>', {
                            id: 'wordlist',
                            class: 'input-group-field',
                            rows: 26,
                        })
                    ))
                .append(this.genProblemStyleList())
            )
            .append($('<a/>', { type: 'button', class: 'button primary tight findprobs' }).text('Search'))
        )
        // Build the mapping table
        const table = new JTTable({
            class: 'cell shrink tfreq cmap',
        });
        const toprow = table.addHeaderRow();
        const bottomrow = table.addBodyRow();
        for (let i = 0; i < this.base; i++) {
            toprow.add(String(i))
            bottomrow.add({
                celltype: 'td',
                settings: { id: "cm" + String(i) },
                content: "?"
            });

        }
        cipherwork.append($('<div/>', { class: 'grid-x' })
            .append($('<div/>', { class: 'cell auto' })
                .append($('<div/>', { class: 'input-group' })
                    .append($('<span/>', { class: 'input-group-label' }).text('Mapping'))
                    .append(table.generate())
                    .append($('<a/>', {
                        class: 'button rounded updmap',
                        disabled: 'disabled'
                    }).text('Check Problem and Update'))
                    .append($('<div/>', { class: 'updnote' }).text("Note that this can take a while depending on the problem complexity"))
                ))
        )

        const suggestSolButton = $('<a/>', { type: "button", class: "button primary tight", id: "suggestsol" }).text("Suggest Solution Text")
        cipherwork.append($('<div/>', { class: 'grid-x' })
            .append(JTFLabeledInput("Solution", "text", "soltext", this.state.soltext, 'auto', suggestSolButton))
        )
        result.append(this.createSuggestSolTextDlg())
        // The numeric (multiplication/division/root) problems get their own
        // iread.it style search, separate from the addition/subtraction word
        // combinations: enter the operand word(s) and an operator and the
        // result words are searched for
        const opchoices = $('<select/>', { id: 'numop', class: 'input-group-field' })
        opchoices.append($('<option/>', { value: 'mul' }).text('×'))
        opchoices.append($('<option/>', { value: 'div' }).text('÷'))
        opchoices.append($('<option/>', { value: 'sqrt' }).text('√'))
        opchoices.append($('<option/>', { value: 'cbrt' }).text('∛'))
        result.append($('<div/>', { class: 'callout secondary probwork numericwork' })
            .append($('<div/>', { class: 'grid-x grid-margin-x' })
                .append($('<div/>', { class: 'cell small-12 medium-5 large-4' })
                    .append(JTFLabeledInput('Word', 'text', 'numword1', this.numword1, 'auto'))
                    .append($('<div/>', { class: 'input-group' })
                        .append($('<span/>', { class: 'input-group-label' }).text('op'))
                        .append(opchoices))
                    .append($('<div/>', { id: 'numword2grp' })
                        .append(JTFLabeledInput('Word', 'text', 'numword2', this.numword2, 'auto')))
                    .append($('<div/>', { id: 'numremgrp' })
                        .append(JTFLabeledInput('Nonzero remainder', 'checkbox', 'numrem', this.numremainder, '')))
                    .append($('<a/>', { type: 'button', class: 'button primary tight findnumeric' }).text('Search'))
                )
                .append($('<div/>', { class: 'cell small-12 medium-7 large-8' })
                    .append($('<h4/>').text('Create'))
                    .append($('<p/>').text('Given two words, A and B, this searches the word list for a word C where A*B=C or A÷B=C has a unique solution.'))
                    .append($('<p/>').text('For √ and ∛, enter the word the root equals and it searches for a word B where √B = A or ∛B = A has a unique solution.'))
                    .append($('<p/>').text('Check Nonzero remainder for ÷, √ and ∛ problems that leave a remainder.  For ÷ the result word is the whole number part of A÷B, and for the roots B is any word between the exact power of A and the next one.'))
                )
            )
        )
        result.append(
            $('<div/>', { class: 'probwork' })
                .append(JTButtonGroup(this.problemButtons))
        )
        // Give them some difficulty filters
        const filterDiv = $('<div/>', { class: "grid-x grid-margin-x" })
        filterDiv.append($('<div/>', { class: 'cell shrink' }).append($('<b/>').text('Difficulty:')))
            .append($('<div/>', { class: 'cell shrink' }).append(JTFLabeledInput('1', 'checkbox', 'd1', true, '', 'difchk')))
            .append($('<div/>', { class: 'cell shrink' }).append(JTFLabeledInput('2', 'checkbox', 'd2', true, '', 'difchk')))
            .append($('<div/>', { class: 'cell shrink' }).append(JTFLabeledInput('3', 'checkbox', 'd3', true, '', 'difchk')))
            .append($('<div/>', { class: 'cell shrink' }).append(JTFLabeledInput('4', 'checkbox', 'd4', true, '', 'difchk')))
            .append($('<div/>', { class: 'cell shrink' }).append(JTFLabeledInput('5', 'checkbox', 'd5', true, '', 'difchk')))
            .append($('<div/>', { class: 'cell shrink' }).append(JTFLabeledInput('6', 'checkbox', 'd6', true, '', 'difchk')))

        result.append($('<div/>', { class: 'callout secondary probwork' })

            .append($('<div/>', { class: 'toptitle' }).text('Potential Cryptarithms'))
            .append(filterDiv)
            .append($('<div/>', { class: 'callout warning', id: 'searchres' }).text('None found'))
            .append($('<div/>', { class: 'findout', id: 'findout' })))

        return result;
    }
    /**
     * Generate the dialog which shows words that can be spelled with the
     * letters in the problem so they can be combined into a solution phrase
     */
    public createSuggestSolTextDlg(): JQuery<HTMLElement> {
        const dlgContents = $('<div/>');
        dlgContents.append($('<div/>', { id: 'solcur' })
            .append($('<b/>').text('Current Solution: '))
            .append($('<span/>', { id: 'solcurtext' })))
        dlgContents.append($('<div/>', { class: 'callout primary', id: 'suggestSolTextopts' }))
        dlgContents.append(
            $('<div/>', { class: 'expanded button-group' })
                .append($('<a/>', { class: 'button', id: 'solgenbtn' }).text('Generate'))
                .append(
                    $('<a/>', { class: 'secondary button', 'data-close': '' }).text(
                        'Done'
                    )
                )
        );
        const suggestSolTextDlg = JTFDialog('suggestSolTextDLG', 'Suggest Solution Text', dlgContents);
        return suggestSolTextDlg;
    }
    /**
     * Determine the distinct letters available for the solution text.  These
     * are the letters which have digit mappings when the mapping is valid,
     * otherwise the letters which appear in the problem itself.
     * @returns String of the unique letters found
     */
    public getProblemLetters(): string {
        let source = this.minimizeString(this.state.cipherString);
        if (this.state.validmapping) {
            source = Object.keys(this.state.mapping).join('');
        }
        let letters = '';
        for (const c of source) {
            if (this.lettermask[c] !== undefined && !letters.includes(c)) {
                letters += c;
            }
        }
        return letters;
    }
    /**
     * Start the dialog for suggesting solution text words.  We need to make
     * sure the language dictionary is loaded before opening it.
     */
    public suggestSolText(): void {
        this.loadLanguageDictionary('en').then(() => {
            $('#suggestSolTextDLG').foundation('open');
            this.populateSolTextSuggestions();
        })
    }
    /**
     * Populate the dialog with a set of words which only use the letters
     * found in the problem.  Clicking Use on a word appends it to the
     * solution text so several words can be combined into a phrase.
     */
    public populateSolTextSuggestions(): void {
        const lang = 'en';
        $('#solgenbtn').text('Regenerate')
        $('#solcurtext').text(this.state.soltext)
        const result = $('#suggestSolTextopts');
        result.empty();

        const letters = this.getProblemLetters();
        if (letters === '') {
            result.append($('<div/>', { class: 'callout warning' })
                .text('There are no letters in the problem yet.  Enter or generate a problem first.'));
            return;
        }
        const allowedMask = this.genMask(letters);

        // For Division A and B we use even less of the words than for Division C
        // in order to get language appropriate choices
        const testUsage = this.getTestUsage();
        const usedOnA = testUsage.includes(ITestType.aregional) || testUsage.includes(ITestType.astate);
        const usedOnB = testUsage.includes(ITestType.bregional) || testUsage.includes(ITestType.bstate);
        let range = 1.0
        if (usedOnA) {
            range = 0.25
        } else if (usedOnB) {
            range = 0.5
        }

        // Don't suggest any of the words which appear in the problem itself
        const usedWords: BoolMap = {};
        for (const word of this.state.cipherString.toUpperCase().split(/[^A-Z]+/)) {
            if (word !== '') {
                usedWords[word] = true;
            }
        }

        // Gather every word in the dictionary which can be spelled with just
        // the problem letters (repeats are fine since each letter simply
        // decodes to its digit)
        const candidates: [string, number][] = [];
        for (const pat of Object.keys(this.Frequent[lang])) {
            // A pattern with more unique letters than we have available can never match
            if (this.undupeString(pat).length > letters.length) {
                continue;
            }
            for (const entry of this.Frequent[lang][pat]) {
                const word = entry[0];
                if (word.length < 2 || word.includes("'") || usedWords[word] === true) {
                    continue;
                }
                if ((this.genMask(word) & ~allowedMask) === 0) {
                    candidates.push([word, entry[1]]);
                }
            }
        }
        result.append($('<p/>')
            .append('These words only use the problem letters ')
            .append($('<b/>').text(letters.split('').join(' ')))
            .append('.  Click Use to add a word to the Solution so you can combine them into a phrase.'))
        if (candidates.length === 0) {
            result.append($('<div/>', { class: 'callout warning' })
                .text('No words could be made from the letters in the problem.'));
            return;
        }
        // Sort by how common the words are so the range limit for the
        // younger divisions keeps us to the more common words
        candidates.sort((a, b) => a[1] - b[1]);
        const kwcount = 42;
        const maxWord = Math.max(Math.min(candidates.length, kwcount), Math.trunc(candidates.length * range));
        const picked: BoolMap = {};
        const toShow: string[] = [];
        if (candidates.length <= kwcount) {
            // Few enough choices that we just show them all
            for (const entry of candidates) {
                toShow.push(entry[0]);
            }
        } else {
            // Pick a random sampling, favoring nothing in particular
            for (let pass = 0; pass < kwcount * 20 && toShow.length < kwcount; pass++) {
                const slot = Math.trunc(maxWord * Math.random());
                const choice = candidates[slot][0];
                if (picked[choice] !== true) {
                    picked[choice] = true;
                    toShow.push(choice);
                }
            }
        }
        // Show the longer words first since they are generally more interesting
        toShow.sort((a, b) => b.length - a.length || (a < b ? -1 : 1));

        const divAll = $("<div/>", { class: 'grid-x' })
        const cells: JQuery<HTMLElement>[] = []
        for (let cellCount = 0; cellCount < 3; cellCount++) {
            const cell = $('<div/>', { class: 'cell auto' })
            cells.push(cell)
            divAll.append(cell)
        }
        result.append(divAll)
        const percell = Math.ceil(toShow.length / cells.length)
        for (let i = 0; i < toShow.length; i++) {
            cells[Math.trunc(i / percell)].append(this.genUseKey(toShow[i], 'solset'))
        }
        this.attachHandlers()
    }
    /**
     * Append a suggested word to the solution text, leaving the dialog open
     * so that more words can be added to build up a phrase
     * @param elem Use button which was clicked
     */
    public useSolWord(elem: HTMLElement): void {
        const word = $(elem).attr('data-key');
        if (word === undefined || word === '') {
            return;
        }
        let soltext = this.state.soltext.trim();
        soltext = soltext === '' ? word : soltext + ' ' + word;
        this.markUndo('soltext');
        if (this.setSoltext(soltext)) {
            this.updateOutput();
        }
        $('#solcurtext').text(this.state.soltext)
    }
    /**
     *
     */
    public load(): void {
        let res = this.build();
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
     * Enable the check boxes for a specific type of template
     * @param targetset type of template to enable
     */
    public enableTargets(targetset: ITemplateType) {
        $('.targany').prop('checked', false)
        $('.targ' + targetset).prop('checked', true)
    }
    /**
     * Disable all the templates for searching
     */
    public disableTargets() {
        $('.targany').prop('checked', false)
    }
    /**
     * Enable all the templates for searching
     */
    public enableAllTargets() {
        $('.targany').prop('checked', true)
    }
    /**
     * Update the searching status message
     * @param status Status string to show
     * @param calloutclass Class of message to show
     */
    public setSearchResult(status: string, calloutclass: 'secondary' | 'primary' | 'success' | 'warning' | 'alert'): void {
        $('#searchres')
            .empty()
            .removeClass('secondary')
            .removeClass('primary')
            .removeClass('success')
            .removeClass('warning')
            .removeClass('alert')
            .addClass(calloutclass).append($('<div/>').text(status)
                // Give a place to show what is hidden
                .append($('<span/>', { id: 'hidden' })))
    }
    /**
     * Set the UI for searching vs non-searching mode
     * @param doingSearch True/False we are in search mode
     */
    public setSearching(doingSearch: boolean) {
        this.doingSearch = doingSearch
        if (doingSearch) {
            $('.findprobs').attr('disabled', 'disabled')
            $('.findnumeric').attr('disabled', 'disabled')
            $('#stopsearch').removeAttr('disabled')
            $('#docipher').attr('disabled', 'disabled')
        } else {
            if (this.searchTimer !== undefined) {
                clearTimeout(this.searchTimer)
                this.searchTimer = undefined
            }
            $('.findprobs').removeAttr('disabled')
            $('.findnumeric').removeAttr('disabled')
            $('#stopsearch').attr('disabled', 'disabled')
            $('#docipher').removeAttr('disabled')
        }
    }
    /**
     * Find a set of strings which have this.base (10) unique characters
     * We only want to run through 1000 or so entries before returning to update the UI
     * However if we do find a valid match, we return immediately to update the UI
     * @param state State structure to hold current place in search
     * @returns boolean true indicates there are more remaining to search
     *          false indicates that all the potential combinations have been processed
     */
    public findWordSet(state: searchState): boolean {
        for (let processed = 0; processed < 1000; processed++) {
            let depth = state.depth
            state.index[depth]++
            let slot = state.index[depth]
            if (slot <= state.limit[depth]) {
                // We can use this level
                const uniquemask = state.basemask[depth - 1] | this.wordlistmask[slot]
                // From https://graphics.stanford.edu/~seander/bithacks.html#CountBitsSetParallel 
                // count the number of one bits in the mask
                let n = uniquemask - ((uniquemask >> 1) & 0x55555555)
                n = (n & 0x33333333) + ((n >> 2) & 0x33333333)
                const unique = ((n + (n >> 4) & 0xF0F0F0F) * 0x1010101) >> 24

                // If there are less unique letters than the number base, we know that
                // we can try to use it.  Otherwise we will have to advance to the next level
                if (unique <= this.base) {
                    let found = 0
                    // This is a potential candidate
                    if (unique === this.base) {
                        // Get the index of all the words we have chosen so far
                        let localset = state.index.slice(1, depth + 1)
                        // And try them out against all the templates we have
                        for (let template of state.templates) {
                            found += this.checkSolution(localset, template)
                        }
                    }
                    // Even though we may have found one that matches, there might be a lower level
                    // set of strings which will also work.  For example if we have three words
                    //              ARTIST, EXTRA, VILLIAN 
                    // we could also include STAR
                    //              ARTIST, EXTRA, VILLIAN, STAR 
                    // and even STARVE
                    //              ARTIST, EXTRA, VILLIAN, STAR, STARVE 
                    // because those words don't use any extra letters that weren't in the first three words
                    state.basemask[state.depth] = uniquemask
                    if (state.depth < state.maxdepth) {
                        state.depth++
                        state.index[state.depth] = slot
                    }
                    state.found += found
                    // Since we did some work, if we found one, we need to exit to let the UI update
                    if (found) {
                        return true
                    }
                }
            } else {
                // We need to back track up the levels
                while (state.index[state.depth] >= state.limit[state.depth]) {
                    state.depth--;
                    // If we hit the top, we are done!
                    if (state.depth <= 0) {
                        return false
                    }
                }
            }
        }
        // We ran through a bunch of entries, take a break for the UI
        return true;
    }
    /**
     * Show how many results are hidden.
     */
    public countHidden() {
        // Figure out how many are hidden
        let hidden = ''
        let hiddencount = $('*[class^="CD"]:hidden').length
        if (hiddencount > 0) {
            hidden = ` [${hiddencount} hidden]`
        }
        $("#hidden").text(hidden)
    }
    /**
     * Main loop to search for sets.  This uses a timeout to repetetively call findWordSet() to
     * continue processing through all the combinations
     * @param state State structure to hold current place in search
     */
    public findWordSets(state: searchState) {
        this.searchTimer = undefined
        // Figure out how far along we are.  We can use the first two levels as a good approximation
        let processed = state.index[1] * this.wordlist.length + state.index[2];
        let total = (this.wordlist.length - 1) * this.wordlist.length;
        let pctcomplete = (100 * processed / total).toFixed(2)
        this.setSearchResult(
            `${pctcomplete}% Complete - Searching ${state.maxdepth} combinations of ${this.wordlist.length} words. Found ${state.found} Cryptarithms.`,
            'secondary');
        this.countHidden();
        // Call our workhorse routine.  If it finds any (or goes a while without finding any) it gives a break so we can update the UI
        const running = this.findWordSet(state)
        if (running) {
            if (this.doingSearch) {
                this.searchTimer = setTimeout(() => { this.findWordSets(state) }, 1);
            } else {
                this.setSearchResult(`Search Stopped ${state.found} Cryptarithms found`, 'warning')
                this.countHidden();
            }
            return;
        }
        this.setSearching(false);
        this.attachHandlers();
        let interval = (new Date().getTime()) - state.startTime
        this.setSearchResult(`Search Complete: ${state.found} Cryptarithms found in ${(interval / 1000).toFixed(2)} Seconds`, 'success')
        this.countHidden();
    }
    /**
     * Find all the groups of <n> words which include exactly 10 unique letters
     * @param templates Templates to match against
     */
    public findWordGroups(templates: execTemplate[]) {
        this.setSearching(true);

        $("#findout").empty();
        let maxdepth = 0
        for (let template of templates) {
            if (template.symbols > maxdepth) {
                maxdepth = template.symbols
            }
        }
        // If they only give us 3 words, then that's the furthest down the list we can go
        if (maxdepth > this.wordlist.length) {
            maxdepth = this.wordlist.length
        }

        // First we need to set up the state
        let state: searchState = {
            startTime: new Date().getTime(),
            found: 0,
            depth: 1,
            basemask: [],
            index: [-1],
            start: [0],
            limit: [0],
            templates: templates,
            maxdepth: maxdepth
        }
        // Set up the state starts and limits
        for (let i = 0; i < maxdepth; i++) {
            state.index.push(i - 1)
            state.start.push(i)
            state.limit.push(i + (this.wordlist.length - maxdepth))
            state.basemask.push(0)
        }
        this.findWordSets(state)
    }
    /**
     * Determines if two arrays of numbers are exactly the same
     * @param a1 First Number array
     * @param a2 Second Number Array
     */
    public isSame(a1: number[], a2: number[]): boolean {
        let len = a1.length
        if (len != a2.length) {
            return false
        }
        for (let i = 0; i < len; i++) {
            if (a1[i] !== a2[i]) {
                return false
            }
        }
        return true
    }
    /**
     * Find all problems which meet the critaria
     */
    public findProblems() {
        // Let them know we are in search mode
        this.setSearchResult('working with ' + this.wordlist.length + ' words.', 'success');
        // Figure out what templates they are going to use
        const templatechoices = $('.targany:checked');
        if (this.wordlist.length < 2) {
            this.setSearchResult('The "Words to Try" list needs to have at least two words to work from.  Did you enter any?', 'alert')
        } else if (templatechoices.length === 0) {
            this.setSearchResult('No "Problem Style" templates have been selected.  Please select what type of problem to search for', 'alert')
        } else {
            const templates: execTemplate[] = [];
            templatechoices.each((i, elem) => {
                let formula = $(elem).attr('data-template')
                let parsed = this.parsedTemplates[formula]
                if (parsed !== undefined) {
                    // We need to see if there already is a template which is using
                    for (let use of parsed.uses) {
                        let found = false
                        // See if any of the existing templates already use this set.
                        for (let i = 0; i < templates.length; i++) {
                            if (this.isSame(templates[i].uses, use) &&
                                templates[i].type === parsed.type) {
                                // We found one, so we add our formula to the list
                                templates[i].formulas.push(formula)
                                found = true
                                break
                            }
                        }
                        // We didn't find one, so create a new entry
                        if (!found) {
                            templates.push({ type: parsed.type, symbols: parsed.symbols, uses: use, replaces: parsed.replaces, formulas: [formula] })
                        }
                    }
                }
            })
            this.findWordGroups(templates);
        }
    }

    public showNumericOpFields(): void {
        if (this.numop === 'sqrt' || this.numop === 'cbrt') {
            $('#numword2grp').hide()
        } else {
            $('#numword2grp').show()
        }
        if (this.numop === 'mul') {
            $('#numremgrp').hide()
        } else {
            $('#numremgrp').show()
        }
    }
    /**
     * Start the iread.it style search: given the operand word(s) and the
     * operator, look for word list words z such that the cryptarithm
     * x×y=z (or x÷y=z, x×x=z, x×x×x=z) has exactly one solution.
     */
    public findNumericStart() {
        const op = this.numop
        const isRoot = op === 'sqrt' || op === 'cbrt'
        const w1 = this.minimizeString(this.numword1)
        const w2 = isRoot ? '' : this.minimizeString(this.numword2)
        if (w1 === '') {
            this.setSearchResult('Please enter the first word to build the problem from.', 'alert')
            return
        }
        if (!isRoot && w2 === '') {
            this.setSearchResult('Please enter the second word (or pick the √/∛ operator to search with a single word).', 'alert')
            return
        }
        // Gather the distinct letters which need digit assignments
        const letters: string[] = []
        for (const c of w1 + w2) {
            if (!letters.includes(c)) {
                letters.push(c)
            }
        }
        if (letters.length > this.base) {
            this.setSearchResult(`"${w1}" and "${w2}" have ${letters.length} different letters, but only ${this.base} digits are available.`, 'alert')
            return
        }
        // Make sure a result word could exist (the word list goes up to 14 letters)
        let resultLen = 0
        if (op === 'mul') {
            resultLen = w1.length + w2.length - 1
        } else if (op === 'sqrt') {
            resultLen = 2 * w1.length - 1
        } else if (op === 'cbrt') {
            resultLen = 3 * w1.length - 2
        }
        if (resultLen > 14) {
            this.setSearchResult('The words are too long.  The result would be longer than any word in the word list.', 'alert')
            return
        }
        if (op === 'div' && w1.length < w2.length) {
            this.setSearchResult('For division the first word (the dividend) needs to be at least as long as the second word (the divisor).', 'alert')
            return
        }
        // The first letter of a multi letter number can't be zero
        const nonzero: BoolMap = {}
        if (w1.length > 1) {
            nonzero[w1.substring(0, 1)] = true
        }
        if (w2.length > 1) {
            nonzero[w2.substring(0, 1)] = true
        }
        // The result words come out of the same dictionary the Suggest
        // Keyword buttons use, so make sure it is loaded first
        this.loadLanguageDictionary('en').then(() => {
            $("#findout").empty();
            this.setSearching(true)
            const state: numericSearchState = {
                startTime: new Date().getTime(),
                op: op,
                w1: w1,
                w2: w2,
                letters: letters,
                choice: makeFilledArray(letters.length, -1) as number[],
                depth: 0,
                used: makeFilledArray(this.base, false) as boolean[],
                digitOf: {},
                nonzero: nonzero,
                leaves: 0,
                tally: {},
                remainder: this.numremainder && op !== 'mul',
                candidates: [],
                candidateCount: 0,
            }
            this.findNumericProblems(state)
        })
    }
    /**
     * Compute the numeric value of a word under a digit mapping
     */
    public wordValue(word: string, mapping: NumberMap): number {
        let v = 0
        for (const c of word) {
            v = v * this.base + mapping[c]
        }
        return v
    }
    /**
     * Format the equation for display the way iread.it does (x × y = z)
     */
    public numericEquationText(w1: string, w2: string, op: numericKindId, z: string = '?'): string {
        switch (op) {
            case 'mul':
                return `${w1} × ${w2} = ${z}`
            case 'div':
                return `${w1} ÷ ${w2} = ${z}`
            case 'sqrt':
                return `√${z} = ${w1}`
            case 'cbrt':
                return `∛${z} = ${w1}`
        }
    }
    /**
     * Process one complete digit assignment of the operand letters: compute
     * the result value and tally every word list word which matches its digit
     * pattern under the assignment.  A word tallied exactly once over the
     * whole search is a cryptarithm with exactly one solution.
     */
    public processNumericLeaf(state: numericSearchState) {
        state.leaves++
        if (state.remainder) {
            this.processRemainderLeaf(state)
            return
        }
        const X = this.wordValue(state.w1, state.digitOf)
        let zval = 0
        if (state.op === 'mul') {
            zval = X * this.wordValue(state.w2, state.digitOf)
        } else if (state.op === 'div') {
            const Y = this.wordValue(state.w2, state.digitOf)
            if (Y === 0 || X % Y !== 0) {
                return
            }
            zval = X / Y
        } else if (state.op === 'sqrt') {
            zval = X * X
        } else {
            zval = X * X * X
        }
        if (zval <= 0) {
            return
        }
        const digits = String(zval)
        if (digits.length > 14) {
            return
        }
        // The bijective letter mapping means the result word has to have
        // exactly the same repetition pattern as the digits, which is how the
        // dictionary happens to be indexed
        const patSet = this.Frequent['en'][this.makeUniquePattern(digits, 1)]
        if (patSet === undefined) {
            return
        }
        // Which letter each digit is currently assigned to
        const letterOf: string[] = []
        for (const c of state.letters) {
            letterOf[state.digitOf[c]] = c
        }
        for (const elem of patSet) {
            const z = elem[0].toUpperCase()
            if (!this.numericWordFits(state, elem, z, digits, letterOf)) {
                continue
            }
            const seen = state.tally[z]
            if (seen === undefined) {
                state.tally[z] = { count: 1, mapping: this.numericWordMapping(state, z, digits) }
            } else {
                seen.count++
            }
        }
    }
    /**
     * Check whether a word list word can stand for a result value under the
     * current digit assignment of the operand letters
     * @param state Current search state
     * @param elem Word list entry for the word
     * @param z The word, in upper case
     * @param digits Digits of the result value
     * @param letterOf Operand letter currently assigned to each digit
     * @returns true if the word fits
     */
    public numericWordFits(state: numericSearchState, elem: [string, number, number, number], z: string, digits: string, letterOf: string[]): boolean {
        // Skip words with a frequency of 1 to avoid the really obscure ones
        if (elem[2] <= 1) {
            return false
        }
        if (z === state.w1 || z === state.w2 || z.match(/^[A-Z]+$/) === null) {
            return false
        }
        for (let i = 0; i < digits.length; i++) {
            const c = z.substring(i, i + 1)
            const d = parseInt(digits.substring(i, i + 1), 10)
            if (letterOf[d] !== undefined) {
                // The digit already belongs to an operand letter, so the
                // word must use that letter here
                if (letterOf[d] !== c) {
                    return false
                }
            } else if (state.digitOf[c] !== undefined) {
                // The letter is taken by a different digit
                return false
            }
        }
        return true
    }
    /**
     * Build the full letter to digit mapping for the operand words plus a
     * result word that fits the current assignment
     * @param state Current search state
     * @param z Result word
     * @param digits Digits of the result value
     * @returns The combined mapping
     */
    public numericWordMapping(state: numericSearchState, z: string, digits: string): NumberMap {
        const mapping: NumberMap = Object.assign({}, state.digitOf)
        for (let i = 0; i < digits.length; i++) {
            mapping[z.substring(i, i + 1)] = parseInt(digits.substring(i, i + 1), 10)
        }
        return mapping
    }
    /**
     * Process one complete digit assignment for a remainder search.  Division
     * looks up the whole number quotient of a division that leaves a remainder.
     * A root has a whole range of radicands with a remainder, so it looks up
     * each of them (or a random sample when there are too many to try them all).
     * Every word that fits is kept as a candidate (a random sample of them when
     * there are a lot) for the worked layout to be checked when the search ends.
     */
    public processRemainderLeaf(state: numericSearchState) {
        const X = this.wordValue(state.w1, state.digitOf)
        // Which letter each digit is currently assigned to
        const letterOf: string[] = []
        for (const c of state.letters) {
            letterOf[state.digitOf[c]] = c
        }
        if (state.op === 'div') {
            const Y = this.wordValue(state.w2, state.digitOf)
            if (Y === 0 || X % Y === 0) {
                return
            }
            this.collectRemainderWords(state, Math.floor(X / Y), letterOf)
            return
        }
        const power = state.op === 'sqrt' ? 2 : 3
        // Radicands from X^power + 1 through (X+1)^power - 1 leave a remainder
        const lo = Math.pow(X, power) + 1
        const span = Math.pow(X + 1, power) - lo
        if (span <= this.numericRemainderSamples) {
            for (let v = lo; v < lo + span; v++) {
                this.collectRemainderWords(state, v, letterOf)
            }
        } else {
            for (let i = 0; i < this.numericRemainderSamples; i++) {
                this.collectRemainderWords(state, lo + Math.floor(Math.random() * span), letterOf)
            }
        }
    }
    /**
     * Add every word list word which fits a result value as a remainder search
     * candidate, keeping a uniform random sample once there are too many.
     * @param state Current search state
     * @param zval Result value (the quotient for ÷, the radicand for the roots)
     * @param letterOf Operand letter currently assigned to each digit
     */
    public collectRemainderWords(state: numericSearchState, zval: number, letterOf: string[]) {
        if (zval <= 0) {
            return
        }
        const digits = String(zval)
        if (digits.length > 14) {
            return
        }
        const patSet = this.Frequent['en'][this.makeUniquePattern(digits, 1)]
        if (patSet === undefined) {
            return
        }
        for (const elem of patSet) {
            const z = elem[0].toUpperCase()
            if (!this.numericWordFits(state, elem, z, digits, letterOf)) {
                continue
            }
            state.candidateCount++
            // Reservoir sampling keeps an even sample of everything seen, and
            // the mapping only gets built for the candidates that are kept
            let slot = state.candidates.length
            if (slot >= this.numericCandidateCap) {
                slot = Math.floor(Math.random() * state.candidateCount)
                if (slot >= this.numericCandidateCap) {
                    continue
                }
            }
            state.candidates[slot] = { z: z, mapping: this.numericWordMapping(state, z, digits) }
        }
    }
    /**
     * Main loop of the iread.it style search.  Advances the digit assignment
     * odometer for a slice of time then takes a break so the UI can update.
     * @param state State structure holding the current place in the search
     */
    public findNumericProblems(state: numericSearchState) {
        this.searchTimer = undefined
        if (!this.doingSearch) {
            this.setSearchResult(`Search Stopped after trying ${state.leaves} digit assignments`, 'warning')
            this.countHidden();
            return
        }
        const k = state.letters.length
        const endTime = new Date().getTime() + 40
        let steps = 0
        for (; ;) {
            // The individual steps are tiny, so only look at the clock occasionally
            // A remainder search does much more work for each assignment
            if ((++steps & (state.remainder ? 0x7 : 0x3FF)) === 0 && new Date().getTime() >= endTime) {
                break
            }
            const c = state.letters[state.depth]
            let d = state.choice[state.depth]
            if (d >= 0) {
                // Release the digit this letter had
                state.used[d] = false
                delete state.digitOf[c]
            }
            d++
            if (d === 0 && state.nonzero[c] === true) {
                d = 1
            }
            while (d < this.base && state.used[d]) {
                d++
            }
            if (d >= this.base) {
                // This letter has tried every digit, back up to the previous one
                state.choice[state.depth] = -1
                state.depth--
                if (state.depth < 0) {
                    this.finishNumericSearch(state)
                    return
                }
                continue
            }
            state.choice[state.depth] = d
            state.used[d] = true
            state.digitOf[c] = d
            if (state.depth === k - 1) {
                this.processNumericLeaf(state)
            } else {
                state.depth++
            }
        }
        // Rough progress estimate from the digits tried for the first letters
        let pct = 0
        let scale = 100 / this.base
        for (let i = 0; i < 3 && i < k; i++) {
            pct += Math.max(0, state.choice[i]) * scale
            scale /= this.base
        }
        this.setSearchResult(
            `${pct.toFixed(1)}% Complete - Searching for ${this.numericEquationText(state.w1, state.w2, state.op)} problems${state.remainder ? ' with a remainder' : ''}. ${state.remainder ? state.candidateCount : Object.keys(state.tally).length} candidate words so far.`,
            'secondary');
        this.searchTimer = setTimeout(() => { this.findNumericProblems(state) }, 1)
    }
    /**
     * Every digit assignment has been tried: the result words which were
     * matched by exactly one assignment are the valid cryptarithms, so output
     * them with Use buttons.
     * @param state State structure for the completed search
     */
    public finishNumericSearch(state: numericSearchState) {
        this.setSearching(false)
        if (state.remainder) {
            this.finishRemainderSearch(state)
            return
        }
        let found = 0
        let candidates = 0
        const uniques: string[] = []
        for (const z in state.tally) {
            candidates++
            if (state.tally[z].count === 1) {
                uniques.push(z)
            }
        }
        const unique = uniques.length
        // Shuffle the results so the list samples the whole range of values
        // instead of showing the smallest digit assignments first
        for (let i = uniques.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1))
            const t = uniques[i]
            uniques[i] = uniques[j]
            uniques[j] = t
        }
        // For the root searches every result word for a given root value uses
        // the same digits, so only show one word for each value to get a
        // variety of digits in the list
        const isRoot = state.op === 'sqrt' || state.op === 'cbrt'
        const seenValue: BoolMap = {}
        for (const z of uniques) {
            if (found >= this.numericFoundCap) {
                break
            }
            if (isRoot && seenValue[this.wordValue(state.w1, state.tally[z].mapping)] === true) {
                continue
            }
            if (!this.emitNumericProblem(state, z, state.tally[z].mapping)) {
                continue
            }
            if (isRoot) {
                seenValue[this.wordValue(state.w1, state.tally[z].mapping)] = true
            }
            found++
        }
        this.attachHandlers();
        const interval = (new Date().getTime()) - state.startTime
        if (candidates === 0) {
            this.setSearchResult(`Search Complete: no words in the word list make ${this.numericEquationText(state.w1, state.w2, state.op)} a valid cryptarithm.  Try different words.`, 'warning')
        } else {
            let showing = ''
            if (unique > found) {
                showing = `, showing a random ${found} of them`
                if (isRoot) {
                    showing = `, showing one word for each of ${found} random values`
                }
            }
            this.setSearchResult(`Search Complete: ${unique} of ${candidates} candidate words give exactly one solution${showing} (${(interval / 1000).toFixed(2)} Seconds)`, found > 0 ? 'success' : 'warning')
        }
        this.countHidden();
    }

    /**
     * Build the worked layout for a numeric search result, check that it has
     * exactly one solution and add it to the list of found problems.
     * @param state State structure for the search
     * @param z Result word (the product, quotient or radicand)
     * @param tmap Letter to digit mapping of the operand and result words
     * @returns true if the problem was added
     */
    public emitNumericProblem(state: numericSearchState, z: string, tmap: NumberMap): boolean {
        // The problem gets put in as the full worked layout with all the
        // intermediate steps filled in.  The work lines can use digits
        // which aren't in the words, so those digits get unused letters
        const assigned: string[] = []
        for (const c in tmap) {
            assigned[tmap[c]] = c
        }
        const fills = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').filter((c) => tmap[c] === undefined)
        let digitToLetter = ''
        for (let d = 0; d < this.base; d++) {
            digitToLetter += assigned[d] !== undefined ? assigned[d] : fills.shift()
        }
        const val1 = this.wordValue(state.w1, tmap)
        const zval = this.wordValue(z, tmap)
        let problemText: string
        if (state.op === 'mul') {
            problemText = buildMultiplicationProblemString(val1, this.wordValue(state.w2, tmap), digitToLetter, this.base)
            if (problemText === undefined) {
                // No clean worked layout (such as a zero digit or single
                // letter multiplier), so use the plain equation
                problemText = `${state.w1}*${state.w2}=${z}`
            }
        } else if (state.op === 'div') {
            problemText = buildDivisionProblemString(val1, this.wordValue(state.w2, tmap), zval, digitToLetter, this.base)
            if (problemText === undefined && !state.remainder) {
                // No clean worked long division (such as a zero digit or
                // single letter quotient), so use the plain equation.  That
                // can't show a remainder, so remainder problems pass instead.
                problemText = `${state.w1}/${state.w2}=${z}`
            }
        } else if (state.op === 'sqrt') {
            problemText = buildSquareRootProblemString(zval, val1, digitToLetter, this.base)
        } else {
            problemText = buildCubeRootProblemString(zval, val1, digitToLetter, this.base)
        }
        if (problemText === undefined) {
            // The numbers don't make a clean worked layout (such as a zero
            // digit in the root), so pass on this one
            return false
        }
        // Double check the problem end to end with the regular solver,
        // which also rates its difficulty
        const parsed = parseCryptarithm(problemText, this.base)
        const res = solveCryptarithm(parsed, this.base, 500000)
        if (res.count !== 1) {
            return false
        }
        // Use the solver's mapping so the letters the worked layouts add
        // for their intermediate steps are included in the answer key
        const mapping = res.mapping
        const letterOf: string[] = []
        for (const c in mapping) {
            letterOf[mapping[c]] = c
        }
        let replacements = ''
        for (let i = 0; i < this.base; i++) {
            replacements += letterOf[i] === undefined ? '?' : letterOf[i]
        }
        const difficulty = difficulty_conv(res.backtracks)
        const X = this.wordValue(state.w1, mapping)
        const Z = this.wordValue(z, mapping)
        let valueText: string
        let remainder = 0
        if (state.op === 'mul') {
            valueText = `${X} × ${this.wordValue(state.w2, mapping)} = ${Z}`
        } else if (state.op === 'div') {
            const Y = this.wordValue(state.w2, mapping)
            remainder = X - Y * Z
            valueText = `${X} ÷ ${Y} = ${Z}`
        } else if (state.op === 'sqrt') {
            remainder = Z - X * X
            valueText = `√${Z} = ${X}`
        } else {
            remainder = Z - X * X * X
            valueText = `∛${Z} = ${X}`
        }
        if (remainder !== 0) {
            valueText += ` R ${remainder}`
        }
        let equationText = this.numericEquationText(state.w1, state.w2, state.op, z)
        if (remainder !== 0) {
            equationText += ' R ?'
        }
        const displayText = `${equationText} [${valueText}] Difficulty:${difficulty}`
        this.addFoundEntry(problemText, valueText, replacements, difficulty, '', displayText)
        return true
    }
    /**
     * Every digit assignment has been tried for a remainder search.  Unlike an
     * exact result, the result word alone doesn't pin down the problem (the
     * remainder can be different), so check the full worked layout of each
     * candidate with the solver until enough unique problems are found.
     * @param state State structure for the completed search
     */
    public finishRemainderSearch(state: numericSearchState) {
        const candidates = state.candidates
        // Shuffle the candidates so the list samples the whole range of values
        for (let i = candidates.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1))
            const t = candidates[i]
            candidates[i] = candidates[j]
            candidates[j] = t
        }
        const isRoot = state.op === 'sqrt' || state.op === 'cbrt'
        // Only list each result word once, and for the roots only one word for
        // each root value, to get a variety of digits in the list
        const seenWord: BoolMap = {}
        const seenValue: BoolMap = {}
        // Checking the layouts takes time, so don't let it go on too long
        const checkUntil = new Date().getTime() + 5000
        let found = 0
        let checked = 0
        for (const candidate of candidates) {
            if (found >= this.numericFoundCap || new Date().getTime() > checkUntil) {
                break
            }
            const rootValue = this.wordValue(state.w1, candidate.mapping)
            if (seenWord[candidate.z] === true || (isRoot && seenValue[rootValue] === true)) {
                continue
            }
            checked++
            if (this.emitNumericProblem(state, candidate.z, candidate.mapping)) {
                seenWord[candidate.z] = true
                if (isRoot) {
                    seenValue[rootValue] = true
                }
                found++
            }
        }
        this.attachHandlers();
        const interval = (new Date().getTime()) - state.startTime
        const equation = this.numericEquationText(state.w1, state.w2, state.op)
        if (state.candidateCount === 0) {
            this.setSearchResult(`Search Complete: no words in the word list make ${equation} with a remainder a valid cryptarithm.  Try different words.`, 'warning')
        } else {
            this.setSearchResult(`Search Complete: ${found} of ${checked} candidates checked give exactly one solution, out of ${state.candidateCount} candidates found (${(interval / 1000).toFixed(2)} Seconds)`, found > 0 ? 'success' : 'warning')
        }
        this.countHidden();
    }

    /**
     *
     * @param parsed Parsed Cryptarithm to generate output for
     * @returns HTML representation of output
     */
    public buildSolver(parsed: cryptarithmParsed, showanswer: boolean): JQuery<HTMLElement> {
        // We have built the lineitems array, now we just need to turn it into
        // a table (respecting the maxwidth)
        let formulaTable = $("<table/>", { class: "cmath crformula unstriped plain notiny" });
        let tbody = $("<tbody/>");
        for (let item of parsed.lineitems) {
            let tr = $("<tr/>");
            // Pad on the left with as many columns as we need
            if (item.content.length < parsed.maxwidth) {
                $("<td/>", {
                    colspan: parsed.maxwidth - item.content.length,
                })
                    .html("&nbsp;")
                    .appendTo(tr);
            }
            let td: JQuery<HTMLElement> = null;
            let addclass = item.class;
            switch (item.prefix) {
                case "2": {
                    td = $("<td/>")
                        .html("&radic;")
                        .addClass("math"); // √ - SQUARE ROOT
                    addclass = "";
                    break;
                }
                case "3": {
                    td = $("<td/>")
                        .html("&#8731;")
                        .addClass("math"); // ∛ - CUBE ROOT
                    addclass = "";
                    break;
                }
                case "4": {
                    td = $("<td/>")
                        .html("&#8732;")
                        .addClass("math"); // ∜ - FOURTH ROOT
                    addclass = "";
                    break;
                }
                default: {
                    td = $("<td/>").text(item.prefix).addClass("math");
                    break;
                }
            }
            if (addclass) {
                td.addClass(addclass);
            }
            td.appendTo(tr);
            addclass = item.class;
            if (item.content !== "") {
                for (let c of item.content) {
                    td = $("<td/>");
                    if (c === ")") {
                        td.text(c);
                        td.addClass("math");
                        addclass = "ovl";
                    } else if (parsed.usedletters[c]) {
                        $("<div/>", { class: "crr" })
                            .text(c)
                            .appendTo(td);
                        if (showanswer) {
                            let mapval = '?';
                            if (this.state.mapping[c] !== undefined) {
                                mapval = String(this.state.mapping[c])
                            }
                            $("<div>", {
                                class: "crc",
                            }).text(mapval).appendTo(td);
                        }
                        else {
                            $("<div>", {
                                class: "crc",
                            }).html("&nbsp;").appendTo(td);
                        }
                    }
                    if (addclass) {
                        td.addClass(addclass);
                    }
                    td.appendTo(tr);
                }
            }

            if (showanswer && item.formula !== "") {
                const td = $('<td/>').append($("<span/>", {
                    class: "formula",
                    "data-formula": item.formula,
                    "data-expect": item.expected,
                }).text(item.formula + '=' + item.expected));
                td.appendTo(tr);
            }

            tr.appendTo(tbody);
        }

        tbody.appendTo(formulaTable);

        let solution = $('<div/>')
        if (this.state.validmapping && this.state.soltext !== '') {
            let nonmapped = ""
            // Build a separate mapping table for each word so that a long solution
            // wraps between words instead of forcing the layout to grow wider.
            const words = $('<div/>', { class: 'crwords' })
            for (const word of this.state.soltext.toUpperCase().split(' ')) {
                if (word === '') {
                    continue;
                }
                const anstable = new JTTable({
                    class: 'ansblock shrink unstriped',
                });
                // The top row is not needed for the tiny answer key
                const toprow = anstable.addBodyRow({ class: "notiny" });
                const bottomrow = anstable.addBodyRow();
                for (let c of word) {
                    let v = this.state.mapping[c]
                    if (v === undefined) {
                        if (c.toLowerCase() !== c) {
                            nonmapped += c
                        }
                        toprow.add(c)
                        bottomrow.add(c)
                    } else {
                        toprow.add(String(v))
                        if (showanswer) {
                            bottomrow.add({
                                settings: { class: 'a v' },
                                content: c
                            })
                        } else {
                            bottomrow.add({
                                settings: { class: 'e v' },
                                content: '&nbsp;',
                            })
                        }
                    }
                }
                words.append(anstable.generate())
            }
            solution.append(words)
            if (nonmapped.length > 0) {
                let s = ""
                let dont = "doesn't"
                if (nonmapped.length > 1) {
                    s = "s"
                    dont = "don't"
                }
                solution.append(makeCallout(`The solution text uses the letter${s} "${nonmapped}" which ${dont} appear in the cryptarithm.`, 'warning'))
            }
        } else if (!this.state.validmapping) {
            solution.append(makeCallout("No known solution mapping has been generated.  Please click the Check Problem and Update button", 'alert'))
        } else {
            solution.append(makeCallout("No solution text given to solve for", 'alert'))
        }

        // Build the mapping table
        const worktable = new JTTable({
            class: 'tfreq crwork',
        });
        const top = worktable.addHeaderRow()
        let mapping = this.getOutputMapping()
        top.add('')
        for (let i = 0; i < this.base; i++) {
            top.add(String(i))
        }
        for (let c of mapping) {
            const row = worktable.addBodyRow()
            row.add({
                celltype: 'th',
                content: c
            })
            for (let i = 0; i < this.base; i++) {
                row.add(' ')
            }
        }

        // The formula goes in its own column with the values to decode stacked above
        // the work grid in the other column.  This keeps the tall square root and
        // multiplication layouts compact enough to fit two questions on a page.
        let result = $('<div/>', { class: 'cipherwork' })
        result.append($('<div/>', { class: 'grid-x grid-padding-x align-justify-x align-spaced crlayout' })
            .append($('<div/>', { class: 'cell shrink notiny' })
                .append(formulaTable)
            )
            .append($('<div/>', { class: 'cell shrink crside' })
                .append($('<p/>', { class: "h5 notiny" }).text('Values to decode for solution'))
                .append(solution)
                .append($('<div/>', { class: 'notiny crworkwrap' }).append(worktable.generate()))
            )
        )
        return result;

    }
    /**
     * Sort the letter mappings so that the work array is not predictable
     * @returns Alphabetized array of the letters used in the problem
     */
    public getOutputMapping(): string[] {
        return Object.keys(this.state.mapping).sort()
    }

    /**
     * Check to see if a solution is valid for the current criteria
     * @param wordlist 
     */


    // public parsedTemplates: { [index: string]: parsedTemplate } = {
    //     // W X Y Z
    //     // W X Z Y 
    //     // W Y Z X  
    //     // X Y Z W 

    //     "A+B=C": { type: 'add', symbols: 3, uses: [[0, 1]] },
    //     "A+B+C=D": { type: 'add', symbols: 4, uses: [[0, 1, 2]] },
    //     "A+B+B=C": { type: 'add', symbols: 3, uses: [[0, 1, 1], [1, 0, 0]] },
    //     "A+A=B": { type: 'add', symbols: 2, uses: [[0, 0]] },
    //     "C-B=A": { type: 'add', symbols: 3, uses: [[0, 1]] },
    //     "D-A-B=C": { type: 'add', symbols: 3, uses: [[0, 1, 2]] },
    //     "C-A-A=B": { type: 'add', symbols: 3, uses: [[1, 1, 0], [0, 0, 1]] },
    // }

    public checkSolution(wordlist: number[], template: execTemplate): number {
        let found = 0
        // If we don't have a parsed instructions for the template, just skip out
        if (template === undefined) {
            return 0
        }
        // Make sure that this is a template that we can handle and it happens to work for
        // the number of symbols we found
        if (template.symbols !== wordlist.length || template.type !== 'add') {
            return 0
        }
        let longest = 0
        let longset: string[] = []
        const sumands: string[] = []
        for (let ent of wordlist) {
            let word = this.wordlist[ent]
            if (word.length > longest) {
                // We have a new long word, so we know any previous long words are to just be summands
                if (longset.length) {
                    sumands.push(...longset)
                }
                longset = [word]
                longest = word.length
            } else if (word.length === longest) {
                // This is just as long as the longest, so we add it to the set
                longset.push(word)
            } else {
                // Shorter than the longest, so we know it is just a summand
                sumands.push(word);
            }
        }
        // We have sumands which is the array of words we know to be added
        // longset is the set of words that are the longest length
        for (let i = 0; i < longset.length; i++) {
            const sumset = [...sumands]
            const sum = longset[i]
            for (let j = 0; j < longset.length; j++) {
                if (j !== i) {
                    sumset.push(longset[j])
                }
            }

            const sumsearch: string[] = []
            for (let k of template.uses) {
                sumsearch.push(sumset[k])
            }
            let solutions = cryptarithmSumandSearch(sumsearch, sum, this.base, false, false)
            if (solutions.count === 1) {
                found++
                // We need to build the replacement template
                let replacements = "??????????"
                for (const c of Object.keys(solutions.mapping)) {
                    replacements = setCharAt(replacements, solutions.mapping[c], c)
                }
                // There might be more than one original template which used
                // This pattern (such as A+B=C and C-A=B) so output them
                for (let formula of template.formulas) {
                    let outset = this.formatTemplateProblem(solutions.mapping, formula, sumsearch, sum, template.replaces)
                    this.addFoundEntry(outset[0], outset[1], replacements, solutions.difficulty)
                }
            }
        }
        return found
    }
    /**
     * Add a found problem to the list of potential cryptarithms with a Use
     * button and difficulty based show/hide filtering
     * @param problemText The problem string (what gets put in the Problem field)
     * @param valueText The problem with the numeric values substituted in
     * @param replacements Replacement string where the letter at index N maps to digit N
     * @param difficulty Difficulty rating of the problem
     * @param soltext Optional solution text to set when the problem is used
     * @param displayText Optional override for the text shown in the found list
     */
    public addFoundEntry(problemText: string, valueText: string, replacements: string, difficulty: number, soltext: string = '', displayText: string = '') {
        const usebutton = $('<a/>', { class: 'rounded small button useprob', 'data-prob': problemText, 'data-sol': replacements, 'data-dif': difficulty, 'data-soltext': soltext }).text('Use')
        if (displayText === '') {
            displayText = problemText + " [" + valueText + "] Difficulty:" + String(difficulty)
        }
        // Add a class so we can hide/show it
        let difflevel = String(Math.min(6, difficulty))
        let sclass = "CD" + difflevel
        const x = $('<div/>', { class: sclass }).text(" " + displayText)
            .prepend(usebutton)
        $("#findout").append(x)
        if (!$('#d' + difflevel).is(':checked')) {
            x.hide()
        }
        $(usebutton)
            .off('click')
            .on('click', (e) => {
                this.setProblem(e.target)
            })
    }
    /**
     * Convert a template to a problem
     * @param mapping Mapping of letters to number values
     * @param template Output template
     * @param sumands sumand strings
     * @param sum sum string
     */
    public formatTemplateProblem(mapping: NumberMap, template: string, sumands: string[], sum: string, replaces: string): string[] {
        let outmap: StringMap = {}
        let vresult = ""
        const sumandcount = sumands.length
        for (let i = 0; i < sumandcount; i++) {
            let outc = replaces.substring(i, i + 1);
            outmap[outc] = sumands[i]
        }
        outmap[replaces.substring(replaces.length - 1)] = sum
        let result = ""
        for (let c of template) {
            let v = outmap[c]
            if (v === undefined) {
                result += c;
                vresult += c;
            } else {
                result += v
                // We need to map all the letters to the number values
                for (let t of v) {
                    let val = mapping[t]
                    if (val === undefined) {
                        vresult += t
                    } else {
                        vresult += val
                    }
                }
            }
        }
        return [result, vresult]
    }

    /**
     * Show the current mapping of numbers
     * @param ignorevalid Show the mapping even if it isn't valid (for debugging and tracing progress)
     */
    public showMapping(ignorevalid: boolean) {

        let showmapping = ignorevalid;
        if (this.state.validmapping) {
            showmapping = true;
            $('.updmap').attr('disabled', 'disabled')
        } else {
            $('.updmap').removeAttr('disabled')
            $('.updnote').text("Note that this can take a while depending on the problem complexity")
        }
        if (showmapping) {
            for (let c in this.state.mapping) {
                let val = this.state.mapping[c];
                $('#cm' + String(val)).text(c)
            }
        } else {
            for (let i = 0; i < this.base; i++) {
                $('#cm' + String(i)).text('?')
            }
        }
    }
    /**
     * 
     */
    public updateMap() {
        // Ok this is going to take a while...we want to spin it off as a task that searches. 
        // We will update the display as we work, but if at any point in time they type
        // on the problem we will have to abort the process. 
        // As a test we will arbitrarily set the mappings
        let parsed = parseCryptarithm(this.state.cipherString, this.base);
        // Catch when they didn't give us anything to actually do
        if (parsed.lineitems.length === 0) {
            return this.showSearchResult(0, 100)
        }
        // See if we can shortcut this operation.  Everything except the last item should not have a forumla
        let canShortcut = true
        for (let i = 0; i < parsed.lineitems.length - 1; i++) {
            if (parsed.lineitems[i].formula !== '') {
                canShortcut = false;
                break;
            }
        }
        // If there were no formulas, we have everything on the last entry.  Promising
        if (canShortcut) {
            let solutions: cryptarithmResult = { count: 0, difficulty: 0, mapping: {} }
            // See if we can shortcut this problem.  If they only have an addition or subtraction problem
            // We can use the very fast search algorithm
            let formItem = parsed.lineitems[parsed.lineitems.length - 1]
            if (formItem.formula.match(/^[A-Z\+]*$/) !== null) {
                // We know we can try the shortcut version for an addition problem
                let sum = formItem.expected
                let sumsearch = formItem.formula.split(/\+/g)
                solutions = cryptarithmSumandSearch(sumsearch, sum, this.base, false, false)
            } else if (formItem.formula.match(/^[A-Z\-]*$/) !== null) {
                // Shortcut subtraction problems
                let sumsearch = formItem.formula.split(/-/g)
                let sum = sumsearch.shift()
                sumsearch.push(formItem.expected)
                // This is a subtraction one
                solutions = cryptarithmSumandSearch(sumsearch, sum, this.base, false, false)
            }
            // See if we were successful
            if (solutions.count === 1) {
                // We were, so propagate the information about the solution
                this.state.mapping = Object.assign({}, solutions.mapping);
                this.state.validmapping = true;
                this.state.difficulty = solutions.difficulty;
                this.doCipher();
                return;
            }
        }
        const { formulaSet, letterOrder } = buildFormulaSet(parsed);
        if (formulaSet.length === 0) {
            // Nothing verifiable was generated (for example a division with no
            // quotient).  Let them know instead of crashing the search.
            this.state.validmapping = false;
            $(".updnote").text('Invalid problem.  There is nothing verifiable to solve.  Enter a complete problem such as A+B=C, A/B=C or a full long division/square root layout.');
            return;
        }
        this.searchTracker = { backtracks: 0, maxBacktracks: Infinity, aborted: false, mapping: {} };
        if (letterOrder.length < 3) {
            // Not enough distinct letters for the stepped three letter search,
            // so just solve it synchronously (it will be fast)
            const res = solveCryptarithm(parsed, this.base);
            this.searchTracker.backtracks = res.backtracks;
            if (res.count === 1) {
                this.state.mapping = Object.assign({}, res.mapping);
            }
            this.showSearchResult(res.count, 100.0);
            return;
        }
        let legal = buildLegal(parsed, this.base);
        this.try(formulaSet, legal, letterOrder);
    }
    /**
     * Start the process of searching for matching formulas
     * @param formulaSet The set of formulas to match against (we only look at the first one at this level)
     * @param legal The possible legal values to match against
     * @param letterOrder The order of letters to be substituting for
     */
    public try(formulaSet: cryptarithmForumlaItem[], legal: legalMap, letterOrder: string[]) {
        this.trystep(formulaSet, legal, letterOrder, -1, 0, 0, 0)
    }
    /**
     * Try one level of the numbers to see if a solution can be matched
     * Note that this routine breaks for the UI to get a chance to update because the lower level code may
     * take some time to run.
     * @param formulaSet The set of formulas to try
     * @param legal The current mapping of arrays of legal values for each letter
     * @param letterOrder The order of letters to try
     * @param l1pos Position in the first set of letters to try
     * @param l2pos Position in the second set of letters to try
     * @param l3pos Position in the third set of letters to try
     * @param found Number of solutions found.
     * @returns 
     */
    public trystep(formulaSet: cryptarithmForumlaItem[], legal: legalMap, letterOrder: string[], l1pos: number, l2pos: number, l3pos: number, found: number) {
        const l1 = letterOrder[0]
        const l2 = letterOrder[1]
        const l3 = letterOrder[2]
        // First we need to pick the letter assignments that we are going to work from.
        for (; ;) {
            const l1len = legal[l1].length
            const l2len = legal[l2].length
            const l3len = legal[l3].length
            const pctdone = 100.0 * ((l1pos + ((l2pos + (l3pos * l2len)) * l1len)) / (l1len * l2len * l3len))
            // Find the first set of three values which are all unique
            l1pos++;
            if (l1pos >= l1len) {
                l1pos = 0;
                l2pos++;
                if (l2pos >= l2len) {
                    l2pos = 0;
                    l3pos++;
                    if (l3pos >= l3len) {
                        // WE ARE DONE!!!!
                        this.showSearchResult(found, 100.0);
                        return;
                    }
                }
            }
            const l1c = legal[l1][l1pos];
            const l2c = legal[l2][l2pos];
            const l3c = legal[l3][l3pos];
            if (l1c !== l2c && l1c !== l3c && l2c !== l3c) {
                const subLegal: legalMap = {}
                const used: Boolean[] = makeFilledArray(this.base, false)
                subLegal[l1] = [l1c]
                subLegal[l2] = [l2c]
                subLegal[l3] = [l3c]
                used[l1c] = true
                used[l2c] = true
                used[l3c] = true
                for (let i = 3; i < letterOrder.length; i++) {
                    let c = letterOrder[i]
                    subLegal[c] = filterLegal(legal[c], used);
                }
                // We have a working set.  Time to iterate over the entire formula.
                const newfound = tryFormulaLevel(3, formulaSet, subLegal, letterOrder, used, found, this.base, this.searchTracker)
                if (newfound !== found) {
                    found = newfound
                    if (found === 1) {
                        this.state.mapping = Object.assign({}, this.searchTracker.mapping);
                        this.showMapping(true);
                    } else {
                        // We have more than one solution so we are done
                        this.showSearchResult(found, pctdone)
                        return;
                    }
                }
                this.showSearchResult(found, pctdone)
                // Either one or no solutions, so keep trying to search
                setTimeout(() => { this.trystep(formulaSet, legal, letterOrder, l1pos, l2pos, l3pos, found) }, 1)
                return;
            }
        }
    }
    /**
     * Update the UI to show the search results
     * @param found Number of solutions found
     */
    public showSearchResult(found: number, pctdone: number) {
        let status = ""
        if (pctdone < 100.0) {
            status = String(Math.round(pctdone)) + "% Complete - ";
        }
        if (found === 1) {
            this.state.validmapping = true;
            if (this.searchTracker !== undefined) {
                this.state.difficulty = difficulty_conv(this.searchTracker.backtracks);
            }
            if (status === "") {
                $(".updnote").text('One solution found.');
            } else {
                $(".updnote").text(status + 'One solution found. Searching for additional solutions');
            }
            this.updateOutput();
        } else if (found > 1) {
            this.state.validmapping = false;
            $(".updnote").text('Invalid problem.  More than one solution found.');
        } else if (status === "") {
            this.state.validmapping = false;
            $(".updnote").text('Invalid problem.  No solutions found.');
        } else {
            $(".updnote").text(status + 'Searching for solutions.  None found yet.');
        }
    }

    /**
     * Switch to problem generation mode
     */
    public doGenerate() {
        this.generatemode = true;
        this.updateOutput();
    }
    /**
     * Switch to problem edit mode
     */
    public doCipher() {
        this.generatemode = false;
        this.setSearching(false);
        this.updateOutput();
    }

    public setProblem(elem: HTMLElement) {
        const problem = $(elem).attr('data-prob')
        const replacement = $(elem).attr('data-sol')
        const difficulty = parseInt($(elem).attr('data-dif'))
        const soltext = $(elem).attr('data-soltext')
        this.setCipherString(problem)
        this.state.difficulty = difficulty
        if (soltext !== undefined && soltext !== '') {
            this.setSoltext(soltext)
        }
        // We need to set the replacements

        this.state.validmapping = true;
        this.state.mapping = {};
        for (let i = 0; i < replacement.length; i++) {
            const c = replacement.substring(i, i + 1)
            if (c !== '?') {
                this.state.mapping[c] = i
            }
        }
        this.doCipher()
    }
    /**
     * Enable/disable showing of a difficulty level
     * @param elem Element that they clicked on for filtering difficulty
     */
    public filterDifficulty(elem: HTMLElement) {
        let jqelem = $(elem)
        const filter = (jqelem.attr('id') as string).substring(1, 2)
        if (jqelem.is(":checked")) {
            $('.CD' + filter).show()
        } else {
            $('.CD' + filter).hide()
        }
        this.countHidden()
    }

    /**
     * Set up all the HTML DOM elements so that they invoke the right functions
     */
    public attachHandlers(): void {
        super.attachHandlers();
        $('.tall')
            .off('click')
            .on('click', () => {
                this.enableAllTargets()
            })

        $('.tnone')
            .off('click')
            .on('click', () => {
                this.disableTargets()
            })
        $('.taddsub')
            .off('click')
            .on('click', () => {
                this.enableTargets('add')
            })
        $('.tmul')
            .off('click')
            .on('click', () => {
                this.enableTargets('mul')
            })
        $('.tdiv')
            .off('click')
            .on('click', () => {
                this.enableTargets('div')
            })
        $('.findprobs')
            .off('click')
            .on('click', () => {
                this.findProblems()
            })
        $('.findnumeric')
            .off('click')
            .on('click', () => {
                this.findNumericStart()
            })
        $('[name="genoptype"]')
            .off('click')
            .on('click', (e) => {
                $(e.target)
                    .siblings()
                    .removeClass('is-active');
                $(e.target).addClass('is-active');
                this.numericGenMode = ($(e.target).val() as string) === 'numeric';
                this.updateOutput();
            })
        $('#numword1')
            .off('input')
            .on('input', (e) => {
                this.numword1 = $(e.target).val() as string;
            })
        $('#numword2')
            .off('input')
            .on('input', (e) => {
                this.numword2 = $(e.target).val() as string;
            })
        $('#numop')
            .off('change')
            .on('change', (e) => {
                this.numop = $(e.target).val() as numericKindId;
                this.showNumericOpFields();
            })
        $('#numrem')
            .off('change')
            .on('change', (e) => {
                this.numremainder = $(e.target).prop('checked') as boolean;
            })
        $('.updmap')
            .off('click')
            .on('click', () => {
                this.markUndo('updmap')
                this.updateMap()
            })
        $('#generate')
            .off('click')
            .on('click', () => {
                this.doGenerate();
            })
        $('#docipher')
            .off('click')
            .on('click', () => {
                this.doCipher();
            })
        $('#soltext')
            .off('input')
            .on('input', (e) => {
                const soltext = $(e.target).val() as string;
                if (soltext !== this.state.soltext) {
                    this.markUndo('keyword');
                    if (this.setSoltext(soltext)) {
                        this.updateOutput();
                    }
                }
            });
        $('#suggestsol')
            .off('click')
            .on('click', () => {
                this.suggestSolText();
            })
        $('#solgenbtn')
            .off('click')
            .on('click', () => {
                this.populateSolTextSuggestions();
            })
        $('.solset')
            .off('click')
            .on('click', (e) => {
                this.useSolWord(e.target);
            })
        $('#stopsearch')
            .off('click')
            .on('click', () => {
                this.setSearching(false);
            })
        $('.useprob')
            .off('click')
            .on('click', (e) => {
                this.setProblem(e.target)
            })
        $('.difchk')
            .off('click')
            .on('click', (e) => {
                this.filterDifficulty(e.target)
            })
        $('#wordlist')
            .off('change')
            .on('change', (e) => {
                const wordliststr = ($(e.target).val() as string).trim().toUpperCase();
                let wordlist = [];
                if (wordliststr !== "") {
                    wordlist = wordliststr.split(/[^A-Z]+/);
                }
                if (wordlist.join(' ') !== this.wordlist.join(' ')) {
                    this.markUndo('wordlist');
                    if (this.setWordlist(wordlist)) {
                        this.updateOutput();
                    }
                }
            });


    }
}
