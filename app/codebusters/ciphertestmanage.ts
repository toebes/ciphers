import { cloneObject, timestampToFriendly } from '../common/ciphercommon';
import { CipherHandler, IState, ITest, ITestType, menuMode, testTypeNames, toolMode } from '../common/cipherhandler';
import { ICipherType } from '../common/ciphertypes';
import { JTFDialog } from '../common/jtfdialog';
import { JTFLabeledInput } from '../common/jtflabeledinput';
import { JTTable } from '../common/jttable';
import { CipherTest, ITestState } from './ciphertest';
import {
    initCloudAuth,
    isCloudAvailable,
    isSignedIn,
    onCloudAuthChanged,
    waitForCloudAuth,
} from './cloudauth';
import {
    createCloudTest,
    deleteCloudTest,
    getCloudTest,
    isCloudId,
    listMyCloudTests,
    shareCloudTest,
    unshareCloudTest,
} from './cloudstore';
import { cloudPayloadToSource, sourceToCloudContent } from './cloudsync';

const localTestSortKey = 'Codebusters-TestManager-Sort';
const localTestSortColumns = [
    { field: 'title', label: 'Title' },
    { field: 'type', label: 'Test Type' },
    { field: 'questions', label: 'Questions' },
    { field: 'created', label: 'Created' },
] as const;

/**
 * CipherTestManage
 *    This shows a list of all tests.
 *    Each line has a line with buttons at the start
 *       <Edit> <Duplicate> <Delete> <Print> <Export> Test Title  #questions
 *  The command buttons available are
 *       <New Test><EXPORT><IMPORT>
 *
 *  When cloud storage is configured and the user is signed in, a second
 *  "Cloud Tests" section lists tests stored in / shared via Firebase.
 */
export class CipherTestManage extends CipherTest {
    public activeToolMode: toolMode = toolMode.codebusters;

    constructor() {
        super();
        this.cmdButtons.push({ title: 'Delete All Tests', color: 'alert', id: 'deletealltests' });
    }

    public defaultstate: ITestState = {
        cipherString: '',
        cipherType: ICipherType.Test,
    };
    public state: ITestState = cloneObject(this.defaultstate) as IState;
    /* Boolean indicating that this is an active Scilympiad test */
    public isScilympiad: boolean = false;
    public localTestTypeFilter: ITestType | 'all' = 'all';

    /** True once we've subscribed to cloud auth changes (subscribe only once). */
    cloudSubscribed = false;
    /** The cloud test currently targeted by the share dialog. */
    shareExtId = '';

    /**
     * Restore the state from either a saved file or a previous undo record
     * @param data Saved state to restore
     */
    public restore(data: ITestState, suppressOutput = false): void {
        const curlang = this.state.curlang;
        this.state = cloneObject(this.defaultstate) as IState;
        this.state.curlang = curlang;
        this.copyState(this.state, data);
        /** See if we have to import an XML file */
        this.checkXMLImport();
        if (!suppressOutput) {
            this.setUIDefaults();
            this.updateOutput();
        }
    }
    /**
     * Update the output based on current state settings.  This propagates
     * All values to the UI
     */
    public updateOutput(): void {
        super.updateOutput();
        this.setMenuMode(menuMode.test);
        $('.testlist').each((i, elem) => {
            $(elem).replaceWith(this.genTestList());
        });
        $('.cloudtestlist').each((i, elem) => {
            $(elem).replaceWith(this.genCloudTestSection());
        });
        this.attachHandlers();
        this.ensureCloudInit();
    }
    /**
     * Inject the share dialog into the page's main menu area so Foundation can
     * manage its lifecycle.
     */
    public createMainMenu(): JQuery<HTMLElement> {
        const result = super.createMainMenu();
        result.append(this.createShareDlg());
        result.append(this.createDeleteTestDlg());
        result.append(this.createDeleteAllTestsDlg());
        return result;
    }

