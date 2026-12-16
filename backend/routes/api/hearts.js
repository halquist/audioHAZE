const express = require('express');
const asyncHandler = require('express-async-handler');

const { Song, User, Heart } = require('../../db/models');
const { requireAuth } = require('../../utils/auth');
const { findOr404, findOwned } = require('../../utils/errors');

const router = express.Router();

// get all hearts
router.get(
  '/',
  asyncHandler( async (req, res) => {
    // const songId = req.params.id;
    const hearts = await Heart.findAll({
  include: [
      { model: User },
      { model: Song }
  ]});
    return res.json(hearts);
  })
);

// create new heart
router.post(
  '/',
  requireAuth,
  asyncHandler( async (req, res) => {
    const song = await findOr404(Song, req.body.songId);
    const heart = await Heart.createHeart({ userId: req.user.id, songId: song.id });
    const findHeart = await Heart.findByPk(heart.id, {include: [User, Song]});
    const findSong = await Song.findByPk(song.id, {
      include: [
        { model: User },
        { model: Heart }
      ]
    })
    return res.json({
      findHeart,
      findSong
    });
  })
);

router.delete(
  '/',
  requireAuth,
  asyncHandler( async (req, res) => {
    // the form sends the whole heart
    const { songId } = await findOwned(Heart, req.body.id?.id, req.user);
    const heart = await Heart.unlike({ userId: req.user.id, songId });
    const findSong = await Song.findByPk(songId, {
      include: [
        { model: User },
        { model: Heart }
      ]
    });
    return res.json({
      heart,
      findSong
    });
  })
)

module.exports = router;
