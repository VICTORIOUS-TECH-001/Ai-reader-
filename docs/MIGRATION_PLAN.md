# Migration plan

## 1. Prior work preserved

- The Vite baseline from `origin/arena/f6f093bf-ai-reader@160e5d7` was committed as a baseline before changes, then upgraded in place. No second Next.js/Vite implementation was introduced.
- The separate `aipdfreader` Next.js 16 app remains a compatibility reference only; its `users`, `sessions`, `notes`, `vault_items` schema is not overwritten or reused directly.
- No production data or credentials were modified. All migration SQL is additive/idempotent.

## 2. Dexie / IndexedDB

`src/lib/db/schema.ts` declares `DB_VERSION = 3`:

| Version | Change |
| --- | --- |
| 1 | Imported baseline stores: documents, annotations, bookmarks, notes, flashcards, audiobooks, preferences. |
| 2 | Adds `ownerId`, `deletedAt`, `status`, `binaryAssets`, `audioChunks`; upgrade assigns the local owner ID to legacy rows. |
| 3 | Adds `readingSessions`, `vocabulary`, `quizzes`, `quizAttempts`, `conversations`, `meta`; repeats owner assignment for safety. |

Compatibility details:

- Legacy rows without `ownerId` are treated as belonging to the current local owner and are upgraded.
- `binaryAssets` records may contain a legacy `blob` or a new structured-cloneable `data: ArrayBuffer` plus `mimeType`. `getBinaryAsset()` handles both.
- Soft-deleted rows use `deletedAt`; queries filter them unless explicitly listing trash/backup.
- Audio job cursors live in `meta` under `audio:cursor:<jobId>`.
- No Dexie version deletes a table; new tables are additive.

## 3. Backup format

`ExportBundle.format = "fc-reader-backup"`, `version = 2`. It includes all typed local tables, preferences, and optionally source/audio binaries. Import:

1. Validates `backup.json` format.
2. Keeps any existing record with the same ID (no overwrite).
3. Restores missing records.
4. Restores `sources/*.bin` through `putBinaryAsset()` as `ArrayBuffer`.
5. Reports duplicate IDs as warnings.

Version 1 baseline backups are not claimed to be compatible; export a version 2 backup before moving browsers.

## 4. Neon SQL

`db/migrations/0001_init.sql` creates owner-scoped tables: `documents`, `reading_progress`, `bookmarks`, `annotations`, `vocabulary_entries`, `audiobooks`, `audio_chapters`, `audio_chunks`, `study_notes`, `flashcards`, `quizzes`, `quiz_attempts`, `ai_conversations`, `reading_sessions`, `user_preferences`.

Apply with `npm run db:init`. Statements are split and sent through parameterized Neon HTTP `sql.query`; no client-supplied SQL is executed. Future migrations should be new numbered files and should use `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` / additive tables.

## 5. Migrating from `aipdfreader`

The old Next.js app has a different auth and sync model. Safe path:

1. Do not point this app at the old production tables without review.
2. Export old notes/vault metadata through that app's own export mechanism or a database dump.
3. Map old `notes` / `vault_items` text into `StudyNote` or `Audiobook` metadata manually, then import a Fire Counsel backup.
4. Re-import original PDFs into this app; the old app's cloud-stored binaries are not fetched automatically.
5. Keep old account/session tables intact; this app does not use password accounts.
6. Configure `SYNC_TOKEN` and connect a runtime session before pushing new metadata.

## 6. Rollback

- Client rollback: redeploy the previous `dist/`; Dexie v2/v3 additive fields remain readable by v1 but newer tables are ignored.
- Neon rollback: do not drop tables; stop the Worker sync route. Additive schema changes can remain.
- Data safety: export a full backup before any manual Dexie version bump or Neon schema change.

## 7. Release checklist

1. `npm run lint && npm run typecheck && npm test && npm run build`.
2. Export a local backup from a representative browser.
3. Verify Dexie upgrade with a v1 baseline database.
4. Apply Neon migration in a staging branch database.
5. Deploy Worker first, then Pages; check `/api/health`.
6. Connect one sync session, push one document/progress/note, pull on a second browser.
7. Verify browser speech, local AI fallback, RSVP and FSRS with the Worker disabled.
