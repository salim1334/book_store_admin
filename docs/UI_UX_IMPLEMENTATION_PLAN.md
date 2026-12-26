# Admin Panel UI/UX Implementation Plan

## Goal

Make the author and admin workflows clear, responsive, accessible, and comfortable for long writing sessions. Ship improvements in small, reviewable phases and preserve the current book and mobile API behavior while the UI changes.

## Current Baseline

- The dashboard provides role-specific counts and recent books. The app also has global search and a content guide, but no first-run checklist.
- The layout has a mobile sidebar drawer and a desktop collapse control. The drawer needs a keyboard and focus audit; the main layout needs a consistent tablet treatment.
- Chapter and page ordering use `dnd-kit` pointer and keyboard sensors. Touch drag activation and visible handles need refinement.
- The Tiptap editor already supports autosave, draft recovery, preview, and an outline. Build focus mode on this editor; do not replace it.
- `globals.css` defines dark theme variables, but no user-facing theme switch exists. Several screens use fixed light colors and Sonner is configured for light mode.
- Covers, PDFs, page images, audio, and rich text images now upload to S3 and are served through CloudFront. Current database references are direct URLs or text-asset IDs, so a reusable library needs explicit asset metadata and usage tracking.

## Product Decisions

- Prioritize tablet navigation and writing comfort before a full media-library UI.
- Keep Tiptap and `dnd-kit`; improve their interaction design rather than replacing working foundations.
- Treat dark mode as a semantic-token rollout, then expose the toggle.
- Start onboarding as a persistent, optional checklist with contextual tips. Add a multi-route tour library only if the checklist proves insufficient.
- Scope reusable media to the owning author. SuperAdmins can inspect and manage all assets; cross-author reuse requires an explicit product decision.
- Never delete an asset while a book, page, audio record, or rich-text image still references it.

## Phases and Checklists

### Phase 1 — Responsive foundation and accessibility

**Status: Complete (code-level pass; device/browser review is in Phase 7)**

- [x] Improve mobile drawer semantics, Escape handling, focus management, and close controls.
- [x] Make active navigation reflect nested book and chapter routes.
- [x] Adjust app-shell spacing and scroll behavior for phone, tablet portrait, and tablet landscape.
- [x] Add touch-aware drag activation and larger, labeled drag handles while retaining keyboard sorting.
- [x] Add reusable accessible dialog and sheet primitives; migrate the author password-reset dialog.
- [x] Add shared confirmation, form-error, loading, and empty-state patterns.
- [x] Audit core screens for labels, focus states, contrast, keyboard order, and safe-area behavior.

**Acceptance:** Core dashboard, book, chapter, and settings flows remain usable at phone and iPad sizes; there are no clipped controls or accidental drag actions; navigation works by keyboard.

### Phase 2 — Author workflow and dashboard

- [x] Add quick actions for creating a book and resuming work.
- [x] Add a dashboard shortcut that collects publication blockers across the five most recent drafts.
- [x] Show type-specific draft progress for the most recent TEXT, IMAGE, or PDF work item.
- [x] Link publication readiness issues to the relevant book, title, category, PDF, or chapter editor.
- [x] Add consistent breadcrumbs and book/chapter context to the main editors.
- [x] Unify upload progress, errors, and retry guidance across cover, PDF, page, audio, and rich-text image flows.
- [x] Improve author and admin empty states with one clear next action.

**Acceptance:** An author can resume a draft and navigate directly from a publication blocker to the correct editor section.

### Phase 3 — Distraction-free writing

- [x] Add a full-screen Focus mode with an obvious exit and preserved book/chapter context.
- [x] Keep save status and page navigation visible; retain autosave, draft recovery, and conflict handling.
- [x] Make the Tiptap toolbar sticky and compact, with grouped controls at narrow widths.
- [x] Let authors show or hide the outline and preview.
- [ ] Verify touch keyboard, hardware keyboard, RTL, and multilingual editing behavior.

**Acceptance:** Entering or leaving Focus mode does not lose edits, and authors can write and save comfortably on an iPad.

### Phase 4 — Centralized Media Library

- [x] Define `MediaAsset` metadata: owner, object key, type, filename, MIME type, size, tags, and available image/audio metadata.
- [x] Add explicit usage relationships for covers, PDFs, page images, audio, and rich-text images while keeping current API URL fields compatible during transition.
- [x] Add author-scoped search, filters, tags, image thumbnails, audio previews, and upload progress.
- [x] Add “choose from library” flows to cover, PDF, page image, audio, and rich-text image controls.
- [x] Show where an asset is used and prevent deletion while referenced; support archive or safe removal when unused.
- [x] Plan production migration of legacy files from the other server before enabling the library there. Do not migrate the current test uploads as part of this phase.

