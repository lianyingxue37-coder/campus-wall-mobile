import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { localPostgres, readMigration } from './postgres.mjs';

// Keep the ordinary, dependency-free edge test run usable. Integration runs opt into a disposable PG cluster.
export function databaseTest(name, run) {
  const skip = process.env.CAMPUS_TEST_PG_BIN ? false : 'Set CAMPUS_TEST_PG_BIN to run the local PostgreSQL tests';
  return test(name, { skip }, run);
}

export async function fixture(t, migrations) {
  const { db, session } = await localPostgres(t);
  const ids = { a: randomUUID(), b: randomUUID(), c: randomUUID(), admin: randomUUID() };
  const adminEmail = 'operator@example.invalid';
  await db.query('insert into campus_admins(email) values ($1)', [adminEmail]);
  for (const [name, uid] of Object.entries(ids)) {
    await db.query('insert into campus_profiles(id, nickname) values ($1,$2)', [uid, 'profile-' + name]);
  }
  const migrate = async () => {
    for (const file of migrations) await db.query(readMigration(file + '_migration'));
  };
  const rollback = async () => {
    for (const file of [...migrations].reverse()) await db.query(readMigration('rollback/' + file + '_rollback'));
  };
  await migrate();
  await migrate();
  const [a, a2, b, c, admin, anon] = await Promise.all([
    session(ids.a),
    session(ids.a),
    session(ids.b),
    session(ids.c),
    session(ids.admin, adminEmail),
    session(),
  ]);
  return { db, ids, a, a2, b, c, admin, anon, session, migrate, rollback };
}

export async function value(client, expression, args = []) {
  const { rows } = await client.query('select ' + expression + ' as result', args);
  return rows[0].result;
}

export async function rowsOf(client, expression, args = []) {
  // PostgREST serializes composite rows in PostgreSQL, preserving sub-millisecond cursor precision.
  const { rows } = await client.query('select to_jsonb(x) as x from ' + expression + ' as x', args);
  return rows.map((row) => row.x);
}
