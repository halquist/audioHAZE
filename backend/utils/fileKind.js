// What an uploaded file really is, read from its first bytes. The name and type the
// browser sends can say anything, and these files are served to the public.
const text = (bytes, start, length) => bytes.toString('latin1', start, start + length);

const AUDIO = [
  ['mp3', 'audio/mpeg', (b) => text(b, 0, 3) === 'ID3'],
  ['aac', 'audio/aac', (b) => b[0] === 0xff && (b[1] & 0xf6) === 0xf0],
  ['mp3', 'audio/mpeg', (b) => b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && [0x02, 0x04].includes(b[1] & 0x06)],
  ['wav', 'audio/wav', (b) => text(b, 0, 4) === 'RIFF' && text(b, 8, 4) === 'WAVE'],
  ['flac', 'audio/flac', (b) => text(b, 0, 4) === 'fLaC'],
  ['ogg', 'audio/ogg', (b) => text(b, 0, 4) === 'OggS'],
  ['aif', 'audio/aiff', (b) => text(b, 0, 4) === 'FORM' && /^AIF[FC]$/.test(text(b, 8, 4))],
  ['m4a', 'audio/mp4', (b) => text(b, 4, 4) === 'ftyp' && /^(M4A|M4B|mp4|isom|iso\d|dash|3g[p2])/.test(text(b, 8, 4))],
  ['webm', 'audio/webm', (b) => b.readUInt32BE(0) === 0x1a45dfa3],
];

const IMAGE = [
  ['jpg', 'image/jpeg', (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ['png', 'image/png', (b) => text(b, 0, 8) === '\x89PNG\r\n\x1a\n'],
  ['gif', 'image/gif', (b) => /^GIF8[79]a$/.test(text(b, 0, 6))],
  ['webp', 'image/webp', (b) => text(b, 0, 4) === 'RIFF' && text(b, 8, 4) === 'WEBP'],
  ['avif', 'image/avif', (b) => text(b, 4, 4) === 'ftyp' && /^avi[fs]$/.test(text(b, 8, 4))],
];

const kindIn = (kinds) => (buffer) => {
  if (buffer.length < 12) return null;
  const found = kinds.find(([, , matches]) => matches(buffer));
  return found ? { extension: found[0], type: found[1] } : null;
};

const imageKind = kindIn(IMAGE);

const audioKind = (buffer) => {
  // some MP3s start with a run of zeros
  let start = 0;
  while (start < buffer.length && buffer[start] === 0) start += 1;
  return kindIn(AUDIO)(buffer) || kindIn(AUDIO)(buffer.subarray(start));
};

module.exports = { audioKind, imageKind };