**Acceptance:** Authors can upload once and reuse media across their own books. References remain valid, ownership is enforced server-side, and in-use assets cannot be deleted.

**Production migration notes (plan only):** Inventory legacy URL/file references on the production server; copy the source bytes to S3 with verified content type and immutable keys; populate `MediaAsset` rows and typed relations while retaining legacy URL fields; verify source and destination counts plus representative CloudFront responses; keep a rollback map to original paths until verification passes. Do not backfill the local test uploads or run this migration against production during local UI work.

### Phase 5 — Dark mode

- [x] Replace fixed light colors in shared components and main screens with semantic theme tokens.
- [x] Add Light / Dark / System preference and persist it across sessions.
- [x] Apply theme to navigation, forms, cards, editor, previews, dialogs, upload states, and toasts.
- [x] Review contrast, focus rings, disabled states, and status badges in both themes.

**Acceptance:** The selected theme persists across navigation and reloads; all primary workflows remain readable in light and dark themes.

### Phase 6 — Lightweight onboarding

- [x] Show first-time authors a checklist: create a book, add chapters, add content or media, preview, and publish.
- [x] Tailor steps to TEXT, IMAGE, and PDF book types; provide a separate SuperAdmin path.
- [x] Add short contextual tips and links to the content guide.
- [x] Let users dismiss onboarding and restart it from Help; persist completion per account.
- [ ] After authors have used the checklist, review their feedback and decide whether a route-aware tour adds value. This evaluation is deferred until there is usage evidence.

**Acceptance:** New authors have clear next steps and returning authors can dismiss or restart guidance without interruption.

### Phase 7 — Quality pass and rollout

- [x] Manually review the local admin UI visually; the user confirmed the current rendering looks correct.
- [ ] Review phone, tablet portrait/landscape, and desktop layouts in Safari and Chromium browsers.
- [ ] Check keyboard-only navigation, focus restoration, screen-reader labels, and color contrast with keyboard and assistive technology.
- [ ] Exercise upload failures/retries, draft recovery, publication blockers, and asset permission boundaries in the running app.
- [x] Add Archive permanent-delete actions for books, chapters, image/text pages, audio narrations, and archived media. Routes enforce owner/SuperAdmin scope, archived-only deletion, and prevent deleting media files with remaining content references.
- [ ] End-to-end verify that the central Archive restores and permanently deletes books, chapters, image/text pages, narrations, and media while preserving ownership and content order. The new deletion paths passed a source review; interactive delete and permission checks remain open.
- [x] Confirm mobile API media URL compatibility: mobile and catalog endpoints still return the existing media URL fields; archived books, chapters, and pages are filtered out.
- [ ] Record practical outcomes after author use: draft resumption, upload failure rate, and completion of first publication.

## Current Implementation Step

Phases 1 through 6 are implemented at the code level. Phase 4 provides the owner-scoped media library and reuse flows. Phase 5 adds persistent Light/Dark/System preferences and semantic colors across core admin screens. Phase 6 adds a book-type-aware author checklist, account-persisted dismissal, restart from the content guide, and a separate SuperAdmin quick-start. Phase 7 includes the dark chapter-card contrast fix and a central Archive for soft-deleted books, chapters, image/text pages, audio narrations, and archived media. Authors can restore or permanently delete their own archived items; SuperAdmins can manage all owners' items. New page and narration deletions retain their records and files for recovery. Archived media can be permanently deleted only when no content references it. The user manually confirmed the local UI visual review. Source review confirms mobile/catalog URLs remain compatible and exclude archived content. New permanent-delete routes and ownership guards passed source review; interactive delete and permission checks remain outstanding. The route-aware tour decision is deferred until authors have used the checklist and provided feedback. The legacy production media migration remains a plan only; local test uploads were not backfilled. Remaining Phase 7 items require hands-on browser/accessibility review or author usage.

## Progress Log

