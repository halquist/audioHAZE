const config = require('./index');
// provides .env configuration environment vars to sequelize
const db = config.db;
const username = db.username;
const password = db.password || null;
const database = db.database;
const host = db.host;

// Any sslmode (or ssl) in the address would replace the ssl settings below, and turn
// away the certificates that some hosts sign themselves. The connection is encrypted
// either way.
const withoutSsl = (address) => {
  if (!address) return address;
  const [start, query] = address.split('?');
  const kept = (query || '').split('&').filter((each) => each && !/^ssl(mode)?=/.test(each));
  return kept.length ? `${start}?${kept.join('&')}` : start;
};

module.exports = {
  development: {
    username,
    password,
    database,
    host,
    dialect: 'postgres',
    seederStorage: 'sequelize'
  },
  production: {
    url: withoutSsl(process.env.DATABASE_URL),
    dialect: 'postgres',
    seederStorage: 'sequelize',
    dialectOptions: {
      ssl: {
        require: true,
        rejectUnauthorized: false
      }
    }
  }
};