    /**
     * Create the hidden dialog used to confirm deleting all locally stored tests.
     */
    private createDeleteAllTestsDlg(): JQuery<HTMLElement> {
        const dlgContents = $('<div/>', {
            class: 'callout alert',
        })
            .append($('<h4/>').text('DANGER: This operation cannot be undone.'))
            .append($('<p/>').append($('<strong/>', { id: 'delalltestq' })))
            .append($('<p/>').text('If you want to make a backup of your tests first, you can use the Export Tests button.'))
            .append(
                $('<label/>', { for: 'delalltestconfirm' })
                    .append($('<input/>', { id: 'delalltestconfirm', type: 'checkbox' }))
                    .append(' I understand that all locally stored tests will be deleted and I have backed up the tests I want to keep.')
            );
        return JTFDialog(
            'delalltestdlg',
            'Delete All Tests',
            dlgContents,
            'okdelalltests',
            'Yes, Delete All Tests'
        );
    }

    /**
     * Create the hidden dialog used to confirm deleting a test
     */
    private createDeleteTestDlg(): JQuery<HTMLElement> {
        const dlgContents = $('<div/>', {
            class: 'callout alert',
        })
            .append($('<div/>').append($('<strong/>', { id: 'deltestq' }).text('This will delete the test.')))
            .append(
                'This operation cannot be undone. ' +
                'Please make sure you have saved a copy in case you need it. ' +
                '  Are you sure you want to do this?'
            );
        return JTFDialog(
            'deltestdlg',
            'Delete Test',
            dlgContents,
            'okdeltest',
            'Yes, Delete it!'
        );
    }
    /**
     * Prompt the user to confirm deleting a test and delete it when confirmed
     * @param entry Test entry to delete
     */
    public gotoDeleteTest(entry: number): void {
        const test = this.getTestEntry(entry);
        $('#okdeltest')
            .off('click')
            .on('click', (e) => {
                this.deleteTest(entry);
                $('#deltestdlg').foundation('close');
            });
        $('#deltestq').text('This will delete the test "' + test.title + '".');
        $('#okdeltest').removeAttr('disabled');
        $('#deltestdlg').foundation('open');
    }

    /**
     * Remove all locally stored tests without affecting online cloud tests.
     * @returns True when the local test entries were removed.
     */
    public deleteAllTests(): boolean {
        if (!this.storage.isAvailable()) {
            alert('Unable to delete tests, local storage not defined.');
            return false;
        }
        const testCount = this.getTestCount();
        for (let entry = 0; entry < testCount; entry++) {
            this.storage.remove(this.getTestName(entry));
        }
        const error = this.setTestCount(0);
        if (error !== '') {
            alert(error);
            return false;
        }
        this.updateOutput();
        return true;
    }

    /**
     * Open the guarded confirmation dialog for deleting all locally stored tests.
     */
    public gotoDeleteAllTests(): void {
        const testCount = this.getTestCount();
        if (testCount <= 0) {
            return;
        }

        const checkbox = $('#delalltestconfirm');
        const confirmButton = $('#okdelalltests');
        checkbox.prop('checked', false);
        confirmButton.attr('disabled', 'true');
        const testWord = testCount === 1 ? 'test' : 'tests';
        $('#delalltestq').text(`This will permanently delete all ${testCount} locally stored ${testWord}.`);
        checkbox
            .off('change')
            .on('change', () => {
                if (checkbox.prop('checked')) {
                    confirmButton.removeAttr('disabled');
                } else {
                    confirmButton.attr('disabled', 'true');
                }
            });
        confirmButton
            .off('click')
            .on('click', (event) => {
                event.preventDefault();
                if (!checkbox.prop('checked')) {
                    return;
                }
                if (this.deleteAllTests()) {
                    $('#delalltestdlg').foundation('close');
                }
            });
        $('#delalltestdlg').foundation('open');
    }

