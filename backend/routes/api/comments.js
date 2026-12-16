const express = require('express');
const asyncHandler = require('express-async-handler');

const { requireAuth } = require('../../utils/auth');
const { findOr404, findOwned } = require('../../utils/errors');
const { Song, User, Comment } = require('../../db/models');
const { check } = require('express-validator');
const { handleValidationErrors } = require('../../utils/validation');

const router = express.Router();

// get all comments for a particular song
router.get(
  '/:id',
  asyncHandler( async (req, res) => {
    const commentId = req.params.id;
    const comments = await Comment.findAll({where: {
      songId: commentId
  },
  include: [
      { model: User },
      { model: Song }
  ],
  order: [['createdAt', 'DESC']]});
    return res.json(comments);
  })
);

// new comment validation
const validateComment = [
  check('body')
    .exists({ checkFalsy: true })
    .withMessage('A comment cannot be empty'),
  handleValidationErrors
]

// create new comment
router.post(
  '/',
  requireAuth, validateComment,
  asyncHandler( async (req, res) => {
    const song = await findOr404(Song, req.body.songId);
    const comment = await Comment.createComment({ body: req.body.body, userId: req.user.id, songId: song.id });
    const findComment = await Comment.findByPk(comment.id, {include: { model: User}});
    return res.json(
      findComment
    );
  })
);

router.delete(
  '/',
  requireAuth,
  asyncHandler( async (req, res) => {
    const { id } = await findOwned(Comment, req.body.id, req.user);
    const comment = await Comment.deleteComment({ id });
    return res.json({
      comment
    });
  })
)


module.exports = router;
