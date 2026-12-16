// Login limits and security headers, on the real app with the user table stood in for.
Object.assign(process.env, {
  NODE_ENV: 'development', JWT_SECRET: 'for-tests', AWS_ACCESS_KEY_ID: 'none', DB_USERNAME: 'none', DB_DATABASE: 'none', DB_HOST: '127.0.0.1',
});
delete process.env.DATABASE_URL;

const assert = require('node:assert/strict');
const { after, afterEach, before, beforeEach, test } = require('node:test');
const { UniqueConstraintError } = require('sequelize');
const { User } = require('../db/models');
const app = require('../app');

const person = User.build({ id: 1, username: 'annette', email: 'ann@example.com' }, { isNewRecord: false, raw: true });
let checked; // logins that got as far as the password
User.login = async ({ password }) => { checked += 1; return password === 'right' ? person : undefined; };
User.signup = async () => person;

let server; let base; let headers; let address = 0;
const realError = console.error;

before(async () => {
  console.error = () => {};
  await new Promise((done) => { server = app.listen(0, '127.0.0.1', done); });
  base = `http://127.0.0.1:${server.address().port}`;
  const res = await fetch(`${base}/api/csrf/restore`);
  const cookies = res.headers.getSetCookie().map((c) => c.split(';')[0]);
  headers = {
    'Content-Type': 'application/json',
    cookie: cookies.join('; '),
    'XSRF-Token': decodeURIComponent(cookies.find((c) => c.startsWith('XSRF-TOKEN=')).split('=')[1]),
  };
});
after(() => { console.error = realError; server.close(); server.closeAllConnections(); });
// the header that tells visitors apart counts in production only
beforeEach(() => { checked = 0; address += 1; process.env.NODE_ENV = 'production'; });
afterEach(() => { process.env.NODE_ENV = 'development'; });

const post = (path, body, from = `10.0.0.${address}`) => fetch(base + path, {
  method: 'POST', headers: { ...headers, 'CF-Connecting-IP': from }, body: JSON.stringify(body),
});
const login = (credential, password, from) => post('/api/session', { credential, password }, from);
const wrong = async (times, name = () => 'annette') => {
  for (let i = 0; i < times; i += 1) assert.equal((await login(name(i), 'wrong')).status, 401);
};

test('after 10 wrong passwords even the right one has to wait', async (t) => {
  await wrong(10);
  const res = await login('Annette', 'right');
  assert.equal(res.status, 429);
  assert.deepEqual((await res.json()).errors, ['Too many attempts. Please try again in 15 minutes']);
  assert.ok(Number(res.headers.get('retry-after')) > 800);
  assert.equal(checked, 10);
  const later = Date.now() + 15 * 60 * 1000;
  t.mock.method(Date, 'now', () => later);
  assert.equal((await login('annette', 'right')).status, 200);
});

test('one visitor cannot lock another out of an account', async () => {
  await wrong(10);
  assert.equal((await login('annette', 'right', '10.1.1.1')).status, 200);
});

test('trying many accounts is limited too', async () => {
  await wrong(30, (i) => `user${i}`);
  assert.equal((await login('another', 'right')).status, 429);
});

test('logging in clears the count, and is never limited itself', async () => {
  await wrong(9);
  for (let i = 0; i < 40; i += 1) assert.equal((await login('annette', 'right')).status, 200);
  await wrong(10);
});

test('guesses sent all at once are counted', async () => {
  const all = await Promise.all(Array.from({ length: 25 }, () => login('annette', 'wrong')));
  assert.equal(all.filter((r) => r.status === 401).length, 10);
});

test('only text is accepted as a name and password', async () => {
  for (const [name, password] of [[['a', 'b'], 'right'], ['annette', { a: 1 }], ['', 'x'], ['x', ''], [undefined, 'x']]) {
    assert.equal((await login(name, password)).status, 400);
  }
  assert.equal(checked, 0);
});

test('10 sign-ups an hour from one place; refused forms do not count', async () => {
  const form = { email: 'new@example.com', username: 'newcomer', password: 'secret1' };
  await post('/api/users', { ...form, email: 'no' });
  for (let i = 0; i < 10; i += 1) assert.equal((await post('/api/users', form)).status, 200);
  assert.equal((await post('/api/users', form)).status, 429);
});

test('a name or email someone else has is refused by name', async (t) => {
  const form = { email: 'ann@example.com', username: 'annette', password: 'secret1' };
  for (const path of ['username', 'email']) {
    t.mock.method(User, 'signup', async () => {
      throw new UniqueConstraintError({ errors: [{ path, message: `${path} must be unique` }] });
    });
    const res = await post('/api/users', form);
    assert.equal(res.status, 409);
    assert.deepEqual((await res.json()).errors, [`That ${path} is already taken`]);
  }
});

test('security headers are sent', async () => {
  const sent = (await fetch(`${base}/api/session`)).headers;
  assert.match(sent.get('content-security-policy'), /script-src 'self';/);
  assert.equal(sent.get('x-frame-options'), 'SAMEORIGIN');
  assert.equal(sent.get('x-content-type-options'), 'nosniff');
  assert.ok(sent.get('strict-transport-security'));
  assert.equal(sent.get('cross-origin-resource-policy'), 'cross-origin');
  assert.equal(sent.get('cross-origin-embedder-policy'), null);
  assert.equal(sent.get('x-powered-by'), null);
});