    /**
     * Add the hidden Sign In entry point for coaches.  The button is only
     * visible while the reveal key (Ctrl, or Option on a Mac) is held.
     */
    public updateLoginInfo(): void {
        super.updateLoginInfo();
        if (
            !isCloudAvailable() ||
            this.getConfigString(CipherHandler.KEY_USER_ID, '') !== ''
        ) {
            return;
        }
        const container = $('.login-info');
        if (container.length === 0) {
            return;
        }
        container.append(
            $('<a/>', {
                class: 'login-reveal login-signin button',
                type: 'button',
                style: 'display: none;',
            }).text('Sign In')
        );
        $('.login-reveal')
            .off('click')
            .on('click', () => {
                this.goToAuthenticationPage();
            });
        const isMac = window.navigator.userAgent.indexOf('Mac') !== -1;
        $(document)
            .off('keydown.loginreveal keyup.loginreveal')
            .on('keydown.loginreveal', (e) => {
                if (isMac ? e.altKey : e.ctrlKey) {
                    $('.login-reveal').show();
                }
            })
            .on('keyup.loginreveal', (e) => {
                if (!(isMac ? e.altKey : e.ctrlKey)) {
                    $('.login-reveal').hide();
                }
            });
        $(window)
            .off('blur.loginreveal')
            .on('blur.loginreveal', () => {
                $('.login-reveal').hide();
            });
    }
    /**
     *
     */
    /**
     * Load local Test Manager rows and assign missing creation dates in storage order.
     * @returns Visible local tests with their original storage indexes.
     */
    public getLocalTestRows(): { entry: number; test: ITest; type: string; questions: number }[] {
        const rows: { entry: number; test: ITest; type: string; questions: number }[] = [];
        const testcount = this.getTestCount();
        let inferredDate = Date.UTC(2000, 0, 1);
        for (let entry = testcount - 1; entry >= 0; entry--) {
            const test = this.getTestEntry(entry);
            if (isCloudId(test.cloudExtId)) {
                continue;
            }
            if (!Number.isFinite(test.createdAt)) {
                test.createdAt = inferredDate;
                test.legacyCreateDate = true;
                this.storage.set(this.getTestName(entry), test);
            }
            inferredDate = Math.min(inferredDate, test.createdAt) - 1;
            rows.push({
                entry,
                test,
                type: testTypeNames[test.testtype] ?? 'none',
                questions: test.count + (test.timed >= 0 ? 1 : 0),
            });
        }
        return rows;
    }

