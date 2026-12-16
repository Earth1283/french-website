# Bonjour Survival classroom redesign

## Running the preview

Use Node 22. From the repository root, run `npm --prefix server run build`, then `node server/preview.mjs`. The preview listens on all interfaces at port 9081.

- `/` opens independent learning. No classroom account is required.
- `/?demo=student` and `/?demo=teacher` open fictional accounts in a shared, editable classroom. Anyone who can reach this preview can use both roles. Use fictional data only.
- Restarting the preview creates a new temporary database. Changes made to those classes do not carry over. The role switcher uses a separate classroom connection key. Independent study preferences and progress still use the browser’s ordinary local storage.

The sample API exists only in the preview process. A normal GitHub Pages build uses the existing hash router and optional HTTPS server connection. Build for a repository subpath with `SITE_BASE_PATH=/french-website/ npm run build`. No teacher credentials or server URL belong in that build.

## Interaction design

Home recommends the next lesson using the learner’s existing progress. Learn contains the full course. Practice links to conversation, listening, vocabulary, writing, placement and review. The desktop sidebar collapses during exercises. Small screens use a bottom bar and a menu. Search opens with Ctrl+K or Command+K.

Connected learners see classes, unfinished work and announcements on Home. The assignments view spans classes and can group by module. An individual class has its own materials and results. Students see teachers in People. Only teaching staff can see the roster. Independent practice stays local. The student view caches the most recent class summaries per server and account in session storage. Submissions require a connection.

Teachers manage membership and grading from My classes. Open Class workspace for materials, illustrations and colours. Use Assignments to edit release times, deadlines and modules. The calendar and assignments list share these edits. Assignment previews skip attempt creation. Questions are private to the student and class teachers. The gradebook links to student reports and assignment reviews. Averages use graded scores only.

The interface uses local Fraunces headings, DM Sans controls, warm paper, navy ink and vermilion actions. The artwork is bundled locally. The older Apple skin setting remains readable in existing backups but has no effect. Dark mode and reduced GPU preferences remain available.

## Classroom upgrade and recovery

Stop the classroom server and keep a complete copy of its configured data directory, including reading content files, keys and certificates. Include a custom DB_PATH if it lives elsewhere. Keep the backup private. Build and start the new server with the same configuration. Upgrade the server before using the new classroom features.

When a file-backed database has recorded migrations and a pending upgrade, startup writes a SQLite snapshot next to it with the suffix `.before-<timestamp>.sqlite3`. SQLite checks the snapshot’s integrity before migration. Migration 012 adds columns and a notes table. It does not rewrite existing attempts. The automatic snapshot covers SQLite only.

For rollback, stop the server and move the upgraded database and any matching WAL and SHM files to a separate recovery folder. Restore the pre-upgrade data directory and the matching previous server version. If using the automatic snapshot, copy it to the configured database path while the server is stopped. Verify class counts, enrolments, submissions and reading content before reopening access. Preserve the upgraded copy for reconciliation of any submissions made after the snapshot.
