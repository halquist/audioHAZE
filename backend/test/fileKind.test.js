const assert = require('node:assert/strict');
const { test } = require('node:test');
const { audioKind, imageKind } = require('../utils/fileKind');

const file = (...parts) => Buffer.concat([...parts.map((p) => Buffer.from(p)), Buffer.alloc(32)]);

test('songs are known by their contents', () => {
  const kinds = {
    'mp3 with tags': [file('ID3'), 'mp3'],
    'mp3 without': [file([0xff, 0xfb, 0x90]), 'mp3'],
    'mp3 after zeros': [file(Buffer.alloc(300), [0xff, 0xfb, 0x90]), 'mp3'],
    aac: [file([0xff, 0xf1, 0x50]), 'aac'],
    wav: [file('RIFF', [1, 2, 3, 4], 'WAVE'), 'wav'],
    flac: [file('fLaC'), 'flac'],
    ogg: [file('OggS'), 'ogg'],
    m4a: [file([0, 0, 0, 32], 'ftypM4A '), 'm4a'],
    'phone recording': [file([0, 0, 0, 24], 'ftypmp42'), 'm4a'],
    webm: [file([0x1a, 0x45, 0xdf, 0xa3]), 'webm'],
  };
  for (const [name, [data, extension]] of Object.entries(kinds)) {
    assert.equal(audioKind(data)?.extension, extension, name);
  }
});

test('other files are not songs', () => {
  for (const data of [file('<html>'), file([0xff, 0xd8, 0xff]), file([0xff, 0xfe], '<'), file('RIFF1234WEBP'), Buffer.alloc(0), Buffer.alloc(5000), Buffer.from('ID3')]) {
    assert.equal(audioKind(data), null);
  }
});

test('pictures are known by their contents', () => {
  assert.equal(imageKind(file([0xff, 0xd8, 0xff])).type, 'image/jpeg');
  assert.equal(imageKind(file([0x89], 'PNG\r\n\x1a\n')).type, 'image/png');
  assert.equal(imageKind(file('GIF89a')).type, 'image/gif');
  assert.equal(imageKind(file('RIFF1234WEBP')).type, 'image/webp');
  assert.equal(imageKind(file([0, 0, 0, 32], 'ftypavif')).type, 'image/avif');
  for (const data of [file('<svg>'), file('ID3'), file('RIFF1234WAVE')]) assert.equal(imageKind(data), null);
});
