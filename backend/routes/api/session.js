const express = require('express');
const asyncHandler = require('express-async-handler');

const { setTokenCookie, restoreUser } = require('../../utils/auth');
const { User } = require('../../db/models');
const { check } = require('express-validator');
const { handleValidationErrors } = require('../../utils/validation');
const { limitLogins } = require('../../utils/attemptLimits');

const router = express.Router();

//log in validator
const validateLogin = [
  check('credential')
    .isString()
    .notEmpty()
    .withMessage('Please provide a valid email or username'),
  check('password')
    .isString()
    .notEmpty()
    .withMessage('Please provide a password'),
  handleValidationErrors
];

// log in
router.post(
  '/',
  validateLogin, limitLogins,
  asyncHandler( async (req, res, next) => {
    const { credential, password } = req.body;

    const user = await User.login({ credential, password });

    if (!user) {
      const err = new Error('Login failed');
      err.status = 401;
      err.title = 'Login failed';
      err.errors = ['The provided credentials were invalid'];
      return next(err);
    }

    req.loginWorked();
    await setTokenCookie(res, user);

    return res.json({
      user
    });
  })
);

// log out
router.delete(
  '/',
  (_req, res) => {
    res.clearCookie('token');
    return res.json({ message: 'success'});
});

// restore session user
router.get('/', restoreUser, (req, res) => {
  const { user } = req;
  if (user) {
    return res.json({
      user: user.toSafeObject()
    });
  } else return res.json({});
});

module.exports = router;
