# Reader Quiz System Implementation Plan

**Status:** Proposed; awaiting user review  
**Scope:** `admin_panel/` and `mobile_app/`

## Goal

Let authors create short quizzes for a chapter or for a whole book. Readers can take a chapter quiz after completing that chapter and a final book quiz after finishing the book. Quizzes should work with the app's existing offline reading and download behavior.

## What the current architecture means

- Admin authors and Super Admins authenticate through the Next.js admin panel. The Prisma `User` model does not represent mobile readers.
- Mobile reading progress and downloaded content are stored on the device in SQLite. There is no server-side reader identity or attempt history to attach quiz results to.
- `Book.isComplete` means the author has finished uploading the book. It must not unlock a reader quiz. Unlocking uses that reader's reading progress instead.
- Published book content already has version and update behavior. Quiz versions should be tracked independently so a quiz edit does not unpublish or force a full book download.

## Recommended first release

### Quiz scope and unlock rules

- Support one chapter quiz per active chapter and one final quiz per book. A final quiz is optional; a book can publish with no quizzes.
- Chapter quizzes unlock when the local chapter reading progress reaches 100%. The reader can open the quiz from the completed chapter and from a non-blocking end-of-chapter prompt.
- A book quiz unlocks when all active chapters reach 100%. For PDF books, use the saved PDF position and known page count; unlock when the last page has been reached.
- Do not automatically open a quiz or interrupt reading. Show a clear **Take quiz** action after completion and on the chapter/book details screen.
- Once unlocked, readers can retry at any time. Do not require a pass to continue reading or download content.
- If an author adds, archives, restores, or reorders chapters, the book-level completion calculation follows the active chapter list. Chapter quiz association stays with the chapter ID.

### Question and scoring rules

- Include single-answer multiple choice (2–5 options) and true/false questions.
- Require exactly one correct answer for each question. Give each question one point and calculate a percentage score.
- Let authors set a pass threshold, defaulting to 70%. Show passed/not passed, score, correct answers, and optional author-written explanations after submission.
- Keep question order and answer order as authored in the first release. Do not add timers, partial credit, free-text grading, image/audio questions, or leaderboards yet.
- Store quiz text exactly as authored, with Unicode and right-to-left support. Localize app controls in English, Amharic, and Arabic; quiz content itself is author-provided.

### Reader results and privacy

- Save attempts locally so scores survive app restarts and work offline. Store attempt time, quiz version, selected answers, score, and pass result.
- Show the latest result and best result for the current quiz version. Preserve older attempts but label them with the version they used if the quiz changes.
- Do not upload attempts or expose author analytics in this release. This matches the current lack of reader accounts.
- Treat quizzes as self-assessment, not secure examinations: an offline client needs the answer key to grade without a connection, so a technically capable user can inspect it. If scores must be tamper-resistant or visible to authors, add reader identity and server-side grading as a separate product decision before implementation.

## Admin panel experience

- Add a **Quizzes** area to each book's editor. It contains a **Final book quiz** card and a quiz action/status on each chapter row.
- Let the author create, edit, preview, publish, unpublish, and move a quiz to Archive. Super Admins can do the same for any book.
- Use a dedicated quiz builder route instead of embedding a long question editor in the chapter editor. Keep book/chapter breadcrumbs and a preview mode.
- The builder should support quiz title, optional instructions, pass threshold, ordered questions, question type, options, correct answer, and optional explanation.
- Validate before publish: target book/chapter must be active and owned by the actor (unless Super Admin); quiz must have at least one question; every question must have a prompt and valid options; exactly one option is correct; no duplicate order positions; text lengths stay within documented limits.
- New quizzes start as drafts. Draft quizzes never appear in mobile catalog responses. Publishing or updating a published quiz increments its own version. Saving an edit to a published quiz makes that validated version live immediately, with a confirmation in the editor; it does not change the book's publication state or book content version.
- Deleting a quiz uses the existing Archive pattern. Restore and permanent-delete actions follow current role rules. Deleting a quiz keeps its question data recoverable until permanent deletion; editing/removing a question inside an active quiz is part of quiz editing and does not create separate archive entries.

## Data and API design

### Admin database

Add an additive MySQL migration and Prisma models:

- `Quiz`: `id`, `bookId`, optional `chapterId`, `title`, optional `instructions`, `passPercent`, `version`, draft/published state, `deletedAt`, timestamps. Enforce that a quiz targets either the whole book or one chapter in that book, and enforce at most one active quiz per target.
- `QuizQuestion`: `id`, `quizId`, question type, prompt, optional explanation, `orderIndex`, timestamps.
- `QuizOption`: `id`, `questionId`, option text, `orderIndex`, and `isCorrect`.