- 2026-12-25 — Completed the first Phase 1 slice. The mobile drawer now has a close control, Escape handling, focus containment/restoration, and body-scroll locking. Nested book routes keep their navigation item active. Main content spacing is more responsive. Chapter and page sorting now uses mouse, delayed touch, and keyboard sensors with larger labeled handles; image-page controls stay visible on touch devices.
- 2026-12-25 — Added accessible `Dialog` and `Sheet` primitives using the existing Radix dependency and migrated the SuperAdmin author password-reset dialog to the shared responsive dialog. Dialog errors and success messages now announce through alert/status roles.
- 2026-12-25 - Added shared ConfirmDialog, FormMessage, LoadingState, and EmptyState patterns. Migrated book and category delete confirmations to dialogs, and applied consistent empty states to author books, the dashboard, and the SuperAdmin all-books view.
- 2026-12-25 - Increased primary book and category actions to 44px touch targets while starting the phone/tablet accessibility pass.
- 2026-12-25 - Began the core-screen audit: made book-type and swipe-direction choices announce their selected state, improved mobile form stacking and primary tap targets, removed automatic mobile keyboard focus, and applied shared status/loading patterns to settings and chapter screens.
- 2026-12-25 - Completed the code-level Phase 1 screen audit: page previews respond to keyboard activation, upload controls have explicit accessible names, progress bars expose progress values, destructive actions use confirmation dialogs, touch targets are larger, and mobile safe-area spacing is applied.
- 2026-12-25 - Started Phase 2: added author dashboard create/resume quick actions, per-type progress for the latest draft, direct publish-issue links to book fields or chapter editors, and shared book/chapter breadcrumbs.
- 2026-12-25 - Added a publication-readiness panel for the five most recent drafts. It uses the existing publish validator, adds missing-category checks, and links each blocker to the book field or chapter editor that can address it.
- 2026-12-25 - Added shared breadcrumbs to book and chapter editors and completed the page/audio interaction pass with keyboard-operable page previews, explicit file-picker button labels, touch-sized timing controls, accessible upload progress, and dialog-based deletion.
- 2026-12-25 - Unified upload progress, errors, and retry guidance for covers, PDFs, page images, audio, and rich-text images.
- 2026-12-25 - Added full-screen writing mode for text pages with visible book/chapter/page context, save status and page navigation, save-before-switch behavior, Escape/explicit exit, and an outline show/hide control. Draft recovery, autosave, and version conflict handling continue through the existing editor flow.
- 2026-12-25 - Made the Focus mode formatting toolbar sticky and collapsible, grouped related editing controls, and raised toolbar targets to 44px for touch input.
- 2026-12-25 - Added an additive `MediaAsset` table/schema for owner, S3 object key, type, filename, MIME type, byte size, optional tags and image/audio metadata, and archive state. Existing media URLs remain unchanged and no current uploads are backfilled.
- 2026-12-25 - Generated the Prisma Client, applied the new metadata table migration to the local `book_store` database, and began recording new cover, PDF, page image, chapter audio, and rich-text image uploads as catalog assets. Replaced and deleted files also remove their matching catalog rows. Existing URLs and files were not migrated.
- 2026-12-25 - Added nullable typed asset references for book covers/PDFs, image pages, chapter audio, and rich-text assets; kept existing URL fields intact. Uploads now write the asset and content reference in one transaction, and cleanup checks usage counts before deleting an S3 object. Applied the relation migration locally.
- 2026-12-26 - Added owner-scoped media catalog APIs and a Media Library page with search, type/tag filters, inline tag editing, image/audio previews, archive/restore, usage locations, and reference-aware deletion controls.
- 2026-12-26 - Added direct Media Library uploads with XHR progress and choose-from-library reuse for covers, PDFs, page images, chapter audio, and rich-text images. Selection validates type and asset ownership server-side and updates typed usage references without changing reader-facing URL fields.
- 2026-12-26 - Documented the production legacy-file migration sequence; it remains a plan only and does not include local test files.

- 2026-12-26 - Added persistent Light/Dark/System selection with pre-hydration theme initialization, semantic colors across core admin screens, and dark-aware status/error treatments. Targeted TypeScript validation passes; interactive cross-browser review remains in Phase 7.

- 2026-12-26 - Added a TEXT/IMAGE/PDF-aware first-book checklist, a separate SuperAdmin quick-start, a contextual content-guide link, and account-persisted dismiss/restart controls. Added and applied the additive onboarding preference migration to the local book_store database.

- 2026-12-26 - Added a central Archive route for soft-deleted books, chapters, image pages, text pages, and archived media. Added restore endpoints with author ownership checks, preserved content ordering during restore, and converted new page deletions from hard delete to soft delete. Applied the additive page soft-delete migration locally.
- 2026-12-26 - Reviewed Archive pagination and accessibility semantics; changed the item selectors to a labeled button group and ensured restoring the only item on a later page moves back to the previous page. Audited mobile/catalog response fields for compatibility. Browser automation was unavailable, so remaining end-to-end and device checks stay open in Phase 7.
- 2026-12-26 - User manually confirmed the current local UI visual review. Replaced hard deletion of chapter narrations with soft deletion and Archive restore; added explicit permanent-delete actions for archived content and media with owner checks and media-reference protection. Added and applied the local `ChapterAudio.deletedAt` migration. Ordinary delete confirmations now clearly say “Move to Archive”; media files require archiving before permanent deletion.
