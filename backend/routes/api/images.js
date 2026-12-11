// Artwork at the size it is shown. The uploads are several megabytes each; this
// resizes one on first request and keeps the result.
const express = require('express');
const asyncHandler = require('express-async-handler');
const crypto = require('crypto');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');

const { Song } = require('../../db/models');

let sharp = null;
try {
  sharp = require('sharp');
} catch (error) {
  console.warn('sharp is not installed: artwork is served at full size');
}

const router = express.Router();
const WIDTHS = [520, 800]; // a pack, the card on the song page
const CACHE = path.join(os.tmpdir(), 'audiohaze-art');
const making = new Map(); // one resize per picture, however many ask at once

async function resize(url, width, file) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${response.status} from ${url}`);
  const out = await sharp(Buffer.from(await response.arrayBuffer()))
    .rotate() // as the camera held it
    .resize({ width, height: width, fit: 'outside', withoutEnlargement: true })
    .webp({ quality: 78 })
    .toBuffer();
  await fs.mkdir(CACHE, { recursive: true });
  await fs.writeFile(`${file}.part`, out);
  await fs.rename(`${file}.part`, file);
}

router.get(
  '/:id(\\d+)',
  asyncHandler(async (req, res) => {
    const song = await Song.findByPk(req.params.id);
    if (!song?.imageUrl) return res.sendStatus(404);
    if (!sharp) return res.redirect(song.imageUrl);
    const width = WIDTHS.includes(Number(req.query.w)) ? Number(req.query.w) : WIDTHS[0];
    const key = crypto.createHash('sha1').update(song.imageUrl).digest('hex');
    const file = path.join(CACHE, `${key}-${width}.webp`);
    try {
      await fs.access(file).catch(() => {
        if (!making.has(file)) {
          making.set(file, resize(song.imageUrl, width, file).finally(() => making.delete(file)));
        }
        return making.get(file);
      });
    } catch (error) {
      console.warn('Could not resize', song.imageUrl, error.message);
      return res.redirect(song.imageUrl);
    }
    // the address names the picture it was made from, so it never changes
    res.set('Cache-Control', 'public, max-age=31536000, immutable');
    res.type('webp');
    return res.sendFile(file);
  })
);

module.exports = router;
