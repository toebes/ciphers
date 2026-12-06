# Ciphers Project Instructions

## Project Overview

-   This project provides cipher encoding, decoding, solving, and test generation tools.
-   The project supports Science Olympiad Codebusters and American Cryptogram Association (ACA) ciphers.
-   Maintain compatibility with existing cipher types, saved state, test formats, and generated output.

## Repository Architecture

-   `app/codebusters/` implements Science Olympiad cipher authoring, question and test generation, quote management, printable tests and answer keys, interactive tests, and scoring.
-   `app/aca/` implements ACA cipher solvers and issue, problem, and submission management.
-   `app/app/` contains a separate set of interactive cipher-solving pages and handlers.
-   Each target has a `ciphers.ts` browser entry point, a `cipherfactory.ts` handler registry, and HTML templates under `pages/`. The corresponding Webpack config defines the generated pages. When adding or changing a tool page, check the target's factory, Webpack page definition, and links in `app/common/ciphermenu.ts`.
-   `app/common/` contains shared handlers, cipher algorithms, UI helpers, styles, fonts, and the common HTML head template. `app/images/` holds shared image assets and `app/custom_typings/` holds local TypeScript declarations.
-   `Languages/` contains dictionary and language data. `samples/` contains importable test JSON and competition materials, including printable resource sheets. `miscellaneous/` contains a customization example.
-   Root-level JavaScript, Python, PowerShell, and shell scripts support data preparation, packaging, and deployment. The root Firebase configuration points to `firestore.rules` and `firestore.indexes.json`. `capacitor.config.ts` configures a Capacitor wrapper that uses `dist/` as its web directory.

## Development Environment

-   Primary development environment: Windows 11.
-   IDE: Visual Studio Code.
-   Primary language: TypeScript.
-   Package management: npm.
-   Build system: Webpack.
-   User interface: TypeScript, HTML, and CSS using jQuery and Foundation for Sites. Existing integrations include CKEditor 5 for rich-text editing, KaTeX for math rendering, DataTables for tables, and Shopify Draggable for sorting.
-   Firebase uses modular client-side APIs.
-   The web application runs in the browser and does not require a Node.js application server.
-   Inspect `package.json` and `package-lock.json` for commands and dependency versions. Use a Node.js version supported by the installed Webpack tooling.

## Coding Standards

-   Follow the existing coding style of the file being modified.
-   Use existing classes, interfaces, enumerations, and utility functions whenever possible.
-   Use explicit TypeScript types and method return types.
-   Avoid using `any` unless genuinely necessary.
-   Preserve existing naming conventions.
-   Use existing jQuery DOM construction patterns where applicable.
-   Reuse existing Foundation CSS classes and shared UI components.
-   Do not introduce new UI frameworks or dependencies without approval.
-   Avoid duplicating functionality that already exists elsewhere in the project.
-   Do not perform unrelated code cleanup or reformatting.
-   Match nearby TypeScript and jQuery code. Consult `.eslintrc.js` and `.prettierrc` for lint and formatting settings, and keep formatting changes confined to the code being edited.

## Base Classes and Shared Utilities

| Need | Existing implementation |
| --- | --- |
| Common handler lifecycle, character sets, saved entries, undo/redo, and scoring helpers | `CipherHandler` in `app/common/cipherhandler.ts`. This file also defines `IState`, `ITest`, `ITestType`, and the interactive test and answer interfaces. |
| Codebusters authoring, test output, and competition checks | `CipherEncoder` extends `CipherHandler`. Its `CipherTest` subclass supports generator, management, print, and interactive workflows. Reuse the nearest cipher-family superclass and hooks such as `CheckAppropriate()`, `genQuestion()`, `genAnswer()`, `genSolution()`, `genInteractive()`, and `genScore()` where applicable. |
| ACA solving and the separate interactive solver target | `CipherSolver` in `app/aca/` and `CipherApp` in `app/app/` both extend `CipherHandler`. |
| Cipher IDs, display names, equivalents, and construction | `ICipherType`, `getCipherTitle()`, and `getCipherEquivalents()` in `ciphertypes.ts`, plus the target's `CipherFactory()` and `CipherPrintFactory()`. |
| Text, alphabets, and state copying | Use `CipherHandler` methods such as `minimizeString()`, `minimizeLangString()`, and `loadLanguageDictionary()` as appropriate. `ciphercommon.ts` provides `cloneObject()`, `cloneObjectClean()`, `sanitizeString()`, `extractKey()`, and `shuffle()`. |
| Cipher algorithms | Use `mapperFactory()` and the `Mapper` implementations for supported keyed mappings, `morse.ts` for Morse, `mathsupport.ts` and `hillkeys.ts` for modular arithmetic and Hill keys, and `cryptarithm.ts` for cryptarithm parsing and solving. |
| DOM and Foundation controls | Reuse `JTFLabeledInput`, `JTFLabeledInputApply`, `JTRadioButton`, `JTButtonGroup`, `JTFDialog`, `JTTable` and `JTRow`, `JTCreateMenu`, and `makeCallout()`. Use `htmldom.ts` for native DOM helpers and `renderMath.ts` for shared math rendering. |

## State, Storage, and Compatibility

