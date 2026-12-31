import { BoolMap, cloneObject, makeCallout } from '../common/ciphercommon';
import { ITestType, menuMode, toolMode } from '../common/cipherhandler';
import { getCipherTitle, ICipherType } from '../common/ciphertypes';
import { JTButtonItem } from '../common/jtbuttongroup';
import { JTTable } from '../common/jttable';
import { CipherTest, ITestState } from './ciphertest';

/**
 * CipherTestPrint
 *  Displays a printable version of test <n> if it exists (default 0).
 *  Otherwise it provies a link back to TestManage.html
 *
 */
export class CipherTestPrint extends CipherTest {
    public activeToolMode: toolMode = toolMode.codebusters;
    public defaultstate: ITestState = {
        cipherString: '',
        cipherType: ICipherType.Test,
        test: 0,
    };
    public state: ITestState = cloneObject(this.defaultstate) as ITestState;
    public cmdButtons: JTButtonItem[] = [];
    public pageNumber = 0;

    /**
     * Restore the state from either a saved file or a previous undo record
     * @param data Saved state to restore
     */
    public restore(data: ITestState, suppressOutput = false): void {
        const curlang = this.state.curlang;
        this.state = cloneObject(this.defaultstate) as ITestState;
        this.state.curlang = curlang;
        this.copyState(this.state, data);
        if (!suppressOutput) {
            this.updateOutput();
        }
    }
    public isFirefox(): boolean {
        return navigator.userAgent.toLowerCase().includes('firefox');
    }
    /**
     * Update the output based on current state settings.  This propagates
     * All values to the UI
     */
    public updateOutput(): void {
        super.updateOutput();
        this.setTestEditState(this.state.ressheet === 'y' ? 'ressheet' : 'testprint');
        this.setMenuMode(menuMode.test);
        if (this.state.ressheet === 'y') {
            $(".testpacket").hide()
            this.genTestQuestions($('<div/>'));
            $(".instructions").show()
        } else {
            $(".resourcesheet").hide()
            $('.testcontent').each((i, elem) => {
                this.genTestQuestions($(elem));
            });
            this.setTeamNumberPrefix();
        }
        // If we aren't on firefox, hide the warning
        if (!this.isFirefox()) {
            $(".firefox").hide();
        }
        $(".testurl").attr('href', `TestPrint.html?test=${this.state.test}`)
        $(".resurl").attr('href', `TestPrint.html?test=${this.state.test}&ressheet=y`)
        this.attachHandlers();
        // If launched with print=y (from the Test Manager Print menu),
        // open the browser print preview once the test has rendered.
        this.maybeAutoPrint();
    }
    /**
     * genPreCommands() Generates HTML for any UI elements that go above the command bar
     * @returns HTML DOM elements to display in the section
     */
    public genPreCommands(): JQuery<HTMLElement> {
        return this.genTestEditState(this.state.ressheet === 'y' ? 'ressheet' : 'testprint');
    }
    public ComputePageHeight(): number {
        const dpi = $('<div/>', {
            id: 'dpi',
            style: 'height: 1in; width: 1in; left: 100%; position: fixed; top: 100%;',
        });
        dpi.appendTo('body');
        const dpi_x = dpi[0].offsetWidth;
        const dpi_y = dpi[0].offsetHeight;
        dpi.remove();
        console.log('dpi_x=' + dpi_x + ' dpi_y=' + dpi_y);
        return dpi_y * 9.5;
    }
    public genPage(title: string): JQuery<HTMLElement> {
        const page = $('<div/>', { class: 'page' });
        page.append($('<div/>', { class: 'head' }).text(title));
        page.append($('<div/>', { class: 'headright' }).text(`Team Number:_${this.getTeamNumberPrefix()}_________`));
        page.append($('<div/>', { class: 'foot' }).text('Page ' + String(this.pageNumber)));
        this.pageNumber++;
        return page;
    }

