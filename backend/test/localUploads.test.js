// With no AWS keys in development, uploads are kept in a folder and served from it.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'audiohaze-test-'));
delete process.env.AWS_ACCESS_KEY_ID;
Object.assign(process.env, {
  NODE_ENV: 'development', JWT_SECRET: 'for-tests', LOCAL_UPLOADS: folder, DB_USERNAME: 'none', DB_DATABASE: 'none', DB_HOST: '127.0.0.1',
});

const assert = require('node:assert/strict');
const { after, test } = require('node:test');
const sharp = require('sharp');
const { s3, singlePublicFileUpload } = require('../awsS3');
const { Song } = require('../db/models');
const app = require('../app');

s3.send = async () => { throw new Error('nothing should go to the bucket'); };
const server = app.listen(0, '127.0.0.1');
const at = (address) => fetch(`http://127.0.0.1:${server.address().port}${address}`);

after(() => {
  server.close();
  server.closeAllConnections();
  fs.rmSync(folder, { recursive: true });
});

test('a song is saved to the folder, and can be played and skipped through', async () => {
  const buffer = Buffer.from('ID3 some music');
  const url = await singlePublicFileUpload([{ buffer, kind: { extension: 'mp3', type: 'audio/mpeg' } }]);
  assert.match(url, /^\/api\/uploads\/[^/]+\.mp3$/);
  const res = await at(url);
  assert.equal(res.headers.get('content-type'), 'audio/mpeg');
  assert.equal(res.headers.get('accept-ranges'), 'bytes');
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), buffer);
});

test('its artwork is resized without the bucket', async () => {
  const buffer = await sharp({ create: { width: 1200, height: 900, channels: 3, background: 'red' } }).png().toBuffer();
  const imageUrl = await singlePublicFileUpload([{ buffer, kind: { extension: 'png', type: 'image/png' } }]);
  Song.findByPk = async () => ({ id: 1, imageUrl });
  const res = await at('/api/images/1?w=520');
  assert.equal(res.headers.get('content-type'), 'image/webp');
  const { height } = await sharp(Buffer.from(await res.arrayBuffer())).metadata();
  assert.equal(height, 520);
});
