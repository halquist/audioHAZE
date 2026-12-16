// Runs the real app with its tables and S3 replaced by stand-ins held in memory.
// No database, bucket or .env is needed, or touched.
Object.assign(process.env, {
  NODE_ENV: 'development',
  JWT_SECRET: 'for-tests',
  DB_HOST: '127.0.0.1',
  DB_DATABASE: 'none',
  DB_USERNAME: 'none',
  DB_PASSWORD: 'none',
  AWS_ACCESS_KEY_ID: 'none', // without one, uploads are kept in a folder
});
delete process.env.DATABASE_URL;

const assert = require('node:assert/strict');
const { after, before, beforeEach, test } = require('node:test');
const jwt = require('jsonwebtoken');

const models = require('../db/models');
const { s3 } = require('../awsS3');
const app = require('../app');

const { User, Song, Comment, Heart, Playlist } = models;
const [ANN, BOB] = [1, 2]; // Ann is signed in unless a test says otherwise

// ---- stand-ins
let rows; // per model name, by id
let stored; // what was sent to the bucket

const table = (Model) => rows[Model.name];
for (const Model of [User, Song, Comment, Heart, Playlist]) {
  Model.findByPk = async (id) => table(Model).get(Number(id)) ?? null;
  Model.create = async (values) => {
    const id = Math.max(0, ...table(Model).keys()) + 1;
    return put(Model, { id, ...values });
  };
  const matching = (where) => [...table(Model).values()].filter((row) => (
    Object.entries(where).every(([key, value]) => [].concat(value).map(String).includes(String(row[key])))
  ));
  Model.findAll = async ({ where = {} } = {}) => matching(where);
  Model.findOne = async ({ where }) => matching(where)[0] ?? null;
  Model.destroy = async ({ where }) => matching(where).forEach((row) => table(Model).delete(row.id));
  Model.prototype.save = async function save() { return this; };
  Model.prototype.destroy = async function destroy() { table(Model).delete(this.id); };
}
User.scope = () => User;
s3.send = async ({ input }) => { stored.push(input); };

function put(Model, values) {
  const row = Model.build(values, { isNewRecord: false, raw: true });
  table(Model).set(row.id, row);
  return row;
}

// ---- talking to the app
let server;
let base;
let csrf;
let realError;

before(async () => {
  realError = console.error;
  console.error = () => {}; // the app logs every refusal
  await new Promise((done) => { server = app.listen(0, '127.0.0.1', done); });
  base = `http://127.0.0.1:${server.address().port}/api`;
  const res = await fetch(`${base}/csrf/restore`);
  const cookies = res.headers.getSetCookie().map((c) => c.split(';')[0]);
  const token = cookies.find((c) => c.startsWith('XSRF-TOKEN=')).split('=')[1];
  csrf = { cookie: cookies.join('; '), token: decodeURIComponent(token) };
});

after(() => {
  console.error = realError;
  server.close();
  server.closeAllConnections();
});

let nextUser = 100; // uploads are counted per user, so each upload test has its own

beforeEach(() => {
  stored = [];
  rows = Object.fromEntries([User, Song, Comment, Heart, Playlist].map((M) => [M.name, new Map()]));
  put(User, { id: ANN, username: 'annette', email: 'ann@example.com' });
  put(User, { id: BOB, username: 'bobby', email: 'bob@example.com' });
  put(Song, { id: 1, title: 'Hers', url: 'a.mp3', imageUrl: 'a.jpg', userId: ANN });
  put(Song, { id: 2, title: 'His', url: 'b.mp3', imageUrl: 'b.jpg', userId: BOB });
  put(Comment, { id: 1, body: 'hers', userId: ANN, songId: 1 });
  put(Comment, { id: 2, body: 'his', userId: BOB, songId: 1 });
  put(Heart, { id: 1, userId: ANN, songId: 1 });
  put(Heart, { id: 2, userId: BOB, songId: 1 });
  put(Playlist, { id: 1, title: 'hers', userId: ANN, playlist: [1, 2] });
  put(Playlist, { id: 2, title: 'his', userId: BOB, playlist: [1, 2] });
});

