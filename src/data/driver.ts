/**
 * Minimal SQL driver interface so repositories can be tested without a device.
 * Kept free of expo-sqlite imports so every platform can load it; the concrete
 * `ExpoSqliteDriver` lives in ./sqliteDriver, which has a web variant.
 */
import { MIGRATIONS, type Migration } from './schema';

export type Row = Record<string, unknown>;
export type Param = string | number | null;

export interface SqlDriver {
  run(sql: string, params?: Param[]): Promise<void>;
  all<T extends Row = Row>(sql: string, params?: Param[]): Promise<T[]>;
  exec(sql: string): Promise<void>;
}

/**
 * Applies pending migrations in order. Idempotent. Each one runs in a transaction with the version it brings: a
 * launch cut short halfway leaves the database as it was, never a column added under the old version, which every
 * later launch would fail on (an ALTER TABLE cannot run twice) and fall back to the memory store.
 */
export async function migrate(driver: SqlDriver, migrations: readonly Migration[] = MIGRATIONS): Promise<number> {
  await driver.exec(MIGRATIONS[0].statements[0]); // schema_version table
  const rows = await driver.all<{ version: number }>('SELECT version FROM schema_version LIMIT 1');
  let current = rows[0]?.version ?? 0;
  for (const m of migrations) {
    if (m.version <= current) continue;
    await driver.exec('BEGIN');
    try {
      for (const s of m.statements) await driver.exec(s);
      if (current === 0) await driver.run('INSERT INTO schema_version (version) VALUES (?)', [m.version]);
      else await driver.run('UPDATE schema_version SET version = ?', [m.version]);
      await driver.exec('COMMIT');
    } catch (err) {
      await driver.exec('ROLLBACK').catch(() => {});
      throw err;
    }
    current = m.version;
  }
  return current;
}
