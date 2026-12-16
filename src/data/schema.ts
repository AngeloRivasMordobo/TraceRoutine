/**
 * SQLite schema (TR-16). Versioned migrations; dates stored as `YYYY-MM-DD` text.
 */
export interface Migration {
  version: number;
  statements: string[];
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    statements: [
      `CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS activities (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        icon TEXT NOT NULL,
        color TEXT NOT NULL,
        record_type TEXT NOT NULL CHECK (record_type IN ('check','minutes','amount')),
        unit TEXT,
        minimal TEXT,
        start TEXT NOT NULL,
        end TEXT,
        reminder TEXT,
        archived INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE TABLE IF NOT EXISTS schedules (
        activity_id TEXT PRIMARY KEY REFERENCES activities(id) ON DELETE CASCADE,
        type TEXT NOT NULL CHECK (type IN ('daily','everyN','weekdays','perWeek','cycle')),
        n INTEGER,
        days TEXT,
        times INTEGER,
        anchor TEXT NOT NULL DEFAULT 'calendar' CHECK (anchor IN ('calendar','relative'))
      )`,
      `CREATE TABLE IF NOT EXISTS cycle_steps (
        activity_id TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
        position INTEGER NOT NULL,
        label TEXT NOT NULL,
        rest INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (activity_id, position)
      )`,
      `CREATE TABLE IF NOT EXISTS logs (
        activity_id TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
        date TEXT NOT NULL,
        state TEXT NOT NULL CHECK (state IN ('done','min','skip')),
        value REAL,
        note TEXT,
        reason TEXT,
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (activity_id, date)
      )`,
      `CREATE INDEX IF NOT EXISTS idx_logs_date ON logs(date)`,
      `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
    ],
  },
  {
    // The day an activity was archived (TR-115), so its history ends there. Activities archived before stay NULL.
    version: 2,
    statements: ['ALTER TABLE activities ADD COLUMN archived_on TEXT'],
  },
  {
    // The Trace app an activity was created for (docs/trace-family-v1.md §2, TR-166): its catalogue key, its `ref` and the
    // scheme of the build that asked. One row per activity made from a family link, none for the rest; it goes with
    // its activity. A table of its own, so the migration adds no column a second run would fail on, and stands on its
    // own: on a branch that numbers its migrations differently (feat/v1.1 holds 3 and 4 locally on 2026-12-16), the
    // one merged second renumbers its own, and only before a build with it reaches a phone whose data is kept.
    version: 3,
    statements: [
      `CREATE TABLE IF NOT EXISTS family_links (
        activity_id TEXT PRIMARY KEY REFERENCES activities(id) ON DELETE CASCADE,
        app TEXT NOT NULL,
        ref TEXT NOT NULL,
        scheme TEXT NOT NULL
      )`,
    ],
  },
];

export const SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version;
