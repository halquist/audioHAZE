// Keeps uploads to songs and pictures, of a size and a number, since each one
// costs storage and is public.
const { audioKind, imageKind } = require('./fileKind');

const MB = 1024 * 1024;
const MAX_SONG = 25 * MB;
const MAX_IMAGE = 10 * MB;
const PER_DAY = 10; // uploads with a file, new songs and edits alike
const DAY = 24 * 60 * 60 * 1000;

// when each user's recent uploads were. Held in memory: a restart forgets it
const recent = new Map();

const refuse = (status, message) => {
  const err = new Error(message);
  err.title = 'Upload refused';
  err.errors = [message];
  err.status = status;
  return err;
};

/**
 * Wraps a multer middleware, set to MAX_SONG, with the other limits.
 * Leaves what each file turned out to be in its `kind`.
 */
const limitUpload = (receive) => (req, res, next) => {
  receive(req, res, (error) => {
    if (error) {
      if (error.code === 'LIMIT_FILE_SIZE') {
        return next(refuse(413, `Songs can be up to ${MAX_SONG / MB} MB`));
      }
      return next(refuse(400, error.message));
    }
    if (req.files?.imageUrl?.[0].size > MAX_IMAGE) {
      return next(refuse(413, `Artwork can be up to ${MAX_IMAGE / MB} MB`));
    }
    const song = req.files?.url?.[0];
    const image = req.files?.imageUrl?.[0];
    if (song && !(song.kind = audioKind(song.buffer))) {
      return next(refuse(415, 'Songs can be MP3, M4A, AAC, WAV, AIFF, FLAC, OGG or WebM files'));
    }
    if (image && !(image.kind = imageKind(image.buffer))) {
      return next(refuse(415, 'Artwork can be a JPEG, PNG, GIF, WebP or AVIF picture'));
    }
    if (req.files && Object.keys(req.files).length) {
      const times = (recent.get(req.user.id) || []).filter((at) => Date.now() - at < DAY);
      if (times.length >= PER_DAY) {
        return next(refuse(429, `You can upload ${PER_DAY} times a day. Try again tomorrow.`));
      }
      recent.set(req.user.id, [...times, Date.now()]);
    }
    return next();
  });
};

module.exports = { limitUpload, MAX_SONG };
