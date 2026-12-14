// The test server always runs in a new local cluster. No database URL, .env, Supabase or network credentials.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, unlinkSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { once } from 'node:events';

export const readMigration = (name) =>
  readFileSync(new URL('../../supabase/' + name + '.sql', import.meta.url), 'utf8');

const base = [
  'schema',
  'admin_migration',
  'friends_migration',
  'comments_rls_patch',
  'avatar_entitlements_migration',
  'ai_qrpay_migration',
  'ai_token_quota_migration',
  'ai_plus_badge_patch',
  'ai_autopay_migration',
  'community_integrity_migration',
  'social_integrity_migration',
  'payment_ai_integrity_migration',
  'v2_12_9_roleplay_migration',
];

// Only the Supabase platform primitives are substitutes. The tables, policies and RPCs come from the repo.
const platform = `
  create role anon;
  create role authenticated;
  create role service_role;
  create schema auth;
  create schema storage;
  create function auth.jwt() returns jsonb language sql stable as
    $$select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb$$;
  create function auth.uid() returns uuid language sql stable as $$select (auth.jwt()->>'sub')::uuid$$;
  create function auth.role() returns text language sql stable as $$select auth.jwt()->>'role'$$;
  grant usage on schema auth, storage to anon, authenticated, service_role;
  create table storage.buckets(id text primary key, name text, public boolean, file_size_limit int, allowed_mime_types text[]);
  create table storage.objects(id uuid default gen_random_uuid(), bucket_id text, name text,
    owner_id text default auth.uid()::text, metadata jsonb, unique(bucket_id,name));
  alter table storage.objects enable row level security;
  grant select,insert on storage.objects to anon, authenticated;
`;

export async function localPostgres(t) {
  const bin = process.env.CAMPUS_TEST_PG_BIN;
  if (!bin || !path.isAbsolute(bin))
    throw new Error('Set CAMPUS_TEST_PG_BIN to the absolute local PostgreSQL bin directory');
  const { Client } = createRequire(import.meta.url)('pg');
  const host = '127.0.0.1';
  const socket = createServer().listen(0, host);
  await once(socket, 'listening');
  const { port } = socket.address();
  await new Promise((resolve) => socket.close(resolve));

  const password = randomBytes(32).toString('hex');
  const parent = path.resolve(tmpdir());
  const root = mkdtempSync(path.join(parent, 'campus-pg-'));
  const clients = [];
  const run = (cmd, args) =>
    execFileSync(path.join(bin, cmd + (process.platform === 'win32' ? '.exe' : '')), args, {
      cwd: root,
      windowsHide: true,
      stdio: cmd === 'pg_ctl' ? 'ignore' : 'pipe',
      timeout: 60000,
    });
  t.after(async () => {
    await Promise.all(clients.map((client) => client.end()));
    if (path.dirname(root) !== parent || !/^campus-pg-[a-z0-9]{6}$/i.test(path.basename(root)))
      throw new Error('Invalid test directory');
    // Also stop a server that started but whose startup command failed to return.
    if (existsSync(path.join(root, 'data', 'postmaster.pid')))
      run('pg_ctl', ['stop', '-D', 'data', '-w', '-m', 'fast']);
    rmSync(root, { recursive: true, maxRetries: 4 });
  });
  const pwFile = path.join(root, 'init-password');
  writeFileSync(pwFile, password + '\n', { mode: 0o600 });
  try {
    run('initdb', [
      '-D',
      'data',
      '-U',
      'campus_test',
      '-E',
      'UTF8',
      '--locale=C',
      '--no-sync',
      '--auth=scram-sha-256',
      '--pwfile=init-password',
    ]);
  } finally {
    unlinkSync(pwFile);
  }
  run('pg_ctl', ['start', '-D', 'data', '-w', '-l', 'server.log', '-o', '-h ' + host + ' -p ' + port + ' -F']);
  async function connect() {
    const client = new Client({
      host,
      port,
      database: 'postgres',
      user: 'campus_test',
      password,
      ssl: false,
      connectionTimeoutMillis: 5000,
      statement_timeout: 12000,
      lock_timeout: 5000,
    });
    await client.connect();
    clients.push(client);
    return client;
  }
  const db = await connect();
  await db.query(platform);
  for (const file of base) {
    try {
      await db.query(readMigration(file));
    } catch (err) {
      throw new Error(file + ': ' + err.message + ' at ' + err.position, { cause: err });
    }
  }
  const session = async (uid, email) => {
    const client = await connect();
    const role = uid ? 'authenticated' : 'anon';
    await client.query("select set_config('request.jwt.claims', $1, false)", [
      JSON.stringify({ role, sub: uid, email }),
    ]);
    await client.query('set role ' + role);
    return client;
  };
  return { db, session };
}