Use stable IDs for questions/options so the mobile client can retain and display attempt answers after a quiz update. Keep questions/options relational in MySQL for validation and reorder operations.

### Route responsibilities

- Authenticated admin routes list/create quizzes for a book, read/update/publish/unpublish a quiz, and soft-delete it. All mutations use same-origin protection and owner/Super Admin checks.
- Add quiz archive entries to the existing archive list, restore, and permanent-delete flows.
- Add a published-only mobile endpoint such as `GET /api/catalog/books/[bookId]/quizzes`. It returns quiz versions and full quiz content only when the parent book is published, visible, active, and its author is active.
- Keep admin draft responses separate from mobile responses. Do not change existing book/chapter response contracts beyond an optional quiz summary if the UI needs one.
- Quiz edits increment `Quiz.version`, not `Book.version`, and do not move the parent book to `UNPUBLISHED_CHANGES`.

## Mobile data and offline behavior

- Add remote quiz, question, and option models with strict parsing and stable IDs.
- Bump SQLite from version 20 to version 21. Add local quiz-cache and quiz-attempt tables; preserve existing downloaded books, reading progress, favorites, and attempts on upgrade.
- Refresh quiz metadata/content independently of book content versions. Download quiz packages with a book download so quizzes remain available offline; fetch/refresh them on demand when online for books that are not downloaded.
- Replace cached published quiz content atomically when its quiz version changes. Remove quiz availability from the cache after a successful sync reports it unpublished or archived. An offline device may continue to use its last synced copy until it reconnects; communicate the quiz version in attempt history.
- Persist attempts locally and keep them independent from reading progress reset and book download state.

## Mobile reader experience

- Add a compact quiz status/action to completed chapter rows and the book details page. Show locked state and the remaining reading requirement before completion.
- When a reader reaches 100% in a chapter reader, show a dismissible, non-modal quiz prompt if that chapter has a published quiz.
- Show the final book quiz once all chapters or the PDF are completed. The details screen remains the reliable place to find it later.
- Add a focused quiz flow: intro/instructions, question progress, answer selection, previous/next, submit confirmation, result summary, optional explanations, and retry.
- Support keyboard, screen readers, large text, right-to-left layout, and narrow screens. Do not use color alone for correct/incorrect feedback.

## Implementation phases

1. **Product/data contract:** confirm quiz scope, question types, scoring, completion gating, and local-only results; design schema and migration.
2. **Admin authoring:** add Prisma models and owner-authorized APIs; build the book/chapter quiz entry points and dedicated builder; add quiz archive/restore/permanent-delete support.
3. **Mobile sync/storage:** add public quiz API, remote models, SQLite version 21 migration, cache refresh, and offline package persistence.
4. **Reader flow:** implement unlock calculations, chapter/book entry points, quiz taking, local scoring/history, results and retry, and localized UI copy.
5. **Verification and rollout:** validate ownership, draft visibility, version refresh, old SQLite migration, offline retry, PDF/book/chapter unlock behavior, accessibility, and manual phone/tablet layouts.

## Acceptance criteria

- Authors can create and manage one chapter quiz per chapter and one final quiz per book; Super Admins can manage any author's quizzes.
- Draft/archived quizzes never appear in a fresh mobile API response. Published quiz edits update only the quiz version and do not unpublish the book.
- A chapter quiz is unavailable until that chapter's local reading progress is complete. A final quiz is unavailable until all active chapters, or the PDF, are complete.
- A reader can take and retry a published quiz online or offline after the quiz package is cached. Results survive app restart and never block book reading.
- Quiz updates replace the cached quiz package without losing unrelated book downloads, local covers, reading progress, or old attempt records.
- Mobile shows score, pass state, correct answers, explanations when provided, and attempts remain tied to the quiz version used.
- Existing book publication, chapter reading, download, archive, and completion-status behavior remains intact.

## Review decisions before implementation

1. **One quiz per target** (recommended) or multiple named quizzes per chapter/book?
2. **Self-assessment only with local results** (recommended for the current app) or should authors see results / should scores resist answer-key inspection? The latter needs reader identity and server grading.
3. Keep the proposed **single-choice and true/false** question types, or include short answer/multiple-select in the first release?
4. Is the proposed **100% reading-progress unlock** right, including PDF last-page completion, or should readers be able to start quizzes earlier?
5. Is a **70% default pass score with unlimited retries** acceptable?

## Out of scope for the first release

- Reader accounts, cross-device attempt sync, author analytics, leaderboards, certificates, timed/high-stakes exams, manual grading, question banks/random question pools, and rich-media questions.
- Making a quiz mandatory to finish a book or to access later chapters.
