// Where uploads go on a computer with no AWS keys, so that they can be tried out
// there. Never used in production, whose disk is wiped when it restarts.
const fs = require('fs/promises');
const path = require('path');

const FOLDER = process.env.LOCAL_UPLOADS || path.join(__dirname, '../uploads'); // not in git
const ADDRESS = '/api/uploads';

const keepLocally = process.env.NODE_ENV !== 'production' && !process.env.AWS_ACCESS_KEY_ID;

/** Saves a file and gives the address it is served at. */
const saveLocally = async (name, buffer) => {
  await fs.mkdir(FOLDER, { recursive: true });
  await fs.writeFile(path.join(FOLDER, name), buffer);
  return `${ADDRESS}/${name}`;
};

const isLocal = (url) => url.startsWith(`${ADDRESS}/`);
const readLocal = (url) => fs.readFile(path.join(FOLDER, path.basename(url)));

module.exports = { FOLDER, keepLocally, saveLocally, isLocal, readLocal };
