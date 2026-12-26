# Book Completion Status Implementation Plan

**Status:** Implemented locally; production rollout remains separate  
**Scope:** `admin_panel/` and `mobile_app/`

## Implementation record

- Added the book completion field, owner-authorized update API, admin controls, and chapter-change resets.
- Added mobile catalog/offline persistence, SQLite version 20 migration, cover badges, and the details-page status line.
- Added English, Amharic, and Arabic copy. The local Prisma migration was applied to `book_store`; production was not migrated.
- Admin TypeScript and changed-file Dart static analysis passed. Visual review remains manual.

## Goal

Let authors explicitly tell readers whether a book's chapter-by-chapter upload is finished. Show unfinished status on mobile book covers and show the current completion state at the bottom of the mobile book details page.

## Product behavior

- Add a boolean `isComplete` field to a book. New books and existing books default to `false` because the system cannot reliably infer whether an author has finished uploading content.
- Keep completion separate from the existing `DRAFT`, `PUBLISHED`, and `UNPUBLISHED_CHANGES` publication state. Publishing an unfinished book remains allowed under the current publishing rules; the mobile UI makes its incomplete state clear.
- Let the book's author and Super Admin mark a book finished or unfinished from its admin editor. The action is reversible.
- Proposed safeguard: adding, soft-deleting, or restoring a chapter resets `isComplete` to `false`, asking the author to confirm completion again after chapter structure changes. Reordering chapters and editing an existing chapter do not reset it.
- Do not change completion automatically when a book is published. The author is the source of truth.

## Decisions for review

- **PDF books:** this plan applies completion status to TEXT, IMAGE, and PDF books. If the status should cover only chapter-based TEXT/IMAGE books, the admin control and mobile status treatment can be limited to those types.
- **Chapter-structure reset:** this plan resets completion when a chapter is added, soft-deleted, or restored so authors re-confirm after the chapter list changes.
- **Amharic wording:** the plan uses the exact requested strings: `አላለቀም` for the cover badge, `ተጠናቀቅ` for finished, and `ያላለቀ` for unfinished.

## Admin panel changes

### Data and API

1. Add `Book.isComplete Boolean @default(false)` to `prisma/schema.prisma` and create an additive MySQL migration.
2. Include the field in the authenticated admin book responses and public catalog summary/detail responses consumed by mobile. The public catalog must continue to expose only published, visible books and keep all existing response fields unchanged.
3. Add a focused, owner-authorized completion update route, such as `PATCH /api/books/[bookId]/completion`, accepting only `{ "isComplete": boolean }`. Authors can update their own books; Super Admins can update any book.
4. Keep this metadata update independent from publication state and content versioning. It must not turn a published book into `UNPUBLISHED_CHANGES` or trigger a content update solely because completion changed.
5. Reset completion to false in the same write path when a chapter is created, soft-deleted, or restored. Keep the reset atomic with the chapter change.

### Author and Super Admin UI

- Add a clearly labeled **Book completion** section to the book editor with the current state and a **Mark as finished** / **Mark as unfinished** action.
- Show a brief explanation that readers will see the status on mobile. Keep it distinct from the publish/republish controls and publication blockers.
- Disable the action while saving; report success and errors accessibly. Update the editor state from the API response.
- Show a compact completion badge on admin book cards so authors and Super Admins can find books that still need a completion decision.

## Mobile app changes

### Data propagation and offline storage

1. Add `isComplete` to `RemoteBook.fromJson`, defaulting missing/old-server values to `false`.
2. Add `isComplete` to `LocalBook`, its `toDb`/`fromDb` mapping, and all metadata-write paths in `BookDao` and `CatalogMetadataStore` (catalog summaries, full book saves, refreshes, and detail fetches).
3. Increment the local SQLite schema version from 19 to 20. Add `is_complete INTEGER NOT NULL DEFAULT 0` both to fresh database creation and through the version 20 upgrade migration, preserving existing downloaded books.
4. Persist completion through metadata refreshes without changing downloaded chapters, local covers, reading progress, or download state.

### Visual treatment

- Add a small, legible **unfinished** badge over the book cover for incomplete books, using the requested Amharic text **“አላለቀም”**. Completed books do not need this cover badge.
- Use the shared treatment on the reusable book-cover card surfaces and the book details hero cover so status remains visible from browsing and details.
- At the bottom of every book details page, after the book's chapter/PDF content, add a centered status label between horizontal divider lines. Use the requested strings: **“ተጠናቀቅ”** for finished and **“ያላለቀ”** for unfinished.
- Keep the status readable in the current theme, allow the Amharic strings to wrap or scale on narrow screens, and provide semantic text to screen readers.

### Localization

- Add stable copy keys for the cover badge, finished state, unfinished state, and admin/help text to `lib/l10n/copy/copy_en.arb`, `copy_am.arb`, and `copy_ar.arb`.
- Preserve the requested Amharic wording above; include English and Arabic translations for the app's other supported locales.
- Regenerate the Flutter localization classes and `lib/core/localization/copy_lookup.dart` using the repository's existing localization workflow.

## Implementation phases

1. **Backend contract:** add the Prisma field/migration, completion update route, catalog response field, and chapter-structure reset behavior.
2. **Admin workflow:** add the author/Super Admin completion control and completion state on book cards.
3. **Mobile data:** extend remote/local models, catalog mapping, SQLite schema version 20, and upgrade migration.
4. **Mobile UI and copy:** add the incomplete cover badge and centered details-page status, then add/regenerate localization resources.
5. **Verification and rollout:** validate API permissions and version behavior, local DB migration, metadata sync, visual layouts, and the full publish/read flows.

## Acceptance checks

- New books and migrated legacy rows are unfinished by default.
- An author can change completion only for their own book; a Super Admin can change any book.
- Marking completion does not publish/unpublish a book, alter chapter data, or prompt a downloaded-content update by itself.
- Adding, soft-deleting, or restoring a chapter resets completion; an author can mark it finished again afterward.
- Admin book cards and the book editor show the latest saved completion state.
- Mobile catalog and details fetches parse and persist completion, including after app restart and offline access.
- Incomplete books show **“አላለቀም”** on the cover; the details footer shows **“ተጠናቀቅ”** or **“ያላለቀ”** with the requested divider layout.
- Existing published-only catalog behavior, book covers, download flows, and response compatibility remain intact.

## Verification plan

- Admin: TypeScript/lint; verify create, toggle both directions, unauthorized/other-author rejection, Super Admin access, conflict behavior, and that a completion-only change does not change publication state or content version.
- Database/API: apply the migration to a local database; check new and existing books default to unfinished; check chapter create/delete/restore resets the flag; check catalog list/detail responses include it.
- Mobile: test JSON parsing when the field is present or absent; migrate a version 19 local database to 20 without losing book/download data; verify catalog refresh writes the flag in summary and full-book paths.
- Flutter UI: widget-test the incomplete cover badge, completed cover behavior, both details footer strings, localization, and narrow-width layout.
- Manual: visually review Home, Library, search/favorites book cards, book details for TEXT/IMAGE/PDF, and the admin editor in light/dark mode where supported.

## Rollout notes

- Apply the additive admin database migration before deploying the API/UI that selects `isComplete`.
- Existing books will appear unfinished until their authors review and mark them finished. Do not bulk-mark them complete based on chapter count alone.
- Older mobile clients can ignore the added API field. New clients treat a missing field as unfinished until a compatible server response arrives.
- Keep production migration separate from local development and follow the existing production deployment process.
