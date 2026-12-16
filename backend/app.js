const path = require('path');
const express = require('express');
const morgan = require('morgan');
const cors = require('cors');
const csurf = require('csurf');
const cookieParser = require('cookie-parser');

const routes = require('./routes');
const securityHeaders = require('./utils/securityHeaders');

const { ValidationError, UniqueConstraintError } = require('sequelize');

// check to see if you are in the production environment
const { environment } = require('./config');
const isProduction = environment === 'production';

// initialize the Express application
const app = express();

// middleware for logging info about req and res
app.use(morgan('dev'));

app.use(cookieParser());
app.use(express.urlencoded({ extended: false }));
app.use(express.json());

// security middleware

if(!isProduction) {
  // enable cors only in development
  app.use(cors());
}

app.use(securityHeaders);

if (isProduction) {
  // The build names these files after their contents, so browsers can keep them for
  // good. Ahead of csurf: a cookie on the reply would stop Cloudflare keeping them too.
  app.use('/static', express.static(path.resolve(__dirname, '../frontend/build/static'), {
    immutable: true, maxAge: '1y', fallthrough: false,
  }));
}

// set the _csrf token and create req.csrfToken method
app.use(
  csurf({
    cookie: {
      secure: isProduction,
      sameSite: isProduction && 'Lax',
      httpOnly: true
    }
  })
);

//connect to all the routes
app.use(routes);

// catch unhandled requests and forward to error handler
app.use((_req, _res, next) => {
  const err = new Error('The requested resource could not be found');
  err.title = 'Resource Not Found';
  err.errors = ['The requested resource could not be found'];
  err.status = 404;
  next(err);
});

// process sequelize errors
app.use((err, _req, _res, next) => {
  //check if error is a sequelize error
  if (err instanceof ValidationError) {
    const taken = err instanceof UniqueConstraintError;
    err.errors = err.errors.map((e) => (taken ? `That ${e.path} is already taken` : e.message));
    err.title = 'Validation error'
    err.status = taken ? 409 : 400;
  }
  next(err);
});

// error formatter
app.use((err, _req, res, _next) => {
  res.status(err.status || 500);
  console.error(err);
  res.json({
    title: err.title || 'Server Error',
    message: err.message,
    errors: err.errors,
    stack: isProduction ? null : err.stack
  });
});

module.exports = app;