async function send(method, path, body, user = ANN) {
  const session = user ? `; token=${jwt.sign({ data: { id: user } }, 'for-tests')}` : '';
  const form = body instanceof FormData;
  const res = await fetch(base + path, {
    method,
    headers: {
      cookie: csrf.cookie + session,
      'XSRF-Token': csrf.token,
      ...(form ? {} : { 'Content-Type': 'application/json' }),
    },
    body: method === 'GET' ? undefined : form ? body : JSON.stringify(body ?? {}),
  });
  return { status: res.status, body: await res.json() };
}

const bytes = (...parts) => Buffer.concat([...parts.map((p) => Buffer.from(p)), Buffer.alloc(64)]);
const MP3 = bytes('ID3');
const PNG = bytes([0x89], 'PNG\r\n\x1a\n');
const HTML = bytes('<!doctype html><script>alert(1)</script>');

function songForm({ song, image, ...fields }) {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  if (song) form.append('url', new Blob([song.data], { type: 'audio/mpeg' }), song.name);
  if (image) form.append('imageUrl', new Blob([image.data], { type: 'image/png' }), image.name);
  return form;
}

function uploader() {
  nextUser += 1;
  put(User, { id: nextUser, username: `user${nextUser}` });
  return nextUser;
}

// ---- other people's things
const theirs = [
  ['delete a playlist', 'DELETE', '/playlists/2', {}],
  ['add to a playlist', 'PUT', '/playlists/add', { userId: BOB, playlistId: 2, songId: 1 }],
  ['remove from a playlist', 'PUT', '/playlists/remove', { userId: BOB, playlistId: 2, songId: 1 }],
  ['delete a comment', 'DELETE', '/comments', { id: 2 }],
  ['delete a heart', 'DELETE', '/hearts', { id: { id: 2 } }],
  ['delete a song', 'DELETE', '/songs', { id: { songId: 2 } }],
];
for (const [what, method, path, body] of theirs) {
  test(`cannot ${what} of someone else's`, async () => {
    const before = JSON.stringify(Object.values(rows).map((t) => [...t.values()]));
    const res = await send(method, path, body);
    assert.equal(res.status, 403);
    assert.deepEqual(res.body.errors, ['Unauthorized']);
    assert.equal(JSON.stringify(Object.values(rows).map((t) => [...t.values()])), before);
  });
}

test("cannot edit someone else's song, and nothing is stored", async () => {
  const user = uploader();
  const form = songForm({ songId: 2, title: 'Mine now', song: { data: MP3, name: 'a.mp3' } });
  assert.equal((await send('PUT', '/songs', form, user)).status, 403);
  assert.equal(stored.length, 0);
  assert.equal(rows.Song.get(2).title, 'His');
});

// ---- acting as someone else
test('new things belong to whoever is signed in, not the userId sent', async () => {
  const comment = await send('POST', '/comments', { userId: BOB, songId: 1, body: 'hello' });
  const heart = await send('POST', '/hearts', { userId: BOB, songId: 2 });
  const playlist = await send('POST', '/playlists', { userId: BOB, title: 'new' });
  assert.equal(comment.body.userId, ANN);
  assert.equal(heart.body.findHeart.userId, ANN);
  assert.equal(playlist.body.userId, ANN);
});

test('signed out, everything that writes is refused', async () => {
  for (const [method, path, body] of [
    ...theirs.map(([, ...rest]) => rest),
    ['POST', '/comments', { songId: 1, body: 'x' }],
    ['POST', '/hearts', { songId: 1 }],
    ['POST', '/playlists', { title: 'x' }],
    ['POST', '/songs', {}],
    ['PUT', '/songs', {}],
  ]) {
    assert.equal((await send(method, path, body, null)).status, 401, `${method} ${path}`);
  }
});

