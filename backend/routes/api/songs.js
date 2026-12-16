const express = require('express');
const asyncHandler = require('express-async-handler');

const { requireAuth } = require('../../utils/auth');
const { httpError, findOwned } = require('../../utils/errors');
const { Song, User, Heart } = require('../../db/models');
const { check } = require('express-validator');
const { handleValidationErrors } = require('../../utils/validation');
const { singlePublicFileUpload, multipleMulterUpload } = require('../../awsS3')
const { limitUpload, MAX_SONG } = require('../../utils/uploadLimits');


const router = express.Router();

// get all songs
router.get(
  '/',
  asyncHandler( async (_req, res) => {
    const songs = await Song.findAll( {
      include: [
        { model: User },
        { model: Heart }
      ]
    });
    return res.json(songs);
  })
);

// get one song
router.get(
  '/:id',
  asyncHandler( async (req, res) => {
    const songId = req.params.id;
    const song = await Song.findByPk(songId, {
      include: [
        { model: User },
        { model: Heart }
      ]
    })
    return res.json(song);
  })
);

// new song validation
const validateSong = [
  check('title')
    .exists({ checkFalsy: true })
    .withMessage('Please provide a title for your song')
    .isLength({min:0, max:100})
    .withMessage('Title must be 100 characters or less'),
  // check('url')
  //   .exists({ checkFalsy: true })
  //   .withMessage('Please provide a song file'),
  // check('url')
    // .isURL({ checkFalsy: true })
    // .withMessage('Please provide a valid URL link to your song file'),
  handleValidationErrors
]

// signed in first, so nobody else's files are read at all
const receiveSong = [
  requireAuth,
  limitUpload(multipleMulterUpload([
    {name: 'url', maxCount: 1},
    {name: 'imageUrl', maxCount: 1}
  ], { fileSize: MAX_SONG, files: 2, fields: 10 })),
];

// create new song
router.post(
  '/',
  receiveSong, validateSong,
  asyncHandler( async (req, res) => {
    if (!req.files.url) throw httpError(400, 'Please provide a song file');
    const { title } = req.body;
    const userId = req.user.id; // not whoever the form says
    const s3Url = await singlePublicFileUpload(req.files.url);
    let s3ImageUrl;
    if (req.files.imageUrl) {
      s3ImageUrl = await singlePublicFileUpload(req.files.imageUrl);
    } else {
      s3ImageUrl = 'https://neoeononebucket.s3.us-east-2.amazonaws.com/audiohazeSeedImages/city-5848267_1280.jpg'
    }
    const song = await Song.createSong({ title, url: s3Url, userId, imageUrl: s3ImageUrl });
    const findSong = await Song.findByPk(song.id, {
      include: [
        { model: User },
        { model: Heart }
      ]
    })
    return res.json({
      findSong
    });
  })
);

// edit song
router.put(
  '/',
  receiveSong, validateSong,
  asyncHandler( async (req, res) => {
    // before anything is stored
    const { id: songId } = await findOwned(Song, req.body.songId, req.user);
    const { title } = req.body;
    let s3Url;
    if (req.files.url) {
      s3Url = await singlePublicFileUpload(req.files.url);
    }
    let s3ImageUrl;
    if (req.files.imageUrl) {
      s3ImageUrl = await singlePublicFileUpload(req.files.imageUrl);
    }

    await Song.updateSong({ songId, title, url: s3Url, imageUrl: s3ImageUrl });
    const findSong = await Song.findByPk(songId, {
      include: [
        { model: User },
        { model: Heart }
      ]
    })
    return res.json({
      findSong
    });
  })
)

router.delete(
  '/',
  requireAuth,
  asyncHandler( async (req, res) => {
    const { id: songId } = await findOwned(Song, req.body.id?.songId, req.user);
    const song = await Song.deleteSong({ id: { songId } });
    return res.json({
      song
    });
  })
)


module.exports = router;
