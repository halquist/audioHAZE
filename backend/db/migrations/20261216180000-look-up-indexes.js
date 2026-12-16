'use strict';
// For the look-ups made on every page: a song's likes and comments, a person's playlists.
const INDEXES = [['Hearts', 'songId'], ['Comments', 'songId'], ['Playlists', 'userId']];

module.exports = {
  up: async (queryInterface) => {
    for (const [table, column] of INDEXES) await queryInterface.addIndex(table, [column]);
  },
  down: async (queryInterface) => {
    for (const [table, column] of INDEXES) await queryInterface.removeIndex(table, [column]);
  }
};