// ---- your own things
test('your own things can still be changed and deleted', async () => {
  assert.deepEqual((await send('PUT', '/playlists/add', { playlistId: 1, songId: 2 })).body.playlist, [1, 2, 2]);
  const removed = await send('PUT', '/playlists/remove', { playlistId: 1, songId: 1 });
  assert.equal(removed.body.index2, 0);
  assert.deepEqual(removed.body.updatePlaylist.playlist, [2, 2]);
  assert.deepEqual((await send('DELETE', '/playlists/1')).body, { message: 'Success' });
  assert.equal((await send('DELETE', '/comments', { id: 1 })).body.comment.message, 'Success');
  assert.equal((await send('DELETE', '/hearts', { id: { id: 1 } })).body.heart.message, 'Success');
  assert.equal((await send('DELETE', '/songs', { id: { songId: 1 } })).body.song.message, 'Success');
  for (const name of ['Playlist', 'Comment', 'Heart', 'Song']) assert.equal(rows[name].has(1), false, name);
});

test('things that are not there are 404s', async () => {
  for (const [method, path, body] of [
    ['DELETE', '/playlists/99', {}],
    ['DELETE', '/playlists/99999999999', {}],
    ['PUT', '/playlists/add', { playlistId: 99, songId: 1 }],
    ['PUT', '/playlists/add', { playlistId: 1, songId: 99 }],
    ['DELETE', '/comments', { id: 99 }],
    ['DELETE', '/comments', { id: 'abc' }],
    ['DELETE', '/comments', {}],
    ['DELETE', '/hearts', {}],
    ['DELETE', '/songs', {}],
    ['POST', '/comments', { songId: 99, body: 'x' }],
    ['GET', '/comments/99'],
    ['GET', '/comments/NaN'],
    ['GET', '/comments/99999999999'],
    ['POST', '/hearts', { songId: 99 }],
  ]) {
    assert.equal((await send(method, path, body)).status, 404, `${method} ${path} ${JSON.stringify(body)}`);
  }
});

test('removing a song that is not in the playlist leaves it alone', async () => {
  rows.Playlist.get(1).playlist = [1];
  assert.equal((await send('PUT', '/playlists/remove', { playlistId: 1, songId: 2 })).status, 404);
  assert.deepEqual(rows.Playlist.get(1).playlist, [1]);
});

test('taking a song out of a playlist is seen as a change, so it is saved', async (t) => {
  put(Playlist, { id: 1, title: 'Mix', userId: ANN, playlist: [1, 2, 1] });
  const changed = [];
  t.mock.method(Playlist.prototype, 'save', async function save() { changed.push(this.changed()); return this; });
  const { body } = await send('PUT', '/playlists/remove', { playlistId: 1, songId: 1 });
  assert.deepEqual(body.updatePlaylist.playlist, [2, 1]);
  assert.deepEqual(changed, [['playlist']]);
});

test('liking a song twice leaves one like', async () => {
  const first = await send('POST', '/hearts', { songId: 2 });
  const second = await send('POST', '/hearts', { songId: 2 });
  assert.equal(second.status, 200);
  assert.equal(second.body.findHeart.id, first.body.findHeart.id);
  assert.equal([...rows.Heart.values()].filter((h) => h.songId === 2).length, 1);
});

test('a like that loses the race to another answers with that one', async (t) => {
  t.mock.method(Heart, 'create', async (values) => {
    put(Heart, { id: 50, ...values });
    throw Object.assign(new Error('taken'), { name: 'SequelizeUniqueConstraintError' });
  });
  const res = await send('POST', '/hearts', { songId: 2 });
  assert.equal(res.status, 200);
  assert.equal(res.body.findHeart.id, 50);
});

test('unliking clears your doubles and nobody else\'s like', async () => {
  put(Heart, { id: 3, userId: ANN, songId: 1 });
  assert.equal((await send('DELETE', '/hearts', { id: { id: 1 } })).status, 200);
  assert.deepEqual([...rows.Heart.keys()], [2]);
});

test('deleted songs are left out of playlists', async () => {
  rows.Playlist.get(1).playlist = [99, 1, 2, 1];
  const { body } = await send('GET', `/playlists/user/${ANN}`);
  assert.deepEqual(body.map((p) => p.playlist), [[1, 2, 1]]);
});

test('a song that is not there is a 404', async () => {
  assert.equal((await send('GET', '/songs/1')).body.title, 'Hers');
  for (const id of ['99', '0', '-1', 'abc']) assert.equal((await send('GET', `/songs/${id}`)).status, 404, id);
});