    /**
     * Render the local Test Manager with its saved sort order and current type filter.
     * @returns Test Manager list and controls.
     */
    public genTestList(): JQuery<HTMLElement> {
        const result = $('<div/>', { class: 'testlist' });
        const rows = this.getLocalTestRows();
        if (rows.length === 0) {
            result.append($('<h3>').text('No Tests Created Yet'));
            return result;
        }

        const types = Array.from(new Map(rows.map(({ test, type }) => [test.testtype || ITestType.None, type])));
        types.sort((a, b) => a[1].localeCompare(b[1]));
        if (!types.some(([value]) => value === this.localTestTypeFilter)) {
            this.localTestTypeFilter = 'all';
        }
        const options = $([
            $('<option/>', { value: 'all' }).text('All test types')[0],
            ...types.map(([value, type]) => $('<option/>', { value }).text(type)[0]),
        ]);
        result.append(JTFLabeledInput(
            'Filter Tests by Type', 'select', 'local-test-type-filter', this.localTestTypeFilter, 'small-12', options
        ));

        const [storedField, storedDirection] = (this.storage.get(localTestSortKey) || '').split(':');
        const sortColumn = localTestSortColumns.find(({ field }) => field === storedField);
        const sortField = sortColumn?.field ?? 'created';
        const descending = sortColumn === undefined || storedDirection === 'desc';
        const visible = rows.filter(({ test }) => this.localTestTypeFilter === 'all' ||
            (test.testtype || ITestType.None) === this.localTestTypeFilter);
        visible.sort((a, b) => {
            const comparison = sortField === 'title' ? a.test.title.localeCompare(b.test.title)
                : sortField === 'type' ? a.type.localeCompare(b.type)
                    : sortField === 'questions' ? a.questions - b.questions
                        : a.test.createdAt - b.test.createdAt;
            return (descending ? -comparison : comparison) || b.entry - a.entry;
        });

        const table = new JTTable({ class: 'cell shrink' });
        const header = table.addHeaderRow().add('Action');
        for (const { field, label } of localTestSortColumns) {
            const active = field === sortField;
            const direction = active && !descending ? 'desc' : 'asc';
            const arrow = active ? (descending ? ' ▼' : ' ▲') : '';
            header.add({
                settings: active ? { 'aria-sort': descending ? 'descending' : 'ascending' } : {},
                content: $('<button/>', {
                    type: 'button',
                    class: 'local-test-sort',
                    'data-field': field,
                    'data-direction': direction,
                }).text(label + arrow),
            });
        }

        for (const { entry, test, type, questions } of visible) {
            const row = table.addBodyRow();
            const buttons = $('<div/>', { class: 'button-group rounded shrink' });
            buttons.append(
                $('<a/>', {
                    'data-entry': entry,
                    type: 'button',
                    class: 'testedit button',
                }).text('Edit')
            );
            buttons.append(
                $('<a/>', {
                    'data-entry': entry,
                    type: 'button',
                    class: 'testcopy button',
                }).text('Duplicate')
            );
            buttons.append(
                $('<a/>', {
                    'data-entry': entry,
                    type: 'button',
                    class: 'testdel alert button',
                }).text('Delete')
            );
            // NOTE: Disable interactive tests
            // buttons.append(
            //     $('<a/>', {
            //         'data-entry': entry,
            //         type: 'button',
            //         class: 'testint button',
            //     }).text('Interactive Test')
            // );


            // Cloud actions are only offered once the user has signed in (on
            // the dedicated Login page) - signed-out users never see them.
            if (isCloudAvailable() && isSignedIn()) {
                buttons.append(
                    $('<a/>', {
                        'data-entry': entry,
                        type: 'button',
                        class: 'testtocloud button',
                    }).text('Copy to Cloud')
                );
            }

            buttons.append(this.makeActionTrigger('Print', 'print'));
            buttons.append(this.makeActionTrigger('Export', 'export'));

            const wrap = $('<div/>', {
                class: 'grid-x action-menu-wrap',
                style: 'position: relative;',
            }).append(buttons);

            wrap.append(
                this.makeActionPane(entry, 'print', [
                    { title: 'Test Packet', class: 'testprt' },
                    { title: 'Answer Key', class: 'testans' },
                    { title: 'Answers and Solutions', class: 'testsols' },
                ])
            );
            wrap.append(
                this.makeActionPane(entry, 'export', [
                    { title: 'Export to JSON', class: 'testexportjson' },
                    { title: 'Export to LaTeX', class: 'testlatex' },
                ])
            );

            row.add(wrap)
                .add(test.title)
                .add(type)
                .add(String(questions))
                .add(test.legacyCreateDate ? 'Unknown' : timestampToFriendly(test.createdAt, false));
        }
        result.append(table.generate());
        return result;
    }
    /**
     * Build the (initially empty) shell for the cloud tests section.  Its body
     * is filled asynchronously by refreshCloudTests().
     */
    public genCloudTestSection(): JQuery<HTMLElement> {
        const container = $('<div/>', { class: 'cloudtestlist' });
        // The whole section stays hidden until the user has signed in.
        if (!isCloudAvailable() || !isSignedIn()) {
            return container;
        }
        container.append($('<h3/>').text('Cloud Tests'));
        container.append($('<div/>', { class: 'cloudtests-body' }));
        return container;
    }
    /**
     * Subscribe (once) to cloud auth changes and trigger an initial load.  On
     * later calls just refresh the list.
     */
    ensureCloudInit(): void {
        if (!isCloudAvailable()) {
            return;
        }
        if (this.cloudSubscribed) {
            void this.refreshCloudTests();
            return;
        }
        this.cloudSubscribed = true;
        initCloudAuth();
        // Firebase restores an existing session asynchronously, so the
        // sign-in-gated pieces (Copy to Cloud buttons, Cloud Tests section)
        // must be re-rendered whenever the auth state changes.
        onCloudAuthChanged(() => {
            $('.testlist').each((i, elem) => {
                $(elem).replaceWith(this.genTestList());
            });
            $('.cloudtestlist').each((i, elem) => {
                $(elem).replaceWith(this.genCloudTestSection());
            });
            this.attachHandlers();
            void this.refreshCloudTests();
        });
    }
    /**
     * Populate the cloud tests body based on the current auth state.
     */
    async refreshCloudTests(): Promise<void> {
        const body = $('.cloudtests-body');
        if (body.length === 0 || !isCloudAvailable()) {
            return;
        }
        if (!isSignedIn()) {
            // Signed out: the section shell is empty (genCloudTestSection) and
            // no sign-in prompt is shown here.
            body.empty();
            return;
        }
        body.empty().append($('<p/>').text('Loading your cloud tests\u2026'));
        try {
            const tests = await listMyCloudTests();
            body.empty();
            if (tests.length === 0) {
                body.append(
                    $('<p/>').text(
                        'No cloud tests yet. Use "Copy to Cloud" on a local test to get started.'
                    )
                );
            } else {
                const table = new JTTable({ class: 'cell shrink cloudtestlist' });
                let row = table.addHeaderRow();
                row.add('Action').add('Title').add('Questions').add('Access');

                for (const test of tests) {
                    row = table.addBodyRow();
                    const buttons = $('<div/>', { class: 'button-group rounded shrink' });
                    buttons.append(
                        $('<a/>', {
                            'data-ext': test.extId,
                            type: 'button',
                            class: 'cloudedit button',
                        }).text('Edit')
                    );
                    buttons.append(
                        $('<a/>', {
                            'data-ext': test.extId,
                            type: 'button',
                            class: 'cloudtolocal button',
                        }).text('Copy to Local')
                    );
                    if (test.isOwner) {
                        buttons.append(
                            $('<a/>', {
                                'data-ext': test.extId,
                                type: 'button',
                                class: 'cloudshare button',
                            }).text('Share')
                        );
                        buttons.append(
                            $('<a/>', {
                                'data-ext': test.extId,
                                type: 'button',
                                class: 'clouddel alert button',
                            }).text('Delete')
                        );
                    }

                    let access: string;
                    if (test.isOwner) {
                        const shared = test.editorEmails.length;
                        const pending = test.pendingInvites.length;
                        access = 'Owner';
                        if (shared > 0 || pending > 0) {
                            access += ` \u2022 shared with ${shared}`;
                            if (pending > 0) {
                                access += ` (${pending} pending)`;
                            }
                        }
                    } else {
                        access = 'Shared by ' + test.ownerEmail;
                    }

                    row.add(buttons)
                        .add(test.title)
                        .add(String(test.questionCount))
                        .add(access);
                }
                body.append(table.generate());
            }
        } catch (e) {
            console.error('Unable to load cloud tests', e);
            body.empty().append(
                $('<div/>', { class: 'callout alert' }).text(
                    'Unable to load cloud tests. Please try again.'
                )
            );
        }
        this.attachCloudHandlers();
    }
    attachCloudHandlers(): void {
        $('.cloudedit')
            .off('click')
            .on('click', (e) => {
                void this.editCloudTest($(e.target).attr('data-ext'));
            });
        $('.cloudtolocal')
            .off('click')
            .on('click', (e) => {
                void this.copyCloudToLocal($(e.target).attr('data-ext'));
            });
        $('.cloudshare')
            .off('click')
            .on('click', (e) => {
                this.openShareDialog($(e.target).attr('data-ext'));
            });
        $('.clouddel')
            .off('click')
            .on('click', (e) => {
                void this.deleteCloudTestEntry($(e.target).attr('data-ext'));
            });
    }
    /**
     * Copy a local test up to the cloud as a brand-new owned cloud test.  The
     * local test is left untouched.
     * @param entry Local test index
     */
    public async copyTestToCloud(entry: number): Promise<void> {
        if (!isSignedIn()) {
            this.goToAuthenticationPage();
            return;
        }
        try {
            const source = this.generateTestData(this.getTestEntry(entry));
            const content = sourceToCloudContent(source);
            await createCloudTest(content);
            void this.refreshCloudTests();
            alert('Test copied to the cloud.');
        } catch (e) {
            console.error('Copy to cloud failed', e);
            alert('Unable to copy this test to the cloud.');
        }
    }
    /**
     * Copy a cloud test down into local storage as a new local test.  The cloud
     * copy is left untouched.
     * @param extId Cloud test id
     */
    public async copyCloudToLocal(extId: string | undefined): Promise<void> {
        if (extId === undefined) {
            return;
        }
        try {
            const cloud = await getCloudTest(extId);
            if (cloud === null) {
                alert('Unable to load that cloud test.');
                return;
            }
            const source = cloudPayloadToSource(cloud.payload);
            if (source === null) {
                alert('That cloud test could not be read.');
                return;
            }
            // Force a new test AND new cipher entries so the local copy is fully
            // independent - editing it must never affect the cloud test.
            this.processTestXML(source, false, true, true);
            this.updateOutput();
            alert('Cloud test copied to your local tests.');
        } catch (e) {
            console.error('Copy to local failed', e);
            alert('Unable to copy that cloud test locally.');
        }
    }
    /**
     * Open a cloud test for editing.  The test lives entirely in the cloud; we
     * fetch a fresh copy (which also verifies the user has read access via the
     * Firestore rules), drop it into an isolated "CloudEdit-*" storage namespace
     * that never mixes with the user's local tests, and open the Test Generator
     * pointed at that namespace via a `cloudedit=<ext-id>` URL.  Every save from
     * then on mirrors back up to the cloud test.  Because we always re-hydrate
     * from the cloud on open, edits made by collaborators are always picked up.
     * @param extId Cloud test id
     */
    public async editCloudTest(extId: string | undefined): Promise<void> {
        if (extId === undefined) {
            return;
        }
        const user = await waitForCloudAuth();
        if (user === null) {
            this.goToAuthenticationPage(false, window.location.href);
            return;
        }
        let cloud;
        try {
            cloud = await getCloudTest(extId);
        } catch (e) {
            // A permission-denied read (no access) lands here.
            console.error('Edit cloud test failed', e);
            alert('You do not have access to that cloud test.');
            return;
        }
        if (cloud === null) {
            alert('Unable to load that cloud test.');
            return;
        }
        // Force a fresh pull when the Test Generator loads (so we pick up any
        // edits made by collaborators since this scratch copy was last used).
        this.setConfigString(CipherHandler.CLOUD_LOADED_KEY, '');
        // The test lives entirely in the cloud; the Test Generator hydrates it
        // into the isolated scratch namespace from the `cloudedit` URL.
        location.assign('TestGenerator.html?cloudedit=' + encodeURIComponent(extId) + '&test=0');
    }
    /**
     * Delete a cloud test (owner only).
     * @param extId Cloud test id
     */
    public async deleteCloudTestEntry(extId: string | undefined): Promise<void> {
        if (extId === undefined) {
            return;
        }
        if (!confirm('Delete this cloud test for everyone it is shared with? This cannot be undone.')) {
            return;
        }
        try {
            await deleteCloudTest(extId);
            void this.refreshCloudTests();
        } catch (e) {
            console.error('Delete cloud test failed', e);
            alert('Unable to delete that cloud test.');
        }
    }
    /**
     * Build the share dialog shell.  Its contents are populated per-test when
     * openShareDialog() runs.
     */
    public createShareDlg(): JQuery<HTMLElement> {
        const dlgContents = $('<div/>');
        dlgContents.append(
            $('<p/>').text(
                'Share this test by email. People you share with can edit it. Only you can share or delete it.'
            )
        );
        const inputGroup = $('<div/>', { class: 'input-group' });
        inputGroup.append(
            $('<input/>', {
                type: 'email',
                id: 'cloudShareEmail',
                class: 'input-group-field',
                placeholder: 'name@example.com',
            })
        );
        inputGroup.append(
            $('<div/>', { class: 'input-group-button' }).append(
                $('<a/>', { class: 'button cloud-share-add', type: 'button' }).text('Share')
            )
        );
        dlgContents.append(inputGroup);
        dlgContents.append($('<div/>', { class: 'cloud-share-status' }));
        dlgContents.append($('<div/>', { class: 'cloud-share-list' }));
        dlgContents.append(
            $('<div/>', { class: 'expanded button-group' }).append(
                $('<a/>', { class: 'secondary button', 'data-close': '' }).text('Done')
            )
        );
        return JTFDialog('cloudShareDLG', 'Share Test', dlgContents);
    }
    /**
     * Open the share dialog for a specific cloud test and populate its list.
     * @param extId Cloud test id
     */
    public openShareDialog(extId: string | undefined): void {
        if (extId === undefined) {
            return;
        }
        this.shareExtId = extId;
        $('#cloudShareEmail').val('');
        this.setShareStatus('', false);
        void this.refreshShareList();
        $('.cloud-share-add')
            .off('click')
            .on('click', () => {
                void this.doShare();
            });
        $('#cloudShareDLG').foundation('open');
    }
    /**
     * Show a status/error message inside the share dialog.
     */
    setShareStatus(message: string, isError: boolean): void {
        const status = $('.cloud-share-status');
        status.text(message);
        status.toggleClass('alert-text', isError);
    }
    /**
     * Re-fetch the current test and render its collaborators / pending invites.
     */
    async refreshShareList(): Promise<void> {
        const list = $('.cloud-share-list');
        list.empty();
        const cloud = await getCloudTest(this.shareExtId);
        if (cloud === null) {
            return;
        }
        const entries: { email: string; pending: boolean }[] = [];
        for (const email of cloud.editorEmails) {
            entries.push({ email, pending: cloud.pendingInvites.indexOf(email) !== -1 });
        }
        for (const email of cloud.pendingInvites) {
            if (cloud.editorEmails.indexOf(email) === -1) {
                entries.push({ email, pending: true });
            }
        }
        if (entries.length === 0) {
            list.append($('<p/>').text('Not shared with anyone yet.'));
            return;
        }
        const table = new JTTable({ class: 'cell shrink cloud-share-table' });
        let row = table.addHeaderRow();
        row.add('Person').add('Status').add('');
        for (const entry of entries) {
            row = table.addBodyRow();
            row.add(entry.email)
                .add(entry.pending ? 'Pending' : 'Editor')
                .add(
                    $('<a/>', {
                        'data-email': entry.email,
                        class: 'cloud-share-remove alert button tiny',
                        type: 'button',
                    }).text('Remove')
                );
        }
        list.append(table.generate());
        $('.cloud-share-remove')
            .off('click')
            .on('click', (e) => {
                void this.doUnshare($(e.target).attr('data-email'));
            });
    }
    /**
     * Share the current test with the email entered in the dialog.
     */
    async doShare(): Promise<void> {
        const email = String($('#cloudShareEmail').val() ?? '').trim();
        if (email === '') {
            return;
        }
        this.setShareStatus('Sharing\u2026', false);
        try {
            const result = await shareCloudTest(this.shareExtId, email);
            if (result === 'invalid') {
                this.setShareStatus('Please enter a valid email address.', true);
                return;
            }
            if (result === 'already') {
                this.setShareStatus('That person already has access.', true);
                return;
            }
            $('#cloudShareEmail').val('');
            this.setShareStatus(
                result === 'pending'
                    ? 'Invited. Access unlocks when they sign in with that email.'
                    : 'Shared.',
                false
            );
            await this.refreshShareList();
            void this.refreshCloudTests();
        } catch (e) {
            console.error('Share failed', e);
            this.setShareStatus('Unable to share. Please try again.', true);
        }
    }
    /**
     * Revoke an email's access to the current test.
     */
    async doUnshare(email: string | undefined): Promise<void> {
        if (email === undefined) {
            return;
        }
        try {
            await unshareCloudTest(this.shareExtId, email);
            await this.refreshShareList();
            void this.refreshCloudTests();
        } catch (e) {
            console.error('Unshare failed', e);
            this.setShareStatus('Unable to update sharing. Please try again.', true);
        }
    }

