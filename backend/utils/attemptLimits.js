// Slows down guessing passwords and making accounts in bulk. Counts are kept in
// memory, so they start again with the server.
const { httpError } = require('./errors');

const MINUTE = 60 * 1000;
const TIDY = 10000; // how many counts to hold before dropping those that are over

const warned = { address: false };

// Render sits behind Cloudflare, which sets this header itself: a visitor cannot
// choose it, as they can X-Forwarded-For. Nothing sets it on a home computer.
const addressOf = (req) => {
  if (process.env.NODE_ENV !== 'production') return req.ip;
  const address = req.get('CF-Connecting-IP');
  if (!address && !warned.address) {
    warned.address = true;
    console.warn('No CF-Connecting-IP header: attempts from different visitors may be counted together');
  }
  return address || req.ip;
};

/** Allows `most` attempts for each key in any `time` (ms). */
const counter = (most, time) => {
  const counts = new Map();
  const recent = (key) => (counts.get(key) || []).filter((at) => Date.now() - at < time);
  return {
    /** How long until another is allowed: 0 if one is now. */
    wait: (key) => {
      const times = recent(key);
      return times.length < most ? 0 : times[times.length - most] + time - Date.now();
    },
    add: (key) => {
      if (counts.size > TIDY) {
        for (const each of [...counts.keys()]) if (!recent(each).length) counts.delete(each);
      }
      counts.set(key, [...recent(key), Date.now()]);
    },
    takeBack: (key) => counts.set(key, recent(key).slice(0, -1)),
    clear: (key) => counts.delete(key),
  };
};

const refuse = (res, wait) => {
  res.set('Retry-After', String(Math.ceil(wait / 1000)));
  const minutes = Math.ceil(wait / MINUTE);
  return httpError(429, `Too many attempts. Please try again in ${minutes} minute${minutes === 1 ? '' : 's'}`);
};

// Wrong passwords, by visitor: for one account, and for all they try. Not by account
// alone, or anyone could lock someone else (or the demo user) out.
const perAccount = counter(10, 15 * MINUTE);
const perVisitor = counter(30, 15 * MINUTE);

/** Counts each login as wrong until the route calls `req.loginWorked()`. */
const limitLogins = (req, res, next) => {
  const address = addressOf(req);
  const account = `${address} ${req.body.credential.toLowerCase()}`;
  const wait = Math.max(perAccount.wait(account), perVisitor.wait(address));
  if (wait) return next(refuse(res, wait));
  perAccount.add(account);
  perVisitor.add(address);
  req.loginWorked = () => {
    perAccount.clear(account);
    perVisitor.takeBack(address);
  };
  return next();
};

const signups = counter(10, 60 * MINUTE);

const limitSignups = (req, res, next) => {
  const address = addressOf(req);
  const wait = signups.wait(address);
  if (wait) return next(refuse(res, wait));
  signups.add(address);
  return next();
};

module.exports = { limitLogins, limitSignups };