// ---- uploads
test('a song is stored under a name and type taken from its contents', async () => {
  const user = uploader();
  const form = songForm({
    title: 'New', userId: BOB, song: { data: MP3, name: 'evil.html' }, image: { data: PNG, name: 'x.svg' },
  });
  const res = await send('POST', '/songs', form, user);
  assert.equal(res.status, 200);
  assert.equal(res.body.findSong.userId, user);
  assert.deepEqual(stored.map((s) => s.ContentType), ['audio/mpeg', 'image/png']);
  assert.match(stored[0].Key, /^\d+-[0-9a-f-]{36}\.mp3$/);
  assert.match(stored[1].Key, /\.png$/);
  assert.deepEqual(stored.map((s) => s.ACL), ['public-read', 'public-read']); // or nobody can play them
  const bucket = 'https://neoeononebucket.s3.us-east-2.amazonaws.com';
  assert.equal(res.body.findSong.url, `${bucket}/${stored[0].Key}`);
  assert.equal(res.body.findSong.imageUrl, `${bucket}/${stored[1].Key}`);
});

test('files stored in the same millisecond get different names', async (t) => {
  t.mock.method(Date, 'now', () => 1800000000000);
  const user = uploader();
  for (let i = 0; i < 2; i += 1) {
    await send('POST', '/songs', songForm({ title: 'New', song: { data: MP3, name: 'a.mp3' } }), user);
  }
  assert.equal(new Set(stored.map((s) => s.Key)).size, 2);
});

test('anything but a song or a picture is refused', async () => {
  const user = uploader();
  const fake = await send('POST', '/songs', songForm({ title: 'x', song: { data: HTML, name: 'a.mp3' } }), user);
  const art = await send('POST', '/songs', songForm({
    title: 'x', song: { data: MP3, name: 'a.mp3' }, image: { data: bytes('<svg xmlns="http://www.w3.org/2000/svg">'), name: 'a.png' },
  }), user);
  const swapped = await send('POST', '/songs', songForm({ title: 'x', song: { data: PNG, name: 'a.mp3' } }), user);
  assert.deepEqual([fake.status, art.status, swapped.status], [415, 415, 415]);
  assert.equal(stored.length, 0);
});

test('a new song needs a song file; an edit does not', async () => {
  assert.equal((await send('POST', '/songs', songForm({ title: 'x' }))).status, 400);
  const edit = await send('PUT', '/songs', songForm({ songId: 1, title: 'Renamed', url: 'a.mp3' }));
  assert.equal(edit.status, 200);
  assert.equal(edit.body.findSong.title, 'Renamed');
  assert.equal(edit.body.findSong.url, 'a.mp3');
});

test('resized artwork is saved to the bucket, then sent from there', async (t) => {
  const picture = await require('sharp')({ create: { width: 900, height: 900, channels: 3, background: 'red' } }).png().toBuffer();
  const real = fetch;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (String(url).startsWith(base)) return real(url, options);
    return options?.method === 'HEAD' ? new Response(null, { status: 404 }) : new Response(picture);
  });
  put(Song, { id: 3, title: 'Art', url: 'a.mp3', imageUrl: `https://pictures.test/${Date.now()}.png`, userId: ANN });
  const get = () => fetch(`${base}/images/3?w=520`, { redirect: 'manual' });
  await (await get()).arrayBuffer(); // the picture itself, if it is ready before it is saved
  const [{ Key, ACL, ContentType, CacheControl, Body }] = stored;
  assert.equal((await require('sharp')(Body).metadata()).width, 520);
  assert.match(Key, /^resized\/v1\/[0-9a-f]{40}-520\.webp$/);
  assert.deepEqual([ACL, ContentType, CacheControl], ['public-read', 'image/webp', 'public, max-age=31536000, immutable']);
  assert.equal((await get()).headers.get('location'), `https://neoeononebucket.s3.amazonaws.com/${Key}`);
});

test('refused files do not use up the daily uploads', async () => {
  const user = uploader();
  const upload = (data) => send('POST', '/songs', songForm({ title: 'x', song: { data, name: 'a.mp3' } }), user);
  await upload(HTML);
  for (let i = 0; i < 10; i += 1) assert.equal((await upload(MP3)).status, 200);
  assert.equal((await upload(MP3)).status, 429);
});
