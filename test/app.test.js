import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NoteRepository } from '../src/db/notes.js';
import { openDb } from '../src/db/schema.js';
import { createApp } from '../src/server.js';

const CLIENT_ID = 'client-123';
const YAHOO_CLIENT_ID = 'yahoo-456';
const config = {
  baseUrl: '',
  providers: {
    google: { clientId: CLIENT_ID, clientSecret: 'secret' },
    yahoo: { clientId: YAHOO_CLIENT_ID, clientSecret: 'secret' },
  },
  allowedEmails: ['anna@example.com', 'ben@example.com'],
  backupToken: 'backup-secret',
  devLogin: true,
};

// Stands in for the providers' servers: the token endpoint answers with
// `idTokenClaims`, the userinfo endpoint with `userinfo`.
let idTokenClaims;
let userinfo;
const providerCalls = [];
const fakeProvider = async (url) => {
  providerCalls.push(String(url));
  if (String(url).endsWith('/userinfo')) return { ok: true, json: async () => userinfo };
  return {
    ok: true,
    json: async () => ({
      access_token: 'access',
      id_token: `h.${Buffer.from(JSON.stringify(idTokenClaims)).toString('base64url')}.s`,
    }),
  };
};

/** Starts a sign-in and returns what is needed to finish it. */
async function startSignIn(loginPath, callbackPath) {
  const start = await fetch(base + loginPath, { redirect: 'manual' });
  const authorization = new URL(start.headers.get('location'));
  const stateCookie = start.headers.getSetCookie()[0].split(';')[0];
  const state = authorization.searchParams.get('state');
  const callback = (query = `code=abc&state=${state}`) =>
    fetch(`${base}${callbackPath}?${query}`, { headers: { cookie: stateCookie }, redirect: 'manual' });
  return { authorization, nonce: authorization.searchParams.get('nonce'), callback };
}

let server;
let base;

