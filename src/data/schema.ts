/**
 * SQLite schema (TR-16). Versioned migrations; dates stored as `YYYY-MM-DD` text.
 */
export interface Migration {
  version: number;
  statements: string[];
}

/**
 * The version of the migration that adds routines (TR-94). Version 1.1 gains more than one migration, each built on
 * a branch of its own: to renumber this one, change this line and nothing else. `MIGRATIONS` is put in the order of
 * its versions below, wherever each one is written, and src/data/routines.test.ts fails on a gap or a repeat.
 *
 * Renumber it only before a build with it reaches a phone whose data is kept. A database remembers the number it is
 * at and nothing else: one that ran this migration as 3 would take another branch's 3 as done already and never run
 * it. A test phone that ran a build of this branch is wiped (the app deleted and installed again) after a renumber.
 */
export const ROUTINES_SCHEMA_VERSION = 4;

/**
 * The version of the migration that adds the health link and where a log came from (TR-101). Renumbered as
 * ROUTINES_SCHEMA_VERSION is, here and nowhere else, and with the same warning.
 */
export const HEALTH_SCHEMA_VERSION = 8;

/**
 * The version of the migration that adds where an activity came from in the Trace family (TR-166). Renumbered as
 * ROUTINES_SCHEMA_VERSION is, here and nowhere else, and with the same warning.
 */
export const FAMILY_SCHEMA_VERSION = 9;

const migrations: Migration[] = [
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
    // A day's mood and hours of sleep (TR-95): one row per day that has either, and none for a day with neither.
    // The table stands on its own, so this migration can take any number after the ones above: its `version` is the
    // one line to change if another migration takes this number first.
    version: 3,
    statements: [
      `CREATE TABLE IF NOT EXISTS daily_notes (
        date TEXT PRIMARY KEY,
        mood INTEGER CHECK (mood IS NULL OR mood BETWEEN 1 AND 5),
        sleep_hours REAL CHECK (sleep_hours IS NULL OR (sleep_hours >= 0 AND sleep_hours <= 24))
      )`,
    ],
  },
  {
    // Routines (TR-94): activities run in order, each step with the minutes of its timer or none. `position` keeps
    // the order of the routines and of a routine's steps. A step goes with its activity when that is deleted, and
    // with its routine; an activity is in a routine once.
    version: ROUTINES_SCHEMA_VERSION,
    statements: [
      `CREATE TABLE IF NOT EXISTS routines (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        position INTEGER NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS routine_steps (
        routine_id TEXT NOT NULL REFERENCES routines(id) ON DELETE CASCADE,
        activity_id TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
        position INTEGER NOT NULL,
        minutes INTEGER CHECK (minutes IS NULL OR minutes > 0),
        PRIMARY KEY (routine_id, activity_id)
      )`,
    ],
  },
  {
    // Pauses (TR-167): the dates an activity is frozen over, as JSON with the activity they belong to, like a rule's
    // weekdays. NULL for one with none.
    version: 5,
    statements: ['ALTER TABLE activities ADD COLUMN pauses TEXT'],
  },
  {
    // An activity's area of life (TR-169), as the id of src/areas/areas.ts. NULL for none.
    version: 6,
    statements: ['ALTER TABLE activities ADD COLUMN area TEXT'],
  },
  {
    // A routine's one reminder (TR-170), as "HH:MM". NULL for none.
    version: 7,
    statements: ['ALTER TABLE routines ADD COLUMN reminder TEXT'],
  },
  {
    // The health goal an activity is linked to, as JSON (TR-101), and 'health' on a log the app made from it. NULL for
    // the rest. The readings are not kept: only the log, with its value where it has one.
    version: HEALTH_SCHEMA_VERSION,
    statements: ['ALTER TABLE activities ADD COLUMN health TEXT', 'ALTER TABLE logs ADD COLUMN origin TEXT'],
  },
  {
    // The Trace app an activity was created for (docs/trace-family-v1.md §2, TR-166): its catalogue key, its `ref` and the
    // scheme of the build that asked. One row per activity made from a family link, none for the rest; it goes with
    // its activity. A table of its own, so the migration adds no column a second run would fail on, and stands on its
    // own. It was written as 3 on a branch cut from 1.0.1 and renumbered when it joined 1.2 (2026-12-21), before any
    // build with it reached a phone whose data is kept.
    version: FAMILY_SCHEMA_VERSION,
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

/** Every migration, in the order they run: by version, whatever order they are written in above. */
export const MIGRATIONS: Migration[] = [...migrations].sort((a, b) => a.version - b.version);

export const SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version;
