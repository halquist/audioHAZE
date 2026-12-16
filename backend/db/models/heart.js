'use strict';
module.exports = (sequelize, DataTypes) => {
  const Heart = sequelize.define('Heart', {
    userId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    songId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
  }, {});

  /** Likes a song once, however many times it is asked to. */
  Heart.createHeart = async function ({ userId, songId }) {
    const where = { userId, songId };
    const already = await Heart.findOne({ where });
    if (already) return already;
    try {
      return await Heart.create(where);
    } catch (error) {
      // another request got there between the two
      if (error.name !== 'SequelizeUniqueConstraintError') throw error;
      return await Heart.findOne({ where });
    }
  };

  /** Takes back every like this person gave the song: there used to be doubles. */
  Heart.unlike = async function ({ userId, songId }) {
    await Heart.destroy({ where: { userId, songId } });
    return {
      message: 'Success'
    }
  }

  Heart.associate = function(models) {
    // associations can be defined here
    Heart.belongsTo(models.User, { foreignKey: 'userId' })
    Heart.belongsTo(models.Song, { foreignKey: 'songId' })
  };
  return Heart;
};