    public genTestQuestions(elem: JQuery<HTMLElement>): void {
        const testcount = this.getTestCount();
        const errors: string[] = [];
        const checkQuestion = this.createQuestionChecker(errors);
        let usesMorseTable = false;
        let usesPortaTable = false;
        let usesVigenereTable = false;
        let usesDancingMenTable = false;
        let usesStandardGalacticAlphabetTable = false;
        let usesBaconianTable = false;
        let SpanishCount = 0;
        let SpecialBonusCount = 0;
        let specialBonusTypes: BoolMap<ICipherType> = {}

        elem.empty();
        $('.testerrors').empty();
        if (testcount === 0) {
            elem.append($('<h3>').text('No Tests Created Yet'));
        }
        if (this.state.test > testcount) {
            elem.append($('<h3>').text('Test not found'));
        }
        const test = this.getTestEntry(this.state.test);
        const pagesize = this.ComputePageHeight();
        const result = $('<div/>');
        elem.append(result);
        // console.log('Page Height is ' + pagesize + ' pixels.');
        const suffix = this.state.ressheet === 'y' ? 'Resource_Sheet' : 'Test'
        document.title = `${test.title}-${suffix}`
        $('.testtitle').text(test.title);
        const dt = new Date();
        // If we are at the end of the year, display the following year for tests.
        dt.setDate(dt.getDate() + 6);
        $('.testyear').text(dt.getFullYear());

        // Print custom header or default header on tests
        if (test.useCustomHeader) {
            if (test.customHeaderImage !== undefined && test.customHeaderImage !== '') {
                if (test.customHeader !== undefined && test.customHeader !== '') {
                    // Set the image source on the custom header (if it exists)
                    $('.custom-header').append($('<div/>').html(test.customHeader));
                    $('#custom-header-image').attr('src', test.customHeaderImage);
                    if ($('.custom-header').hasClass('noprint')) {
                        // Remove 'noprint' from custom header
                        $('.custom-header').removeClass('noprint');
                    }
                    if (!$('.default-header-imaged').hasClass('noprint')) {
                        // Set 'noprint' on default header with image space.
                        $('.default-header-imaged').addClass('noprint');
                    }
                } else {
                    // Set the image source on the default header with image
                    $('#default-header-image').attr('src', test.customHeaderImage);
                    if (!$('.custom-header').hasClass('noprint')) {
                        // Set 'noprint' on custom header
                        $('.custom-header').addClass('noprint');
                    }
                    if ($('.default-header-imaged').hasClass('noprint')) {
                        // Remove 'noprint' on default header with image space
                        $('.default-header-imaged').removeClass('noprint');
                    }
                }
                if (!$('.default-header').hasClass('noprint')) {
                    // Set 'noprint' on default header
                    $('.default-header').addClass('noprint');
                }
            } else {
                // Set custom header from user entered data
                $('.custom-header').html(test.customHeader);
                if ($('.custom-header').hasClass('noprint')) {
                    // Remove 'noprint' from custom header
                    $('.custom-header').removeClass('noprint');
                }
                if (!$('.default-header').hasClass('noprint')) {
                    // Set 'noprint' on default header
                    $('.default-header').addClass('noprint');
                }
                if (!$('.default-header-imaged').hasClass('noprint')) {
                    // Set 'noprint' on default header with image space.
                    $('.default-header-imaged').addClass('noprint');
                }
            }
        } else {
            if (!$('.custom-header').hasClass('noprint')) {
                // Set 'noprint' on custom-header
                $('.custom-header').addClass('noprint');
            }
            if ($('default-header').hasClass('noprint')) {
                // Remove 'noprint' on default header
                $('.default-header').removeClass('noprint');
            }
            if (!$('.default-header-imaged').hasClass('noprint')) {
                // Set 'noprint' on default header with image space.
                $('.default-header-imaged').addClass('noprint');
            }
        }

        $(".tsta,.tstb,.tstc").hide();
        if (test.timed === -1) {
            $(".timed").hide();
        }
        switch (test.testtype) {
            case ITestType.aregional:
            case ITestType.astate:
                $(".tsta").show();
                break;
            case ITestType.bregional:
            case ITestType.bstate:
                $(".tstb").show();
                break;
            case ITestType.cregional:
            case ITestType.cstate:
            default:
                $(".tstc").show();
                break
        }

        if (test.testtype === ITestType.astate || test.testtype === ITestType.bstate || test.testtype === ITestType.cstate) {
            $(".inv").hide()
        }
        this.runningKeys = undefined;
        this.qdata = [];
        let accumulated = 0;
        let qcount = 0;
        this.pageNumber = 1;
        let page = this.genPage(test.title);
        result.append(page);
        if (test.timed === -1) {
            // Division A Regional doesn't have a timed question, so don't print out
            // a message if it isn't there.
            if (this.requiresTimedQuestion(test.testtype)) {
                page.append($('<div/>', { class: 'noprint' }).append(
                    makeCallout($('<h3/>').text(`There is no timed question`), 'alert')))
            }
        } else {
            const cipherhandler = this.GetPrintFactory(test.timed);
            checkQuestion(cipherhandler.state, 0);
            let qerror = '';
            try {
                const timedquestion = this.printTestQuestion(
                    test.testtype,
                    -1,
                    cipherhandler,
                    'pagebreak timedq'
                );
                page.append(timedquestion);
            } catch (e) {
                const msg = 'Something went wrong generating the Timed Question.' + ' Error =' + e;
                page.append($('<h1>').text(msg));
            }
            qcount = 1;
            if (cipherhandler.state.specialbonus) {
                SpecialBonusCount++;
                errors.push(`The timed question can not be a special bonus question.`)
                specialBonusTypes[cipherhandler.state.cipherType] = true;
            }

            // Division A Regional doesn't have a timed question, but if one was
            // there, print it out, but generate an error message
            if (!this.requiresTimedQuestion(test.testtype)) {
                qerror = 'Not allowed for Division A Regional';
            } else {
                qerror = cipherhandler.CheckAppropriate(test.testtype, false);
            }
            if (qerror !== '') {
                errors.push('Timed Question: ' + qerror);
            }
        }
        for (let qnum = 0; qnum < test.count; qnum++) {
            const cipherhandler = this.GetPrintFactory(test.questions[qnum]);
            checkQuestion(cipherhandler.state, qnum + 1);
            let thisquestion: JQuery<HTMLElement> = null;
            try {
                thisquestion = this.printTestQuestion(test.testtype, qnum + 1, cipherhandler, '');
            } catch (e) {
                const msg =
                    'Something went wrong generating Question #' +
                    +String(qnum + 1) +
                    '. Error =' +
                    e;
                thisquestion = $('<h1>').text(msg);
            }
            /* Is this a xenocrypt?  if so we need the Spanish frequency */
            if (cipherhandler.state.curlang === 'es') {
                SpanishCount++;
            }
            if (cipherhandler.state.specialbonus) {
                SpecialBonusCount++;
                if (specialBonusTypes[cipherhandler.state.cipherType]) {
                    errors.push(`More than one special bonus question is the same ${getCipherTitle(cipherhandler.state.cipherType)} type cipher.`)
                }
                specialBonusTypes[cipherhandler.state.cipherType] = true;
            }
            /* Does this cipher involve morse code? */
            if (cipherhandler.usesMorseTable) {
                usesMorseTable = true;
            }
            if (cipherhandler.usesPortaTable) {
                usesPortaTable = true;
            }
            if (cipherhandler.usesBaconianTable) {
                usesBaconianTable = true;
            }
            if (cipherhandler.usesVigenereTable) {
                usesVigenereTable = true;
            }
            if (cipherhandler.usesDancingMenTable) {
                usesDancingMenTable = true;
            }
            if (cipherhandler.usesStandardGalacticAlphabetTable) {
                usesStandardGalacticAlphabetTable = true;
            }
            // In order to determine the size of the question, we need to
            // insert it into a temporary div that is part of the document
            // We set the style as if it is a print element (with the help of code in styles.css)
            // and add a filler element at the bottom to make sure that the bottom margin is taken
            // into account.
            const sizeDiv = $('<div/>', { class: 'printchk' });
            const filler = $('<p/>').text('...')
            sizeDiv.append(thisquestion)
            sizeDiv.append(filler);
            page.append(sizeDiv);
            const thisheight = sizeDiv.outerHeight() - filler.outerHeight();
            // Height was determined so remove the temporary filler at the bottom
            filler.remove();
            // And remove the printchk class so it prints normally
            sizeDiv.removeClass('printchk');
            // If the page is full, start a new one and put this content onto it
            if (thisheight + accumulated > pagesize || qcount > 1) {
                page = this.genPage(test.title);
                result.append(page);
                thisquestion.detach().appendTo(page);
                accumulated = 0;
                qcount = 0;
            }
            qcount++;
            accumulated += thisheight;
            console.log(
                qnum +
                ': height=' +
                thisquestion.outerHeight() +
                ' bodyheight=' +
                document.body.clientHeight
            );
            const qerror = cipherhandler.CheckAppropriate(test.testtype, false);
            if (qerror !== '') {
                errors.push('Question ' + String(qnum + 1) + ': ' + qerror);
            }
        }
        // Since the handlers turn on the file menus sometimes, we need to turn them back off
        this.setMenuMode(menuMode.test);

        /**
         * Now that we have generated the data for the test, output any running keys used
         */
        if (this.runningKeys !== undefined) {
            $('#runningkeys').append($('<h2/>').text('Famous Phrases'));
            for (const ent of this.runningKeys) {
                $('#runningkeys').append(
                    $('<div/>', {
                        class: 'runtitle',
                    }).text(ent.title)
                );
                $('#runningkeys').append(
                    $('<div/>', {
                        class: 'runtext',
                    }).text(ent.text)
                );
            }
        }
        this.checkTestLimits(errors, test, SpanishCount, SpecialBonusCount, specialBonusTypes);

        /**
         * See if we need to show/hide the Morse Code Table
         */
        if (usesMorseTable) {
            $('.morsetable').show();
        } else {
            $('.morsetable').hide();
        }
        /**
         * See if we need to show/hide the Porta Code Table
         */
        if (usesPortaTable) {
            $('.portatable').show();
        } else {
            $('.portatable').hide();
        }
        /**
         * See if we need to show/hide the Baconian Code Table
         */
        if (usesBaconianTable) {
            $('.baconiantable').show();
        } else {
            $('.baconiantable').hide();
        }
        /**
         * See if we need to show/hide the Vigenere Code Table
         */
        if (usesVigenereTable) {
            $('.vigeneretable').show();
        } else {
            $('.vigeneretable').hide();
        }
        /**
         * See if we need to show/hide the Dancing Men Table
         */
        if (usesDancingMenTable) {
            $('.dancingmentable').show();
        } else {
            $('.dancingmentable').hide();
        }
        /**
         * See if we need to show/hide the Standard Galactic Alphabet Table
         */
        if (usesStandardGalacticAlphabetTable) {
            $('.sgatable').show();
        } else {
            $('.sgatable').hide();
        }
        /**
         * Lastly we need to print out the score table
         */
        const table = new JTTable({
            class: 'cell shrink testscores',
        });
        let hastimed = false;
        let hasSpecialBonus = false;
        table
            .addHeaderRow()
            .add('Question')
            .add('Value')
            .add('Incorrect letters')
            .add('Deduction')
            .add('Score');
        for (const qitem of this.qdata) {
            let qtitle = '';
            if (qitem.qnum === -1) {
                qtitle = 'Timed';
                hastimed = true;
            } else {
                qtitle = String(qitem.qnum);
                if (qitem.specialBonus) {
                    hasSpecialBonus = true;
                    qtitle += '&#9733;';
                }
            }
            const trow = table
                .addBodyRow()
                .add({
                    settings: { class: 't' },
                    content: qtitle,
                })
                .add({
                    settings: { class: 'v' },
                    content: String(qitem.points),
                });
            trow.add('')
                .add({
                    settings: { class: 'nomistakes' },
                    content: (qitem.noMistakes ? '≡' : '')
                })
                .add({
                    settings: { class: 'specialindicator' },
                    content: (qitem.specialBonus ? '&#9733;' : '')
                });
        }
        qcount = (hastimed ? 1 : 0) + this.qdata.length
        let specialclass = ''
        if (qcount > 29) {
            $(".reduce").addClass("reduced")
            if (qcount > 30) {
                specialclass = 'reduced'
            }
        }
        // If we had a timed question, we put in the slot for the bonus
        if (hastimed || hasSpecialBonus) {
            let label = 'Bonuses';
            let timedBonus = 'Timed:';
            let specialPoints = 'Special Bonus:&nbsp;&nbsp;&#9733; = 150;&nbsp;&nbsp;&#9733;&#9733; = 400;&nbsp;&nbsp;&#9733;&#9733;&#9733; = 750';
            if (hastimed && !hasSpecialBonus) {
                specialPoints = ''
                label = 'Timed Bonus';
            } else if (!hastimed && hasSpecialBonus) {
                label = 'Special Bonus';
                timedBonus = '';
            }

            table
                .addFooterRow({ class: specialclass })
                .add(label)
                .add(timedBonus)
                .add({
                    settings: { colspan: 2, class: 'grey spb' },
                    content: specialPoints,
                })
                .add('');
        }
        table
            .addFooterRow({ class: specialclass })
            .add('Final Score')
            .add({ settings: { colspan: 4 }, content: '' });
        $('#scoretable').append(table.generate());
    }

    /**
     * Returns the 'division' letter for pre-populating the team number field in the printed test.
     */
    public getTeamNumberPrefix(): string {
        const test = this.getTestEntry(this.state.test);

        let teamPrefix = '';

        if (this.isDivisionA(test.testtype)) {
            teamPrefix = 'A';
        }
        else if (test.testtype === ITestType.bregional || test.testtype === ITestType.bstate) {
            teamPrefix = 'B';
        }
        else if (test.testtype === ITestType.cregional || test.testtype === ITestType.cstate) {
            teamPrefix = 'C';
        }
        return teamPrefix;
    }

    /**
     * Pre-set the Division letter in the Team Number field on the score sheet so kids just have to write their number.
     */
    public setTeamNumberPrefix(): void {
        $(".test-division").append($('<strong/>').text(this.getTeamNumberPrefix()));
    }
}