-   Handlers keep typed mutable state, typically with cipher-specific extensions of `IState` and a `defaultstate`. Follow the handler's `save()` and `restore(data, suppressOutput)` behavior. Restore paths supply defaults where needed and also serve saved entries, URL initialization, and undo/redo.
-   `layout()` initializes the page and `buildCustomUI()` builds the one-time controls. For undoable edits, follow the existing `markUndo()`, setter, and output-update pattern. Use `setUIDefaults()` where the handler normalizes settings, `updateOutput()` to refresh generated output, and `attachHandlers()` when regenerated DOM needs event bindings.
-   Use `CipherHandler` entry APIs such as `getFileEntry()`, `setFileEntry()`, `getTestEntry()`, and `setTestEntry()`. They use `JTStorage` from `jtstore.ts`, which probes browser local storage and falls back to cookies when available. Preserve the separate Codebusters, ACA, and cloud-edit storage namespaces. The quote database uses IndexedDB through `DatabaseManager`.
-   Codebusters cloud features use modular Firebase Auth and Firestore through `firebaseapp.ts` and the existing cloud modules. Reuse `cloudstore.ts` for cloud records and IDs, `cloudsync.ts` for payload conversion and merging, and `cloudtestsync.ts` for pushing changes to linked tests. Preserve local authoring and offline use when changing cloud features.
-   Saved test and cipher exports are JSON objects keyed by `TEST.<id>` and `CIPHER.<id>`. A single-test export uses `TEST.0`. Its `timed` and ordered `questions` fields reference cipher entry IDs, and `timed: -1` represents no timed question. The Codebusters importer parses JSON despite the historical `importXML()` and `processTestXML()` method names. Reuse this path to resolve IDs into local entries and preserve question order and duplicate handling.
-   Keep serialized cipher type and operation values, existing field names, and restore behavior for missing or legacy values compatible with older exports and local saves. Use older and recent JSON files in `samples/` to check changes to import or restore behavior. Question text can contain rich HTML. Preserve the existing import filtering and rendering behavior.
-   Interactive answers use their own data structures. Keep answer, replacement, and separator fields aligned with the generated inputs and scoring, including the timed question at display number zero. When changing cloud data, check the current TypeScript interfaces, conversion code, and Firestore rules.

## Cipher Implementation

-   Preserve the mathematical correctness of all cipher algorithms.
-   Maintain compatibility between encoders, solvers, and test generators.
-   Respect Science Olympiad Division A, B, and C restrictions where applicable.
-   Respect differences between regional, state, and national competitions.
-   Do not change scoring algorithms or suggested point values without approval.
-   Preserve existing behavior for cipher types unrelated to the requested change.
-   Maintain compatibility with previously saved cipher and test data.
-   Consider punctuation, capitalization, whitespace, accented characters, and language-specific alphabets.
-   Use existing state management and output regeneration mechanisms.
-   Ensure changes to state are reflected correctly in the generated output.
-   Preserve undo and redo behavior where implemented.

## User Interface

-   Prefer compact layouts that minimize unnecessary vertical space.
-   Use existing Foundation responsive grid conventions.
-   Maintain consistent button styling and behavior.
-   Ensure HTML element IDs are unique.
-   Reuse existing labeled input and other UI construction utilities.
-   Preserve both interactive and printable output.
-   Consider page breaks, margins, and layout when modifying generated tests or answer keys.
-   Do not change existing UI behavior beyond the requested scope.

## Dependencies and Security

-   Do not upgrade dependencies unless requested or required for the task.
-   Do not use `npm audit fix --force`.
-   Distinguish production vulnerabilities from development-only vulnerabilities.
-   Use `npm audit --omit=dev` when evaluating production exposure.
-   Preserve package-lock.json consistency with package.json.
-   Use modular Firebase APIs rather than compat or server-side Firebase APIs.
-   Do not expose credentials, authentication tokens, or private configuration.

## Build and Verification

Run commands from the repository root. In Windows PowerShell, `npm.cmd` can be used in place of `npm`.

| Task | Command |
| --- | --- |
| Start the Codebusters development server | `npm run serve` |
| Create a Codebusters development build | `npm run dev` |
| Create a Codebusters production build in `dist/` | `npm run build` |
| Serve or build the ACA target | `npm run serve-aca` or `npm run build-aca` |
| Serve or build the separate interactive solver target | `npm run serve-app` or `npm run build-app` |
| Type-check without emitting JavaScript | `npm exec -- tsc --noEmit` |
| Lint application TypeScript | `npm exec -- eslint app --ext .ts` |
| Run Webpack's configured production analysis command | `npm run analyze` |
| Audit production dependencies | `npm run audit` |

-   Both alternate Webpack configs write to `dist-aca/`, so their outputs share a directory. Production scripts enable the Python `zip-ct.py` hook. It packages `dist/` as `dist/CipherTools.zip`, even when invoked by an alternate config.
-   The repository defines no automated test suite, `npm test` script, or `npm run lint` script. Use `testcases.md` for manual regressions and `samples/` for import and output checks. Exercise affected paths in the browser, including interactive and printable output when relevant.
-   `npm run deploy` and `npm run deployextra` are deployment commands. Run them only with explicit permission.
-   Run `npm run build` after modifying application code.
-   Run linting and relevant tests when available.
-   Check for TypeScript compilation errors.
-   Verify that the requested functionality works without breaking existing functionality.
