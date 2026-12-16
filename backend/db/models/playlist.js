'use strict';
module.exports = (sequelize, DataTypes) => {
  const Playlist = sequelize.define('Playlist', {
    userId: {
      allowNull: false,
      type:  DataTypes.INTEGER,
    },
    title: {
      allowNull: false,
      type: DataTypes.STRING(100),
    },
    playlist: {
      type: DataTypes.ARRAY({
        type: DataTypes.INTEGER,
        references: {
          model: sequelize.models.Song,
          key: 'songId'
        }
      }),
      defaultValue: [],
    },

  }, {});

  Playlist.createOne = async function ({ userId, title }) {
    const playlist = await Playlist.create({
      userId,
      title
    });
    return await Playlist.findByPk(playlist.id);
  }

  Playlist.delete = async function ( id ) {
    const playlistFind = await Playlist.findByPk(id)
    await playlistFind.destroy();
    return {
      message: 'Success'
    }
  }

  Playlist.add = async function ( playlistId, songId ) {
    const playlist = await Playlist.findByPk(playlistId);
    playlist.playlist = [...playlist.playlist, songId];
    await playlist.save();
    return playlist;
  }

  Playlist.remove = async function ( playlistId, index ) {
    const playlistFind = await Playlist.findByPk(playlistId);
    // a new array: one changed in place does not look changed, and is not saved
    playlistFind.playlist = playlistFind.playlist.filter((_, at) => at !== index);
    await playlistFind.save();
    return playlistFind;
  }

  Playlist.associate = function(models) {
    Playlist.belongsTo(models.User, { foreignKey: 'userId'})
    Playlist.belongsTo(models.Song, { foreignKey: 'playlist'})
  };
  return Playlist;
};
