const express = require('express');
const asyncHandler = require('express-async-handler');

const { Playlist, Song, User } = require('../../db/models');
const { requireAuth } = require('../../utils/auth');
const { httpError, findOr404, findOwned } = require('../../utils/errors');

const { check } = require('express-validator');
const { handleValidationErrors } = require('../../utils/validation');

const router = express.Router();

// Playlists hold song ids, which stay behind when a song is deleted.
const withoutDeleted = async (playlists) => {
  const id = [...new Set(playlists.flatMap((each) => each.playlist))];
  const songs = await Song.findAll({ where: { id }, attributes: ['id'] });
  const there = new Set(songs.map((song) => song.id));
  return playlists.map((each) => ({
    ...each.toJSON(), playlist: each.playlist.filter((songId) => there.has(songId)),
  }));
};

// get all playlists for a user
router.get(
  '/user/:id(\\d+)',
  asyncHandler( async (req, res) => {
    const userId = req.params.id;
    const playlists = await Playlist.findAll({
      where: {
        userId: userId
      },
      include: [
        { model: User }
      ],
      order: [['createdAt', 'DESC']],
    });
    return res.json(await withoutDeleted(playlists));
  })
);

// get one playlist by id
router.get(
  '/:id(\\d+)',
  asyncHandler( async (req, res) => {
    const userId = req.params.id;
    const playlists = await Playlist.findAll({
      where: {
        userId: userId
      },
      include: [
        { model: User }
      ],
      order: [['createdAt', 'DESC']],
    });
    return res.json(await withoutDeleted(playlists));
  })
);

// new song validation
const validatePlaylist = [
  check('title')
    .exists({ checkFalsy: true })
    .withMessage('Please provide a title for your playlist')
    .bail()
    .isLength({min:0, max:100})
    .withMessage('Title must be 100 characters or less'),
  handleValidationErrors
]

// create new playlist
router.post(
  '/',
  requireAuth, validatePlaylist,
  asyncHandler( async (req, res) => {
    const { title } = req.body;
    const playlist = await Playlist.createOne({ userId: req.user.id, title });
    const findPlaylist = await Playlist.findByPk(playlist.id, {include: { model: User}})
    return res.json(findPlaylist);
  })
);

// delete playlist
router.delete(
  '/:id(\\d+)',
  requireAuth,
  asyncHandler( async (req, res) => {
    const playlist = await findOwned(Playlist, req.params.id, req.user);
    const { message } = await Playlist.delete( playlist.id );
    return res.json({ message });
  })
);

// add song validation
const validatePlaylistAdd = [
  check('songId')
    .isInt()
    .withMessage('Error please try again')
    .bail(),
  check('playlistId')
    .exists({ checkFalsy: true })
    .withMessage('Error please try again')
    .bail(),
  handleValidationErrors
]

// add song to playlist
router.put(
  '/add',
  requireAuth, validatePlaylistAdd,
  asyncHandler( async (req, res) => {
    const playlist = await findOwned(Playlist, req.body.playlistId, req.user);
    const song = await findOr404(Song, req.body.songId);
    return res.json(await Playlist.add( playlist.id, song.id ));
  })
)

// remove song from playlist
router.put(
  '/remove',
  requireAuth,
  asyncHandler( async (req, res) => {
    const playlist = await findOwned(Playlist, req.body.playlistId, req.user);
    const index2 = playlist.playlist.indexOf(Number(req.body.songId));
    if (index2 === -1) throw httpError(404, 'That song is not in this playlist');
    const updatePlaylist = await Playlist.remove( playlist.id, index2 );
    return res.json({index2, updatePlaylist})
  })
)

module.exports = router;
