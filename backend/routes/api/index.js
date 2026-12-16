const express = require('express');
const router = express.Router();
const sessionRouter = require('./session.js');
const usersRouter = require('./users.js');
const songsRouter = require('./songs.js');
const commentsRouter = require('./comments.js');
const heartsRouter = require('./hearts.js');
const playlistsRouter = require('./playlists.js');
const imagesRouter = require('./images.js');
const { FOLDER, keepLocally } = require('../../utils/localUploads');


router.use('/session', sessionRouter);

router.use('/users', usersRouter);

router.use('/songs', songsRouter);

router.use('/comments', commentsRouter);

router.use('/hearts', heartsRouter);

router.use('/playlists', playlistsRouter);

router.use('/images', imagesRouter);

if (keepLocally) router.use('/uploads', express.static(FOLDER));

module.exports = router;