before(async () => {
  server = createApp(openDb(':memory:'), config, fakeProvider);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const sessionCookie = (res) => res.headers.getSetCookie().find((c) => c.startsWith('sid=')).split(';')[0];

async function login(email) {
  const res = await fetch(`${base}/auth/dev?email=${email}`, { redirect: 'manual' });
  return sessionCookie(res);
}

function client(cookie) {
  return async (method, url, body) => {
    const res = await fetch(base + url, {
      method,
      headers: { cookie, ...(body && { 'Content-Type': 'application/json' }) },
      body: body && JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };
}

test('API requires a session', async () => {
  const res = await fetch(`${base}/api/notes`);
  assert.equal(res.status, 401);
});

test('addresses outside the allowlist cannot sign in', async () => {
  const res = await fetch(`${base}/auth/dev?email=eve@example.com`, { redirect: 'manual' });
  assert.equal(res.status, 302);
  assert.match(res.headers.get('location'), /error=/);
  assert.equal(res.headers.getSetCookie().length, 0);
});

test('lists: create, edit, complete, delete', async () => {
  const anna = client(await login('anna@example.com'));
  const note = (await anna('POST', '/api/notes', { title: 'Groceries' })).body;
  assert.deepEqual(note.assignee_ids, [note.created_by], 'a new list is assigned to its creator');

  const item = (await anna('POST', `/api/notes/${note.id}/items`, { text: 'Milk' })).body;
  assert.equal(item.done, false);
  const patched = (await anna('PATCH', `/api/items/${item.id}`, { text: 'Oat milk', done: true })).body;
  assert.deepEqual({ text: patched.text, done: patched.done }, { text: 'Oat milk', done: true });
  assert.equal((await anna('PATCH', `/api/notes/${note.id}`, { title: 'Shopping' })).body.title, 'Shopping');

  await anna('DELETE', `/api/notes/${note.id}`);
  assert.equal((await anna('GET', '/api/notes')).body.length, 0);
  assert.equal((await anna('PATCH', `/api/items/${item.id}`, { done: false })).status, 404);
});

test('a list is visible only to the people assigned to it', async () => {
  const anna = client(await login('anna@example.com'));
  const ben = client(await login('ben@example.com'));
  const users = (await anna('GET', '/api/me')).body.users;
  const annaId = users.find((u) => u.email === 'anna@example.com').id;
  const benId = users.find((u) => u.email === 'ben@example.com').id;

  const note = (await anna('POST', '/api/notes', { title: 'Private' })).body;
  const item = (await anna('POST', `/api/notes/${note.id}/items`, { text: 'Secret' })).body;
  const assign = (who, ids) => who('PATCH', `/api/notes/${note.id}`, { assignee_ids: ids });

  // Ben is not assigned: the list does not exist for him.
  assert.deepEqual((await ben('GET', '/api/notes')).body, []);
  assert.equal((await ben('PATCH', `/api/notes/${note.id}`, { title: 'x' })).status, 404);
  assert.equal((await assign(ben, [benId])).status, 404);
  assert.equal((await ben('POST', `/api/notes/${note.id}/items`, { text: 'x' })).status, 404);
  assert.equal((await ben('PATCH', `/api/items/${item.id}`, { done: true })).status, 404);
  assert.equal((await ben('DELETE', `/api/items/${item.id}`)).status, 404);
  assert.equal((await ben('DELETE', `/api/notes/${note.id}`)).status, 404);

  // Invalid assignee lists are refused.
  assert.equal((await assign(anna, [])).status, 400);
  assert.equal((await assign(anna, [9999])).status, 400);
  assert.equal((await assign(anna, 'ben')).status, 400);

  // Both assigned: both see it and both can work on it.
  assert.deepEqual((await assign(anna, [annaId, benId, benId])).body.assignee_ids, [annaId, benId].sort());
  assert.equal((await ben('GET', '/api/notes')).body[0].items[0].text, 'Secret');
  assert.equal((await ben('PATCH', `/api/items/${item.id}`, { done: true })).body.done, true);
  assert.equal((await anna('GET', '/api/notes')).body.length, 1);

  // Anna hands it over entirely: she created it, and it is gone for her.
  assert.equal((await assign(anna, [benId])).status, 200);
  assert.deepEqual((await anna('GET', '/api/notes')).body, []);
  assert.equal((await anna('PATCH', `/api/items/${item.id}`, { done: false })).status, 404);
  assert.equal((await ben('GET', '/api/notes')).body.length, 1);

  await ben('DELETE', `/api/notes/${note.id}`);
});

test('an item can be assigned to a person, who then sees the list', async () => {
  const anna = client(await login('anna@example.com'));
  const ben = client(await login('ben@example.com'));
  const users = (await anna('GET', '/api/me')).body.users;
  const annaId = users.find((u) => u.email === 'anna@example.com').id;
  const benId = users.find((u) => u.email === 'ben@example.com').id;

  const note = (await anna('POST', '/api/notes', { title: 'Plan' })).body;
  const item = (await anna('POST', `/api/notes/${note.id}/items`, { text: 'Call // Ben' })).body;
  assert.equal(item.assignee_id, null);
  assert.deepEqual((await ben('GET', '/api/notes')).body, []);

  assert.equal((await anna('PATCH', `/api/items/${item.id}`, { assignee_id: 9999 })).status, 400);
  assert.equal((await anna('PATCH', `/api/items/${item.id}`, { assignee_id: benId })).body.assignee_id, benId);
  const seen = (await ben('GET', '/api/notes')).body;
  assert.deepEqual(seen[0].assignee_ids, [annaId, benId].sort());
  assert.equal(seen[0].items[0].assignee_id, benId);

  // Clearing the item keeps Ben on the list; removing Ben from the list clears his items.
  await anna('PATCH', `/api/items/${item.id}`, { assignee_id: null });
  assert.equal((await ben('GET', '/api/notes')).body.length, 1);
  await anna('PATCH', `/api/items/${item.id}`, { assignee_id: benId });
  await anna('PATCH', `/api/notes/${note.id}`, { assignee_ids: [annaId] });
  assert.equal((await anna('GET', '/api/notes')).body[0].items[0].assignee_id, null);
  assert.deepEqual((await ben('GET', '/api/notes')).body, []);

  await anna('DELETE', `/api/notes/${note.id}`);
});

test('an item has details and records who last edited it', async () => {
  const anna = client(await login('anna@example.com'));
  const annaId = (await anna('GET', '/api/me')).body.user.id;
  const note = (await anna('POST', '/api/notes', { title: 'Plan' })).body;
  const item = (await anna('POST', `/api/notes/${note.id}/items`, { text: 'Call' })).body;
  assert.equal(item.details, '');
  assert.equal(item.updated_by, annaId);
  assert.match(item.updated_at, /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);

  const patched = (await anna('PATCH', `/api/items/${item.id}`, { text: 'Call bank', details: ' Ask for\nrates ' })).body;
  assert.deepEqual([patched.text, patched.details], ['Call bank', 'Ask for\nrates']);
  assert.equal((await anna('PATCH', `/api/items/${item.id}`, { text: '  ' })).status, 400);
  assert.equal((await anna('PATCH', `/api/items/${item.id}`, { details: 5 })).status, 400);
  assert.equal((await anna('GET', '/api/notes')).body[0].items[0].details, 'Ask for\nrates');

  await anna('DELETE', `/api/notes/${note.id}`);
});

test('an item keeps a history, and records when it was completed', async () => {
  const anna = client(await login('anna@example.com'));
  const me = (await anna('GET', '/api/me')).body;
  const benId = me.users.find((u) => u.email === 'ben@example.com').id;
  const note = (await anna('POST', '/api/notes', { title: 'Plan' })).body;
  const item = (await anna('POST', `/api/notes/${note.id}/items`, { text: 'Call' })).body;
  assert.equal(item.completed_at, null);
  const patch = (body) => anna('PATCH', `/api/items/${item.id}`, body);

  await patch({ text: 'Call bank', details: 'Ask for rates' });
  await patch({ text: 'Call bank' }); // nothing differs: no history entry
  await patch({ assignee_id: benId });
  const completed = (await patch({ done: true })).body;
  assert.match(completed.completed_at, /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
  assert.equal((await patch({ done: 'yes' })).status, 400);

  const history = (await anna('GET', `/api/items/${item.id}/changes`)).body;
  assert.deepEqual(
    history.map((c) => [c.field, c.from, c.to, c.user_id]),
    [
      ['done', false, true, me.user.id],
      ['assignee_id', null, benId, me.user.id],
      ['details', '', 'Ask for rates', me.user.id],
      ['text', 'Call', 'Call bank', me.user.id],
      ['created', null, 'Call', me.user.id],
    ]
  );
  assert.ok(history.every((c) => /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(c.changed_at)));

  assert.equal((await patch({ done: false })).body.completed_at, null);

  // The history is as private as the list.
  const eve = client(await login('ben@example.com'));
  await anna('PATCH', `/api/notes/${note.id}`, { assignee_ids: [me.user.id] });
  assert.equal((await eve('GET', `/api/items/${item.id}/changes`)).status, 404);

  await anna('DELETE', `/api/notes/${note.id}`);
});

test('lists are ordered by their latest edit, items by entry', async () => {
  const anna = client(await login('anna@example.com'));
  const titles = async () => (await anna('GET', '/api/notes')).body.map((n) => n.title);
  const older = (await anna('POST', '/api/notes', { title: 'Older' })).body;
  const newer = (await anna('POST', '/api/notes', { title: 'Newer' })).body;
  assert.deepEqual(await titles(), ['Newer', 'Older']);

  // Timestamps have one-second resolution.
  await new Promise((resolve) => setTimeout(resolve, 1100));
  const first = (await anna('POST', `/api/notes/${older.id}/items`, { text: 'first' })).body;
  await anna('POST', `/api/notes/${older.id}/items`, { text: 'second' });
  assert.deepEqual(await titles(), ['Older', 'Newer']);

  await anna('PATCH', `/api/items/${first.id}`, { done: true });
  const items = (await anna('GET', '/api/notes')).body[0].items;
  assert.deepEqual(items.map((i) => i.text), ['first', 'second'], 'completing does not reorder');

  await anna('DELETE', `/api/notes/${older.id}`);
  await anna('DELETE', `/api/notes/${newer.id}`);
});

test('writes from another origin are rejected', async () => {
  const cookie = await login('anna@example.com');
  const res = await fetch(`${base}/api/notes`, {
    method: 'POST',
    headers: { cookie, 'Content-Type': 'application/json', Origin: 'https://evil.example' },
    body: '{"title":"x"}',
  });
  assert.equal(res.status, 403);
});

test('sign-out ends the session', async () => {
  const cookie = await login('anna@example.com');
  await fetch(`${base}/auth/logout`, { method: 'POST', headers: { cookie }, redirect: 'manual' });
  assert.equal((await client(cookie)('GET', '/api/me')).status, 401);
});

test('a person removed from the allowlist loses their session', async () => {
  const cookie = await login('ben@example.com');
  assert.equal((await client(cookie)('GET', '/api/me')).status, 200);
  const everyone = [...config.allowedEmails];
  config.allowedEmails.splice(config.allowedEmails.indexOf('ben@example.com'), 1);
  try {
    assert.equal((await client(cookie)('GET', '/api/me')).status, 401);
  } finally {
    config.allowedEmails.splice(0, config.allowedEmails.length, ...everyone);
  }
  // Back on the list, the old cookie stays dead: the session was deleted.
  assert.equal((await client(cookie)('GET', '/api/me')).status, 401);
});

test('the sign-in page is told which providers are configured', async () => {
  const providers = await (await fetch(`${base}/auth/providers`)).json();
  assert.deepEqual(providers, [
    { id: 'google', label: 'Google', loginPath: '/auth/login' },
    { id: 'yahoo', label: 'Yahoo', loginPath: '/auth/yahoo/login' },
  ]);
});

test('Google callback signs in a verified, allowlisted account', async () => {
  const { authorization, nonce, callback } = await startSignIn('/auth/login', '/auth/callback');
  assert.equal(authorization.origin, 'https://accounts.google.com');
  assert.equal(authorization.searchParams.get('redirect_uri'), `${base}/auth/callback`);
  assert.equal(authorization.searchParams.get('client_id'), CLIENT_ID);

  const good = { aud: CLIENT_ID, iss: 'https://accounts.google.com', exp: Date.now() / 1000 + 60, nonce, email: 'Anna@Example.com', email_verified: true, name: 'Anna' };

  idTokenClaims = good;
  const res = await callback();
  assert.equal(res.headers.get('location'), '/');
  const me = (await client(sessionCookie(res))('GET', '/api/me')).body;
  assert.equal(me.user.name, 'Anna');
  assert.match(res.headers.getSetCookie().find((c) => c.startsWith('sid=')), /Max-Age=31536000/);

  const rejected = [{ aud: 'other' }, { iss: 'https://api.login.yahoo.com' }, { email_verified: false }, { email: 'eve@example.com' }, { exp: 1 }, { nonce: 'replayed' }];
  for (const bad of rejected) {
    idTokenClaims = { ...good, ...bad };
    assert.match((await callback()).headers.get('location'), /error=/, JSON.stringify(bad));
  }
  idTokenClaims = good;
  assert.match((await callback('code=abc&state=wrong')).headers.get('location'), /error=/);
  assert.match((await callback('error=access_denied')).headers.get('location'), /error=Sign-in%20was%20cancelled/);
});

test('Yahoo callback signs in a verified, allowlisted account', async () => {
  const { authorization, nonce, callback } = await startSignIn('/auth/yahoo/login', '/auth/yahoo/callback');
  assert.equal(authorization.origin + authorization.pathname, 'https://api.login.yahoo.com/oauth2/request_auth');
  assert.equal(authorization.searchParams.get('redirect_uri'), `${base}/auth/yahoo/callback`);
  assert.equal(authorization.searchParams.get('client_id'), YAHOO_CLIENT_ID);
  assert.equal(authorization.searchParams.get('scope'), 'openid email profile');
  assert.ok(nonce);

  const good = { aud: YAHOO_CLIENT_ID, iss: 'https://api.login.yahoo.com', exp: Date.now() / 1000 + 60, nonce, sub: 'Y1', email: 'ben@example.com', email_verified: true, name: 'Ben' };

  idTokenClaims = good;
  providerCalls.length = 0;
  const res = await callback();
  assert.equal(res.headers.get('location'), '/');
  assert.equal((await client(sessionCookie(res))('GET', '/api/me')).body.user.email, 'ben@example.com');
  assert.deepEqual(providerCalls, ['https://api.login.yahoo.com/oauth2/get_token']);

  // No email in the ID token: it is read from the userinfo endpoint instead.
  idTokenClaims = { ...good, email: undefined, email_verified: undefined };
  userinfo = { sub: 'Y1', email: 'ben@example.com', email_verified: true };
  assert.equal((await callback()).headers.get('location'), '/');
  userinfo = { sub: 'someone-else', email: 'ben@example.com', email_verified: true };
  assert.match((await callback()).headers.get('location'), /error=/, 'userinfo for another person');
  userinfo = { sub: 'Y1', email: 'ben@example.com', email_verified: false };
  assert.match((await callback()).headers.get('location'), /error=/, 'unverified email');

  for (const bad of [{ aud: CLIENT_ID }, { iss: 'https://accounts.google.com' }, { nonce: 'replayed' }, { email: 'eve@example.com' }]) {
    idTokenClaims = { ...good, ...bad };
    assert.match((await callback()).headers.get('location'), /error=/, JSON.stringify(bad));
  }
});

test('backup needs the token and returns a readable SQLite file', async () => {
  const anna = client(await login('anna@example.com'));
  await anna('POST', '/api/notes', { title: 'Kept' });

  assert.equal((await fetch(`${base}/api/backup`)).status, 401);
  assert.equal((await fetch(`${base}/api/backup`, { headers: { Authorization: 'Bearer nope' } })).status, 401);

  const res = await fetch(`${base}/api/backup`, { headers: { Authorization: 'Bearer backup-secret' } });
  assert.equal(res.status, 200);
  const file = path.join(mkdtempSync(path.join(os.tmpdir(), 'backlog-test-')), 'copy.db');
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  const copy = new DatabaseSync(file);
  assert.equal(copy.prepare("SELECT title FROM notes WHERE title = 'Kept'").get().title, 'Kept');
  copy.close();
});

test('a database from an earlier version is upgraded on open', () => {
  const file = path.join(mkdtempSync(path.join(os.tmpdir(), 'backlog-test-')), 'old.db');
  const old = new DatabaseSync(file);
  old.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT, picture TEXT, created_at TEXT);
    CREATE TABLE notes (id INTEGER PRIMARY KEY, title TEXT NOT NULL DEFAULT '', created_by INTEGER, created_at TEXT);
    CREATE TABLE items (id INTEGER PRIMARY KEY, note_id INTEGER NOT NULL, text TEXT NOT NULL DEFAULT '', done INTEGER NOT NULL DEFAULT 0, position INTEGER NOT NULL DEFAULT 0, created_at TEXT);
    INSERT INTO notes (id, title) VALUES (1, 'Old');
    INSERT INTO items (note_id, text) VALUES (1, 'kept');`);
  old.close();
  const notes = new NoteRepository(openDb(file));
  assert.deepEqual(
    notes.get(1).items.map((i) => [i.text, i.assignee_id, i.details, i.updated_at, i.completed_at]),
    [['kept', null, '', null, null]]
  );
});
