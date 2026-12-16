'use strict';
// A song can be liked once by each person. Extra likes are cleared first, oldest kept.
module.exports = {
  up: (queryInterface) => queryInterface.sequelize.transaction(async (transaction) => {
    await queryInterface.sequelize.query(`
      DELETE FROM "Hearts" AS extra USING "Hearts" AS first
      WHERE extra."userId" = first."userId" AND extra."songId" = first."songId" AND extra.id > first.id
    `, { transaction });
    await queryInterface.addConstraint('Hearts', {
      fields: ['userId', 'songId'], type: 'unique', name: 'hearts_one_each', transaction,
    });
  }),
  down: (queryInterface) => queryInterface.removeConstraint('Hearts', 'hearts_one_each')
};