    /**
     * Check an email address to see if it is legitimate
     * @param emailAddress Email address to check
     * @returns Boolean indicating email address is valid
     */
    public isValidEmailAddress(emailAddress: string): boolean {
        if (this.isScilympiad) {
            return true;
        }
        var pattern = /^([a-z\d!#$%&'*+\-\/=?^_`{|}~\u00A0-\uD7FF\uF900-\uFDCF\uFDF0-\uFFEF]+(\.[a-z\d!#$%&'*+\-\/=?^_`{|}~\u00A0-\uD7FF\uF900-\uFDCF\uFDF0-\uFFEF]+)*|"((([ \t]*\r\n)?[ \t]+)?([\x01-\x08\x0b\x0c\x0e-\x1f\x7f\x21\x23-\x5b\x5d-\x7e\u00A0-\uD7FF\uF900-\uFDCF\uFDF0-\uFFEF]|\\[\x01-\x09\x0b\x0c\x0d-\x7f\u00A0-\uD7FF\uF900-\uFDCF\uFDF0-\uFFEF]))*(([ \t]*\r\n)?[ \t]+)?")@(([a-z\d\u00A0-\uD7FF\uF900-\uFDCF\uFDF0-\uFFEF]|[a-z\d\u00A0-\uD7FF\uF900-\uFDCF\uFDF0-\uFFEF][a-z\d\-._~\u00A0-\uD7FF\uF900-\uFDCF\uFDF0-\uFFEF]*[a-z\d\u00A0-\uD7FF\uF900-\uFDCF\uFDF0-\uFFEF])\.)+([a-z\u00A0-\uD7FF\uF900-\uFDCF\uFDF0-\uFFEF]|[a-z\u00A0-\uD7FF\uF900-\uFDCF\uFDF0-\uFFEF][a-z\d\-._~\u00A0-\uD7FF\uF900-\uFDCF\uFDF0-\uFFEF]*[a-z\u00A0-\uD7FF\uF900-\uFDCF\uFDF0-\uFFEF])\.?$/i;
        return pattern.test(emailAddress);
    }
    public attachHandlers(): void {
        super.attachHandlers();
        $('#deletealltests')
            .off('click')
            .on('click', () => {
                this.gotoDeleteAllTests();
            });
        $('.local-test-sort')
            .off('click')
            .on('click', (event) => {
                const button = $(event.currentTarget);
                const field = button.attr('data-field');
                this.storage.set(localTestSortKey, field + ':' + button.attr('data-direction'));
                $('.testlist').replaceWith(this.genTestList());
                this.attachHandlers();
                $('.local-test-sort[data-field="' + field + '"]').trigger('focus');
            });
        $('#local-test-type-filter')
            .off('change')
            .on('change', (event) => {
                this.localTestTypeFilter = (event.currentTarget as HTMLSelectElement).value as ITestType | 'all';
                $('.testlist').replaceWith(this.genTestList());
                this.attachHandlers();
                $('#local-test-type-filter').trigger('focus');
            });
        $('.testedit')
            .off('click')
            .on('click', (e) => {
                this.gotoEditTest(Number($(e.target).attr('data-entry')));
            });
        $('.testcopy')
            .off('click')
            .on('click', (e) => {
                this.gotoEditCopyTest(Number($(e.target).attr('data-entry')));
            });
        // Deleting a test brings up a confirmation dialog just like the
        // other delete operations do.
        $('.testdel')
            .off('click')
            .on('click', (e) => {
                this.gotoDeleteTest(Number($(e.target).attr('data-entry')));
            });
        // The Print menu opens the print page and its browser print preview.
        $('.testprt')
            .off('click')
            .on('click', (e) => {
                this.gotoPrintTest(Number($(e.target).attr('data-entry')), true);
            });
        $('.testans')
            .off('click')
            .on('click', (e) => {
                this.gotoPrintTestAnswers(Number($(e.target).attr('data-entry')), true);
            });
        // NOTE: Disable interactive tests
        // $('.testint')
        //     .off('click')
        //     .on('click', (e) => {
        //         this.gotoInteractiveTest(Number($(e.target).attr('data-entry')));
        //     });
        $('.testsols')
            .off('click')
            .on('click', (e) => {
                this.gotoPrintTestSols(Number($(e.target).attr('data-entry')), true);
            });
        $('.testtocloud')
            .off('click')
            .on('click', (e) => {
                void this.copyTestToCloud(Number($(e.target).attr('data-entry')));
            });
    }
}
