// Artwork at the size it is shown. The uploads are several megabytes each; this
// resizes one on first request and saves the copy to the S3 bucket, so that is
// done once and outlasts the server, whose own disk is wiped when it restarts.
const express = require('express');
const asyncHandler = require('express-async-handler');
const crypto = require('crypto');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');

const { Song } = require('../../db/models');
const { s3, NAME_OF_BUCKET } = require('../../awsS3');
const { isLocal, readLocal } = require('../../utils/localUploads');

let sharp = null;
try {
  sharp = require('sharp');
} catch (error) {
  console.warn('sharp is not installed: artwork is served at full size');
}

const router = express.Router();
const WIDTHS = [520, 800]; // a pack, the card on the song page
const CACHE = path.join(os.tmpdir(), 'audiohaze-art');
const SAVED = 'resized/v1'; // change the number if the resizing changes
const FOREVER = 'public, max-age=31536000, immutable';
const making = new Map(); // one resize per picture, however many ask at once
const saved = new Map(); // where in the bucket each copy is, once known
const tried = new Map(); // when the bucket was last checked for each, if not there
const RETRY = 10 * 60 * 1000;

async function original(url) {
  if (isLocal(url)) return readLocal(url);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} from ${url}`);
  return Buffer.from(await response.arrayBuffer());
}

async function resize(url, width, file) {
  const out = await sharp(await original(url))
    .rotate() // as the camera held it
    .resize({ width, height: width, fit: 'outside', withoutEnlargement: true })
    .webp({ quality: 78 })
    .toBuffer();
  await fs.mkdir(CACHE, { recursive: true });
  await fs.writeFile(`${file}.part`, out);
  await fs.rename(`${file}.part`, file);
  return out;
}

// Leaves the copy in the bucket or, if it cannot be saved there, in `file`.
// A copy this server made earlier is sent up rather than made again.
async function make(url, width, name, file) {
  const Key = `${SAVED}/${name}`;
  const address = `https://${NAME_OF_BUCKET}.s3.amazonaws.com/${Key}`;
  tried.set(name, Date.now());
  if (isLocal(url)) { // has no place in the bucket
    await fs.access(file).catch(() => resize(url, width, file));
    return;
  }
  const there = await fetch(address, { method: 'HEAD' }).catch(() => null);
  if (there?.ok) return saved.set(name, address);
  const Body = await fs.readFile(file).catch(() => resize(url, width, file));
  // not waited for: whoever asked can have the picture from this server meanwhile
  s3.upload({
    Bucket: NAME_OF_BUCKET,
    Key,
    Body,
    ACL: 'public-read',
    ContentType: 'image/webp',
    CacheControl: FOREVER,
  })
    .promise()
    .then(() => saved.set(name, address))
    .catch((error) => console.warn('Could not save', Key, 'to the bucket:', error.message));
}

router.get(
  '/:id(\\d+)',
  asyncHandler(async (req, res) => {
    const song = await Song.findByPk(req.params.id);
    if (!song?.imageUrl) return res.sendStatus(404);
    if (!sharp) return res.redirect(song.imageUrl);
    const width = WIDTHS.includes(Number(req.query.w)) ? Number(req.query.w) : WIDTHS[0];
    const key = crypto.createHash('sha1').update(song.imageUrl).digest('hex');
    const name = `${key}-${width}.webp`;
    const file = path.join(CACHE, name);
    try {
      const here = await fs.access(file).then(() => true, () => false);
      // look in the bucket again now and then, in case saving failed before
      const due = !(Date.now() - tried.get(name) < RETRY);
      if (!saved.has(name) && (!here || due)) {
        if (!making.has(name)) {
          making.set(name, make(song.imageUrl, width, name, file).finally(() => making.delete(name)));
        }
        await making.get(name);
      }
    } catch (error) {
      console.warn('Could not resize', song.imageUrl, error.message);
      return res.redirect(song.imageUrl);
    }
    // the address names the picture it was made from, so it never changes
    res.set('Cache-Control', FOREVER);
    if (saved.has(name)) return res.redirect(saved.get(name));
    res.type('webp');
    return res.sendFile(file);
  })
);

module.exports = router;
